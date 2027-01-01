import {doorScope} from './contract';
import {holidayActive} from './holiday';

// Use only explicit provider metadata. Never inspect a user's post for access errors.
export function accessIssue(...values: unknown[]) {
  return values.some(value => typeof value === 'string' &&
    /login wall|log[ -]?in required|requires? (?:a )?login|sign[ -]?in required|forbidden|not authorized|access denied|private group|checkpoint required|captcha|access restricted|unauthori[sz]ed|rate[ -]?limit|temporarily blocked|permission denied/i.test(value));
}

// A rejected creation never reached a group. Preserve the failed receipt as
// the next link in the gap, but require operator release AND a different,
// settled TheDoor run before allowing a future ordinary window.
export function rejectedAppointment(g:string) {
  return `SELECT failed.id FROM intelligence_runs failed
    JOIN intelligence_run_sources f ON f.run_id=failed.id
    JOIN intelligence_spend spent ON spent.id=failed.spend_id
    WHERE failed.workspace_id=${g}.workspace_id AND failed.created_at=${g}.last_dispatch_at
      AND failed.status='failed' AND failed.start_receipt='http_403' AND failed.error_code='apify_forbidden'
      AND failed.provider_id IS NULL AND failed.dataset_id IS NULL AND failed.provider_status IS NULL
      AND spent.kind='collection' AND spent.actual_micros=0 AND spent.reserved_micros=0 AND spent.observation_id IS NULL
      AND f.source_id=${g}.id AND f.recovery_of=${g}.coverage_hold AND f.cadence_minutes=25
      AND NOT f.access_issue AND f.returned=0 AND f.rejected=0 AND f.skipped=0
      AND ${g}.thedoor_approved_at<=failed.created_at AND ${g}.next_due_at>failed.created_at
      AND failed.source_snapshot @> jsonb_build_array(jsonb_build_object('id',${g}.id,'url',${g}.url,'scope','${doorScope}'))
      AND EXISTS (SELECT 1 FROM audit_logs a JOIN intelligence_runs ok ON ok.workspace_id=a.workspace_id
        JOIN intelligence_spend cost ON cost.id=ok.spend_id
        WHERE a.workspace_id=failed.workspace_id AND a.action='intelligence.provider_resumed'
          AND a.metadata->>'reason'='apify_forbidden' AND a.created_at>failed.updated_at AND ok.created_at>a.created_at
          AND ok.status='completed' AND ok.start_receipt='accepted' AND ok.provider_status='SUCCEEDED'
          AND ok.build_ref IS NOT NULL AND ok.provider_id IS NOT NULL AND ok.dataset_total=ok.item_offset
          AND ok.source_snapshot->0->>'scope'='${doorScope}' AND cost.actual_micros>0
          AND cost.actual_micros<=ok.hold_micros AND cost.actual_micros=cost.reserved_micros
          AND EXISTS (SELECT 1 FROM intelligence_run_sources x WHERE x.run_id=ok.id AND NOT x.access_issue
            AND (x.coverage='covered' OR (x.coverage='empty' AND EXISTS (
              SELECT 1 FROM intelligence_sources other WHERE other.id=x.source_id AND other.workspace_id=ok.workspace_id
                AND other.last_dispatch_at=ok.created_at AND other.coverage_hold IS NULL)))))
    `;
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
      AND prev.workspace_id=${source}.workspace_id AND (prev.created_at=${source}.last_dispatch_at
        OR EXISTS (${rejectedAppointment(source)}))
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
