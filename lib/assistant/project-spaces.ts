import 'server-only';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import type { DashboardContext } from '@/lib/dashboard/data';
import { getDatabasePool } from '@/lib/dashboard/db';
import { AssistantError } from './config';
import { member, standaloneOptions } from './private-questions';
import { documentDownload, documentRecord } from './documents';
import { fileDigest, workTransaction } from './work-evidence';

const active = () => process.env.ASSISTANT_PROJECT_SPACES_ENABLED !== 'false';
const args = (c: DashboardContext) => [
  c.workspace.id,
  c.user.id,
  process.env.ASSISTANT_PRIVATE_EPOCH?.trim() || 'initial',
];
function allow(v: unknown): asserts v {
  if (!v)
    throw new AssistantError(
      'space_changed',
      'This space, membership or file changed. Refresh before continuing.',
      409,
    );
}
const id = z.uuid(),
  revision = z.number().int().positive(),
  employee = z.string().min(1).max(180);
const command = z.discriminatedUnion('operation', [
  z
    .object({
      operation: z.literal('create'),
      id,
      project: id,
      days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
      members: z.array(employee).min(1).max(12),
    })
    .strict(),
  z
    .object({
      operation: z.literal('decision'),
      id,
      revision,
      entry: id,
      decision: z.string().trim().min(1).max(1800),
      file: z
        .object({ id, hash: z.string().regex(/^[a-f0-9]{64}$/), revision })
        .strict()
        .optional(),
    })
    .strict(),
  z.object({ operation: z.literal('remove'), id, revision, user: employee }).strict(),
  z.object({ operation: z.literal('close'), id, revision }).strict(),
  z.object({ operation: z.literal('withdraw'), id, revision, entry: id }).strict(),
]);
const access = `FROM assistant_project_spaces s JOIN assistant_space_access a ON a.id=s.id
 JOIN projects p ON s.project_id=p.id AND s.workspace_id=p.workspace_id AND p.status IN ('active','planned','on_hold')
 JOIN workspaces w ON w.id=s.workspace_id AND w.status='active'
 JOIN workspace_memberships m ON m.workspace_id=w.id AND m.user_id=$2 AND m.status='active' AND m.role IN ('member','admin','owner')
 JOIN workspace_memberships sponsor ON sponsor.workspace_id=w.id AND sponsor.user_id=s.sponsor AND sponsor.status='active'
 JOIN "user" u ON u.id=s.sponsor
 WHERE s.workspace_id=$1 AND s.epoch=$3 AND s.closed_at IS NULL AND s.expires_at>clock_timestamp()
 AND (s.sponsor=$2 OR $2=ANY(s.members)) AND sponsor.role IN ('owner','admin','member')
 AND (sponsor.role IN ('owner','admin') OR p.owner_user_id=s.sponsor)`;
