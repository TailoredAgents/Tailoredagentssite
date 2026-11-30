import 'server-only';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {PoolClient} from 'pg';
import type {DashboardContext} from '@/lib/dashboard/data';
import {getDatabasePool,insertAuditLog} from '@/lib/dashboard/db';
import {AssistantError} from '@/lib/assistant/config';
import {phoneSchema} from '@/lib/sms/validation';
import {getTwilioConfiguration} from '@/lib/twilio/config';
import {facebookUrl,statuses,type Post,type Qualification} from './contract';

export const defaults={enabled:false,alerts_enabled:false,monthly_limit_micros:50_000_000,minimum_score:80,interval_minutes:360,recipient_user_id:'',recipient_phone:'',focus:'Custom AI agents, business automation, connected software, integrations, websites and referral or white-label partnerships.'};
export type Settings=typeof defaults;
export type Opportunity={id:string;source_id:string;post_url:string;original_text:string;author_name:string;author_id:string;comments:Post['comments'];posted_at:string|null;time_verified:boolean;qualification_status:string;qualification:Qualification|null;score:number|null;error_code:string|null;status:typeof statuses[number];draft:string;notes:string;revision:number;lead_id:string|null;created_at:string;source_name:string;alert_status:string|null;alert_cost_micros:number|null;alert_cost_error:string|null};
export async function transaction<T>(fn:(db:PoolClient)=>Promise<T>){const db=await getDatabasePool().connect();try{await db.query('BEGIN');const result=await fn(db);await db.query('COMMIT');return result;}catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}}
export async function access(db:PoolClient,c:DashboardContext,level:'read'|'write'|'admin'='read'){
 const role=(await db.query(`SELECT m.role FROM workspace_memberships m JOIN workspaces w ON w.id=m.workspace_id WHERE m.workspace_id=$1 AND m.user_id=$2 AND m.status='active' AND w.status='active' FOR SHARE OF m,w`,[c.workspace.id,c.user.id])).rows[0]?.role;
 if(!role||level==='write'&&!['owner','admin','member'].includes(role)||level==='admin'&&!['owner','admin'].includes(role))throw new AssistantError('access_denied','Your workspace access does not allow this action.',403);return role as string;
}
export async function lockSettings(db:PoolClient,ws:string){await db.query('INSERT INTO intelligence_settings(workspace_id,interval_minutes) VALUES($1,360) ON CONFLICT DO NOTHING',[ws]);return (await db.query('SELECT * FROM intelligence_settings WHERE workspace_id=$1 FOR UPDATE',[ws])).rows[0] as Settings;}
/** All paid lanes lock the same workspace row before reserving. Unknown costs stay reserved. */
export async function reserve(db:PoolClient,ws:string,kind:'collection'|'ai'|'sms',micros:number){
 const s=await lockSettings(db,ws);const used=Number((await db.query("SELECT COALESCE(sum(reserved_micros),0) total FROM intelligence_spend WHERE workspace_id=$1 AND month=date_trunc('month',now() AT TIME ZONE 'America/New_York')::date",[ws])).rows[0].total);
 const dailyUsed=Number((await db.query("SELECT COALESCE(sum(reserved_micros),0) total FROM intelligence_spend WHERE workspace_id=$1 AND created_at >= ((now() AT TIME ZONE 'America/New_York')::date AT TIME ZONE 'America/New_York')",[ws])).rows[0]?.total??0);
 if(!s.enabled||dailyUsed+micros>1500000||used+micros>Number(s.monthly_limit_micros))return null;const id=randomUUID();await db.query("INSERT INTO intelligence_spend(id,workspace_id,month,kind,reserved_micros) VALUES($1,$2,date_trunc('month',now() AT TIME ZONE 'America/New_York')::date,$3,$4)",[id,ws,kind,micros]);return id;
}
export async function workspace(c:DashboardContext,page=1,filter='active',selected?:string){return transaction(async db=>{
 const role=await access(db,c),ws=c.workspace.id,admin=['owner','admin'].includes(role);
 const saved=(await db.query('SELECT * FROM intelligence_settings WHERE workspace_id=$1',[ws])).rows[0];
 const previous=admin?(await db.query('SELECT user_id,phone FROM sms_alert_settings WHERE workspace_id=$1',[ws])).rows[0]:null;
 const settings:Settings={...defaults,...saved,monthly_limit_micros:Number(saved?.monthly_limit_micros??defaults.monthly_limit_micros),recipient_user_id:admin?(saved?.recipient_user_id??previous?.user_id??''):'',recipient_phone:admin?(saved?.recipient_phone??previous?.phone??''):''};
 const where=filter==='active'?"o.status NOT IN ('dismissed','converted') AND (o.qualification IS NULL OR o.qualification->>'category'<>'irrelevant')":filter==='all'?'true':'o.status=$2';
 const args=filter==='active'||filter==='all'?[ws]:[ws,filter];
 const select=`SELECT o.*,s.name source_name,a.status alert_status,sp.actual_micros alert_cost_micros,a.cost_error_code alert_cost_error FROM intelligence_opportunities o JOIN intelligence_sources s ON s.id=o.source_id AND s.workspace_id=o.workspace_id LEFT JOIN intelligence_alerts a ON a.opportunity_id=o.id LEFT JOIN intelligence_spend sp ON sp.id=a.spend_id AND sp.workspace_id=o.workspace_id`;
 const items=(await db.query(`${select} WHERE o.workspace_id=$1 AND ${where} ORDER BY o.score DESC NULLS LAST,o.created_at DESC,o.id LIMIT 30 OFFSET $${args.length+1}`,[...args,(page-1)*30])).rows;
 const detail=selected?(await db.query(`${select} WHERE o.workspace_id=$1 AND o.id=$2`,[ws,selected])).rows[0]??null:null;
 const count=Number((await db.query(`SELECT count(*) n FROM intelligence_opportunities o WHERE o.workspace_id=$1 AND ${where}`,args)).rows[0].n);
 const sources=(await db.query('SELECT id,url,name,enabled FROM intelligence_sources WHERE workspace_id=$1 ORDER BY created_at,id',[ws])).rows as {id:string;url:string;name:string;enabled:boolean}[];
 const runs=(await db.query('SELECT id,status,imported,new_posts,duplicate_posts,lookback_hours,error_code,created_at,provider_id FROM intelligence_runs WHERE workspace_id=$1 ORDER BY created_at DESC LIMIT 8',[ws])).rows;
 const spend=(await db.query("SELECT COALESCE(sum(reserved_micros),0) total,COALESCE(sum(actual_micros),0) confirmed,COALESCE(sum(reserved_micros) FILTER(WHERE actual_micros IS NULL),0) pending FROM intelligence_spend WHERE workspace_id=$1 AND month=date_trunc('month',now() AT TIME ZONE 'America/New_York')::date",[ws])).rows[0];
 const used=Number(spend.total)/1e6,confirmed=Number(spend.confirmed)/1e6,pending=Number(spend.pending)/1e6;
 const members=admin?(await db.query(`SELECT u.id,u.name FROM "user" u JOIN workspace_memberships m ON m.user_id=u.id WHERE m.workspace_id=$1 AND m.status='active' ORDER BY u.name`,[ws])).rows as {id:string;name:string}[]:[];
 const dailyUsed=Number((await db.query("SELECT COALESCE(sum(reserved_micros),0) total FROM intelligence_spend WHERE workspace_id=$1 AND created_at >= ((now() AT TIME ZONE 'America/New_York')::date AT TIME ZONE 'America/New_York')",[ws])).rows[0]?.total??0)/1e6;
 return {dailyLimit:1.5,dailyUsed,settings,items:JSON.parse(JSON.stringify(items)) as Opportunity[],detail:detail?JSON.parse(JSON.stringify(detail)) as Opportunity:null,count,sources,runs:JSON.parse(JSON.stringify(runs)) as {id:string;status:string;imported:number;new_posts:number|null;duplicate_posts:number|null;lookback_hours:number;error_code:string|null;created_at:string;provider_id:string|null}[],used,confirmed,pending,members,admin,canEdit:role!=='viewer',configured:{worker:process.env.LEAD_INTELLIGENCE_ENABLED==='true',apify:!!process.env.APIFY_API_TOKEN?.trim(),ai:!!process.env.OPENAI_API_KEY?.trim(),sms:getTwilioConfiguration().enabled}};
});}
export type Workspace=Awaited<ReturnType<typeof workspace>>;
const settingsSchema=z.object({enabled:z.boolean(),alerts_enabled:z.boolean(),monthly_limit_micros:z.number().int().min(0).max(50_000_000),minimum_score:z.number().int().min(0).max(100),interval_minutes:z.number().int().min(30).max(1440),recipient_user_id:z.string().max(200),recipient_phone:z.string().max(30),focus:z.string().trim().min(10).max(1500)});
export async function saveSettings(c:DashboardContext,input:unknown){const v=settingsSchema.parse(input);if(v.recipient_phone)v.recipient_phone=phoneSchema.parse(v.recipient_phone);return transaction(async db=>{
 await access(db,c,'admin');await lockSettings(db,c.workspace.id);
 if(v.alerts_enabled&&(!v.recipient_user_id||!v.recipient_phone))throw new AssistantError('recipient','Choose your receiving account and mobile number.');
 if(v.recipient_user_id&&!(await db.query("SELECT 1 FROM workspace_memberships WHERE workspace_id=$1 AND user_id=$2 AND status='active' FOR SHARE",[c.workspace.id,v.recipient_user_id])).rowCount)throw new AssistantError('recipient','Choose an active teammate.');
 if(v.recipient_phone&&v.recipient_phone===getTwilioConfiguration().phoneNumber)throw new AssistantError('recipient','Use your mobile number, not the business sending number.');
 if(v.enabled&&(process.env.LEAD_INTELLIGENCE_ENABLED!=='true'||!process.env.APIFY_API_TOKEN?.trim()||!process.env.OPENAI_API_KEY?.trim()))throw new AssistantError('setup','Finish the server configuration before turning collection on.');
 if(v.enabled&&!(await db.query('SELECT 1 FROM intelligence_sources WHERE workspace_id=$1 AND enabled',[c.workspace.id])).rowCount)throw new AssistantError('sources','Add at least one public group first.');
 await db.query(`UPDATE intelligence_settings SET enabled=$2,alerts_enabled=$3,monthly_limit_micros=$4,minimum_score=$5,interval_minutes=$6,recipient_user_id=NULLIF($7,''),recipient_phone=$8,focus=$9,next_run_at=CASE WHEN interval_minutes<>$6 OR (NOT enabled AND $2) THEN LEAST(next_run_at,now()) ELSE next_run_at END,updated_at=now() WHERE workspace_id=$1`,[c.workspace.id,v.enabled,v.alerts_enabled,v.monthly_limit_micros,v.minimum_score,v.interval_minutes,v.recipient_user_id,v.recipient_phone,v.focus]);
 await db.query(`UPDATE intelligence_alerts SET status='cancelled',updated_at=now() WHERE workspace_id=$1 AND status='queued' AND (NOT $2 OR NOT $3 OR recipient_user_id<>$4 OR recipient_phone<>$5)`,[c.workspace.id,v.enabled,v.alerts_enabled,v.recipient_user_id,v.recipient_phone]);
 await insertAuditLog(db,{workspaceId:c.workspace.id,actorUserId:c.user.id,action:'intelligence.settings_saved',targetType:'integration',metadata:{enabled:v.enabled,alerts:v.alerts_enabled,limit:v.monthly_limit_micros}});
 });}
