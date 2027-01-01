import 'server-only';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { DashboardContext } from '@/lib/dashboard/data';
import { insertAuditLog } from '@/lib/dashboard/db';
import { AssistantError } from '@/lib/assistant/config';
import { requireNoObservation } from './observation';
import { access, boundedPair, lockSettings, transaction } from './service';
import { actionablePurposes, urgentMinutes } from './freshness';
import { eligible, todayAttempts, reviewPacket } from './grok-handoff';
import {
  grokWorkspace,
  openRoutine,
  opportunityPayload,
  postRoutine,
  sealRoutine,
  testPayload,
  type SignalRow,
} from './grok-webhook';

const revision = z.uuid();
const action = z.discriminatedUnion('kind', [
  z
    .object({ kind: z.literal('save'), revision: revision.nullable(), url: z.string(), key: z.string() })
    .strict(),
  z.object({ kind: z.literal('test'), revision, approveUsage: z.literal(true) }).strict(),
  z.object({
    kind:z.literal('reviewedPair'),revision,testId:z.uuid(),opportunityId:z.uuid(),
    opportunityRevision:z.number().int(),reviewedAt:z.iso.datetime(),approved:z.literal(true),
    digest:z.string().length(64).optional(),verifiedOpen:z.literal(true).optional(),
  }).strict(),
  z
    .object({
      kind: z.literal('activate'),
      revision,
      testId: z.uuid(),
      confirmed: z.literal(true),
      dailyLimit: z.number().int().min(1).max(1000),
      summary: z.boolean(),
    })
    .strict(),
  z.object({ kind: z.literal('pause'), revision }).strict(),
  z.object({ kind: z.literal('disconnect'), revision }).strict(),
]);

type Dispatch = {
  id: string;
  connection: string;
  test: boolean;
  credentials: ReturnType<typeof openRoutine>;
  payload: ReturnType<typeof opportunityPayload> | ReturnType<typeof testPayload>;
};

function conflict(message: string): never {
  throw new AssistantError('grok_conflict', message, 409);
}

async function pause(db: PoolClient, id: string) {
  await db.query(
    `UPDATE intelligence_grok_connections SET activated_at=NULL,approved_by=NULL,
    revision=gen_random_uuid() WHERE id=$1`,
    [id],
  );
}

// The caller commits the unique attempt before network I/O. A crash at
// either boundary leaves a visible, non-retryable attempt for investigation.
async function deliver(job: Dispatch) {
  const result = await postRoutine(job.credentials, job.payload);
  await transaction(async (db) => {
    if (!job.test && result.status !== 'accepted') await pause(db, job.connection);
    await db.query(
      `UPDATE intelligence_grok_attempts SET status=$2,http_status=$3,finished_at=clock_timestamp()
      WHERE id=$1 AND status='sending'`,
      [job.id, result.status, result.http],
    );
  });
  return { attemptId: job.id, status: result.status };
}

