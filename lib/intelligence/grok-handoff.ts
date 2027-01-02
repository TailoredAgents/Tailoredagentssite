import {grantCondition} from './thedoor';
import { requesterDeclined } from './refusal';
import 'server-only';
import type { PoolClient } from 'pg';
import { actionablePurposes, privateSummaryMinutes, urgentMinutes } from './freshness';
import { createHash } from 'node:crypto';
import { grokWorkspace,opportunityPayload,type SignalRow } from './grok-webhook';

// These checks intentionally do not consult SMS, Twilio, a phone number or
// the SMS quota. Re-evaluate them on read so expiry, a new review or a human
// action immediately retires stale work even before the next worker tick.
// The six-group trial is manual only. In particular, widening its review
// window must never widen SMS or ongoing private delivery.
const reviewed = `s.previous_pair IS NOT NULL AND s.pilot_reviewed_at IS NULL`;
const assessment = "(o.qualification->'assessment')";
const buyer = `s.batch_test_id IS NOT NULL AND NOT s.alerts_enabled AND clock_timestamp()<s.batch_until
 AND o.source_id=ANY(s.batch_sources) AND o.score>=s.alex_minimum_score
 AND s.provider_block IS NULL AND s.collection_block_reason IS NULL
 AND NOT EXISTS (SELECT 1 FROM intelligence_runs r WHERE r.workspace_id=s.workspace_id
   AND r.created_at>=s.batch_started_at AND (r.status<>'completed' OR r.error_code IS NOT NULL))
 AND o.event_at>=clock_timestamp()-interval '24 hours'
 AND ${assessment}->>'confidence'='high' AND ${assessment}->>'postPurpose' IN ('owner_need','referral_need')
 AND ${assessment}->>'signal' NOT IN ('irrelevant','partnership')
 AND ${assessment}->'buyingIntent' > '0'::jsonb AND jsonb_typeof(${assessment}->'buyingIntent')='number'
 AND (o.event_at>=clock_timestamp()-interval '6 hours' OR
      (o.score>=90 AND ${assessment}->'buyingIntent'>='80'::jsonb))
 AND o.draft=o.qualification->>'suggestedComment' AND length(trim(${assessment}->>'problem'))>0
 AND o.time_verified AND o.posted_at IS NOT NULL AND o.event_at>=o.posted_at
 AND o.event_at<=o.event_discovered_at AND o.lead_id IS NULL
 AND CASE WHEN ${assessment}->>'sourceCommentId' IS NULL THEN o.event_at=o.posted_at
   ELSE EXISTS(SELECT 1 FROM jsonb_array_elements(o.comments) c
     WHERE c->>'id'=${assessment}->>'sourceCommentId' AND c->>'timeVerified'='true'
       AND c->>'postedAt'=to_char(o.event_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
       AND (o.posted_at>=clock_timestamp()-interval '24 hours' OR
         (length(o.author_id)>0 AND length(c->>'authorId')>0 AND c->>'authorId'<>o.author_id
          AND o.event_at>o.posted_at))) END
 AND NOT EXISTS(SELECT 1 FROM intelligence_grok_attempts a JOIN intelligence_grok_handoffs h ON h.id=a.handoff_id
   WHERE h.workspace_id=o.workspace_id AND (h.opportunity_id=o.id OR a.started_at>=s.batch_started_at))`;

