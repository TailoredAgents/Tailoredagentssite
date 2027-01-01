import 'server-only';
import {observation,observationReservation,requireNoObservation} from './observation';
import { requesterDeclined } from './refusal';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {PoolClient} from 'pg';
import type {DashboardContext} from '@/lib/dashboard/data';
import {getDatabasePool,insertAuditLog} from '@/lib/dashboard/db';
import {AssistantError} from '@/lib/assistant/config';
import {phoneSchema} from '@/lib/sms/validation';
import {getTwilioConfiguration} from '@/lib/twilio/config';
import {allowanceDecision,budgetWorkspace,expandedLimits,readAllowance} from './allowance';
import {readHealth,explainAlert} from './health';
import {recoverable} from './recovery';
import {grantCondition,numericGroup,selectedScope} from './thedoor';
import {facebookUrl,statuses,doorScope,watchScope,type Post,type Qualification} from './contract';
import type {Receipt} from './sales';
import {salesReceipt,saveSalesEvent} from './sales-actions';
import {connectionStatus,reviewPreviews,type reviewPacket} from './grok-handoff';

export const defaults={enabled:false,alerts_enabled:false,monthly_limit_micros:50_000_000,minimum_score:80,interval_minutes:360,recipient_user_id:'',recipient_phone:'',focus:'Custom AI agents, business automation, connected software, integrations, websites and referral or white-label partnerships.'};
export type Settings=typeof defaults & {budget_revision?:string|null;expanded_budget?:boolean;adaptive?:boolean;provider_block?:string|null;
 independent_sources?:boolean;cohort_controls?:Record<string,{id:string;minute:string}>;previous_pair?:{started:string;until:string;sources:string[]}|null;alex_minimum_score?:number;pilot_reviewed_at?:Date|null;batch_started_at?:Date|null;batch_until?:Date|null;batch_sources?:string[]|null;batch_test_id?:string|null};
export const boundedPair=(s:Settings)=>!!s.batch_started_at&&!s.pilot_reviewed_at;
export type Opportunity={
 alexPreview?:ReturnType<typeof reviewPacket>;
 id:string;source_id:string;post_url:string;original_text:string;author_name:string;author_id:string;
 comments:Post['comments'];posted_at:string|null;time_verified:boolean;qualification_status:string;
 qualification:Qualification|null;score:number|null;error_code:string|null;status:typeof statuses[number];
 draft:string;notes:string;revision:number;lead_id:string|null;created_at:string;source_name:string;
 contact_blocked?:boolean;alert_status:string|null;alert_cost_micros:number|null;alert_cost_error:string|null;alert_reason:string;
 reviewed_at:string|null;event_at:string|null;event_discovered_at:string|null;acknowledged_at:string|null;handled_at:string|null;
 receipts:Receipt[];linkedin_ids:string[];
};
export type GroupSource={
 research_key?:string|null;research_pass?:number|null;research_rank?:number|null;
 research_cases?:number|null;research_weeks?:number|null;research_rules?:string|null;
 id:string;url:string;name:string;enabled:boolean;tier:'fast'|'standard'|'slow';coverageHeld?:boolean;
 otherProvider?:boolean;approval_ref:string|null;approved_until:string|null;authorized:boolean;next_due_at:string|null;
};
export async function transaction<T>(fn:(db:PoolClient)=>Promise<T>){const db=await getDatabasePool().connect();try{await db.query('BEGIN');const result=await fn(db);await db.query('COMMIT');return result;}catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}}
export async function access(db:PoolClient,c:DashboardContext,level:'read'|'write'|'admin'='read'){
 const role=(await db.query(`SELECT m.role FROM workspace_memberships m JOIN workspaces w ON w.id=m.workspace_id WHERE m.workspace_id=$1 AND m.user_id=$2 AND m.status='active' AND w.status='active' FOR SHARE OF m,w`,[c.workspace.id,c.user.id])).rows[0]?.role;
 if(!role||level==='write'&&!['owner','admin','member'].includes(role)||level==='admin'&&!['owner','admin'].includes(role))throw new AssistantError('access_denied','Your workspace access does not allow this action.',403);return role as string;
}
export async function lockSettings(db:PoolClient,ws:string){await db.query('INSERT INTO intelligence_settings(workspace_id,interval_minutes) VALUES($1,360) ON CONFLICT DO NOTHING',[ws]);return (await db.query('SELECT * FROM intelligence_settings WHERE workspace_id=$1 FOR UPDATE',[ws])).rows[0] as Settings;}
export const batchLimit=750000;
// The caller holds the same settings lock as dispatch and all three paid lanes.
async function batchRoom(db:PoolClient, ws:string, amount:number) {
  const result = await db.query(`SELECT 1 FROM intelligence_settings s
    WHERE workspace_id=$1 AND now()>=s.batch_started_at AND clock_timestamp()<s.batch_until
      AND s.adaptive AND NOT s.alerts_enabled
      AND (SELECT COALESCE(sum(reserved_micros),0) FROM intelligence_spend
        WHERE workspace_id=s.workspace_id AND created_at>=s.batch_started_at)+$2::bigint<=$3
      AND (SELECT array_agg(id ORDER BY id) FROM intelligence_sources WHERE workspace_id=s.workspace_id
        AND enabled AND approval_ref IS NOT NULL AND approved_until>clock_timestamp())=s.batch_sources`,
    [ws,amount,batchLimit]);
  return result.rowCount===1;
}

