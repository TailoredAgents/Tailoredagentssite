import 'server-only';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {AssistantError} from '@/lib/assistant/config';
import type {DashboardContext} from '@/lib/dashboard/data';
import {insertAuditLog} from '@/lib/dashboard/db';
import {access,transaction} from './service';
import {allowanceDecision,budgetWorkspace,expandedLimits,readAllowance} from './allowance';
import {requireNoObservation} from './observation';
import {doorScope,normalizePost} from './contract';
import {doorBuild,doorHold,doorReceipt,selectedScope} from './thedoor';
import {twoSlots} from './serial-slots';
import {aliasIncident} from './alias-incidents';
import {apify,readRunLog} from './provider';

const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const conflict=()=>new AssistantError('source_conflict','The exact receipt, current permission or available budget could not be confirmed. No schedule changed.',409);
const action=z.strictObject({operation:z.literal('reviewAlias'),source:z.uuid(),revision:z.uuid(),
  approval:z.strictObject({reviewKey:z.string().regex(/^[a-f0-9]{64}$/),approvePaidCollection:z.literal(true)}).optional()});
const audit='intelligence.alias_appointment';

// The held receipt remains invalid. The normal worker alone can reserve or
// start a new run. Never use this operation for a new grant or provider switch.
export async function reviewAlias(c:DashboardContext,input:unknown){
  const v=action.parse(input),ws=c.workspace.id;
  if(selectedScope()!==doorScope||ws!==budgetWorkspace||!twoSlots(ws))throw conflict();
  const snapshot=async(db:Parameters<typeof access>[0],write=false)=>{
    if(await access(db,c,'admin')!=='owner')throw new AssistantError('access_denied','Owner review required.',403);
    const settings=(await db.query(`SELECT * FROM intelligence_settings WHERE workspace_id=$1 AND enabled
      AND adaptive AND pilot_reviewed_at IS NOT NULL AND NOT alerts_enabled AND provider_block IS NULL
      AND budget_revision=$2 ${write?'FOR UPDATE':''}`,[ws,v.revision])).rows[0];
    if(!settings)throw conflict();
    await requireNoObservation(db,ws);
    const room=await readAllowance(db,ws,settings);
    if(room.monthlyLimit!==expandedLimits.monthly||room.dailyLimit!==expandedLimits.daily||
       allowanceDecision(room,'collection',doorHold(1,16)))throw conflict();
    const x=(await db.query(`SELECT g.id,g.url,g.name,g.approval_ref,g.thedoor_approved_at,g.approved_until,
        g.watch_opened_at,g.restart_since,g.next_due_at,r.id AS run,r.created_at,r.provider_id,r.dataset_id,r.source_snapshot,
        r.dataset_total,r.imported,sp.actual_micros
      FROM intelligence_sources g JOIN intelligence_runs r ON r.workspace_id=g.workspace_id AND r.id=g.coverage_hold
      JOIN intelligence_spend sp ON sp.workspace_id=r.workspace_id AND sp.id=r.spend_id
      JOIN intelligence_run_sources x ON x.run_id=r.id AND x.source_id=g.id
      WHERE g.workspace_id=$1 AND g.id=$2 AND g.enabled AND g.archived_at IS NULL AND g.tier='standard'
        AND g.last_dispatch_at=r.created_at AND g.checkpoint_at IS NULL AND g.thedoor_approved_at<=r.created_at
        AND g.watch_opened_at<=r.created_at AND g.approved_until>clock_timestamp()+interval '65 minutes'
        AND g.next_due_at<clock_timestamp()
        AND r.created_at<now()-interval '1 hour' AND r.status='completed' AND r.start_receipt='accepted'
        AND r.provider_status='SUCCEEDED' AND r.build_ref=$3 AND r.error_code='some_rows_rejected'
        AND r.requested_since IS NOT NULL AND r.depth=16 AND r.lookback_hours=1
        AND r.billed_events @> jsonb_build_object('apify-actor-start',1,'result',r.dataset_total)
        AND r.item_offset=r.dataset_total AND r.dataset_id ~ '^[a-zA-Z0-9]{5,40}$'
        AND sp.kind='collection' AND sp.observation_id IS NULL AND sp.actual_micros=5000+1500*r.dataset_total
        AND x.new_posts=0 AND x.duplicate_posts=0
        AND sp.reserved_micros=sp.actual_micros AND sp.actual_micros<r.hold_micros
        AND x.coverage='invalid' AND x.returned=1 AND x.rejected=1 AND x.missing_text=0
        AND x.skipped=0 AND NOT x.access_issue AND x.cadence_minutes=25 AND x.control_matched IS NULL
        AND x.recovery_after IS NULL AND x.recovery_of IS NULL AND x.since_at IS NOT NULL AND x.covered_at IS NULL
        AND EXISTS (SELECT 1 FROM audit_logs a WHERE a.workspace_id=g.workspace_id
          AND a.target_id=g.id::text AND a.action='intelligence.source_authorized'
          AND a.created_at=g.thedoor_approved_at AND a.metadata->>'url'=g.url AND a.metadata->>'scope'=$4
          AND a.metadata->>'reference'=g.approval_ref AND (a.metadata->>'until')::timestamptz=g.approved_until
          AND a.metadata->>'name'=g.name AND a.metadata->>'tier'=g.tier)
        AND NOT EXISTS (SELECT 1 FROM audit_logs a WHERE a.workspace_id=g.workspace_id AND a.target_id=g.id::text
          AND (a.action=$5 OR (a.action='intelligence.source_authorized' AND a.created_at>g.thedoor_approved_at)))
        ${write?'FOR UPDATE OF g,r,x,sp':''}`,[ws,v.source,doorBuild,doorScope,audit])).rows[0];
    const incident=x&&aliasIncident(x.url.split('/')[4]);
    if(!incident||x.dataset_total!==(incident.counts?6:1)||x.imported!==(incident.counts?3:0))throw conflict();
    return x;
  };
  const prior=await transaction(db=>snapshot(db));
  const gid=prior.url.split('/')[4],ref=aliasIncident(gid);
  if(!ref||prior.approved_until.toISOString()!==ref.expiry||!prior.provider_id||digest(prior.provider_id)!==ref.run||
     prior.source_snapshot.length!==ref.size||!prior.source_snapshot.every((s:{scope:string})=>s.scope===doorScope)||
     !prior.source_snapshot.some((s:{id:string;url:string})=>s.id===v.source&&s.url===prior.url))throw conflict();
  // Match the single failed row, even when other groups returned data.
  // No actor start, import, model or delivery. Never use dataset position.
  const total=prior.dataset_total;
  try{
    const path='datasets/'+prior.dataset_id;
    const meta=(await apify(path)).data;
    if(meta.id!==prior.dataset_id||meta.actRunId!==prior.provider_id||meta.itemCount!==total)throw conflict();
    const [log,data]=await Promise.all([readRunLog(prior.provider_id),
      apify(path+'/items?format=json&clean=false&offset=0&limit='+total,undefined,true)]);
    if(data.total!==total||data.count!==total||data.offset!==0||!Array.isArray(data.rows)||data.rows.length!==total)throw conflict();
    const check=doorReceipt(log,prior.source_snapshot,data.rows,16);
    if(!check.complete||check.blocked.size||check.invalid.size)throw conflict();
    if(ref.counts){
      for(const [id,n] of Object.entries(ref.counts)){
        const url='https://www.facebook.com/groups/'+id+'/';
        const source=prior.source_snapshot.find((s:{url:string})=>s.url===url);
        if(!source||check.quiet.has(source.id)!==(n===0)||
           data.rows.filter((r:{group_url:string})=>r.group_url===url).length!==n)throw conflict();
      }
    }else if(check.quiet.size!==ref.size-1)throw conflict();
    const index=data.rows.findIndex((r:{group_url:string})=>r.group_url===prior.url);
    const item=data.rows[index];
    if(!item||(ref.counts&&(String(item.group_id)!==gid||item.creation_timestamp>=+prior.watch_opened_at))||
       item.post_url!=='https://www.facebook.com/groups/'+ref.alias+'/permalink/'+item.post_id+'/'||
       digest([prior.provider_id,gid,ref.alias,item.post_id,item.creation_timestamp].join('|'))!==ref.row||
       item.creation_timestamp>+prior.created_at||item.creation_timestamp<+prior.created_at-3600000)throw conflict();
    const post=normalizePost(check.rows[index],prior.url);
    if(!post.text.trim()||!post.timeVerified||post.postContactDeclined||post.url!==prior.url+'posts/'+item.post_id+'/')throw conflict();
  }catch{throw conflict()}
  const key=(x:unknown)=>digest(JSON.stringify([c.user.id,v.revision,x,ref]));
  const reviewKey=key(prior);
  if(!v.approval)return {reviewKey};
  if(v.approval.reviewKey!==reviewKey)throw conflict();
  return transaction(async db=>{
    const current=await snapshot(db,true);
    if(key(current)!==reviewKey)throw conflict();
    // The actor always looks back a full hour. Let that first hour be entirely
    // prospective. Keep original approval, checkpoint and historical gap.
    const changed=await db.query(`UPDATE intelligence_sources SET coverage_hold=NULL,
      restart_since=now(),watch_opened_at=now(),next_due_at=now()+interval '1 hour'
      WHERE workspace_id=$1 AND id=$2 AND coverage_hold=$3
      RETURNING next_due_at`,[ws,v.source,current.run]);
    if(changed.rowCount!==1)throw conflict();
    await insertAuditLog(db,{workspaceId:ws,actorUserId:c.user.id,action:audit,targetType:'intelligence_source',
      targetId:v.source,metadata:{run:current.run,fix:ref.fix,reviewKey,priorCoverage:'invalid',
        priorOpening:current.watch_opened_at,priorRestart:current.restart_since,nextDue:changed.rows[0].next_due_at,
        approvePaidCollection:true,budgetRevision:v.revision}});
    return {ok:true};
  });
}