export async function manageGrok(c: DashboardContext, input: unknown) {
  const v = action.parse(input),
    ws = c.workspace.id;
  if (ws !== grokWorkspace)
    throw new AssistantError('access_denied', 'This workspace cannot configure Grok Bot.', 403);
  const job = await transaction(async (db): Promise<Dispatch | null> => {
    await access(db, c, 'admin');
    const settings=await lockSettings(db, ws);
    await requireNoObservation(db,ws);
    if (boundedPair(settings) && (v.kind === 'activate' || v.kind === 'test'))
      conflict('Grok delivery is off for the reviewed batch pilot.');
    const saved = (
      await db.query('SELECT * FROM intelligence_grok_connections WHERE workspace_id=$1 FOR UPDATE', [ws])
    ).rows[0];
    if ((saved?.revision ?? null) !== v.revision)
      conflict('The connection changed. Refresh before continuing.');
    const id: string = v.kind === 'save' ? randomUUID() : saved.id;
    const last = saved
      ? (
          await db.query(
            `SELECT id,status,handoff_id,started_at>now()-interval '1 minute' AS recent
        FROM intelligence_grok_attempts WHERE workspace_id=$1 AND connection_id=$2 ORDER BY started_at DESC LIMIT 1`,
            [ws, saved.id],
          )
        ).rows[0]
      : null;
    let dispatch: Dispatch | null = null;
    if (v.kind === 'pause') {
      await pause(db, id);
    } else if (v.kind === 'disconnect') {
      await db.query('DELETE FROM intelligence_grok_connections WHERE workspace_id=$1', [ws]);
    } else {
      if (saved?.activated_at) conflict('Pause live delivery first.');
      if (last?.status === 'sending' && last.recent)
        conflict('A request is in progress. Refresh to check the result.');
      if (v.kind === 'save') {
        const sealed = sealRoutine(ws, id, v);
        await db.query(
          `INSERT INTO intelligence_grok_connections(workspace_id,id,credentials) VALUES($1,$2,$3)
          ON CONFLICT(workspace_id) DO UPDATE SET id=excluded.id,credentials=excluded.credentials,revision=gen_random_uuid(),
          activated_at=NULL,approved_by=NULL,daily_limit=NULL,include_summary=false,summary_window_started_at=NULL`,
          [ws, id, sealed],
        );
      } else if (v.kind === 'reviewedPair') {
        // One exact human-reviewed draft, never a switch for the live sender.
        if (!boundedPair(settings) || !settings.enabled || settings.alerts_enabled ||
            settings.batch_test_id!==v.testId || last?.id!==v.testId ||
            last.handoff_id || last.status!=='accepted') conflict('The reviewed handoff is unavailable.');
        // Serialize claims with the opportunity before rechecking outcomes and opt-outs.
        await db.query('SELECT id FROM intelligence_opportunities WHERE workspace_id=$1 AND id=$2 FOR UPDATE',[ws,v.opportunityId]);
        const row=(await db.query<SignalRow>(`WITH current_evidence AS (${eligible()})
          SELECT h.id,h.opportunity_id,h.signal_key,h.event_at,h.evidence_version,
            o.post_url,o.comments,o.qualification,o.score
          FROM current_evidence e JOIN intelligence_grok_handoffs h
            USING(workspace_id,opportunity_id,signal_key,evidence_version,event_at)
          JOIN intelligence_opportunities o ON o.id=h.opportunity_id AND o.evidence_version=h.evidence_version
          JOIN intelligence_settings s ON s.workspace_id=h.workspace_id
          WHERE o.id=$4 AND o.revision=$5 AND date_trunc('milliseconds',o.reviewed_at)=$6::timestamptz
            AND o.source_id=ANY(s.batch_sources) AND clock_timestamp()<s.batch_until
            AND (s.previous_pair IS NOT NULL OR (h.event_at>=s.batch_started_at AND o.event_discovered_at>=s.batch_started_at
              AND o.score>=85)) AND o.qualification->'assessment'->>'confidence'='high'
            AND length(trim(o.qualification->'assessment'->>'problem'))>0
            AND o.draft=o.qualification->>'suggestedComment'
            AND NOT EXISTS (SELECT 1 FROM intelligence_grok_receipts WHERE handoff_id=h.id)
            AND NOT EXISTS (SELECT 1 FROM intelligence_grok_attempts a WHERE a.workspace_id=s.workspace_id
              AND a.handoff_id IS NOT NULL AND a.started_at>=s.batch_started_at)
          FOR UPDATE OF h`,[ws,15,actionablePurposes,v.opportunityId,v.opportunityRevision,v.reviewedAt])).rows[0];
        if(!row)conflict('This draft is no longer eligible. Refresh and check its source.');
        const credentials=openRoutine(ws,id,saved.credentials);
        const packet=reviewPacket(row);
        if(settings.previous_pair && (!v.verifiedOpen||v.digest!==packet.digest))
          conflict('Review the exact current payload and confirm the need is still open.');
        const payload=settings.previous_pair?packet.payload:opportunityPayload(row,true);
        const attempt=(await db.query(`INSERT INTO intelligence_grok_attempts(workspace_id,connection_id,handoff_id,evidence_version)
          VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id`,[ws,id,row.id,row.evidence_version])).rows[0];
        if(!attempt)conflict('This handoff already has an attempt. Check its receipt.');
        dispatch={id:attempt.id,connection:id,test:false,credentials,payload};
      } else if (v.kind === 'test') {
        const credentials = openRoutine(ws, id, saved.credentials);
        const attempt = randomUUID();
        await db.query(
          'INSERT INTO intelligence_grok_attempts(id,workspace_id,connection_id) VALUES($1,$2,$3)',
          [attempt, ws, id],
        );
        await db.query('UPDATE intelligence_grok_connections SET revision=gen_random_uuid() WHERE id=$1', [
          id,
        ]);
        dispatch = { id: attempt, connection: id, test: true, credentials, payload: testPayload(attempt) };
      } else {
        if (!last || last.handoff_id || last.status !== 'accepted' || last.id !== v.testId)
          conflict('Run a fresh connection test and verify the matching ID with Alex first.');
        openRoutine(ws, id, saved.credentials);
        await db.query(
          `UPDATE intelligence_grok_connections SET activated_at=clock_timestamp(),approved_by=$2,
          daily_limit=$3,include_summary=$4,summary_window_started_at=NULL,revision=gen_random_uuid() WHERE id=$1`,
          [id, c.user.id, v.dailyLimit, v.summary],
        );
      }
    }
    await insertAuditLog(db, {
      workspaceId: ws,
      actorUserId: c.user.id,
      action: 'intelligence.grok_' + v.kind,
      targetType: 'integration',
      targetId: id,
      metadata:
        v.kind === 'activate'
          ? { testId: v.testId, dailyLimit: v.dailyLimit, summary: v.summary }
          : { attemptId: dispatch?.id },
    });
    return dispatch;
  });
  return job ? deliver(job) : { ok: true };
}