const select = `SELECT s.id,s.members,s.revision,p.name,s.sponsor,s.sponsor=$2 mine,u.name AS "sponsorName",s.expires_at AS expires ${access}`;
type DB = PoolClient | ReturnType<typeof getDatabasePool>;
async function find(db: DB, c: DashboardContext, id: string, lock = false) {
  allow(active());
  const row = (
    await db.query(select + ' AND s.id=$4' + (lock ? ' FOR UPDATE OF s FOR SHARE OF p,w,m,sponsor' : ''), [
      ...args(c),
      id,
    ])
  ).rows[0];
  allow(row);
  return row;
}
export async function spaceOptions(c: DashboardContext) {
  allow(active());
  const fresh = await member(getDatabasePool(), c, c.user.id);
  const { members, files } = await standaloneOptions(c);
  const projects = (
    await getDatabasePool().query(
      `SELECT id,name FROM projects WHERE workspace_id=$1
  AND (owner_user_id=$2 OR $3) AND status IN ('active','planned','on_hold') ORDER BY updated_at DESC LIMIT 100`,
      [c.workspace.id, c.user.id, ['owner', 'admin'].includes(fresh.role)],
    )
  ).rows;
  const unavailable = (
    await getDatabasePool().query(
      `SELECT document_id FROM assistant_questions WHERE workspace_id=$1 AND author_id=$2 AND revoked_at IS NULL AND expires_at>now()
 UNION SELECT document_id FROM assistant_space_entries e JOIN assistant_project_spaces s ON s.id=e.space_id WHERE s.workspace_id=$1 AND e.author=$2 AND s.closed_at IS NULL AND s.expires_at>now()`,
      args(c).slice(0, 2),
    )
  ).rows;
  return { members, projects, files: files.filter((f) => !unavailable.some((r) => r.document_id === f.id)) };
}
export async function spaceList(c: DashboardContext) {
  if (!active()) return [];
  return (await getDatabasePool().query(select + ' ORDER BY s.created_at DESC', args(c))).rows.map(
    ({ members, ...row }) => ({ ...row, count: 1 + members.length }),
  );
}
export async function spaceDetail(c: DashboardContext, id: string) {
  const db = getDatabasePool(),
    row = await find(db, c, id);
  const members = (
    await db.query(
      `SELECT u.id,u.name,u.email FROM workspace_memberships m JOIN "user" u ON u.id=m.user_id
  WHERE m.workspace_id=$1 AND u.id=ANY($2::text[]) AND m.status='active' AND m.role IN ('member','admin','owner') ORDER BY u.name`,
      [c.workspace.id, [row.sponsor, ...row.members]],
    )
  ).rows;
  const entries = (
    await db.query(
      `SELECT e.id,e.decision,e.author=$2 mine,u.name,e.created_at AS created,
 CASE WHEN e.author=ANY($3::text[]) AND d.audience='private' AND d.status='ready' AND e.document_revision=d.revision
 AND d.deleted_at IS NULL AND d.expires_at>now() AND d.content_hash=e.document_hash THEN d.name END AS file,
 e.document_revision AS version FROM assistant_space_entries e JOIN "user" u ON u.id=e.author
 LEFT JOIN assistant_documents d ON d.id=e.document_id AND d.workspace_id=$4 AND d.user_id=e.author
 WHERE e.space_id=$1 ORDER BY e.created_at DESC LIMIT 100`,
      [id, c.user.id, members.map((x) => x.id), c.workspace.id],
    )
  ).rows;
  allow((await find(db, c, id)).revision === row.revision);
  const absent = row.members.filter((id: string) => !members.some((m) => m.id === id));
  return {
    ...row,
    members: [...members, ...absent.map((id: string) => ({ id, name: 'Inactive member', email: '' }))],
    entries,
  };
}
export async function spaceAction(c: DashboardContext, raw: unknown) {
  const v = command.parse(raw);
  allow(active());
  await workTransaction(async (db) => {
    const self = await member(db, c, c.user.id, true);
    if (v.operation === 'create') {
      const ids = [...new Set(v.members)];
      allow(ids.length === v.members.length && !ids.includes(c.user.id));
      for (const user of ids) await member(db, c, user, true);
      const project = (
        await db.query(
          "SELECT owner_user_id FROM projects WHERE id=$1 AND workspace_id=$2 AND status IN ('active','planned','on_hold') FOR SHARE",
          [v.project, c.workspace.id],
        )
      ).rows[0];
      allow(project && (project.owner_user_id === c.user.id || ['admin', 'owner'].includes(self.role)));
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['project:' + v.project]);
      allow(
        !(
          await db.query(
            'SELECT 1 FROM assistant_project_spaces s JOIN assistant_space_access a ON a.id=s.id WHERE project_id=$1 AND sponsor=$2 AND epoch=$3 AND closed_at IS NULL AND expires_at>now()',
            [v.project, c.user.id, args(c)[2]],
          )
        ).rowCount,
      );
      await db.query(
        `INSERT INTO assistant_project_spaces(workspace_id,sponsor,epoch,id,project_id,members,expires_at) VALUES($1,$2,$3,$4,$5,$6,now()+$7::int*interval '1 day')`,
        [...args(c), v.id, v.project, ids, v.days],
      );
      await db.query('INSERT INTO assistant_space_access VALUES($1)', [v.id]);
      return;
    }
    const row = await find(db, c, v.id, true);
    allow(row.revision === v.revision);
    if (v.operation === 'decision') {
      if (v.file) {
        const f = (
          await db.query(
            `SELECT 1 FROM assistant_documents WHERE id=$1 AND workspace_id=$2 AND user_id=$3 AND revision=$4 AND content_hash=$5
     AND deleted_at IS NULL AND expires_at>now() AND status='ready' AND audience='private' AND cardinality(source_ids)=0 AND cardinality(knowledge_ids)=0 AND routine_sources='[]'::jsonb FOR UPDATE`,
            [v.file.id, c.workspace.id, c.user.id, v.file.revision, v.file.hash],
          )
        ).rowCount;
        allow(f);
        allow(
          !(
            await db.query(
              `SELECT 1 FROM assistant_questions WHERE document_id=$1 AND revoked_at IS NULL AND expires_at>now()
     UNION ALL SELECT 1 FROM assistant_space_entries e JOIN assistant_project_spaces s ON e.space_id=s.id WHERE e.document_id=$1 AND s.closed_at IS NULL AND s.expires_at>now()`,
              [v.file.id],
            )
          ).rowCount,
        );
        await documentRecord(c, v.file.id, db);
      }
      for (const user of row.members) await member(db, c, user, true);
      allow(
        (await db.query('SELECT 1 FROM assistant_space_entries WHERE space_id=$1', [v.id])).rows.length < 100,
      );
      await db.query(
        `INSERT INTO assistant_space_entries(id,space_id,author,decision,document_id,document_revision,document_hash)
    VALUES($1,$2,$3,$4,$5,$6,$7)`,
        [v.entry, v.id, c.user.id, v.decision, v.file?.id, v.file?.revision, v.file?.hash],
      );
    } else if (v.operation === 'withdraw') {
      allow(
        (
          await db.query(
            'DELETE FROM assistant_space_entries WHERE id=$1 AND space_id=$2 AND (author=$3 OR $4)',
            [v.entry, v.id, c.user.id, row.mine],
          )
        ).rowCount,
      );
    } else {
      allow(row.mine);
      if (v.operation === 'close') {
        await db.query('UPDATE assistant_project_spaces SET closed_at=now() WHERE id=$1', [v.id]);
        await db.query('DELETE FROM assistant_space_access WHERE id=$1', [v.id]);
      } else {
        allow(row.members.includes(v.user));
        await db.query('UPDATE assistant_project_spaces SET members=array_remove(members,$2) WHERE id=$1', [
          v.id,
          v.user,
        ]);
      }
    }
    allow(
      (
        await db.query(
          'UPDATE assistant_project_spaces SET revision=revision+1 WHERE id=$1 AND expires_at>clock_timestamp()',
          [v.id],
        )
      ).rowCount,
    );
  });
}
export async function spaceFile(c: DashboardContext, space: string, entry: string) {
  const db = getDatabasePool(),
    row = await find(db, c, space);
  const item = (
    await db.query('SELECT * FROM assistant_space_entries WHERE id=$1 AND space_id=$2', [entry, space])
  ).rows[0];
  allow(item?.document_id && (row.sponsor === item.author || row.members.includes(item.author)));
  const owner = await member(db, c, item.author);
  const f = await documentDownload(owner, item.document_id);
  allow(
    f.document.audience === 'private' &&
      f.document.revision === item.document_revision &&
      f.document.hash === item.document_hash &&
      fileDigest(f.bytes) === item.document_hash,
  );
  await member(db, c, item.author);
  allow((await find(db, c, space)).revision === row.revision);
  return f;
}