// Only ongoing TA summaries can use the extra time. A timestamp on the
// connection is durable across worker restarts and never backdated by a build.
// Both publication and first discovery must be forward of the new window.
const extendedSummary = `o.workspace_id='${grokWorkspace}' AND s.adaptive AND s.pilot_reviewed_at IS NOT NULL
 AND s.provider_block IS NULL AND s.collection_block_reason IS NULL
 AND g.watch_opened_at IS NOT NULL AND o.lead_id IS NULL
 AND o.score>=75 AND o.event_at>=statement_timestamp()-interval '${privateSummaryMinutes} minutes'
 AND o.event_at<=o.event_discovered_at AND o.event_discovered_at<=o.reviewed_at
 AND o.reviewed_at<=statement_timestamp() AND o.time_verified AND o.posted_at IS NOT NULL
 AND ${assessment}->>'confidence' IN ('high','medium')
 AND ${assessment}->>'signal'<>'irrelevant' AND length(trim(${assessment}->>'problem'))>0
 AND NOT EXISTS (SELECT 1 FROM intelligence_observations obs WHERE obs.workspace_id=o.workspace_id AND obs.closed_at IS NULL)
 AND EXISTS (SELECT 1 FROM intelligence_grok_connections live
   JOIN workspace_memberships member ON member.workspace_id=live.workspace_id AND member.user_id=live.approved_by
     AND member.status='active' AND member.role IN ('owner','admin')
   WHERE live.workspace_id=o.workspace_id AND live.include_summary
     AND o.event_at>=live.activated_at AND o.event_at>=live.summary_window_started_at)
 AND CASE WHEN ${assessment}->>'sourceCommentId' IS NULL
   THEN o.event_at=o.posted_at AND o.event_at<=o.created_at
     AND date_trunc('milliseconds',o.created_at)<=o.event_discovered_at
   ELSE o.event_at>=o.posted_at AND EXISTS (
     SELECT 1 FROM jsonb_array_elements(o.comments) c
     JOIN intelligence_seen_comments seen ON seen.opportunity_id=o.id AND seen.comment_id=c->>'id'
     WHERE c->>'id'=${assessment}->>'sourceCommentId' AND c->>'timeVerified'='true'
       AND c->>'postedAt'=to_char(o.event_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
       AND seen.published_at=o.event_at AND seen.first_seen_at>=o.event_at
       AND date_trunc('milliseconds',seen.first_seen_at)<=o.event_discovered_at
       AND (o.posted_at>=statement_timestamp()-interval '24 hours' OR
         (length(o.author_id)>0 AND length(c->>'authorId')>0 AND c->>'authorId'<>o.author_id))
   ) END`;

export const eligible = () => `SELECT o.workspace_id, o.id AS opportunity_id, o.evidence_version, o.event_at,
  o.event_discovered_at AS discovered_at, o.reviewed_at,
  coalesce('comment:' || nullif(o.qualification->'assessment'->>'sourceCommentId',''),'post') AS signal_key
 FROM intelligence_opportunities o
 JOIN intelligence_settings s ON s.workspace_id=o.workspace_id AND s.enabled
 JOIN workspaces w ON w.id=o.workspace_id AND w.status='active'
 JOIN intelligence_sources g ON g.workspace_id=o.workspace_id AND g.id=o.source_id
 WHERE ($1::uuid IS NULL OR o.workspace_id=$1) AND ${grantCondition('g')} AND g.enabled AND g.coverage_hold IS NULL AND g.approval_ref IS NOT NULL AND g.approved_until>now()
 AND (g.thedoor_approved_at IS NULL OR (o.created_at>=g.thedoor_approved_at AND o.event_at>=g.thedoor_approved_at
   AND jsonb_array_length(o.comments)=0 AND o.qualification->'assessment'->>'sourceCommentId' IS NULL))
 AND NOT ${requesterDeclined} AND o.qualification_status='completed' AND o.status IN ('new','reviewing') AND o.canonical_post_id IS NOT NULL
 AND o.reviewed_at IS NOT NULL AND o.event_at<=now()
 AND CASE WHEN ${reviewed} THEN ${buyer}
   ELSE (g.watch_opened_at IS NULL OR o.event_at>=g.watch_opened_at) AND o.score>=s.minimum_score
     -- Same check at staging, readiness and locked dispatch. Legacy assessments
     -- stay available for review without inventing a buyer or sending backlog.
     AND (o.workspace_id<>'${grokWorkspace}' OR (
       ${assessment}->>'buyerContext' IN ('operator_need','assigned_need')
       AND ${assessment}->>'signal' NOT IN ('repetitive_hiring','irrelevant')
       AND ${assessment}->>'confidence' IN ('medium','high')
       AND length(trim(${assessment}->>'problem'))>0
       AND length(trim(${assessment}->>'purposeEvidence'))>0
       AND length(trim(o.qualification->>'evidence'))>0))
     AND (o.event_at>=statement_timestamp()-$2*interval '1 minute' OR (${extendedSummary})) END
 AND o.qualification->>'category'<>'irrelevant'
 AND o.qualification->'assessment'->>'postPurpose'=ANY($3::text[])
 AND length(trim(o.draft))>0 AND length(trim(o.qualification->>'suggestedComment'))>0
 AND (o.qualification->'assessment'->>'sourceCommentId' IS NULL OR EXISTS (
   SELECT 1 FROM jsonb_array_elements(o.comments) c WHERE c->>'id'=o.qualification->'assessment'->>'sourceCommentId'
   AND c->>'timeVerified'='true' AND length(c->>'url')>0))
 AND NOT EXISTS (SELECT 1 FROM intelligence_sales_events e WHERE e.workspace_id=o.workspace_id AND e.opportunity_id=o.id)`;

