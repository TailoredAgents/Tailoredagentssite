import { requesterDeclined } from './refusal';
import type { PoolClient } from 'pg';
import { urgentMinutes, actionablePurposes } from './freshness';

export async function metrics(db: PoolClient, ws: string, minimum: number) {
  // Event timestamps belong to the evidence selected by review. Keep the sent
  // snapshot if a later comment on that opportunity has replaced it.
  const delays = (
    await db.query(
      `WITH recent AS (
  SELECT a.*,g.tier FROM intelligence_alerts a JOIN intelligence_opportunities o ON o.id=a.opportunity_id AND o.workspace_id=a.workspace_id
  JOIN intelligence_sources g ON g.id=o.source_id AND g.workspace_id=o.workspace_id
  WHERE a.workspace_id=$1 AND a.created_at>=now()-interval '7 days'
 ), signals AS (
  SELECT o.event_at,o.event_discovered_at,o.reviewed_at FROM intelligence_opportunities o
  WHERE o.workspace_id=$1 AND o.event_discovered_at>=now()-interval '7 days'
  AND NOT EXISTS(SELECT 1 FROM recent a WHERE a.opportunity_id=o.id AND a.event_at=o.event_at)
  UNION ALL SELECT event_at,event_discovered_at,reviewed_at FROM recent
 ), samples AS (
   SELECT 1 stage,event_discovered_at-event_at lag FROM signals
   UNION ALL SELECT 2,reviewed_at-event_discovered_at FROM signals
   UNION ALL SELECT 3,accepted_at-reviewed_at FROM recent
   UNION ALL SELECT 4,accepted_at-event_at FROM recent
   UNION ALL SELECT 5,delivered_at-event_at FROM recent
   UNION ALL SELECT 6,accepted_at-event_at FROM recent WHERE tier='fast'
   UNION ALL SELECT 7,delivered_at-event_at FROM recent WHERE tier='fast'
   UNION ALL SELECT 8,a.finished_at-h.event_at
     FROM intelligence_grok_attempts a JOIN intelligence_grok_handoffs h
       ON h.workspace_id=a.workspace_id AND h.id=a.handoff_id AND h.evidence_version=a.evidence_version
     WHERE a.workspace_id=$1 AND a.status='accepted' AND a.finished_at>=now()-interval '7 days'
   UNION ALL SELECT 9,d.delivered_at-h.event_at
     FROM intelligence_grok_receipts d JOIN intelligence_grok_handoffs h
       ON h.workspace_id=d.workspace_id AND h.id=d.handoff_id AND h.evidence_version=d.evidence_version
     WHERE d.workspace_id=$1 AND d.delivered_at BETWEEN greatest(now()-interval '7 days',h.prepared_at) AND now()
   UNION ALL SELECT 10,o.created_at-o.posted_at FROM intelligence_opportunities o
     WHERE o.workspace_id=$1 AND o.time_verified AND o.created_at BETWEEN now()-interval '7 days' AND now()
   UNION ALL SELECT 11,c.first_seen_at-c.published_at FROM intelligence_seen_comments c
     JOIN intelligence_opportunities o ON o.id=c.opportunity_id
     WHERE o.workspace_id=$1 AND c.first_seen_at BETWEEN now()-interval '7 days' AND now()
 ) SELECT stage,count(*) n,percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM lag)/60) median,
 max(extract(epoch FROM lag)/60) worst,count(*) FILTER(WHERE lag<=interval '10 minutes') within_ten,count(*) FILTER(WHERE lag<=interval '15 minutes') within_target
 FROM samples WHERE lag>=interval '0 seconds' GROUP BY stage`,
      [ws],
    )
  ).rows;
  const r = (
    await db.query(
      `WITH events AS (
   SELECT kind,opportunity_id FROM intelligence_sales_events WHERE workspace_id=$1 AND created_at>=now()-interval '7 days'
 ) SELECT count(DISTINCT opportunity_id) FILTER(WHERE kind='replied') conversations,
 count(DISTINCT opportunity_id) FILTER(WHERE kind='booked') booked,
 count(DISTINCT opportunity_id) FILTER(WHERE kind='met') meetings,
 count(DISTINCT opportunity_id) FILTER(WHERE kind='converted') linked,
 (SELECT count(DISTINCT l.id) FROM leads l JOIN intelligence_opportunities o ON o.lead_id=l.id AND o.workspace_id=l.workspace_id
 JOIN intelligence_sales_events link ON link.opportunity_id=o.id AND link.workspace_id=o.workspace_id AND link.kind='converted'
 WHERE l.workspace_id=$1 AND l.status='won' AND l.anonymized_at IS NULL AND l.converted_at>=now()-interval '7 days' AND link.created_at<=l.converted_at) won,
 (SELECT sum(actual_micros) FROM intelligence_spend WHERE workspace_id=$1 AND created_at>=now()-interval '7 days') paid,
 (SELECT sum(reserved_micros) FROM intelligence_spend WHERE workspace_id=$1 AND actual_micros IS NULL AND created_at>=now()-interval '7 days') pending,
 (SELECT count(*) FROM intelligence_runs r WHERE workspace_id=$1 AND EXISTS(SELECT 1 FROM intelligence_run_sources a WHERE a.run_id=r.id AND a.since_at IS NOT NULL)) adaptive_runs,
 (SELECT count(*) FROM intelligence_opportunities WHERE workspace_id=$1 AND reviewed_at>=now()-interval '7 days' AND event_at IS NULL) untimed,
 (SELECT count(*) FROM intelligence_opportunities o JOIN intelligence_sources g ON g.id=o.source_id AND g.workspace_id=o.workspace_id
 WHERE o.workspace_id=$1 AND g.enabled AND g.approved_until>now() AND o.qualification_status='completed' AND o.score>=$2
 AND NOT ${requesterDeclined} AND o.status IN ('new','reviewing') AND o.event_at BETWEEN now()-$3*interval '1 minute' AND now()
 AND o.qualification->'assessment'->>'postPurpose'=ANY($4::text[]) AND o.qualification->>'category'<>'irrelevant' AND length(trim(o.draft))>0
 AND NOT EXISTS(SELECT 1 FROM intelligence_sales_events e WHERE e.opportunity_id=o.id AND e.workspace_id=$1)
 AND NOT EXISTS(SELECT 1 FROM intelligence_alerts a WHERE a.opportunity_id=o.id)) waiting
 FROM events`,
      [ws, minimum, urgentMinutes, actionablePurposes],
    )
  ).rows[0];
  return {
    stages: [
      'Publication to discovery',
      'Discovery to review',
      'Review to SMS acceptance',
      'Publication to SMS acceptance',
      'Publication to confirmed delivery',
      'Fast groups · publication to SMS acceptance',
      'Fast groups · publication to SMS delivery',
      'Publication to Grok acceptance',
      'Publication to confirmed Grok delivery',
      'Original posts · publication to first import',
      'Returned comments · publication to first import',
    ].map((label, i) => {
      const d = delays.find((row) => row.stage === i + 1);
      return {
        label,
        count: Number(d?.n ?? 0),
        median: d ? Number(d.median) : null,
        worst: d ? Number(d.worst) : null,
        withinTen: Number(d?.within_ten ?? 0),
        within: Number(d?.within_target ?? 0),
      };
    }),
    conversations: Number(r.conversations),
    booked: Number(r.booked),
    meetings: Number(r.meetings),
    linked: Number(r.linked),
    won: Number(r.won),
    paid: Number(r.paid) / 1e6,
    pending: Number(r.pending) / 1e6,
    adaptiveRuns: Number(r.adaptive_runs),
    waiting: Number(r.waiting),
    untimed: Number(r.untimed),
  };
}
