import type {PoolClient} from 'pg';
import {budgetWorkspace} from './allowance';

// RV Parks, Pressure/Soft Wash and Landscaping. Never split a scheduled batch,
// alter its due time, raise its depth/charge limit or schedule a comparison run.
export function comparisonWindow(now:Date){
  return +now>=Date.parse('2026-12-31T21:15:00-05:00')&&+now<Date.parse('2027-01-01T08:55:00-05:00');
}
const eligible=new Set(['742459974008355','989462089102021','804626277977994']
  .map(id=>'https://www.facebook.com/groups/'+id+'/'));

// Called under the existing workspace lease. A reservation, lost start or failed
// receipt spends this source's only sample. Stop comparing on an unexpected bill,
// access warning or uncertain receipt. Regular guards still apply to all scans.
export async function matchingControl(db:PoolClient,ws:string,
  source:{id:string;url:string;hours:number;depth:number}){
  if(ws!==budgetWorkspace||!eligible.has(source.url))return;
  const result=await db.query(`WITH trials AS (
    SELECT r.*,sp.actual_micros,sp.reserved_micros FROM intelligence_runs r
    JOIN intelligence_spend sp ON sp.id=r.spend_id
    WHERE r.workspace_id=$1 AND r.source_snapshot @> '[{"trailingPages":10}]'::jsonb
  )
  SELECT r.id FROM intelligence_runs r
  JOIN intelligence_run_sources x ON x.run_id=r.id AND x.source_id=$2
  JOIN intelligence_sources g ON g.id=x.source_id AND g.workspace_id=r.workspace_id
  JOIN intelligence_spend sp ON sp.id=r.spend_id AND sp.workspace_id=r.workspace_id
  WHERE r.workspace_id=$1 AND r.created_at>=greatest(g.watch_opened_at,now()-interval '24 hours')
    AND r.source_snapshot @> jsonb_build_array(jsonb_build_object('id',g.id,'url',$3::text))
    AND NOT (r.source_snapshot @> '[{"trailingPages":10}]'::jsonb)
    AND r.status='completed' AND r.start_receipt='accepted' AND r.provider_status='SUCCEEDED'
    AND r.requested_since IS NOT NULL AND r.error_code IS NULL
    AND r.item_offset=r.dataset_total AND x.returned>0
    AND x.coverage='covered' AND NOT x.access_issue AND x.recovery_of IS NULL AND x.gap_from IS NULL
    AND x.rejected=0 AND x.skipped=0 AND sp.observation_id IS NULL
    AND sp.actual_micros=sp.reserved_micros AND sp.actual_micros=8000+1500*r.dataset_total
    AND sp.actual_micros<=r.hold_micros
    AND NOT EXISTS(SELECT 1 FROM trials t WHERE t.source_snapshot->0->>'url'=$3
      OR t.status<>'completed' OR t.provider_status IS DISTINCT FROM 'SUCCEEDED'
      OR t.error_code IS NOT NULL OR t.actual_micros IS DISTINCT FROM t.reserved_micros
      OR t.actual_micros IS DISTINCT FROM 8000+1500*t.dataset_total
      OR NOT EXISTS(SELECT 1 FROM intelligence_run_sources y WHERE y.run_id=t.id
        AND y.coverage='covered' AND NOT y.access_issue))
  ORDER BY (r.lookback_hours=$4 AND r.depth=$5) DESC, (r.lookback_hours=$4) DESC,
    (jsonb_array_length(r.source_snapshot)=1) DESC, r.created_at DESC LIMIT 1`,[ws,source.id,source.url,source.hours,source.depth]);
  return result.rows[0]?.id as string|undefined;
}