/** All paid lanes lock the same workspace row before reserving. Unknown costs stay reserved. */
export async function reserve(db:PoolClient,ws:string,kind:'collection'|'ai'|'sms',micros:number){
 const s=await lockSettings(db,ws);
 const allowance=await readAllowance(db,ws,s);
 if(!s.enabled||(s.expanded_budget&&kind==='sms')||allowanceDecision(allowance,kind,micros))return null;
 if(boundedPair(s)&&(kind==='sms'||!await batchRoom(db,ws,micros)))return null;
 const windowId=await observationReservation(db,ws,kind,micros);
 if(windowId===false)return null;
 const id=randomUUID();
 // If the lock or observation check crossed Eastern midnight, let the next
 // worker reserve against the new period instead of charging yesterday.
 const inserted=await db.query(`INSERT INTO intelligence_spend(id,workspace_id,month,kind,reserved_micros,observation_id,created_at)
   SELECT $1,$2,date_trunc('month',now() AT TIME ZONE 'America/New_York')::date,$3,$4,$5,now()
   WHERE date_trunc('day',now(),'America/New_York')=date_trunc('day',clock_timestamp(),'America/New_York')`,
   [id,ws,kind,micros,windowId]);
 return inserted.rowCount===1?id:null;
}
export async function workspace(c:DashboardContext,page=1,filter='active',selected?:string){return transaction(async db=>{
 const role=await access(db,c),ws=c.workspace.id,admin=['owner','admin'].includes(role);
 const saved=(await db.query('SELECT * FROM intelligence_settings WHERE workspace_id=$1',[ws])).rows[0];
 const previous=admin?(await db.query('SELECT user_id,phone FROM sms_alert_settings WHERE workspace_id=$1',[ws])).rows[0]:null;
 const settings:Settings={...defaults,...saved,monthly_limit_micros:Number(saved?.monthly_limit_micros??defaults.monthly_limit_micros),recipient_user_id:admin?(saved?.recipient_user_id??previous?.user_id??''):'',recipient_phone:admin?(saved?.recipient_phone??previous?.phone??''):''};
 const where=filter==='active'?`o.status NOT IN ('dismissed','converted') AND (o.qualification IS NULL OR (o.qualification->>'category'<>'irrelevant' AND NOT ${requesterDeclined}))`:filter==='all'?'true':filter==='irrelevant'?"o.qualification->>'category'='irrelevant'":filter==='failed'?"o.qualification_status='failed'":'o.status=$2';
 const args=['active','all','irrelevant','failed'].includes(filter)?[ws]:[ws,filter];
 // Revision fingerprints, confirmation candidates and worker leases stay server-side.
 const select=`SELECT o.id,o.source_id,o.post_url,o.original_text,o.author_name,o.author_id,o.comments,
    o.posted_at,o.time_verified,o.qualification_status,${requesterDeclined} AS contact_blocked,o.qualification,o.score,o.error_code,o.status,
    o.draft,o.notes,o.revision,o.lead_id,o.created_at,o.reviewed_at,o.event_at,o.event_discovered_at,
    s.name source_name,s.watch_opened_at,s.coverage_hold IS NOT NULL AS source_held,a.status alert_status,sp.actual_micros alert_cost_micros,a.cost_error_code alert_cost_error,
    (SELECT created_at FROM intelligence_sales_events e WHERE e.workspace_id=o.workspace_id AND e.opportunity_id=o.id AND e.kind='acknowledged') acknowledged_at,
    (SELECT min(created_at) FROM intelligence_sales_events e WHERE e.workspace_id=o.workspace_id AND e.opportunity_id=o.id) handled_at,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('kind',e.kind,'actor',u.name,'recorded',e.created_at,'scheduled',e.scheduled_for)
       ORDER BY e.created_at,e.kind) FROM intelligence_sales_events e LEFT JOIN "user" u ON u.id=e.actor_user_id
       WHERE e.workspace_id=o.workspace_id AND e.opportunity_id=o.id),'[]'::jsonb) receipts,
    ARRAY(SELECT activity_id FROM intelligence_linkedin_discussions l WHERE l.workspace_id=o.workspace_id AND l.opportunity_id=o.id ORDER BY created_at) linkedin_ids
    FROM intelligence_opportunities o JOIN intelligence_sources s ON s.id=o.source_id AND s.workspace_id=o.workspace_id
    LEFT JOIN intelligence_alerts a ON a.opportunity_id=o.id LEFT JOIN intelligence_spend sp ON sp.id=a.spend_id AND sp.workspace_id=o.workspace_id`;
 const order=filter==='active' ? `CASE WHEN o.status IN ('new','reviewing') AND o.event_at BETWEEN now()-interval '30 minutes' AND now() THEN 0
    WHEN o.status IN ('new','reviewing') AND o.event_at BETWEEN now()-interval '6 hours' AND now() THEN 1
    WHEN o.status IN ('new','reviewing') AND o.event_at BETWEEN now()-interval '24 hours' AND now() AND o.score>=90 THEN 2 ELSE 3 END,
    o.score DESC NULLS LAST,COALESCE(o.event_discovered_at,o.created_at) DESC,o.id` : 'o.score DESC NULLS LAST,o.created_at DESC,o.id';
 const items=(await db.query(`${select} WHERE o.workspace_id=$1 AND ${where} ORDER BY ${order} LIMIT 30 OFFSET $${args.length+1}`,[...args,(page-1)*30])).rows;
 const detail=selected?(await db.query(`${select} WHERE o.workspace_id=$1 AND o.id=$2`,[ws,selected])).rows[0]??null:null;
 const count=Number((await db.query(`SELECT count(*) n FROM intelligence_opportunities o WHERE o.workspace_id=$1 AND ${where}`,args)).rows[0].n);
 const sources=(await db.query(`SELECT id,url,name,enabled,tier,coverage_hold IS NOT NULL AS "coverageHeld",CASE WHEN $2 AND ${grantCondition('g')} THEN approval_ref END approval_ref,
     NOT (${grantCondition('g')}) AND approval_ref IS NOT NULL AS "otherProvider",
     COALESCE(approved_until>now() AND approval_ref IS NOT NULL AND ${grantCondition('g')},false) authorized,
     research_key,research_pass,research_rank,research_cases,research_weeks,research_rules,
     approved_until,next_due_at FROM intelligence_sources g WHERE workspace_id=$1 AND archived_at IS NULL ORDER BY research_rank NULLS LAST,created_at,id`,[ws,admin]))
   .rows.map((s):GroupSource=>({...s,approved_until:s.approved_until?.toISOString()??null,next_due_at:s.next_due_at?.toISOString()??null}));
 const runs=(await db.query('SELECT id,status,imported,new_posts,duplicate_posts,lookback_hours,error_code,created_at,provider_id FROM intelligence_runs WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 8',[ws])).rows;
 const allowance=await readAllowance(db,ws,settings),dailyUsed=allowance.daily/1e6;
 const used=allowance.monthly/1e6,confirmed=allowance.confirmed/1e6,pending=allowance.pending/1e6;
 const members=admin?(await db.query(`SELECT u.id,u.name FROM "user" u JOIN workspace_memberships m ON m.user_id=u.id WHERE m.workspace_id=$1 AND m.status='active' ORDER BY u.name`,[ws])).rows as {id:string;name:string}[]:[];
 const health=await readHealth(db,ws,saved,settings,allowance);
 const connection=await connectionStatus(db,ws);
 const visible=[...items,...(detail?[detail]:[])];
 const previews=admin&&settings.previous_pair&&boundedPair(settings)&&settings.enabled&&settings.batch_test_id&&connection?.attempts[0]?.id===settings.batch_test_id
   ? await reviewPreviews(db,ws,visible.map(o=>o.id)):null;
 for(const item of visible){
   if(previews?.has(item.id))item.alexPreview=previews.get(item.id);
   if(item.contact_blocked){
     item.alert_reason='Contact declined or requester identity unverified. Do not contact.';
     item.score=0;item.draft='';
     if(item.qualification)item.qualification={...item.qualification,score:0,category:'irrelevant',suggestedComment:'',reason:item.alert_reason};
   }else item.alert_reason=explainAlert(item,health.alertGate,settings);
 }

 return {collectionScope:selectedScope(),observation:admin?await observation(db,ws):null,grokAdmin:admin?connection:null,grokConnected:!!connection?.revision,grokLive:!!connection?.activeSince,grokAccepted:connection?.accepted??0,health:health.public,canManageBudget:ws===budgetWorkspace&&role==='owner',monthlyLimit:allowance.monthlyLimit/1e6,dailyLimit:allowance.dailyLimit/1e6,dailyUsed,settings,items:JSON.parse(JSON.stringify(items)) as Opportunity[],detail:detail?JSON.parse(JSON.stringify(detail)) as Opportunity:null,count,sources,runs:JSON.parse(JSON.stringify(runs)) as {id:string;status:string;imported:number;new_posts:number|null;duplicate_posts:number|null;lookback_hours:number;error_code:string|null;created_at:string;provider_id:string|null}[],used,confirmed,pending,members,admin,canEdit:role!=='viewer',configured:{worker:process.env.LEAD_INTELLIGENCE_ENABLED==='true',apify:!!process.env.APIFY_API_TOKEN?.trim(),ai:!!process.env.OPENAI_API_KEY?.trim(),sms:getTwilioConfiguration().enabled}};
});}
export type Workspace=Awaited<ReturnType<typeof workspace>>;
const budgetSchema=z.object({
 operation:z.literal('budget'),revision:z.uuid().nullable(),confirm:z.literal(true),
 choice:z.enum(['12/day-250/month','restore']),
}).strict();
export async function changeBudget(c:DashboardContext,input:unknown){
 const v=budgetSchema.parse(input),ws=c.workspace.id,expand=v.choice==='12/day-250/month';
 return transaction(async db=>{
   if(await access(db,c,'admin')!=='owner'||ws!==budgetWorkspace)
     throw new AssistantError('access_denied','Only a Tailored Agents owner can change these limits.',403);
   const s=await lockSettings(db,ws);
   await requireNoObservation(db,ws);
   if(v.revision!==s.budget_revision||expand===s.expanded_budget)
     throw new AssistantError('budget_changed','Refresh to check the current limits.',409);
   if(expand&&(s.enabled||s.alerts_enabled||!s.adaptive||!s.pilot_reviewed_at||Number(s.monthly_limit_micros)!==defaults.monthly_limit_micros))
     throw new AssistantError('budget_unavailable','Pause monitoring first. Reviewed adaptive scheduling, SMS off and a saved $50 monthly limit are required.',409);
   const before=await readAllowance(db,ws,s),revision=randomUUID();
   await db.query(`UPDATE intelligence_settings SET expanded_budget=$2,budget_revision=$3,
     enabled=false,updated_at=now() WHERE workspace_id=$1`,[ws,expand,revision]);
   const after=await readAllowance(db,ws,{...s,expanded_budget:expand});
   await insertAuditLog(db,{workspaceId:ws,actorUserId:c.user.id,action:'intelligence.budget_changed',
     targetType:'integration',metadata:{choice:v.choice,revision,previous:v.revision,wasEnabled:s.enabled,
       oldDailyMicros:before.dailyLimit,oldMonthlyMicros:before.monthlyLimit,
       dailyMicros:after.dailyLimit,monthlyMicros:after.monthlyLimit,
       committedDayMicros:before.daily,committedMonthMicros:before.monthly,pendingMicros:before.pending}});
 });
}

