import 'server-only';
import type {PoolClient} from 'pg';
import {getDatabasePool,insertAuditLog} from '@/lib/dashboard/db';
import {lockSettings, transaction} from './service';
import {readRunLog} from './provider';
import {filteredWindow} from './filtered-window';
import {resolvedBatchOpening,settledSibling} from './settled-sibling';
import {inspectAccessLog} from './access-log';
import {holidayActive,holidayDelay,holidayPeriod} from './holiday';
import {timingIncident,verifiedTiming} from './timing-incident';
import {openingIncident,resolvedOpening,singleOpeningFrom} from './resolved-opening';

// Inspect only the latest held receipt within this ongoing authorization.
// No speculative replay of failed, partial, observation or old pilot work.
export const filteredCandidates = (mode:'automatic'|'renewal'|'timing'|'fresh'|'opening'|'isolated'='automatic') => {
  const renewal=mode==='renewal',timing=mode==='timing';
  return `SELECT r.id, r.workspace_id, r.provider_id, r.build_ref AS build,
  r.dataset_total AS total,jsonb_array_length(r.source_snapshot) AS groups, r.created_at AS start, r.lookback_hours AS hours,
  x.since_at AS since, x.source_id, g.url, g.enabled,g.tier,x.cadence_minutes,g.checkpoint_at,
  r.source_snapshot, ARRAY(SELECT w.source_id FROM intelligence_run_sources w
    WHERE w.run_id=r.id AND w.access_issue) AS warned,
  ${holidayActive('r')} AS holiday,
  CASE WHEN x.recovery_of IS NULL THEN 1 ELSE prev.empty_step+1 END AS step,
  EXISTS(SELECT 1 FROM intelligence_opportunities o
    WHERE o.workspace_id=g.workspace_id AND o.source_id=g.id AND o.time_verified
      AND o.posted_at BETWEEN x.since_at AND r.created_at) AS missing
 FROM intelligence_sources g
 JOIN intelligence_settings s ON s.workspace_id=g.workspace_id
 JOIN workspaces w ON w.id=g.workspace_id AND w.status='active'
 JOIN intelligence_runs r ON r.id=g.coverage_hold AND r.workspace_id=g.workspace_id
 JOIN intelligence_run_sources x ON x.run_id=r.id AND x.source_id=g.id
 JOIN intelligence_spend sp ON sp.id=r.spend_id AND sp.workspace_id=r.workspace_id
 LEFT JOIN intelligence_run_sources prev ON prev.run_id=x.recovery_of AND prev.source_id=x.source_id
 WHERE (r.source_snapshot->0->>'scope') IS DISTINCT FROM 'thedoor_public_posts_with_metadata'
   AND s.enabled AND s.adaptive AND s.pilot_reviewed_at<=r.created_at AND s.provider_block IS NULL
   AND g.archived_at IS NULL AND g.last_dispatch_at=r.created_at
   AND ${mode==='fresh' ? `g.enabled AND g.approval_ref IS NOT NULL AND g.approved_until>now()
     AND prev.recovery_after=g.watch_opened_at AND g.watch_opened_at<=r.created_at
     AND prev.empty_review='filtered' AND prev.empty_step=1 AND prev.recovery_of IS NULL
     AND NOT prev.access_issue AND prev.coverage='empty' AND x.empty_step IS NULL
     AND r.created_at BETWEEN now()-interval '24 hours' AND now()-interval '3 hours'
     AND r.build_ref IS NOT NULL AND r.dataset_total>0
     AND NOT EXISTS (SELECT 1 FROM intelligence_run_sources part WHERE part.run_id=r.id
       AND (part.coverage IS NULL OR part.coverage NOT IN ('covered','empty','invalid')
         OR part.skipped<>0 OR part.rejected<>0 OR (part.coverage='invalid' AND NOT part.access_issue)))` :
     renewal ? `x.recovery_of IS NULL AND r.created_at<now() AND
     ((NOT g.enabled AND g.approval_ref IS NULL AND g.approved_until IS NULL
       AND x.empty_review IS NULL AND r.error_code='collection_coverage_uncertain')
       OR (g.enabled AND g.approval_ref IS NOT NULL AND g.approved_until>now()
         AND g.watch_opened_at<=r.created_at AND x.empty_review='unproven'))` :
     `g.enabled AND g.approval_ref IS NOT NULL AND g.approved_until>now()
     AND g.watch_opened_at<=r.created_at AND r.created_at BETWEEN now()-interval '4 hours' AND now()
     AND prev.recovery_after IS DISTINCT FROM g.watch_opened_at`}
   AND r.start_receipt='accepted' AND r.status='completed' AND r.provider_status='SUCCEEDED'
   AND r.requested_since IS NOT NULL
   -- Never transfer a warning between sources. In regular monitoring the
   -- complete log must also match the exact blocked set in recordEvidence.
   AND (r.error_code='collection_coverage_uncertain' OR
     (${mode==='isolated'} AND r.error_code='some_rows_rejected' AND x.cadence_minutes=25
       AND g.checkpoint_at IS NOT NULL AND r.dataset_total>0 AND NOT EXISTS (
         SELECT 1 FROM intelligence_run_sources sib WHERE sib.run_id=r.id AND
           (sib.access_issue OR sib.skipped<>0 OR sib.coverage IS NULL OR
            sib.coverage NOT IN ('covered','empty','invalid')))) OR
     (NOT ${renewal} AND r.error_code='some_rows_rejected' AND r.dataset_total>0
       AND EXISTS (SELECT 1 FROM intelligence_run_sources sib WHERE sib.run_id=r.id AND sib.access_issue)
       AND NOT EXISTS (SELECT 1 FROM intelligence_run_sources sib WHERE sib.run_id=r.id AND
         (sib.coverage IS NULL OR sib.skipped<>0 OR
          CASE WHEN sib.access_issue THEN sib.coverage<>'invalid' OR sib.returned<>sib.rejected
            OR (sib.returned>0 AND NOT (${mode==='automatic'} AND x.cadence_minutes IS NOT DISTINCT FROM 25))
          WHEN sib.rejected>0 THEN NOT (${mode==='automatic'} AND x.cadence_minutes IS NOT DISTINCT FROM 25
            AND sib.coverage='invalid' AND sib.rejected=sib.missing_text AND sib.rejected=cardinality(sib.photo_ids))
          ELSE sib.coverage NOT IN ('covered','empty') END))) OR
     (r.error_code='some_rows_rejected' AND EXISTS (
       SELECT 1 FROM intelligence_run_sources sib WHERE sib.run_id=r.id AND sib.source_id<>g.id AND sib.rejected>0
     ) AND NOT EXISTS (
       SELECT 1 FROM intelligence_run_sources sib WHERE sib.run_id=r.id AND sib.rejected>0
       AND (sib.access_issue OR sib.rejected<>cardinality(sib.photo_ids) OR sib.rejected<>sib.missing_text)
     )))
   AND r.source_snapshot @> jsonb_build_array(jsonb_build_object('id',g.id,'url',g.url))
   AND r.dataset_total=r.item_offset AND r.dataset_total<500
   AND r.billed_events->>'apify-actor-start'='1'
   AND coalesce(r.billed_events->>'apify-default-dataset-item','0')=r.dataset_total::text
   AND (SELECT sum(z.returned) FROM intelligence_run_sources z WHERE z.run_id=r.id)=r.dataset_total
   AND (SELECT count(*) FROM intelligence_run_sources z WHERE z.run_id=r.id)=jsonb_array_length(r.source_snapshot)
   AND sp.observation_id IS NULL AND sp.actual_micros>0 AND sp.actual_micros=sp.reserved_micros
   AND sp.actual_micros<r.hold_micros*0.98
   AND NOT EXISTS(SELECT 1 FROM intelligence_observations obs WHERE obs.workspace_id=r.workspace_id AND obs.closed_at IS NULL)
   AND x.coverage='empty' AND x.returned=0 AND x.skipped=0 AND x.rejected=0
   AND ${timing ? `x.access_issue AND x.empty_review='access' AND x.empty_step IS NULL
     AND x.filtered_latest IS NULL AND x.recovery_of IS NULL AND r.dataset_total=0
     AND jsonb_array_length(r.source_snapshot)=1 AND r.error_code='collection_coverage_uncertain'
     AND x.cadence_minutes=180 AND g.tier='standard' AND sp.actual_micros=8000
     AND g.checkpoint_at<r.created_at AND r.build_ref IS NOT NULL
     AND g.approved_until>greatest(now(),g.next_due_at,r.created_at+interval '180 minutes')
     AND ${holidayActive('r')} AND g.url=$1 AND r.created_at>=$2 AND r.created_at<$3
     AND encode(sha256(convert_to(r.provider_id,'UTF8')),'hex')=$4
     AND NOT EXISTS(SELECT 1 FROM audit_logs a WHERE a.workspace_id=g.workspace_id
       AND a.action='intelligence.timing_review' AND a.target_id=r.id::text)` : 'NOT x.access_issue'}
   AND x.control_matched IS NULL AND x.quiet_verified_at IS NULL AND x.since_at IS NOT NULL
   ${mode==='opening' ? `AND x.empty_review='unproven' AND x.empty_step IS NULL AND x.filtered_latest IS NULL
     AND ${holidayActive('r')} AND r.dataset_total=0 AND r.lookback_hours=1
     AND jsonb_array_length(r.source_snapshot)=2 AND r.error_code='collection_coverage_uncertain'
     AND sp.actual_micros=8000 AND r.build_ref IS NOT NULL
     AND g.approved_until>greatest(now(),g.next_due_at,r.created_at+interval '180 minutes')
     AND r.created_at>=$1 AND r.created_at<$2 AND encode(sha256(convert_to(r.provider_id,'UTF8')),'hex')=$3
     AND NOT EXISTS(SELECT 1 FROM audit_logs a WHERE a.workspace_id=g.workspace_id
       AND a.action='intelligence.opening_review' AND a.target_id=r.id::text
       AND (a.metadata ? 'proof' OR a.metadata->>'decision' IS DISTINCT FROM 'retain_hold'))`
     :renewal||timing?'':'AND x.empty_review IS NULL'} AND x.recovery_after IS NULL
   AND (x.recovery_of IS NULL OR prev.empty_step IS NOT NULL)`;
};

