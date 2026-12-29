import 'server-only';
import type { PoolClient } from 'pg';
import { actionablePurposes, urgentMinutes } from './freshness';

// These checks intentionally do not consult SMS, Twilio, a phone number or
// the SMS quota. Re-evaluate them on read so expiry, a new review or a human
// action immediately retires stale work even before the next worker tick.
const eligible = `SELECT o.workspace_id, o.id AS opportunity_id, o.evidence_version, o.event_at,
  coalesce('comment:' || nullif(o.qualification->'assessment'->>'sourceCommentId',''),'post') AS signal_key
 FROM intelligence_opportunities o
 JOIN intelligence_settings s ON s.workspace_id=o.workspace_id AND s.enabled
 JOIN workspaces w ON w.id=o.workspace_id AND w.status='active'
 JOIN intelligence_sources g ON g.workspace_id=o.workspace_id AND g.id=o.source_id
 WHERE ($1::uuid IS NULL OR o.workspace_id=$1) AND g.enabled AND g.approval_ref IS NOT NULL AND g.approved_until>now()
 AND o.qualification_status='completed' AND o.status IN ('new','reviewing') AND o.canonical_post_id IS NOT NULL
 AND o.reviewed_at IS NOT NULL AND o.event_at BETWEEN now()-$2*interval '1 minute' AND now()
 AND o.score>=s.minimum_score AND o.qualification->>'category'<>'irrelevant'
 AND o.qualification->'assessment'->>'postPurpose'=ANY($3::text[])
 AND length(trim(o.draft))>0 AND length(trim(o.qualification->>'suggestedComment'))>0
 AND (o.qualification->'assessment'->>'sourceCommentId' IS NULL OR EXISTS (
   SELECT 1 FROM jsonb_array_elements(o.comments) c WHERE c->>'id'=o.qualification->'assessment'->>'sourceCommentId'
   AND c->>'timeVerified'='true' AND length(c->>'url')>0))
 AND NOT EXISTS (SELECT 1 FROM intelligence_sales_events e WHERE e.workspace_id=o.workspace_id AND e.opportunity_id=o.id)`;

type Reader = Pick<PoolClient, 'query'>;

/** Local staging only. A repeated eligible observation has one stable key.
 * An edit to unacknowledged evidence must not inherit an old acknowledgment. */
export async function prepareGrokHandoffs(db: Reader) {
  const staged = await db.query(
    `INSERT INTO intelligence_grok_handoffs AS h
    (workspace_id,opportunity_id,evidence_version,event_at,signal_key)
    ${eligible}
    ORDER BY o.workspace_id,o.id
    ON CONFLICT (workspace_id,opportunity_id,signal_key) DO UPDATE
    SET evidence_version=excluded.evidence_version,event_at=excluded.event_at,prepared_at=now()
    WHERE h.evidence_version<excluded.evidence_version AND NOT EXISTS
    (SELECT 1 FROM intelligence_grok_receipts d WHERE d.workspace_id=h.workspace_id AND d.handoff_id=h.id)`,
    [null, urgentMinutes, actionablePurposes],
  );
  return staged.rowCount ?? 0;
}

// Future consumers must check this same eligibility again when claiming a
// handoff. A count is neither a delivery nor permission to send externally.
export async function grokStatus(db: Reader, ws: string) {
  const result = await db.query(
    `WITH eligible AS (${eligible})
    SELECT count(*) ready,
      (SELECT count(*) FROM intelligence_grok_receipts WHERE workspace_id=$1 AND delivered_at BETWEEN now()-interval '7 days' AND now()) delivered
    FROM eligible e JOIN intelligence_grok_handoffs h
    USING(workspace_id,opportunity_id,signal_key,evidence_version,event_at)
    WHERE NOT EXISTS (SELECT 1 FROM intelligence_grok_receipts d WHERE d.workspace_id=h.workspace_id AND d.handoff_id=h.id)`,
    [ws, urgentMinutes, actionablePurposes],
  );
  return { ready: Number(result.rows[0].ready), delivered: Number(result.rows[0].delivered) };
}
