import 'server-only';
import type { PoolClient } from 'pg';
import type { DashboardContext } from '@/lib/dashboard/data';
import { getDatabasePool } from '@/lib/dashboard/db';
import { getWorkspaceMembers } from '@/lib/operations/data';
import { AssistantError } from './config';
import { documentDownload, documentRecord, listDocuments } from './documents';
import { fileDigest, workTransaction } from './work-evidence';
import { questionCommand, type QuestionList, type PrivateQuestion } from './work-contract';

export const questionsEnabled = () => process.env.ASSISTANT_PRIVATE_QUESTIONS_ENABLED !== 'false';
const epoch = () => process.env.ASSISTANT_PRIVATE_EPOCH?.trim() || 'initial';
function allowed(ok: unknown): asserts ok {
  if (!ok)
    throw new AssistantError(
      'question_unavailable',
      'This private exchange is unavailable or has been withdrawn.',
      404,
    );
}
type DB = PoolClient | ReturnType<typeof getDatabasePool>;
type QuestionRow = {
  id: string;
  question: string;
  author_id: string;
  recipient_id: string;
  sender: string;
  recipient: string;
  document_id: string | null;
  document_revision: number;
  document_hash: string | null;
  name: string;
  extension: string;
};
const values = (c: DashboardContext) => [c.workspace.id, c.user.id, epoch()];
const audience = `FROM assistant_questions q JOIN assistant_question_access a ON a.question_id=q.id
 JOIN workspaces w ON q.workspace_id=w.id AND w.status='active'
 JOIN workspace_memberships m ON m.workspace_id=q.workspace_id AND m.user_id=q.author_id
 JOIN workspace_memberships n ON n.workspace_id=q.workspace_id AND n.user_id=q.recipient_id
 JOIN "user" sender ON sender.id=q.author_id JOIN "user" peer ON peer.id=q.recipient_id
 LEFT JOIN assistant_documents d ON d.id=q.document_id AND d.user_id=q.author_id AND d.workspace_id=q.workspace_id
 WHERE q.workspace_id=$1 AND $2 IN(q.author_id,q.recipient_id) AND q.epoch=$3
 AND q.revoked_at IS NULL AND q.expires_at>clock_timestamp() AND m.status='active' AND n.status='active'
 AND m.role IN ('owner','admin','member') AND n.role IN ('owner','admin','member')
 AND (q.document_hash IS NULL OR (d.id IS NOT NULL AND d.content_hash=q.document_hash
 AND d.revision=q.document_revision AND d.audience='private' AND d.status='ready'
 AND cardinality(d.source_ids)=0 AND cardinality(d.knowledge_ids)=0 AND d.routine_sources='[]'::jsonb
 AND d.deleted_at IS NULL AND d.expires_at>clock_timestamp()))`;