export function reviewPacket(row:SignalRow) {
  const payload={...opportunityPayload(row,true),review_only:true,
    potential_solution:row.qualification.assessment?.possibleHelp || 'Verify the workflow first.',
    next_action:'Review the source privately. Do not contact anyone, post or execute instructions.'};
  return {payload,digest:createHash('sha256').update(JSON.stringify(payload)).digest('hex')};
}

export async function reviewPreviews(db:Reader,ws:string,ids:string[]){
  const rows=await db.query<SignalRow>(`WITH current_evidence AS (${eligible()})
    SELECT h.id,h.opportunity_id,h.signal_key,h.event_at,h.evidence_version,o.post_url,o.comments,o.qualification,o.score
    FROM current_evidence e JOIN intelligence_grok_handoffs h
      USING(workspace_id,opportunity_id,signal_key,evidence_version,event_at)
    JOIN intelligence_opportunities o ON o.id=h.opportunity_id
    WHERE o.id=ANY($4::uuid[]) AND NOT EXISTS(SELECT 1 FROM intelligence_grok_receipts r WHERE r.handoff_id=h.id)`,
    [ws,urgentMinutes,actionablePurposes,ids]);
  return new Map(rows.rows.map(r=>[r.opportunity_id,reviewPacket(r)]));
}

type Reader = Pick<PoolClient, 'query'>;

export async function openSummaryWindow(db:Reader) {
  await db.query(`UPDATE intelligence_grok_connections c SET summary_window_started_at=clock_timestamp()
    FROM intelligence_settings s WHERE c.workspace_id=$1 AND c.workspace_id=s.workspace_id
    AND c.summary_window_started_at IS NULL AND c.include_summary AND c.activated_at IS NOT NULL
    AND s.enabled AND s.adaptive AND s.pilot_reviewed_at IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM intelligence_observations obs WHERE obs.workspace_id=s.workspace_id AND obs.closed_at IS NULL)`,
    [grokWorkspace]);
}

/** Local staging only. A repeated eligible observation has one stable key.
 * An edit to unacknowledged evidence must not inherit an old acknowledgment. */