const settingsSchema=z.object({budget_revision:z.uuid().nullable().optional(),adaptive:z.boolean().optional(),enabled:z.boolean(),alerts_enabled:z.boolean(),monthly_limit_micros:z.number().int().min(0).max(50_000_000),minimum_score:z.number().int().min(0).max(100),interval_minutes:z.number().int().min(30).max(1440),recipient_user_id:z.string().max(200),recipient_phone:z.string().max(30),focus:z.string().trim().min(10).max(1500)});
export async function saveSettings(c:DashboardContext,input:unknown){const v=settingsSchema.parse(input);if(v.recipient_phone)v.recipient_phone=phoneSchema.parse(v.recipient_phone);return transaction(async db=>{
 await access(db,c,'admin');const current=await lockSettings(db,c.workspace.id);
 await requireNoObservation(db,c.workspace.id);
 if((v.budget_revision??null)!==(current.budget_revision??null))
   throw new AssistantError('budget_changed','The spending limits changed. Refresh before saving.',409);
 if(current.expanded_budget&&(v.alerts_enabled||v.adaptive===false||v.monthly_limit_micros!==defaults.monthly_limit_micros))
   throw new AssistantError('budget_active','Restore the standard budget before changing the monthly limit, schedule mode or SMS.',409);
 if(boundedPair(current)&&v.enabled&&(v.alerts_enabled||v.adaptive===false||!current.enabled))
   throw new AssistantError('pilot_limits','A paused batch pilot cannot restart or change delivery mode.',409);
 if(boundedPair(current)&&!v.enabled){
   await db.query(`UPDATE intelligence_settings SET provider_block=coalesce(provider_block,'pilot_review')
     WHERE workspace_id=$1`,[c.workspace.id]);
   await db.query(`UPDATE intelligence_sources SET enabled=false,approval_ref=NULL,approved_until=NULL
     WHERE workspace_id=$1 AND id=ANY($2::uuid[])`,[c.workspace.id,current.batch_sources]);
 }
 if(v.alerts_enabled&&(!v.recipient_user_id||!v.recipient_phone))throw new AssistantError('recipient','Choose your receiving account and mobile number.');
 if(v.recipient_user_id&&!(await db.query("SELECT 1 FROM workspace_memberships WHERE workspace_id=$1 AND user_id=$2 AND status='active' FOR SHARE",[c.workspace.id,v.recipient_user_id])).rowCount)throw new AssistantError('recipient','Choose an active teammate.');
 if(v.recipient_phone&&v.recipient_phone===getTwilioConfiguration().phoneNumber)throw new AssistantError('recipient','Use your mobile number, not the business sending number.');
 if(v.enabled&&(process.env.LEAD_INTELLIGENCE_ENABLED!=='true'||!process.env.APIFY_API_TOKEN?.trim()||!process.env.OPENAI_API_KEY?.trim()))throw new AssistantError('setup','Finish the server configuration before turning collection on.');
 if(v.enabled&&!(await db.query('SELECT 1 FROM intelligence_sources WHERE workspace_id=$1 AND enabled',[c.workspace.id])).rowCount)throw new AssistantError('sources','Add at least one public group first.');
 await db.query(`UPDATE intelligence_sources g SET watch_opened_at=clock_timestamp()
   WHERE g.workspace_id=$1 AND g.enabled AND g.coverage_hold IS NULL AND g.approved_until>now() AND $2
   AND EXISTS (SELECT 1 FROM intelligence_settings s WHERE s.workspace_id=g.workspace_id AND NOT s.enabled AND s.pilot_reviewed_at IS NOT NULL)`,[c.workspace.id,v.enabled]);
 await db.query(`UPDATE intelligence_settings SET enabled=$2,alerts_enabled=$3,monthly_limit_micros=$4,minimum_score=$5,interval_minutes=$6,recipient_user_id=NULLIF($7,''),recipient_phone=$8,focus=$9,adaptive=COALESCE($10,adaptive),next_run_at=CASE WHEN interval_minutes<>$6 OR adaptive IS DISTINCT FROM COALESCE($10,adaptive) OR (NOT enabled AND $2) THEN LEAST(next_run_at,now()) ELSE next_run_at END,updated_at=now() WHERE workspace_id=$1`,[c.workspace.id,v.enabled,v.alerts_enabled,v.monthly_limit_micros,v.minimum_score,v.interval_minutes,v.recipient_user_id,v.recipient_phone,v.focus,v.adaptive??null]);
 await db.query(`UPDATE intelligence_alerts SET status='cancelled',updated_at=now() WHERE workspace_id=$1 AND status='queued' AND (NOT $2 OR NOT $3 OR recipient_user_id<>$4 OR recipient_phone<>$5)`,[c.workspace.id,v.enabled,v.alerts_enabled,v.recipient_user_id,v.recipient_phone]);
 await insertAuditLog(db,{workspaceId:c.workspace.id,actorUserId:c.user.id,action:'intelligence.settings_saved',targetType:'integration',metadata:{enabled:v.enabled,alerts:v.alerts_enabled,limit:current.expanded_budget?expandedLimits.monthly:v.monthly_limit_micros,adaptive:v.adaptive}});
 });}