const select = `SELECT q.*,sender.name sender,peer.name recipient,d.name,d.extension ${audience}`;
export async function member(db: DB, c: DashboardContext, user: string, lock = false) {
  const row = (
    await db.query(
      `SELECT m.role,u.id,u.name,u.email FROM workspace_memberships m JOIN "user" u ON u.id=m.user_id
 JOIN workspaces w ON w.id=m.workspace_id WHERE m.workspace_id=$1 AND m.user_id=$2 AND w.status='active' AND m.status='active'
 AND m.role IN ('owner','admin','member') ${lock ? 'FOR SHARE OF m,w' : ''}`,
      [c.workspace.id, user],
    )
  ).rows[0];
  allowed(row);
  return { ...c, role: row.role, user: { ...c.user, id: row.id, name: row.name, email: row.email } };
}
async function find(db: DB, c: DashboardContext, id: string, lock = false) {
  allowed(questionsEnabled());
  const row = (
    await db.query<QuestionRow>(select + ' AND q.id=$4' + (lock ? ' FOR UPDATE OF q' : ''), [...values(c), id])
  ).rows[0];
  allowed(row);
  return row;
}
export async function questionList(c: DashboardContext, query = '', id?: string): Promise<QuestionList> {
  if (!questionsEnabled() || c.role === 'viewer') return { enabled: false, items: [] };
  const db = getDatabasePool();
  const rows = (
    await db.query<QuestionRow>(
      select +
        ` AND ($4::uuid IS NULL OR q.id=$4)
 AND ($5='' OR position(lower($5) in lower(q.question))>0 OR EXISTS(SELECT 1 FROM assistant_question_answers r WHERE r.question_id=q.id
 AND position(lower($5) in lower(r.answer))>0))
 ORDER BY coalesce((SELECT max(created_at) FROM assistant_question_answers r WHERE r.question_id=q.id),q.created_at) DESC LIMIT 50`,
      [...values(c), id ?? null, query.trim().slice(0, 160)],
    )
  ).rows;
  const answers = (
    await db.query<{ id: string; question_id: string; mine: boolean; text: string }>(
      `SELECT r.id,r.question_id,r.author_id=$2 mine,r.answer AS text
 FROM assistant_question_answers r WHERE r.question_id IN (SELECT q.id ${audience} AND q.id=ANY($4::uuid[]))
 ORDER BY r.created_at,r.id`,
      [...values(c), rows.map((r) => r.id)],
    )
  ).rows;
  const items: PrivateQuestion[] = [];
  for (const row of rows) {
    const author = row.author_id === c.user.id,
      replies = answers.filter((r) => r.question_id === row.id).map(({ id, mine, text }) => ({ id, mine, text }));
    items.push({
      id: row.id,
      author,
      person: author ? row.recipient : row.sender,
      question: row.question,
      incoming: replies.length ? !replies.at(-1)!.mine : !author,
      answers: replies,
      file: row.document_id
        ? {
            name: row.name,
            revision: row.document_revision,
            preview: ['pdf', 'png', 'jpg', 'jpeg', 'txt', 'md', 'csv'].includes(row.extension),
          }
        : undefined,
    });
  }
  // A permission change while resolving files or opening replies must win.
  const visible = (
    await db.query('SELECT q.id ' + audience + ' AND q.id=ANY($4::uuid[])', [...values(c), items.map((i) => i.id)])
  ).rows;
  return {
    enabled: questionsEnabled(),
    items: questionsEnabled() ? items.filter((i) => visible.some((r) => r.id === i.id)) : [],
  };
}

// Never place the thread, participant names, file IDs or text into model history.
export async function questionNotice(c: DashboardContext) {
  const result = await questionList(c);
  return {
    enabled: result.enabled,
    awaitingYou: result.items.filter((x) => x.incoming).length,
    url: '/dashboard/assistant?view=work',
  };
}
export async function questionOptions(c: DashboardContext) {
  allowed(questionsEnabled());
  return standaloneOptions(c);
}
export async function standaloneOptions(c: DashboardContext) {
  await member(getDatabasePool(), c, c.user.id);
  const [members, files] = await Promise.all([getWorkspaceMembers(c), listDocuments(c)]);
  // An explicitly shared original file grants no access to Mail, private
  // guidance, generated source chains or an assistant's other documents.
  const originals = await getDatabasePool().query(
    `SELECT id FROM assistant_documents WHERE workspace_id=$1 AND user_id=$2
    AND id=ANY($3::uuid[]) AND cardinality(source_ids)=0 AND cardinality(knowledge_ids)=0 AND routine_sources='[]'::jsonb`,
    [c.workspace.id, c.user.id, files.items.map((f) => f.id)],
  );
  return {
    members: members
      .filter((x) => x.role !== 'viewer' && x.id !== c.user.id)
      .map(({ id, name, email }) => ({ id, name, email })),
    files: files.items
      .filter(
        (f) =>
          originals.rows.some((r) => r.id === f.id) && f.owned && f.audience === 'private' && f.status === 'ready',
      )
      .map(({ id, name, revision, hash }) => ({ id, name, revision, hash })),
  };
}