export async function reviewEmptyReceipt(completedRun?:string) {
  const candidates=filteredCandidates();
  if (!process.env.APIFY_API_TOKEN?.trim()) return;
  if (!completedRun && await reviewTimingIncident()) return;
  if (!completedRun && await reviewOpeningIncident()) return;
  // Receipt continuations may only read the run they just closed. The
  // regular worker can still reconcile one older pending receipt per pass.
  const run=(await getDatabasePool().query(candidates+
    ' AND ($1::uuid IS NULL OR r.id=$1) ORDER BY r.created_at LIMIT 1',[completedRun??null])).rows[0];
  if (!run) return;
  // One bounded GET outside all locks. The compare-and-set below also handles
  // a second worker, a new permission, or human corroboration during the read.
  const log=await readRunLog(run.provider_id).catch(()=>null);
  await transaction(async db=>{
    await lockSettings(db,run.workspace_id);
    await applyEmptyEvidence(db,run,log??'');
  });
}

// One previously inspected receipt only. Preserve the original classification
// in the same transaction as the correction. Never grant, pay, import or
// change the watermark. A negative finding is final for this incident.
async function reviewTimingIncident() {
  const ref=timingIncident();
  if (Date.now()<+ref.start || Date.now()>=+ref.end+4*3600000) return false;
  const sql=filteredCandidates('timing');
  const args=[ref.url,ref.start,ref.end,ref.runHash];
  const candidate=await getDatabasePool().query(sql,args);
  if(candidate.rowCount!==1)return false;
  const run=candidate.rows[0];
  const log=await readRunLog(run.provider_id).catch(()=>null);
  await transaction(async db=>{
    await lockSettings(db,run.workspace_id);
    const current=await db.query(sql+' FOR UPDATE OF g,x',args);
    const row=current.rows[0];
    if(current.rowCount!==1 || row.id!==run.id || row.source_id!==run.source_id ||
       row.provider_id!==run.provider_id || row.build!==run.build)return;
    const latest=!row.missing && log ? verifiedTiming(log,row,ref) : null;
    if(latest){
      const corrected=await db.query(`UPDATE intelligence_run_sources x SET
        access_issue=false,empty_review='filtered',filtered_latest=$3,empty_step=1,
        recovery_after=r.created_at+interval '180 minutes'
        FROM intelligence_runs r WHERE r.id=x.run_id AND x.run_id=$1 AND x.source_id=$2
        AND x.access_issue AND x.empty_review='access'
        RETURNING x.recovery_after`,[row.id,row.source_id,latest]);
      await db.query(`UPDATE intelligence_sources SET next_due_at=greatest(next_due_at,$3)
        WHERE id=$1 AND coverage_hold=$2`,[row.source_id,row.id,corrected.rows[0].recovery_after]);
    }
    await insertAuditLog(db,{workspaceId:row.workspace_id,action:'intelligence.timing_review',
      targetType:'intelligence_run',targetId:row.id,metadata:{source:row.source_id,build:row.build,
        previous:{access_issue:true,empty_review:'access',coverage:'empty',recovery_after:null},
        decision:latest?'filtered':'retain_hold',elapsedMs:latest?429:null,latest}});
  });
  return true;
}