export async function source(c:DashboardContext,input:unknown){const v=z.object({id:z.uuid().optional(),url:z.string().max(300),name:z.string().trim().min(1).max(100),enabled:z.boolean()}).parse(input);let url:string;try{url=facebookUrl(v.url,true);}catch{throw new AssistantError('source','Enter a direct public Facebook group URL.');}return transaction(async db=>{
 await access(db,c,'admin');await lockSettings(db,c.workspace.id);
 await requireNoObservation(db,c.workspace.id);
 if(v.id){
   // Source URLs are immutable. Pausing revokes approval and resuming requires a fresh attestation.
   const r=await db.query(`UPDATE intelligence_sources SET name=$3,enabled=$4,
       approval_ref=CASE WHEN $4 THEN approval_ref END,approved_until=CASE WHEN $4 THEN approved_until END
       WHERE workspace_id=$1 AND id=$2 AND url=$5 AND archived_at IS NULL AND (NOT $4 OR enabled OR approved_until>now()) RETURNING id`,[c.workspace.id,v.id,v.name,v.enabled,url]);if(!r.rowCount)throw new AssistantError('not_found','Group unavailable.',404);await insertAuditLog(db,{workspaceId:c.workspace.id,actorUserId:c.user.id,action:'intelligence.source_updated',targetType:'intelligence_source',targetId:v.id,metadata:{enabled:v.enabled}});return;}
 const n=Number((await db.query('SELECT count(*) n FROM intelligence_sources WHERE workspace_id=$1 AND archived_at IS NULL',[c.workspace.id])).rows[0].n);if(n>=1000)throw new AssistantError('limit','This workspace has reached its 1,000 saved groups. Review the existing sources before adding more.');
 const found=(await db.query('SELECT id,archived_at FROM intelligence_sources WHERE workspace_id=$1 AND lower(url)=lower($2)',[c.workspace.id,url])).rows[0];
 if(found?.archived_at)await db.query('UPDATE intelligence_sources SET archived_at=NULL,name=$2,research_rank=NULL WHERE id=$1',[found.id,v.name]);
 else if(!found)await db.query('INSERT INTO intelligence_sources(id,workspace_id,url,name,enabled) VALUES($1,$2,$3,$4,$5)',[randomUUID(),c.workspace.id,url,v.name,v.enabled]);
 await insertAuditLog(db,{workspaceId:c.workspace.id,actorUserId:c.user.id,action:'intelligence.source_added',targetType:'intelligence_source'});
 });}
