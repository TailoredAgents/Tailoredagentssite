import {holidayActive} from './holiday';

// Use only explicit provider metadata. Never inspect a user's post for access errors.
export function accessIssue(...values: unknown[]) {
  return values.some(value => typeof value === 'string' &&
    /login wall|log[ -]?in required|requires? (?:a )?login|sign[ -]?in required|forbidden|not authorized|access denied|private group|checkpoint required|captcha|access restricted|unauthori[sz]ed|rate[ -]?limit|temporarily blocked|permission denied/i.test(value));
}

// A new paid check is a fresh window, never a repeat of an uncertain charge.
// Prior receipts and old approvals have no recovery token. The first dispatch
// consumes it even if that dispatch subsequently fails.
export function recoverable(source: string, scheduled=false, switching=false) {
  // A separate provider approval may preserve an existing regular appointment
  // only for a fully attributed older-only sample. Never transfer a manual
  // one-off check, rejected row, or an expired/consumed recovery.
  const olderOnly=`prior.coverage='empty' AND prior.empty_review='filtered'
    AND prior.filtered_latest IS NOT NULL AND prior.cadence_minutes=25
    AND prior.returned=0 AND prior.rejected=0 AND prior.skipped=0
    AND ${source}.watch_opened_at<=prev.created_at
    AND ${source}.next_due_at>=prior.recovery_after AND ${source}.next_due_at<${source}.approved_until`;
  return `EXISTS (
    SELECT 1 FROM intelligence_run_sources prior
    JOIN intelligence_runs prev ON prev.id=prior.run_id
    JOIN intelligence_spend charge ON charge.id=prev.spend_id
    WHERE prior.source_id=${source}.id AND prior.run_id=${source}.coverage_hold
      AND prev.workspace_id=${source}.workspace_id AND prev.created_at=${source}.last_dispatch_at
      AND (${source}.watch_opened_at<=prev.created_at OR
        (prior.coverage='empty' AND prior.empty_review='filtered'
          AND prior.recovery_after=${source}.watch_opened_at
          AND (prior.recovery_of IS NULL OR (prior.empty_step=2 AND EXISTS (
            SELECT 1 FROM audit_logs a WHERE a.workspace_id=prev.workspace_id
              AND a.action='intelligence.fresh_window' AND a.target_id=prior.source_id::text
              AND a.metadata->'previous'->>'provider'=prev.provider_id)))))
      AND (${switching?'':source+'.thedoor_approved_at IS NULL OR '}(${olderOnly}))
      AND prior.recovery_after<${source}.approved_until
      ${scheduled ? '' : 'AND prior.recovery_after<=now()'}
      AND prev.status='completed' AND prev.provider_status='SUCCEEDED'
      AND charge.observation_id IS NULL AND charge.actual_micros>0
      AND charge.actual_micros<=prev.hold_micros AND charge.reserved_micros=charge.actual_micros
      AND NOT prior.access_issue AND prior.control_matched IS NULL AND prior.quiet_verified_at IS NULL
      AND prev.source_snapshot @> jsonb_build_array(jsonb_build_object('id',${source}.id,'url',${source}.url))
      AND (prior.coverage='invalid' OR (prior.coverage='empty' AND prior.empty_review='filtered'
        AND (prior.empty_step=1 OR (prior.empty_step=2 AND EXISTS (
          SELECT 1 FROM intelligence_run_sources parent
          WHERE parent.run_id=prior.recovery_of AND parent.source_id=prior.source_id
            AND parent.empty_review='filtered' AND NOT parent.access_issue
            AND (parent.empty_step=1 OR (parent.empty_step=2 AND (prior.cadence_minutes=25 OR ${holidayActive('prev')})))
        ))) AND NOT EXISTS (
          SELECT 1 FROM intelligence_opportunities known WHERE known.source_id=prior.source_id
          AND known.workspace_id=prev.workspace_id AND known.time_verified
          AND known.posted_at BETWEEN prior.since_at AND prev.created_at)))
      AND NOT EXISTS (SELECT 1 FROM intelligence_observations obs WHERE obs.workspace_id=prev.workspace_id AND obs.closed_at IS NULL)
  )`;
}