export async function source(c:DashboardContext,input:unknown){const v=z.object({id:z.uuid().optional(),url:z.string().max(300),name:z.string().trim().min(1).max(100),enabled:z.boolean()}).parse(input);let url:string;try{url=facebookUrl(v.url,true);}catch{throw new AssistantError('source','Enter a direct public Facebook group URL.');}return transaction(async db=>{
 await access(db,c,'admin');await lockSettings(db,c.workspace.id);
 if(v.id){const r=await db.query('UPDATE intelligence_sources SET name=$3,enabled=$4 WHERE workspace_id=$1 AND id=$2 RETURNING id',[c.workspace.id,v.id,v.name,v.enabled]);if(!r.rowCount)throw new AssistantError('not_found','Group unavailable.',404);await insertAuditLog(db,{workspaceId:c.workspace.id,actorUserId:c.user.id,action:'intelligence.source_updated',targetType:'intelligence_source',targetId:v.id,metadata:{enabled:v.enabled}});return;}
 const n=Number((await db.query('SELECT count(*) n FROM intelligence_sources WHERE workspace_id=$1',[c.workspace.id])).rows[0].n);if(n>=25)throw new AssistantError('limit','The pilot supports up to 25 groups.');
 await db.query('INSERT INTO intelligence_sources(id,workspace_id,url,name,enabled) VALUES($1,$2,$3,$4,$5) ON CONFLICT(workspace_id,url) DO NOTHING',[randomUUID(),c.workspace.id,url,v.name,v.enabled]);
 await insertAuditLog(db,{workspaceId:c.workspace.id,actorUserId:c.user.id,action:'intelligence.source_added',targetType:'intelligence_source'});
 });}