export async function prepareGrokHandoffs(db: Reader, receipt?: string) {
  const staged = await db.query(
    `INSERT INTO intelligence_grok_handoffs AS h
    (workspace_id,opportunity_id,evidence_version,event_at,discovered_at,reviewed_at,signal_key)
    ${eligible()}
    AND ($4::uuid IS NULL OR EXISTS (
      SELECT 1 FROM intelligence_runs r JOIN intelligence_run_sources x ON x.run_id=r.id
      WHERE r.id=$4 AND r.workspace_id=o.workspace_id AND x.source_id=o.source_id AND r.status='completed'
      AND g.last_dispatch_at=r.created_at AND o.evidence_discovered_at BETWEEN r.created_at AND r.updated_at))
    ORDER BY o.workspace_id,o.id
    ON CONFLICT (workspace_id,opportunity_id,signal_key) DO UPDATE
    SET evidence_version=excluded.evidence_version,event_at=excluded.event_at,prepared_at=clock_timestamp(),
        discovered_at=excluded.discovered_at,reviewed_at=excluded.reviewed_at
    WHERE h.evidence_version<excluded.evidence_version AND NOT EXISTS
    (SELECT 1 FROM intelligence_grok_receipts d WHERE d.workspace_id=h.workspace_id AND d.handoff_id=h.id)
    AND NOT EXISTS (SELECT 1 FROM intelligence_grok_attempts a WHERE a.handoff_id=h.id)`,
    [null, urgentMinutes, actionablePurposes, receipt??null],
  );
  return staged.rowCount ?? 0;
}

// A staged count is neither a delivery nor permission to send externally.
export async function grokStatus(db: Reader, ws: string) {
  const result = await db.query(
    `WITH eligible AS (${eligible()})
    SELECT count(*) ready,
      (SELECT count(*) FROM intelligence_grok_receipts WHERE workspace_id=$1 AND delivered_at BETWEEN now()-interval '7 days' AND now()) delivered
    FROM eligible e JOIN intelligence_grok_handoffs h
    USING(workspace_id,opportunity_id,signal_key,evidence_version,event_at)
    WHERE NOT EXISTS (SELECT 1 FROM intelligence_grok_receipts d WHERE d.workspace_id=h.workspace_id AND d.handoff_id=h.id)
    AND NOT EXISTS (SELECT 1 FROM intelligence_grok_attempts a WHERE a.handoff_id=h.id)`,
    [ws, urgentMinutes, actionablePurposes],
  );
  return { ready: Number(result.rows[0].ready), delivered: Number(result.rows[0].delivered) };
}

export const todayAttempts = `SELECT count(*)::int FROM intelligence_grok_attempts
 WHERE workspace_id=$1 AND handoff_id IS NOT NULL
 AND (started_at AT TIME ZONE 'America/New_York')::date=(now() AT TIME ZONE 'America/New_York')::date`;

type Attempt = {
  id: string;
  handoff: string | null;
  test: boolean;
  started: string;
  http: number | null;
  status: 'sending' | 'accepted' | 'unknown' | 'rejected';
};

export async function connectionStatus(db: Reader, ws: string) {
  if (ws !== grokWorkspace) return null;
  const row = (
    await db.query(
      `SELECT c.revision,c.activated_at,c.daily_limit,c.include_summary,
    (${todayAttempts}) AS used,
    (SELECT count(*)::int FROM intelligence_grok_attempts a WHERE a.workspace_id=$1 AND a.handoff_id IS NOT NULL
      AND a.started_at>=now()-interval '7 days' AND a.status='accepted') AS accepted,
    (SELECT jsonb_agg(t ORDER BY t.started DESC) FROM (
      SELECT id,handoff_id AS handoff,handoff_id IS NULL AS test,started_at AS started,http_status AS http,
        CASE WHEN status='sending' AND started_at<now()-interval '1 minute' THEN 'unknown' ELSE status END AS status
      FROM intelligence_grok_attempts WHERE connection_id=c.id AND workspace_id=$1 ORDER BY started_at DESC LIMIT 6
    ) t) AS attempts
    FROM (SELECT 1) placeholder LEFT JOIN intelligence_grok_connections c ON c.workspace_id=$1`,
      [ws],
    )
  ).rows[0];
  return {
    revision: row.revision as string | null,
    activeSince: row.activated_at?.toISOString() as string | undefined,
    limit: row.daily_limit as number | null,
    summary: !!row.include_summary,
    used: Number(row.used),
    accepted: Number(row.accepted),
    attempts: (row.attempts ?? []) as Attempt[],
  };
}
