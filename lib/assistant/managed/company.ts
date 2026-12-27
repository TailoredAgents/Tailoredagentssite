import 'server-only';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {getSalesRecord} from '@/lib/sales/data';
import {salesTransaction} from '@/lib/sales/service';
import {getClientService} from '@/lib/client-services/service';
import {getStatement} from '@/lib/partners/service';
import {getDatabasePool,insertAuditLog} from '@/lib/dashboard/db';
import {asAssistant,requireScopes} from '../access';
import {principal,type Principal} from '../oauth';
import {AssistantError} from '../config';
import type {ChangeTool} from '../tools/changes';
import {calendarDigest} from './calendar';
import type {RecordView,Brief,Analysis} from './analysis';
import type {Job} from './queue';

const pin=z.object({workspace:z.uuid(),employee:z.string(),kind:z.enum(['opportunity','service','statement']),
 id:z.uuid(),sha256:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
type Pin=z.infer<typeof pin>;
export type CompanySource=Pick<Pin,'kind'|'id'|'sha256'>&{originalTitle?:string;version?:string};
const denied=()=>new AssistantError('record_changed','Record, source or access changed. Check the current record.',409);
function enrollment(p:Principal){
 const list=z.array(pin).max(40).parse(JSON.parse(process.env.TA_AGENT_COMPANY_RECORDS||'[]'))
  .filter(r=>r.workspace===p.context.workspace.id&&r.employee===p.context.user.id);
 if(list.length&&(!p.context.user.email.endsWith('@example.test')||list.length>8||new Set(list.map(r=>r.id)).size!==list.length))throw denied();
 return list;
}

// Construct a small allowlisted projection. Never pass service responses, addresses or account settings to the provider.
export async function projectRecord(c:Principal['context'],kind:Pin['kind'],id:string,originalTitle?:string){
 if(kind==='opportunity'){
  const o=await getSalesRecord(c,id);
  if(!o||o.ownerId!==c.user.id||o.business.anonymizedAt||o.closedAt)throw denied();
  const lines=[o.business.name+' — '+(originalTitle??o.title),'Stage: '+o.stage,
   ...o.tasks.filter(t=>t.ownerId===c.user.id).map(t=>[t.status,t.title,t.dueAt,t.notes].filter(Boolean).join(' | ')).sort(),
   ...o.channelPreferences.map(x=>x.channel+' '+x.status).sort()];
  return {lines,originalTitle:o.title};
 }
 if(kind==='service'){
  const {service,incidents}=await getClientService(c,id);
  if(service.owner_user_id!==c.user.id)throw denied();
  return {lines:[service.client_name+' — '+service.name,'Health: '+service.health,
   ...incidents.filter(i=>i.owner_user_id===c.user.id).map(i=>[i.status,i.title,i.next_action,i.due_at.toISOString()].join(' | '))]};
 }
 const {full,statement,items}=await getStatement(c,id);
 if(!full)throw denied();
 const money=(cents:number)=>'USD '+(Number(cents)/100).toFixed(2);
 return {lines:[statement.status+' statement total: '+money(statement.total_cents),
  ...items.map((i,n)=>'Entry '+(n+1)+' | '+i.earned_on+' | '+money(i.amount_cents))]};
}
export async function companyScope(p:Principal,db:PoolClient){
 const pins=enrollment(p);
 if(!pins.length)return;
 const sources:CompanySource[]=[];
 for(const {id,kind,sha256} of pins){
  const source:CompanySource={id,kind,sha256};
  if(kind==='opportunity'){
   const row=(await db.query('SELECT title,extract(epoch from updated_at)::text version FROM crm_opportunities WHERE workspace_id=$1 AND id=$2',[p.context.workspace.id,id])).rows[0];
   if(!row)throw denied();
   source.originalTitle=row.title;
   source.version=row.version;
  }
  sources.push(source);
 }
 await companyRecords(p,sources);
 return sources;
}
export async function companyRecords(p:Principal,sources:CompanySource[],display=false):Promise<RecordView[]>{
 return asAssistant(p,['operations:read'],false,async fresh=>{
  const allowed=enrollment(fresh);
  const records:RecordView[]=[];
  for(const {id,kind,sha256,originalTitle} of sources){
   if(!allowed.some(x=>x.id===id&&x.kind===kind&&x.sha256===sha256))throw denied();
   const {lines}=await projectRecord(fresh.context,kind,id,display?originalTitle:undefined);
   if(calendarDigest(lines)!==sha256||lines.join('').length>4000||lines.some(l=>l.length>2000))throw denied();
   records.push({id,kind,title:kind,lines,hash:sha256,revision:1,partial:false});
  }
  return records;
 });
}

const revision=z.object({opportunityId:z.uuid(),title:z.string().trim().min(2).max(200)}).strict();
export type Revision=z.infer<typeof revision>;
export function proposedRevision(output:string,evidence:Analysis,sources:CompanySource[]){
 const change=revision.nullable().parse(JSON.parse(output).revision);
 if(!change)return;
 if(!sources.some(s=>s.kind==='opportunity'&&s.id===change.opportunityId&&s.originalTitle!==change.title)||
    !evidence.references.some(r=>r.id===change.opportunityId&&r.line===0))throw denied();
 return change;
}
const input=revision.extend({turnId:z.uuid()}).strict();
const scopes=['operations:read','operations:write','meetings:read'] as const;
export async function stageRevision(db:PoolClient,p:Principal,job:Job,v:Revision){
 await companyRecords(p,job.brief!.company!);
 const {prepareAction}=await import('../actions');
 const a=await prepareAction(p,renameChange.name,{...v,turnId:job.turn_id},'rename-'+job.turn_id,db);
 return a.id;
}
export const renameChange:ChangeTool={
 name:'rename_managed_opportunity',title:'Rename sales opportunity',description:'Change only the opportunity title.',
 reviewRequired:true,scopes:[...scopes],schema:input,
 async run(p,raw){
  const v=input.parse(raw);
  const actionId=await salesTransaction(p.context,async db=>{
   const fresh=await principal((await db.query('SELECT * FROM assistant_grants WHERE id=$1 FOR SHARE',[p.grantId])).rows[0],db);
   requireScopes(fresh,[...scopes],true);
   if(process.env.TA_AGENT_MEETING_ENABLED!=='true'||process.env.TA_AGENT_ANALYSIS_ENABLED!=='true'||
      process.env.TA_AGENT_MEETING_STOP==='true'||process.env.ASSISTANT_CHAT_ENABLED==='false')throw denied();
   const row=(await db.query(`SELECT t.engine_state->'brief' brief,h.id thread,a.id FROM assistant_managed_turns t
    JOIN assistant_chat_threads h ON h.id=t.thread_id JOIN assistant_meeting_runs r ON r.turn_id=t.id
    JOIN assistant_actions a ON a.id::text=r.evidence->>'companyReview' AND a.grant_id=t.grant_id
    WHERE h.workspace_id=$1 AND h.user_id=$2 AND t.id=$3 AND t.grant_id=$4 AND t.status='completed'
    AND a.idempotency_key=$5 AND a.status='running' AND a.execution_authority='dashboard' AND a.tool=$6 FOR UPDATE OF h`,
    [fresh.context.workspace.id,fresh.context.user.id,v.turnId,p.grantId,'rename-'+v.turnId,renameChange.name])).rows[0];
   const brief:Brief=row?.brief;
   const source=brief?.company?.find(s=>s.id===v.opportunityId&&s.kind==='opportunity');
   if(!brief?.company||!source?.version)throw denied();
   const latest=await db.query('SELECT id FROM assistant_chat_turns WHERE thread_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1',[row.thread]);
   if(latest.rows[0]?.id!==v.turnId)throw denied();
   await db.query('SELECT id FROM meetings WHERE id=ANY($1::uuid[]) ORDER BY id FOR SHARE',[brief.sources.map(s=>s.meeting_id)]);
   const {readMeeting}=await import('./meeting');
   for(const m of brief.sources)await readMeeting(fresh,m.meeting_id,m);
   await companyRecords(fresh,brief.company);
   const changed=await db.query(`UPDATE crm_opportunities SET title=$1,updated_at=now()
    WHERE workspace_id=$2 AND id=$3 AND owner_user_id=$4 AND closed_at IS NULL AND extract(epoch from updated_at)=$5::numeric`,
    [v.title,fresh.context.workspace.id,v.opportunityId,fresh.context.user.id,source.version]);
   if(!changed.rowCount)throw denied();
   await insertAuditLog(db,{workspaceId:fresh.context.workspace.id,actorUserId:fresh.context.user.id,action:'sales.opportunity.renamed',
    targetType:'sales_opportunity',targetId:v.opportunityId,metadata:{actionId:row.id}});
   return row.id;
  });
  const saved=await getSalesRecord(p.context,v.opportunityId);
  const audited=await getDatabasePool().query(`SELECT 1 FROM audit_logs WHERE workspace_id=$1 AND target_id=$2
   AND action='sales.opportunity.renamed' AND metadata->>'actionId'=$3`,[p.context.workspace.id,v.opportunityId,actionId]);
  if(saved?.title!==v.title||!audited.rowCount)throw Error('Check the opportunity and audit before retrying.');
  return {opportunityId:v.opportunityId,title:v.title,verified:true};
 },
};