async function reviewOpeningIncident(){
  const {start,end,hash}=openingIncident();
  if(Date.now()<+start || Date.now()>=+end+4*3600000)return false;
  const sql=filteredCandidates('opening')+' ORDER BY g.id';
  const args=[start,end,hash];
  const before=(await getDatabasePool().query(sql,args)).rows;
  if(before.length!==2 || before[0].id!==before[1].id)return false;
  const log=await readRunLog(before[0].provider_id).catch(()=>null);
  await transaction(async db=>{
    await lockSettings(db,before[0].workspace_id);
    const rows=(await db.query(sql+' FOR UPDATE OF g,x',args)).rows;
    if(rows.length!==2 || rows.some((r,i)=>r.id!==before[i].id || r.source_id!==before[i].source_id ||
      r.build!==before[i].build || r.url!==before[i].url))return;
    await recordEvidence(db,rows,log??'',true);
  });
  return true;
}

type Settlement=Parameters<typeof settledSibling>[2];
export async function applyEmptyEvidence(db:PoolClient,run:{id:string;provider_id:string;workspace_id:string},log:string,settled?:Settlement) {
    const rows=(await db.query(filteredCandidates(settled?.some(c=>c.quarantined)?'isolated':'automatic')+`
      AND r.id=$1 AND r.provider_id=$2 AND r.workspace_id=$3 ORDER BY g.id FOR UPDATE OF g,x`,
      [run.id,run.provider_id,run.workspace_id])).rows;
    await recordEvidence(db,rows,log,false,settled);
}

