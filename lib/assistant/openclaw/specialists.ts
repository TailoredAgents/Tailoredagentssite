import 'server-only';
import { randomUUID, createHash } from 'node:crypto';
import { getDatabasePool } from '@/lib/dashboard/db';
import { assertTurnActive } from '../chat-store';
import { requestChatResponse } from '../chat-provider';
import { chatLease } from '../chat-lease';
import { AssistantError } from '../config';
import type { Principal } from '../oauth';
import { gatewayFor } from './private-gateway';
import { briefSchema, runSpecialist } from './specialist-core';

export async function consultSpecialist(
  p: Principal,
  turn: string,
  step: number,
  callId: string,
  args: unknown,
) {
  const brief = briefSchema.parse(args);
  const lease = chatLease.getStore();
  const stopped = () =>
    new AssistantError('stopped', 'The specialist stopped. Check the saved activity before continuing.', 409);
  if (!lease || lease.turnId !== turn) throw stopped();
  await assertTurnActive(p, turn);
  const digest = createHash('sha256').update(JSON.stringify(brief)).digest('hex');
  const db = getDatabasePool();
  // A retry may only reuse this exact child. Jobs cannot choose a grant or ledger slot.
  const child = (
    await db.query<{ id: string; created: boolean }>(
      `
   WITH valid AS (
     SELECT id FROM assistant_responses_turns WHERE id=$1 AND grant_id=$2 AND lease_token=$3 AND status='running'
       AND lease_until>now() AND routine_id IS NULL AND (engine_state->>'step')::int=$4
       AND EXISTS(SELECT 1 FROM jsonb_array_elements(engine_state->'response'->'output') AS item
         WHERE item->>'type'='function_call' AND item->>'name'='consult_specialist' AND item->>'call_id'=$5)
     FOR UPDATE
   ), inserted AS (
     INSERT INTO assistant_vision_children(id,turn_id,parent_step,call_id,specialty,input_digest)
     SELECT $6,id,$4,$5,$7,$8 FROM valid ON CONFLICT(turn_id) DO NOTHING RETURNING id
   )
   SELECT id,true AS created FROM inserted UNION ALL
   SELECT c.id,false FROM assistant_vision_children c JOIN valid v ON v.id=c.turn_id
     WHERE c.parent_step=$4 AND c.call_id=$5 AND c.specialty=$7 AND c.input_digest=$8
 `,
      [turn, p.grantId, lease.token, step, callId, randomUUID(), brief.role, digest],
    )
  ).rows[0];
  if (!child) {
    await assertTurnActive(p, turn);
    return {
      available: false,
      note: 'No additional specialist is available for this assignment. No new review was performed.',
    };
  }
  const label = 'Vision ' + brief.role;
  if (child.created)
    await db.query(
      `UPDATE assistant_responses_turns SET activity=activity || $3::jsonb WHERE id=$1 AND lease_token=$2 AND status='running'`,
      [turn, lease.token, JSON.stringify([{ label, status: 'Requested' }])],
    );
  const slot = step * 2 + 1;
  const answer = await runSpecialist(
    child.id,
    brief,
    (payload) => requestChatResponse(p, turn, slot, payload),
    gatewayFor(p),
  );
  await assertTurnActive(p, turn);
  const saved = await db.query(
    `
  WITH finished AS (
   UPDATE assistant_vision_children c SET completed_at=COALESCE(c.completed_at,now()),request_id=r.id
   FROM assistant_chat_requests r WHERE c.id=$1 AND r.turn_id=c.turn_id AND r.step=$2 AND r.status='completed'
    AND r.workspace_id=$3 RETURNING c.turn_id
  )
  UPDATE assistant_responses_turns t SET activity=CASE WHEN activity @> $5::jsonb THEN activity ELSE activity || $5::jsonb END
  FROM finished WHERE t.id=finished.turn_id AND t.lease_token=$4 AND t.lease_until>now() AND t.status='running'
 `,
    [
      child.id,
      slot,
      p.context.workspace.id,
      lease.token,
      JSON.stringify([{ label, status: 'Returned findings' }]),
    ],
  );
  if (!saved.rowCount) throw stopped();
  return {
    specialist: brief.role,
    findings: answer,
    note: 'Advisory only. Verify claims against original sources. Disclose unresolved disagreements. No action or approval occurred.',
  };
}
