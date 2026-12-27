import 'server-only';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { getDatabasePool } from '@/lib/dashboard/db';
import type { DashboardContext } from '@/lib/dashboard/data';
import { AssistantError } from './config';
import { choices, methodText, type StyleState } from './style-contract';
import { draftKnowledge, knowledgeDraftKey } from './knowledge';
import { workTransaction } from './work-evidence';

const style = z
  .object({ length: z.enum(choices.length), tone: z.enum(choices.tone), format: z.enum(choices.format) })
  .strict();
const epoch = () => process.env.ASSISTANT_PRIVATE_EPOCH?.trim() || 'initial';
const key = (c: DashboardContext) => [c.workspace.id, c.user.id];
export async function replyStyle(c: DashboardContext): Promise<StyleState> {
  const row = (
    await getDatabasePool().query(
      `SELECT s.revision,CASE WHEN a.revision IS NOT NULL AND s.epoch=$3 THEN s.choices END choices
 FROM assistant_reply_style s LEFT JOIN assistant_style_access a USING(revision)
 JOIN workspace_memberships m ON m.workspace_id=s.workspace_id AND m.user_id=s.user_id AND m.status='active'
 JOIN workspaces w ON w.id=s.workspace_id AND w.status='active' WHERE s.workspace_id=$1 AND s.user_id=$2`,
      [...key(c), epoch()],
    )
  ).rows[0];
  return { revision: row?.revision ?? null, style: row?.choices ? style.parse(row.choices) : null };
}
export async function editStyle(c: DashboardContext, raw: unknown) {
  const v = z.object({ revision: z.uuid().nullable(), style: style.nullable() }).strict().parse(raw);
  await workTransaction(async (db) => {
    const args = key(c);
    const active = await db.query(
      `SELECT 1 FROM workspace_memberships m JOIN workspaces w ON w.id=m.workspace_id
   WHERE m.workspace_id=$1 AND m.user_id=$2 AND m.status='active' AND w.status='active' FOR SHARE`,
      args,
    );
    if (!active.rowCount) throw new AssistantError('denied', 'Check your workspace access.', 403);
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      'vision-style:' + args.join('/'),
    ]);
    const old = (
      await db.query(
        'SELECT revision FROM assistant_reply_style WHERE workspace_id=$1 AND user_id=$2 FOR UPDATE',
        args,
      )
    ).rows[0];
    if ((old?.revision ?? null) !== v.revision)
      throw new AssistantError('changed', 'Your preferences changed. Refresh before editing.', 409);
    if (old) await db.query('DELETE FROM assistant_style_access WHERE revision=$1', [old.revision]);
    const id = randomUUID();
    await db.query(
      `INSERT INTO assistant_reply_style(workspace_id,user_id,revision,epoch,choices) VALUES($1,$2,$3,$4,$5)
   ON CONFLICT(workspace_id,user_id) DO UPDATE SET revision=$3,epoch=$4,choices=$5`,
      [...args, id, epoch(), v.style],
    );
    if (v.style) await db.query('INSERT INTO assistant_style_access VALUES($1)', [id]);
  });
  return replyStyle(c);
}
export async function styleMethod(c: DashboardContext, raw: unknown) {
  const v = z
    .object({ operation: z.literal('method'), style, id: z.uuid() })
    .strict()
    .parse(raw);
  const input = {
    title: 'How to structure a work update',
    topic: 'Team writing methods',
    content: methodText(v.style),
    provenance: 'Employee-selected format. No conversation or client material attached.',
    sources: [],
    replaces: null,
    effectiveOn: new Date().toISOString().slice(0, 10),
    reviewOn: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10),
  };
  return draftKnowledge(c, input, knowledgeDraftKey(v.id, input));
}