// Human corroboration only. Never equate zero dataset rows with verified coverage.
export async function confirmQuiet(c:DashboardContext,input:unknown) {
 const v=z.object({runId:z.uuid(),sourceId:z.uuid(),providerId:z.string().regex(/^[a-zA-Z0-9]{5,40}$/),
   newest:z.iso.datetime(),inspected:z.number().int().positive().max(100000),verified:z.literal(true)}).parse(input);
 const ws=c.workspace.id;
 return transaction(async db=>{
   await access(db,c,'admin');
   const s=await lockSettings(db,ws);
   const fail=()=>new AssistantError('quiet_evidence','Check the active grant, exact provider run, feed evidence and latest publication time.',409);
   if(!s.enabled||!s.adaptive||s.provider_block||(!s.independent_sources&&!s.pilot_reviewed_at))throw fail();
   const result=await db.query(`UPDATE intelligence_sources g SET coverage_hold=NULL,
       next_due_at=greatest(g.next_due_at,now()+greatest(10,coalesce(g.cadence_minutes,60),
         CASE WHEN $6 THEN least(360,30*(1+(SELECT count(*) FROM intelligence_run_sources old
           WHERE old.source_id=g.id AND old.quiet_verified_at>now()-interval '1 day'))) ELSE 0 END)*interval '1 minute')
     FROM intelligence_run_sources x JOIN intelligence_runs r ON r.id=x.run_id
     JOIN intelligence_spend sp ON sp.id=r.spend_id AND sp.workspace_id=r.workspace_id
     WHERE g.workspace_id=$1 AND g.id=$2 AND g.coverage_hold=$3 AND x.source_id=g.id
       AND r.workspace_id=g.workspace_id AND r.id=g.coverage_hold AND r.created_at=g.last_dispatch_at
       AND g.enabled AND g.approval_ref IS NOT NULL AND g.approved_until>clock_timestamp()
       AND r.provider_id=$4 AND r.status='completed' AND r.provider_status='SUCCEEDED' AND sp.actual_micros>0
       AND NOT x.access_issue AND x.coverage='empty' AND x.returned=0 AND x.control_matched IS NULL AND x.quiet_verified_at IS NULL
       AND x.empty_review IS DISTINCT FROM 'missing'
       AND NOT EXISTS (SELECT 1 FROM intelligence_opportunities known WHERE known.source_id=x.source_id
          AND known.workspace_id=r.workspace_id AND known.time_verified AND known.posted_at BETWEEN x.since_at AND r.created_at)
       AND $5::timestamptz < least(x.since_at,r.created_at-r.lookback_hours*interval '1 hour')
     RETURNING g.next_due_at`,[ws,v.sourceId,v.runId,v.providerId,v.newest,!!s.pilot_reviewed_at]);
   if(!result.rowCount)throw fail();
   await db.query('UPDATE intelligence_run_sources SET quiet_verified_at=now() WHERE run_id=$1 AND source_id=$2',[v.runId,v.sourceId]);
   await insertAuditLog(db,{workspaceId:ws,actorUserId:c.user.id,action:'intelligence.quiet_verified',
     targetType:'intelligence_source',targetId:v.sourceId,metadata:{...v,nextDue:result.rows[0].next_due_at}});
 });
}