export async function questionAction(c: DashboardContext, raw: unknown) {
  const v = questionCommand.parse(raw);
  return workTransaction(async (db) => {
    await member(db, c, c.user.id, true);
    if (v.operation === 'revoke') {
      const r = await db.query(
        'UPDATE assistant_questions SET revoked_at=coalesce(revoked_at,now()) WHERE workspace_id=$1 AND author_id=$2 AND id=$3',
        [c.workspace.id, c.user.id, v.id],
      );
      allowed(r.rowCount);
      await db.query('DELETE FROM assistant_question_access WHERE question_id=$1', [v.id]);
      return;
    }
    allowed(questionsEnabled());
    if (v.operation === 'ask') {
      allowed(v.recipient !== c.user.id);
      await member(db, c, v.recipient, true);
      if (v.file) {
        const f = (
          await db.query(
            `SELECT * FROM assistant_documents WHERE id=$1 AND user_id=$2 AND workspace_id=$3
    AND audience='private' AND revision=$4 AND content_hash=$5 AND status='ready' AND deleted_at IS NULL AND expires_at>now() FOR SHARE`,
            [v.file.id, c.user.id, c.workspace.id, v.file.revision, v.file.hash],
          )
        ).rows[0];
        allowed(f && !f.knowledge_ids.length && !f.source_ids.length && !f.routine_sources.length);
        allowed(!(await db.query('SELECT 1 FROM assistant_space_entries e JOIN assistant_project_spaces s ON e.space_id=s.id WHERE e.document_id=$1 AND s.closed_at IS NULL AND s.expires_at>now()',[v.file.id])).rowCount);
        await documentRecord(c, v.file.id, db);
      }
      const added = await db.query(
        `INSERT INTO assistant_questions(id,workspace_id,author_id,recipient_id,epoch,question,document_id,document_revision,document_hash)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(id) DO NOTHING`,
        [
          v.id,
          c.workspace.id,
          c.user.id,
          v.recipient,
          epoch(),
          v.question,
          v.file?.id,
          v.file?.revision,
          v.file?.hash,
        ],
      );
      if (added.rowCount) await db.query('INSERT INTO assistant_question_access VALUES($1)', [v.id]);
      const saved = await find(db, c, v.id);
      allowed(
        saved.author_id === c.user.id &&
          saved.recipient_id === v.recipient &&
          saved.question === v.question &&
          saved.document_id === (v.file?.id ?? null),
      );
    } else {
      const row = await find(db, c, v.questionId, true);
      await member(db, c, row.author_id === c.user.id ? row.recipient_id : row.author_id, true);
      const r = await db.query(
        `INSERT INTO assistant_question_answers(id,question_id,author_id,answer)
    VALUES($1,$2,$3,$4) ON CONFLICT(id) DO NOTHING`,
        [v.id, row.id, c.user.id, v.answer],
      );
      if (!r.rowCount)
        allowed(
          (
            await db.query(
              'SELECT 1 FROM assistant_question_answers WHERE id=$1 AND question_id=$2 AND author_id=$3 AND answer=$4',
              [v.id, row.id, c.user.id, v.answer],
            )
          ).rowCount,
        );
      await find(db, c, row.id);
    }
  });
}

// Separate participant route. The recipient never gains document-library access.
export async function questionFile(c: DashboardContext, id: string) {
  const db = getDatabasePool(),
    row = await find(db, c, id);
  allowed(row.document_id);
  const owner = await member(db, c, row.author_id);
  const file = await documentDownload(owner, row.document_id);
  allowed(
    file.document.revision === row.document_revision &&
      file.document.hash === row.document_hash &&
      fileDigest(file.bytes) === row.document_hash,
  );
  await find(db, c, id);
  return file;
}