export async function updateOpportunity(c:DashboardContext,input:unknown){const v=z.object({id:z.uuid(),revision:z.number().int(),status:z.enum(statuses).exclude(['converted']),draft:z.string().max(1200),notes:z.string().max(4000)}).parse(input);return transaction(async db=>{
 await access(db,c,'write');const r=await db.query(`UPDATE intelligence_opportunities SET status=$4,draft=$5,notes=$6,revision=revision+1,updated_at=now() WHERE workspace_id=$1 AND id=$2 AND revision=$3 AND status<>'converted' RETURNING id`,[c.workspace.id,v.id,v.revision,v.status,v.draft,v.notes]);if(!r.rowCount)throw new AssistantError('conflict','This opportunity changed. Refresh before saving.',409);
 if(v.status==='dismissed')await db.query("UPDATE intelligence_alerts SET status='cancelled' WHERE opportunity_id=$1 AND status='queued'",[v.id]);
 await insertAuditLog(db,{workspaceId:c.workspace.id,actorUserId:c.user.id,action:'intelligence.reviewed',targetType:'intelligence_opportunity',targetId:v.id,metadata:{status:v.status}});
 });}
export async function prospect(c:DashboardContext,input:unknown){const v=z.object({id:z.uuid(),leadId:z.uuid().optional(),name:z.string().trim().min(1).max(120).optional(),company:z.string().trim().max(200).default(''),email:z.union([z.email(),z.literal('')]).default(''),phone:z.string().max(30).default('')}).parse(input);const phone=v.phone?phoneSchema.parse(v.phone):null;return transaction(async db=>{
 await access(db,c,'write');await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',['agency-sales:'+c.workspace.id]);
 const o=(await db.query('SELECT * FROM intelligence_opportunities WHERE workspace_id=$1 AND id=$2 FOR UPDATE',[c.workspace.id,v.id])).rows[0];if(!o)throw new AssistantError('not_found','Opportunity unavailable.',404);if(o.lead_id)return o.lead_id as string;
 let id=v.leadId;
 if(id){if(!(await db.query('SELECT 1 FROM leads WHERE workspace_id=$1 AND id=$2 AND anonymized_at IS NULL',[c.workspace.id,id])).rowCount)throw new AssistantError('not_found','Prospect unavailable.',404);}
 else {if(!v.name)throw new AssistantError('name','Confirm the contact’s name before creating a prospect.');
 const existing=(await db.query(`SELECT id FROM leads WHERE workspace_id=$1 AND anonymized_at IS NULL AND (($2<>'' AND lower(email)=lower($2)) OR ($3::text IS NOT NULL AND regexp_replace(phone,'[^0-9]','','g')=regexp_replace($3,'[^0-9]','','g'))) LIMIT 1`,[c.workspace.id,v.email,phone])).rows[0];if(existing)throw new AssistantError('duplicate','A prospect already has this email or phone. Link the existing prospect instead.',409);
 id=randomUUID();await db.query(`INSERT INTO leads(id,workspace_id,submission_id,source,status,name,organization,email,phone,owner_user_id,delivery_status,description) VALUES($1,$2,$3,'manual','new',$4,$5,$6,$7,$8,'not_configured',$9)`,[id,c.workspace.id,'intelligence:'+v.id,v.name,v.company,v.email||null,phone,c.user.id,`Public group opportunity: ${o.post_url}\n${o.notes}\nOriginal post: ${o.original_text}`]);}
 await db.query("UPDATE intelligence_opportunities SET lead_id=$3,status='converted',revision=revision+1,updated_at=now() WHERE workspace_id=$1 AND id=$2",[c.workspace.id,v.id,id]);
 await db.query("UPDATE intelligence_alerts SET status='cancelled' WHERE opportunity_id=$1 AND status='queued'",[v.id]);
 await insertAuditLog(db,{workspaceId:c.workspace.id,actorUserId:c.user.id,action:'intelligence.prospect_linked',targetType:'lead',targetId:id,metadata:{opportunityId:v.id,created:!v.leadId}});return id;
 });}
export async function searchProspects(c:DashboardContext,q:string){return transaction(async db=>{await access(db,c);return (await db.query(`SELECT id,name,organization FROM leads WHERE workspace_id=$1 AND anonymized_at IS NULL AND (name ILIKE $2 OR organization ILIKE $2 OR email ILIKE $2) ORDER BY updated_at DESC LIMIT 20`,[c.workspace.id,'%'+q.replace(/[\\%_]/g,'\\$&')+'%'])).rows as {id:string;name:string;organization:string}[];});}