const permissionSchema=z.strictObject({
 operation:z.literal('authorizeSource'),scope:z.enum([watchScope,doorScope]),
 id:z.uuid(),url:z.string().max(300),tier:z.enum(['fast','standard','slow']),
 reference:z.string().trim().min(3).max(240),until:z.iso.datetime({offset:true}),
 publicAndAuthorized:z.literal(true),approvePaidCollection:z.literal(true),
});
export async function authorizeSource(c:DashboardContext,input:unknown) {
 const v=permissionSchema.parse(input);
 const door=v.scope===doorScope;
 if(v.scope!==selectedScope()||(door&&!numericGroup(v.url)))throw new AssistantError('invalid_approval','Check the current provider and exact numeric group URL.',400);
 return transaction(async db=>{
   const role=await access(db,c,'admin');
   if(door&&role!=='owner')throw new AssistantError('access_denied','Only the owner can approve this provider.',403);
   const ws=c.workspace.id;
   const settings=await lockSettings(db,ws);
   await requireNoObservation(db,ws);
   if(boundedPair(settings))throw new AssistantError('pilot_limits','The reviewed pair cannot be changed or renewed.',409);
   if(door&&(!settings.adaptive||!settings.pilot_reviewed_at||settings.alerts_enabled||
     (await db.query("SELECT 1 FROM intelligence_runs WHERE workspace_id=$1 AND status IN ('starting','running','importing','unknown')",[ws])).rowCount))
     throw new AssistantError('pending','Wait for existing runs to settle and check the regular schedule.',409);
   // Permission cannot establish coverage. Keep the receipt for quiet verification
   // and open a bounded watch only when resuming an unheld, inactive source.
   const result=await db.query(`UPDATE intelligence_sources g SET enabled=true,tier=$4,approval_ref=$5,
     thedoor_approved_at=CASE WHEN $7 THEN CASE WHEN enabled AND approved_until>now() THEN coalesce(thedoor_approved_at,now()) ELSE now() END END,
     watch_opened_at=CASE WHEN enabled AND approved_until>now() AND ((thedoor_approved_at IS NOT NULL)=$7 OR ($7 AND coverage_hold IS NOT NULL)) THEN watch_opened_at ELSE now() END,
     approved_until=$6,next_due_at=CASE WHEN enabled AND approved_until>now() THEN next_due_at ELSE now() END,
     restart_since=CASE WHEN coverage_hold IS NOT NULL OR (approved_until>now() AND enabled) THEN restart_since
       ELSE greatest(restart_since,now()-interval '30 minutes') END,
     last_dispatch_at=CASE WHEN coverage_hold IS NOT NULL OR (approved_until>now() AND enabled) THEN last_dispatch_at END
     WHERE workspace_id=$1 AND id=$2 AND url=$3 AND archived_at IS NULL AND $6::timestamptz > now() AND (NOT $7 OR coverage_hold IS NULL OR
       (g.enabled AND g.thedoor_approved_at IS NULL AND g.approval_ref IS NOT NULL AND g.approved_until>now()
         AND g.next_due_at<$6::timestamptz AND ${recoverable('g',true,true)})) RETURNING id`,
     [ws,v.id,v.url,v.tier,v.reference,v.until,door]);
   if(!result.rowCount)throw new AssistantError('invalid_approval','Check the group URL and choose a future permission expiry.',409);
   await insertAuditLog(db,{workspaceId:ws,actorUserId:c.user.id,action:'intelligence.source_authorized',targetType:'intelligence_source',
     targetId:v.id,metadata:{url:v.url,reference:v.reference,until:v.until,tier:v.tier,scope:v.scope,publicAndAuthorized:true,approvePaidCollection:true}});
 });
}
export async function resumeProvider(c:DashboardContext,input:unknown) {
 const v=z.object({expectedBlock:z.enum(['pilot_review','apify_allowance','apify_forbidden','apify_rate_limit',
   'apify_rejected','provider_cost_unknown','provider_over_cap']),billingConfirmed:z.literal(true)}).parse(input);
 const pilot=v.expectedBlock==='pilot_review'
   ? z.object({approveContinuation:z.literal(true),pilotEvidence:z.string().trim().min(5).max(240)}).parse(input)
   : null;
 return transaction(async db=>{
   await access(db,c,'admin');
   const ws=c.workspace.id;
   const settings=await lockSettings(db,ws);
   if(pilot&&boundedPair(settings)&&settings.enabled)
     throw new AssistantError('pilot_limits','Pause the batch and review its receipts before any further authorization.',409);
   const result=await db.query(`UPDATE intelligence_settings SET provider_block=NULL,updated_at=now(),
      pilot_reviewed_at=CASE WHEN $2='pilot_review' THEN now() ELSE pilot_reviewed_at END
      WHERE workspace_id=$1 AND provider_block=$2
      AND NOT EXISTS(SELECT 1 FROM intelligence_spend WHERE workspace_id=$1 AND kind='collection' AND actual_micros IS NULL AND reserved_micros>0)
      AND NOT EXISTS(SELECT 1 FROM intelligence_runs WHERE workspace_id=$1 AND status IN ('unknown','starting','running','importing'))`,
      [ws,v.expectedBlock]);
   if(!result.rowCount)throw new AssistantError('conflict','The provider block changed or a run or charge still needs reconciliation. Refresh to check.',409);
   await insertAuditLog(db,{workspaceId:ws,actorUserId:c.user.id,action:'intelligence.provider_resumed',targetType:'integration',
     metadata:{reason:v.expectedBlock,billingConfirmed:true,...pilot}});
 });
}
export async function salesEvent(c:DashboardContext,input:unknown) {
 return transaction(async db=>{await access(db,c,'write');return saveSalesEvent(db,c,input);});
}
export async function updateOpportunity(c:DashboardContext,input:unknown){const v=z.object({id:z.uuid(),revision:z.number().int(),status:z.enum(statuses).exclude(['converted']),draft:z.string().max(1200),notes:z.string().max(4000)}).parse(input);return transaction(async db=>{
 await access(db,c,'write');
 const r=await db.query(`WITH prev AS (
   SELECT id,status,${requesterDeclined} blocked FROM intelligence_opportunities o
   WHERE workspace_id=$1 AND id=$2 AND revision=$3 AND status<>'converted' FOR UPDATE
 ) UPDATE intelligence_opportunities o SET status=$4,draft=CASE WHEN prev.blocked THEN o.draft ELSE $5 END,notes=$6,revision=o.revision+1,updated_at=now()
   FROM prev WHERE prev.id=o.id RETURNING prev.status previous_status`,[c.workspace.id,v.id,v.revision,v.status,v.draft,v.notes]);
 if(!r.rowCount)throw new AssistantError('conflict','This opportunity changed. Refresh before saving.',409);
 // Saving notes on a historical record must never manufacture a new outcome.
 if(r.rows[0].previous_status!==v.status&&(v.status==='contacted'||v.status==='replied'))await salesReceipt(db,c,v.id,v.status);
 if(['dismissed','contacted','replied'].includes(v.status))await db.query("UPDATE intelligence_alerts SET status='cancelled' WHERE opportunity_id=$1 AND status='queued'",[v.id]);
 await insertAuditLog(db,{workspaceId:c.workspace.id,actorUserId:c.user.id,action:'intelligence.reviewed',targetType:'intelligence_opportunity',targetId:v.id,metadata:{status:v.status}});
 });}
