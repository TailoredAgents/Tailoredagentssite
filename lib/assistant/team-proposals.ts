import 'server-only';
import { getDatabasePool } from '@/lib/dashboard/db';
import { handoffSchema } from '@/lib/relationships/contract';
import { AssistantError } from './config';
import type { Principal } from './oauth';
import { asAssistant } from './access';
import { prepareAction } from './actions';
import { checkTeamSource, changed, teamEnabled, teammates, type Origin } from './team-handoffs';

const tool = 'request_relationship_handoff';
export async function prepareTeamHandoff(p: Principal, origin: Origin, input: unknown) {
  const v = handoffSchema.strict().parse(input);
  if (!teamEnabled()) throw changed();
  return asAssistant(p, ['operations:read', 'operations:write'], true, async (fresh) => {
    const db = await getDatabasePool().connect();
    try {
      await db.query('BEGIN');
      const key = 'vision_team_' + v.requestId;
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [key]);
      const prior = (await db.query(`SELECT * FROM assistant_handoff_origins WHERE request_id=$1`, [v.requestId]))
        .rows[0];
      if (prior) {
        if (
          prior.thread_id !== origin.threadId ||
          prior.turn_id !== (origin.turnId ?? null) ||
          prior.brief_id !== (origin.briefId ?? null) ||
          prior.worker_job_id !== (origin.workerJobId ?? null) ||
          prior.worker_revision !== (origin.workerRevision ?? null)
        )
          throw changed();
      }
      const version = prior?.source_hash ?? (await checkTeamSource(db, fresh, origin, v));
      const receipt = await prepareAction(fresh, tool, v, key, db);
      if (prior && prior.action_id !== receipt.id) throw changed();
      if (!prior)
        await db.query(
          `INSERT INTO assistant_handoff_origins
    (action_id,request_id,thread_id,turn_id,brief_id,worker_job_id,worker_revision,source_hash)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
          [
            receipt.id,
            v.requestId,
            origin.threadId,
            origin.turnId,
            origin.briefId,
            origin.workerJobId,
            origin.workerRevision,
            version,
          ],
        );
      await db.query('COMMIT');
      return receipt;
    } catch (e) {
      await db.query('ROLLBACK');
      throw e;
    } finally {
      db.release();
    }
  });
}

export async function prepareFromBrief(p: Principal, threadId: string, briefId: string, fields: unknown) {
  const row = (
    await getDatabasePool().query(
      `SELECT b.lead_id FROM assistant_lead_briefs b JOIN assistant_chat_threads t ON t.id=b.thread_id
   WHERE t.workspace_id=$1 AND t.user_id=$2 AND t.id=$3 AND b.id=$4 AND b.status='completed'`,
      [p.context.workspace.id, p.context.user.id, threadId, briefId],
    )
  ).rows[0];
  if (!row) throw changed();
  return prepareTeamHandoff(
    p,
    { threadId, briefId },
    { ...handoffSchema.omit({ kind: true, id: true }).strict().parse(fields), kind: 'lead', id: row.lead_id },
  );
}

// Model output is never a channel for copying private text. Only this small set
// of team-safe instructions can be proposed automatically. The employee can
// instead compose a specific shared summary from the brief card.
export async function prepareFromTurn(p: Principal, turnId: string, input: unknown) {
  const row = (
    await getDatabasePool().query(
      'SELECT thread_id,user_message FROM assistant_responses_turns WHERE id=$1 AND grant_id=$2',
      [turnId, p.grantId],
    )
  ).rows[0];
  if (!row) throw changed();
  const v = handoffSchema.parse(input);
  const members = await teammates(p);
  const recipient = members.find((m) => m.id === v.recipientUserId);
  if (!recipient) throw changed();
  const names = members.filter(
    (m) => m.name.trim().toLowerCase().split(/\s+/)[0] === recipient.name.trim().toLowerCase().split(/\s+/)[0],
  );
  const emails: string[] =
    String(row.user_message)
      .toLowerCase()
      .match(/[\w.+-]+@[\w.-]+\.\w+/g) ?? [];
  if (names.length > 1 && !emails.includes(recipient.email.toLowerCase()))
    throw new AssistantError(
      'ambiguous_recipient',
      'Which teammate do you mean? Choose an exact recipient using their work email.',
      409,
    );
  // Only the instruction can select a template. A topic in an earlier
  // aside should never change the team-visible wording.
  const instruction =
    String(row.user_message)
      .split(/[.!?;\n]+/)
      .filter(
        (part) =>
          /\b(?:ask|assign|have|hand off|handoff|please|delegate|tell|check|review)\b/i.test(part) &&
          !/\b(?:private|aside|notes?|personal)\b/i.test(part),
      )
      .at(-1) ?? '';
  const nextAction = /\b(pric(?:e|es|ing)|quote)\b/i.test(instruction)
    ? 'Review the pricing and report what still needs confirmation.'
    : /\b(availability|schedule|calendar)\b/i.test(instruction)
      ? 'Check availability and suggest a time. Do not book it.'
      : /\b(discovery|questions)\b/i.test(instruction)
        ? 'Prepare discovery questions for the team.'
        : 'Review this relationship and report your recommended next step.';
  return prepareTeamHandoff(
    p,
    { threadId: row.thread_id, turnId },
    { ...v, requestId: turnId, nextAction, context: '' },
  );
}