type Candidate=import('./filtered-window').WindowReceipt & {
  id:string;workspace_id:string;source_id:string;warned:string[];holiday:boolean;missing:boolean;
  source_snapshot:Parameters<typeof inspectAccessLog>[1]['source_snapshot'];
  tier:string;cadence_minutes:number;step:number;checkpoint_at:Date|null;
};
async function recordEvidence(db:PoolClient,rows:Candidate[],log:string,prior:boolean,settled?:Settlement) {
    // Require the complete log to independently match every recorded warning
    // before allowing a different source's age-filtered sample to qualify.
    const first=rows[0];
    if(!first)return;
    const eligibleOpening=rows.length===2 || (!prior && first.groups===1 && first.start>=singleOpeningFrom());
    const resolved=(first.holiday || first.cadence_minutes===25) && eligibleOpening &&
      !rows.some(r=>r.missing || r.warned.length) && resolvedOpening(log,rows);
    if(prior || resolved){
      await insertAuditLog(db,{workspaceId:first.workspace_id,action:'intelligence.opening_review',
        targetType:'intelligence_run',targetId:first.id,metadata:{sources:rows.map(r=>r.source_id),build:first.build,
          proof:'two_named_timeouts',previous:prior?'unproven':null,coverage:'empty',decision:resolved?'filtered':'retain_hold'}});
      if(!resolved)return;
    }
    const mixed=settled && !prior && rows.every(r=>r.cadence_minutes===25 && r.checkpoint_at && !r.missing && !r.warned.length)
      ? resolvedBatchOpening(log,rows,settled) : undefined;
    if(mixed)await insertAuditLog(db,{workspaceId:first.workspace_id,action:'intelligence.opening_review',
      targetType:'intelligence_run',targetId:first.id,metadata:{sources:rows.map(r=>r.source_id),build:first.build,
        proof:'mixed_opening',pages:mixed.pages,coverage:'empty',decision:'filtered'}});
    let matched=true;
    if(first?.warned.length && first.total>0){
      const check=inspectAccessLog(log,{created_at:first.start,build_ref:first.build,
        source_snapshot:first.source_snapshot},first.total);
      matched=check.complete && check.blocked.size===first.warned.length &&
        first.warned.every((id:string)=>check.blocked.has(id));
    }
    for(const row of rows) {
      const original=filteredWindow(mixed?.checked||resolved||log,row);
      const isolated=settled?.some(c=>c.quarantined);
      const sibling=settled && row.cadence_minutes===25 && row.checkpoint_at &&
        !row.warned.length && !row.missing && (isolated || (original.kind==='unproven' &&
          rows.length===settled.filter(c=>c.coverage==='empty').length))
        ? settledSibling(log,row,settled) : undefined;
      const evidence=sibling?.sample??(isolated && original.kind==='filtered'?{kind:'unproven' as const}:original);
      // Only a newly dispatched regular watch can issue its next appointment.
      // A recovered opening timeout gets an extra interval. Unresolved
      // failures and spent owner-authorized one-offs cannot reach this path.
      const regular=row.cadence_minutes===25;
      const delay=regular ? (resolved || mixed?.url===row.url ? 50 : 25) : row.holiday ? holidayDelay(row.tier,row.cadence_minutes,row.step,row.start)
        : Math.max(row.cadence_minutes,row.step===1?60:180);
      const extra=regular || (row.holiday && +row.start+delay*60000 < Date.parse(holidayPeriod().review));
      const reason=evidence.kind==='access'?'access':row.missing?'missing':
        !matched||evidence.kind!=='filtered'?'unproven':row.step>2&&!extra?'exhausted':'filtered';
      // Keep the hold. Only the existing dispatch lease may consume this
      // one-shot eligibility, under the usual per-batch reservation.
      const result=await db.query(`UPDATE intelligence_run_sources x SET
        empty_review=$3, access_issue=($3='access'), filtered_latest=$4,
        empty_step=CASE WHEN $3='filtered' THEN $5::smallint END,
        recovery_after=CASE WHEN $3='filtered' THEN
          (CASE WHEN x.cadence_minutes=25 THEN date_bin(interval '5 minutes',r.created_at,timestamptz 'epoch') ELSE r.created_at END)+
          $6::integer*interval '1 minute' END
        FROM intelligence_runs r WHERE r.id=x.run_id AND x.run_id=$1 AND x.source_id=$2
          AND ${prior?"x.empty_review='unproven'":"x.empty_review IS NULL"} RETURNING x.recovery_after`,
        [row.id,row.source_id,reason,evidence.kind==='filtered'?evidence.latest:null,Math.min(2,row.step),delay]);
      if(sibling && result.rows[0]?.recovery_after)await insertAuditLog(db,{workspaceId:row.workspace_id,
        action:'intelligence.sibling_review',targetType:'intelligence_run',targetId:row.id,
        metadata:{source:row.source_id,build:row.build,pages:sibling.pages,coverage:'empty',decision:'next_window',
          proof:isolated?'closed_before_quarantine':'resolved_decode'}});
      if (result.rows[0]?.recovery_after) await db.query(`UPDATE intelligence_sources
        SET next_due_at=greatest(next_due_at,$3::timestamptz)
        WHERE id=$1 AND coverage_hold=$2 AND approved_until>$3`,
        [row.source_id,row.id,result.rows[0].recovery_after]);
    }
}
