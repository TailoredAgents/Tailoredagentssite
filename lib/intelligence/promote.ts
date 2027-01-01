import type {PoolClient} from 'pg';
import {requesterDeclined} from './refusal';

// Aliases g, x and r are the watched source, its receipt and the run.
// A deeper read deduplicates posts imported during the preceding clipped
// read. Preserve that activity only after a clean check covers its window.
export const confirmedBurst = `x.coverage='covered' AND r.created_at>=now()-interval '45 minutes'
  AND (x.new_posts-x.before_open>=5 OR (x.duplicate_posts>=5 AND x.recovery_of IS NULL AND x.gap_from IS NULL
    AND (SELECT prior.coverage='limited' AND prior.new_posts-prior.before_open>=5
       AND prior.returned=p.depth AND p.depth<r.depth AND prior.since_at>=x.since_at
       AND NOT prior.access_issue AND prior.rejected=0 AND prior.skipped=0
       AND p.status='completed' AND p.provider_status='SUCCEEDED'
       AND cost.actual_micros>0 AND cost.actual_micros=cost.reserved_micros AND cost.actual_micros<=p.hold_micros
       AND cost.observation_id IS NULL
     FROM intelligence_run_sources prior JOIN intelligence_runs p ON p.id=prior.run_id
     JOIN intelligence_spend cost ON cost.id=p.spend_id
     WHERE prior.source_id=g.id AND p.workspace_id=g.workspace_id AND g.watch_opened_at IS NOT NULL AND p.created_at<r.created_at
       AND p.created_at>=greatest(g.watch_opened_at,now()-interval '45 minutes')
     ORDER BY p.created_at DESC LIMIT 1)))`;

// Bring forward only the next ordinary slot. No lease, grant, spend or
// checkpoint is created here. Call with the workspace settings lock held.
export async function promoteNextSlot(db:PoolClient, ws:string, signal:{run:string}|{post:string}) {
  const burst='run' in signal;
  await db.query(`UPDATE intelligence_sources g SET
    next_due_at=least(g.next_due_at,date_bin(interval '5 minutes',g.last_dispatch_at,timestamptz 'epoch')+interval '10 minutes')
    FROM intelligence_settings s
    WHERE g.workspace_id=$1 AND s.workspace_id=g.workspace_id AND s.enabled AND s.adaptive
      AND s.pilot_reviewed_at IS NOT NULL AND s.provider_block IS NULL
      AND g.enabled AND g.approved_until>now() AND g.approval_ref IS NOT NULL
      AND g.coverage_hold IS NULL AND g.checkpoint_at=g.last_dispatch_at
      AND g.cadence_minutes IS DISTINCT FROM 25
      AND g.last_dispatch_at>=g.watch_opened_at
      AND extract(hour FROM now() AT TIME ZONE 'America/New_York') BETWEEN 9 AND 21
      AND NOT EXISTS(SELECT 1 FROM intelligence_observations WHERE workspace_id=$1 AND closed_at IS NULL)
      AND EXISTS(${burst ? `SELECT 1 FROM intelligence_run_sources x JOIN intelligence_runs r ON r.id=x.run_id
        WHERE x.run_id=$2 AND x.source_id=g.id AND r.created_at=g.last_dispatch_at AND ${confirmedBurst}` :
        `SELECT 1 FROM intelligence_opportunities o WHERE o.id=$2 AND o.source_id=g.id
        AND o.workspace_id=$1 AND o.score>=s.minimum_score AND o.qualification_status='completed'
        AND o.status NOT IN ('dismissed','converted') AND NOT ${requesterDeclined}
        AND o.event_at BETWEEN greatest(g.watch_opened_at,now()-interval '60 minutes') AND now()
        AND o.qualification->'assessment'->>'postPurpose' IN ('owner_need','referral_need','partnership_request')`})`,
    [ws,burst?signal.run:signal.post]);
}