export async function runGrokDelivery() {
  if (process.env.LEAD_INTELLIGENCE_ENABLED !== 'true') return false;
  const ws = grokWorkspace;
  const job = await transaction(async (db): Promise<Dispatch | null> => {
    const connection = (
      await db.query(
        `SELECT c.* FROM intelligence_grok_connections c
      JOIN workspace_memberships m ON m.workspace_id=c.workspace_id AND m.user_id=c.approved_by
        AND m.status='active' AND m.role IN ('owner','admin')
      WHERE c.workspace_id=$1 AND c.activated_at IS NOT NULL AND NOT EXISTS
        (SELECT 1 FROM intelligence_settings s WHERE s.workspace_id=c.workspace_id AND s.batch_started_at IS NOT NULL AND s.pilot_reviewed_at IS NULL)
        FOR UPDATE OF c SKIP LOCKED`,
        [ws],
      )
    ).rows[0];
    if (!connection) return null;
    const outstanding = (
      await db.query(
        `SELECT started_at<now()-interval '1 minute' AS stale
      FROM intelligence_grok_attempts WHERE connection_id=$1 AND status='sending' AND handoff_id IS NOT NULL LIMIT 1`,
        [connection.id],
      )
    ).rows[0];
    if (outstanding) {
      if (outstanding.stale) await pause(db, connection.id);
      return null;
    }
    if (Number((await db.query(todayAttempts, [ws])).rows[0].count) >= connection.daily_limit) return null;
    // Lock the exact reviewed evidence and its current grants. Never drain a
    // previous activation's backlog, even after an edit, reconnect or pause.
    const row = (
      await db.query<SignalRow>(
        `WITH current_evidence AS (${eligible()})
      SELECT h.id,h.opportunity_id,h.signal_key,h.event_at,h.evidence_version,
        o.post_url,o.comments,o.qualification,o.score
      FROM current_evidence e JOIN intelligence_grok_handoffs h
        USING(workspace_id,opportunity_id,signal_key,evidence_version,event_at)
      JOIN intelligence_opportunities o ON o.id=h.opportunity_id AND o.evidence_version=h.evidence_version
      JOIN intelligence_settings s ON s.workspace_id=h.workspace_id AND s.enabled
      JOIN intelligence_sources g ON g.id=o.source_id AND g.enabled AND g.approval_ref IS NOT NULL AND g.approved_until>now()
      WHERE h.event_at>=$4 AND o.event_discovered_at>=$4 AND o.status IN ('new','reviewing')
        AND NOT EXISTS (SELECT 1 FROM intelligence_grok_attempts a WHERE a.handoff_id=h.id)
        AND NOT EXISTS (SELECT 1 FROM intelligence_grok_receipts r WHERE r.handoff_id=h.id)
      -- Newest first always places the urgent 30 minutes ahead of older needs.
      ORDER BY h.event_at DESC,o.score DESC,h.id LIMIT 1
      FOR UPDATE OF h,o SKIP LOCKED FOR SHARE OF s,g SKIP LOCKED`,
        [ws, urgentMinutes, actionablePurposes, connection.activated_at],
      )
    ).rows[0];
    if (!row) return null;
    // Recheck after acquiring locks so a human claim made while the earlier
    // statement was starting cannot be missed under READ COMMITTED.
    const credentials = openRoutine(ws, connection.id, connection.credentials);
    const payload = opportunityPayload(row, connection.include_summary);
    // Include lock wait in the age check and record the same statement time.
    const attempt = (await db.query(
      `WITH e AS (${eligible()})
      INSERT INTO intelligence_grok_attempts(workspace_id,connection_id,handoff_id,evidence_version,started_at)
      SELECT h.workspace_id,c.id,h.id,h.evidence_version,statement_timestamp()
      FROM e JOIN intelligence_grok_handoffs h
      USING(workspace_id,opportunity_id,signal_key,evidence_version,event_at)
      JOIN intelligence_grok_connections c ON c.workspace_id=h.workspace_id
      WHERE h.id=$4 AND h.event_at>=c.activated_at AND e.discovered_at>=c.activated_at
      AND NOT EXISTS (SELECT 1 FROM intelligence_grok_receipts WHERE handoff_id=h.id)
      ON CONFLICT DO NOTHING RETURNING id`,
      [ws, urgentMinutes, actionablePurposes, row.id],
    )).rows[0];
    return attempt ? { id: attempt.id, connection: connection.id, credentials, payload, test: false } : null;
  });
  if (!job) return false;
  const result = await deliver(job);
  return result.status === 'accepted';
}