export async function prospect(c:DashboardContext,input:unknown){const v=z.object({id:z.uuid(),revision:z.number().int().positive().optional(),leadId:z.uuid().optional(),name:z.string().trim().min(1).max(120).optional(),company:z.string().trim().max(200).default(''),email:z.union([z.email(),z.literal('')]).default(''),phone:z.string().max(30).default('')}).parse(input);const phone=v.phone?phoneSchema.parse(v.phone):null;return transaction(async db=>{
 await access(db,c,'write');await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['agency-sales:'+c.workspace.id]);
 const o=(await db.query('SELECT * FROM intelligence_opportunities WHERE workspace_id=$1 AND id=$2 FOR UPDATE',[c.workspace.id,v.id])).rows[0];if(!o)throw new AssistantError('not_found','Opportunity unavailable.',404);if(o.lead_id){
   if(v.leadId&&v.leadId!==o.lead_id)throw new AssistantError('conflict','Another prospect has already been linked. Refresh to review it.',409);
   return o.lead_id as string;
 }
 if((v.revision!==undefined||o.evidence_version>1)&&v.revision!==o.revision)throw new AssistantError('conflict','The opportunity changed. Refresh before linking a prospect.',409);
 let id=v.leadId;
 if(id){if(!(await db.query('SELECT 1 FROM leads WHERE workspace_id=$1 AND id=$2 AND anonymized_at IS NULL',[c.workspace.id,id])).rowCount)throw new AssistantError('not_found','Prospect unavailable.',404);}
 else {if(!v.name)throw new AssistantError('name','Confirm the contact’s name before creating a prospect.');
 // Match existing CRM identities regardless of platform. Ambiguous company matches
 // require a human to select the right prospect. Never join on an author's name.
 const existing=(await db.query(`SELECT id FROM leads WHERE workspace_id=$1 AND anonymized_at IS NULL AND (
     ($2<>'' AND lower(trim(email))=lower($2)) OR
     ($3::text[] IS NOT NULL AND regexp_replace(phone,'[^0-9]','','g')=ANY($3::text[])) OR
     (regexp_replace(lower($4::text),'[^[:alnum:]]','','g')<>'' AND
      regexp_replace(lower(organization),'[^[:alnum:]]','','g')=regexp_replace(lower($4::text),'[^[:alnum:]]','','g')))
     LIMIT 1`,[c.workspace.id,v.email,phone?[phone.replace(/\D/g,''),phone.replace(/^\+1/,'').replace(/\D/g,'')]:null,v.company])).rows[0];
 if(existing)throw new AssistantError('duplicate','A prospect already matches the company, email or phone. Search and confirm the correct CRM record before linking.',409);
 id=randomUUID();await db.query(`INSERT INTO leads(id,workspace_id,submission_id,source,status,name,organization,email,phone,owner_user_id,delivery_status,description) VALUES($1,$2,$3,'manual','new',$4,$5,$6,$7,$8,'not_configured',$9)`,[id,c.workspace.id,'intelligence:'+v.id,v.name,v.company,v.email||null,phone,c.user.id,`Public group opportunity: ${o.post_url}\n${o.notes}\nOriginal post: ${o.original_text}`]);}
 await db.query("UPDATE intelligence_opportunities SET lead_id=$3,status='converted',revision=revision+1,updated_at=now() WHERE workspace_id=$1 AND id=$2",[c.workspace.id,v.id,id]);
 await db.query("UPDATE intelligence_alerts SET status='cancelled' WHERE opportunity_id=$1 AND status='queued'",[v.id]);
 await salesReceipt(db,c,v.id,'converted');
 await insertAuditLog(db,{workspaceId:c.workspace.id,actorUserId:c.user.id,action:'intelligence.prospect_linked',targetType:'lead',targetId:id,metadata:{opportunityId:v.id,created:!v.leadId}});return id;
 });}
export async function searchProspects(c:DashboardContext,q:string){return transaction(async db=>{
 await access(db,c);
 const digits=q.replace(/\D/g,'');
 return (await db.query(`SELECT id,name,organization FROM leads WHERE workspace_id=$1 AND anonymized_at IS NULL AND (
   name ILIKE $2 OR organization ILIKE $2 OR email ILIKE $2 OR
   ($3::text IS NOT NULL AND regexp_replace(phone,'[^0-9]','','g') LIKE '%'||$3) OR
   (regexp_replace(lower($4::text),'[^[:alnum:]]','','g')<>'' AND
    regexp_replace(lower(organization),'[^[:alnum:]]','','g')=regexp_replace(lower($4::text),'[^[:alnum:]]','','g')))
   ORDER BY updated_at DESC LIMIT 20`,[c.workspace.id,'%'+q.trim().replace(/[\\%_]/g,'\\$&')+'%',digits.length>=10?digits.slice(-10):null,q]))
   .rows as {id:string;name:string;organization:string}[];
});}
