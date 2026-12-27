import 'server-only';
import {createHash,randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {getDatabasePool} from '@/lib/dashboard/db';
import {booking,bookingInput,bookingRecords,bookingScope,saveBooking,selection,verifiedBooking,type BookingScope,type BookingProposal} from './bookings';
import {lockCalendar} from '@/lib/booking/calendar';
import {handoff,handoffInput,teamScope,teamRecords,publishHandoff,verifyHandoff,type TeamScope,type HandoffProposal} from './handoffs';
import {getHandoff} from '@/lib/relationships/handoffs';
import {getLead} from '@/lib/operations/data';
import {setProspectStep} from '@/lib/operations/service';
import {requireScopes} from '../access';
import {AssistantError} from '../config';
import {principal,type Principal} from '../oauth';
import type {ChangeTool} from '../tools/changes';
import type {Brief,RecordView,Analysis} from './analysis';
import type {Job} from './queue';

const pins=z.array(z.object({workspace:z.uuid(),employee:z.string(),id:z.uuid(),descriptionLength:z.number().int().positive().max(3000).optional(),sha256:z.string().regex(/^[a-f0-9]{64}$/)}).strict()).max(40);
const scopes=['operations:read','operations:write','meetings:read'] as const;
const unavailable=()=>new AssistantError('prospect_changed','The prospect, source or permission changed. Check the record before continuing.',409);
const digest=(lines:string[])=>createHash('sha256').update(JSON.stringify(lines)).digest('hex');
type Ref={id:string;hash:string;version:string};
export type ProspectScope={booking?:BookingScope;team?:TeamScope;refs:Ref[];direct:boolean};
export type ProspectReceipt={slotId?:string;handoffId?:string;id:string;leadId:string;direct:boolean};
export const step=z.object({leadId:z.uuid(),nextAction:z.string().trim().min(2).max(300),nextActionAt:z.iso.date()}).strict();
export type Step=z.infer<typeof step>|HandoffProposal|BookingProposal;

function enrollment(p:Principal){
 if(!process.env.TA_AGENT_PROSPECTS)return [];
 const rows=pins.parse(JSON.parse(process.env.TA_AGENT_PROSPECTS))
  .filter(r=>r.employee===p.context.user.id&&r.workspace===p.context.workspace.id);
 if(rows.length&&(!p.context.user.email.endsWith('@example.test')||new Set(rows.map(r=>r.id)).size!==rows.length||rows.length>8))throw unavailable();
 return rows;
}
export function prospectPilot(p:Principal){return enrollment(p).length>0;}

async function snapshot(p:Principal,db:Pick<PoolClient,'query'>=getDatabasePool()){
 requireScopes(p,[...scopes],true);
 if(!prospectPilot(p)||process.env.TA_AGENT_MEETING_ENABLED!=='true'||process.env.TA_AGENT_ANALYSIS_ENABLED!=='true'||
    process.env.TA_AGENT_MEETING_STOP==='true'||process.env.ASSISTANT_CHAT_ENABLED==='false')throw unavailable();
 const refs:Ref[]=[],records:RecordView[]=[];
 for(const pin of enrollment(p)){
  // Only these pinned fields can leave the fictional workspace. Keep PostgreSQL's
  // full timestamp precision for the write guard, independent of JS Date rounding.
  const row=(await db.query(`SELECT name,organization,description,extract(epoch from updated_at)::text version
   FROM leads WHERE workspace_id=$1 AND id=$2 AND anonymized_at IS NULL AND status NOT IN ('won','lost','archived')`,
   [p.context.workspace.id,pin.id])).rows[0];
  if(!row)throw unavailable();
  // The calendar appends notes after every save. Only the approved text
  // prefix participates in this pilot, and its digest still has to match.
  const lines=[row.name+' — '+row.organization,...(row.description||'').slice(0,pin.descriptionLength).split(/\r?\n/).filter(Boolean)];
  const hash=digest(lines);
  if(hash!==pin.sha256||lines.join('').length>3000)throw unavailable();
  refs.push({id:pin.id,hash,version:row.version});
  records.push({id:pin.id,kind:'lead',title:row.organization,lines,hash,revision:1,partial:false});
 }
 return {refs,records};
}
export async function prospectScope(p:Principal,thread:string,db:PoolClient){
 if(!prospectPilot(p))return;
 const {refs}=await snapshot(p,db);
 const team=await teamScope(p,thread,db);
 const booking=await bookingScope(p,db,refs.map(r=>r.id));
 if(booking&&(team||enrollment(p).some(pin=>!pin.descriptionLength)))throw unavailable();
 return {refs,direct:p.directActions,team,booking};
}
export async function prospectRecords(p:Principal,scope:ProspectScope,display=false,db?:PoolClient,committing=false){
 const {refs,records}=await snapshot(p,db);
 if(refs.length!==scope.refs.length||refs.some(({id,hash,version},i)=>{
  const prior=scope.refs[i];
  return prior.id!==id||prior.hash!==hash||!display&&prior.version!==version;
 }))throw unavailable();
 if(scope.booking)records.push(...await bookingRecords(p,scope.booking,records,display||committing,db));
 if(scope.team)records.push(...await teamRecords(p,scope.team,records,display,db));
 return records;
}

export function proposedStep(text:string,evidence:Analysis,scope:ProspectScope){
 const data=JSON.parse(text);
 const proposal=scope.team?handoff.nullable().parse(data.handoff):null;
 const update=step.nullable().parse(data.nextStep);
 if(proposal&&(update||!scope.team?.members.some(m=>m.ref===proposal.recipientRef)||
    !evidence.references.some(r=>r.id===proposal.recipientRef)))throw unavailable();
 const appointment=scope.booking?booking.nullable().parse(data.booking):null;
 if(appointment){
  if(!scope.booking||proposal||update)throw unavailable();
  selection(scope.booking,appointment,evidence);
 }
 const change=appointment??proposal??update;
 if(!change)return;
 if(!scope.refs.some(r=>r.id===change.leadId)||!evidence.references.some(r=>r.id===change.leadId))throw unavailable();
 return change;
}

// Prepare the exact proposal inside the worker's lease transaction. A lost lease
// cannot leave a review behind. The model never sets the revision or authority.
export async function stageStep(db:PoolClient,p:Principal,job:Job,change:Step){
 const scope=job.brief!.prospects!;
 await prospectRecords(p,scope,false,db);
 const ref=scope.refs.find(r=>r.id===change.leadId);
 if(!ref||scope.direct!==p.directActions)throw unavailable();
 const {prepareAction}=await import('../actions');
 if('slotId' in change){
  if(!scope.booking)throw unavailable();
  const action=await prepareAction(p,bookingChange.name,{...change,...selection(scope.booking,change),
   turnId:job.turn_id,version:ref.version},'prospect-'+job.turn_id,db);
  return {id:action.id,leadId:ref.id,slotId:change.slotId,direct:scope.direct};
 }
 if('recipientRef' in change){
  const member=scope.team?.members.find(m=>m.ref===change.recipientRef);
  if(!member)throw unavailable();
  const requestId=randomUUID();
  const action=await prepareAction(p,handoffChange.name,{...change,turnId:job.turn_id,version:ref.version,
   requestId,recipientUserId:member.recipient},'prospect-'+job.turn_id,db);
  return {id:action.id,leadId:ref.id,direct:false,handoffId:requestId};
 }
 const action=await prepareAction(p,prospectChange.name,{...change,turnId:job.turn_id,version:ref.version},
  'prospect-'+job.turn_id,db);
 return {id:action.id,leadId:ref.id,direct:scope.direct};
}

const input=step.extend({turnId:z.uuid(),version:z.string().regex(/^\d+(\.\d+)?$/)}).strict();
export const prospectChange:ChangeTool={
 name:'set_prospect_next_step',title:'Set prospect next step',description:'Change only the next step and due date.',
 scopes:[...scopes],schema:input,
 run:(p,raw)=>commitChange(p,input.parse(raw)),
};
export const handoffChange:ChangeTool={
 name:'share_prospect_handoff',title:'Review prospect handoff',description:'Share a next step with an active teammate.',
 reviewRequired:true,scopes:[...scopes],schema:handoffInput,
 run:(p,raw)=>commitChange(p,handoffInput.parse(raw)),
};
export const bookingChange:ChangeTool={
 name:'schedule_prospect_consultation',title:'Schedule phone consultation',description:'Book or move one consultation without sending a message.',
 scopes:[...scopes],schema:bookingInput,
 run:(p,raw)=>commitChange(p,bookingInput.parse(raw)),
};
async function commitChange(p:Principal,v:z.infer<typeof input>|z.infer<typeof handoffInput>|z.infer<typeof bookingInput>){
  let actionId:string;
  const db=await getDatabasePool().connect();
  let result;
  try{
   await db.query('BEGIN');
   const fresh=await principal((await db.query('SELECT * FROM assistant_grants WHERE id=$1 FOR SHARE',[p.grantId])).rows[0],db);
   const row=(await db.query(`SELECT t.engine_state->'brief' brief,r.evidence->'prospect' receipt,a.id action_id,a.execution_authority,a.tool
    FROM assistant_managed_turns t JOIN assistant_chat_threads h ON h.id=t.thread_id
    JOIN assistant_meeting_runs r ON r.turn_id=t.id JOIN assistant_actions a ON a.idempotency_key=$5 AND a.id::text=r.evidence#>>'{prospect,id}'
    WHERE h.workspace_id=$1 AND h.user_id=$2 AND t.id=$3 AND t.grant_id=$4 AND t.status='completed'
    AND a.grant_id=t.grant_id AND a.status='running' FOR UPDATE OF h`,
    [fresh.context.workspace.id,fresh.context.user.id,v.turnId,p.grantId,'prospect-'+v.turnId])).rows[0];
   const brief:Brief=row?.brief;
   const delegated=row?.execution_authority==='delegated';
   if(!brief?.prospects||!row.action_id||row.receipt.leadId!==v.leadId||
     delegated&&(!fresh.directActions||!brief.prospects.direct||process.env.OPERATIONS_ASSISTANT_DIRECT_ENABLED==='false'))throw unavailable();
   const latest=await db.query(`SELECT id FROM assistant_chat_turns WHERE thread_id=(SELECT thread_id FROM assistant_chat_turns WHERE id=$1)
    ORDER BY created_at DESC,id DESC LIMIT 1`,[v.turnId]);
   if(latest.rows[0]?.id!==v.turnId)throw unavailable();
   await db.query('SELECT id FROM meetings WHERE id=ANY($1::uuid[]) ORDER BY id FOR SHARE',[brief.sources.map(s=>s.meeting_id)]);
   actionId=row.action_id;
   if('slotId' in v)await lockCalendar(db,fresh.context.workspace.id);
   await db.query('SELECT id FROM leads WHERE workspace_id=$1 AND id=ANY($2::uuid[]) ORDER BY id FOR UPDATE',
    [fresh.context.workspace.id,brief.prospects.refs.map(r=>r.id)]);
   const {readMeeting}=await import('./meeting');
   for(const ref of brief.sources)await readMeeting(fresh,ref.meeting_id,ref);
   await prospectRecords(fresh,brief.prospects,false,db,true);
   if('slotId' in v){
    if(!brief.prospects.booking||row.tool!==bookingChange.name||row.receipt.slotId!==v.slotId)throw unavailable();
    result=await saveBooking(db,fresh,brief.prospects.booking,v,actionId);
   }else if('requestId' in v){
    if(delegated||row.tool!==handoffChange.name||!brief.prospects.team||row.receipt.handoffId!==v.requestId)throw unavailable();
    result=await publishHandoff(db,fresh,brief.prospects.team,v);
   }else{
    if(row.tool!==prospectChange.name)throw unavailable();
    result=await setProspectStep(db,fresh.context,v,row.action_id);
   }
   if(!result)throw unavailable();
   await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK');throw e;}
  finally{db.release();}
  // Verify the committed state outside the write transaction, even with no
  // open browser. A missing readback is uncertain and must never be replayed.
  if('slotId' in v){
   if(!await verifiedBooking(p,actionId))throw Error('Check the calendar and audit trail before retrying.');
   return result;
  }
  if('requestId' in v){
   await verifyHandoff(p,v);
   return result;
  }
  const verified=await getDatabasePool().query(`SELECT 1 FROM leads l
   JOIN audit_logs a ON a.workspace_id=l.workspace_id AND a.target_id=l.id::text
   JOIN assistant_actions r ON r.id::text=a.metadata->>'actionId'
   WHERE l.workspace_id=$1 AND l.id=$2 AND l.next_action=$3 AND l.next_action_at=$4
   AND a.actor_user_id=$5 AND a.action='lead.updated' AND r.grant_id=$6 AND r.idempotency_key=$7`,
   [p.context.workspace.id,v.leadId,v.nextAction,v.nextActionAt+'T12:00:00.000Z',p.context.user.id,p.grantId,'prospect-'+v.turnId]);
  if(verified.rowCount!==1)throw Error('Check the prospect and its audit trail before retrying.');
  return result;
}

// The answer and action have separate lifetimes. Only live record and audit
// readback can label a step as saved. A later edit is never silently undone.
export async function stepStatus(p:Principal,receipt:ProspectReceipt){
 const {readAction}=await import('../actions');
 const action=await readAction(p,receipt.id);
 if(action.status==='awaiting_approval')return action.expiresAt<=new Date()?'Expired':'Needs your review';
 if(action.status==='failed'||action.status==='cancelled')return 'Not applied';
 if(action.status!=='succeeded')return 'Check the outcome';
 if(receipt.slotId)return await verifiedBooking(p,receipt.id)??'Booking changed';
 if(receipt.handoffId){
  const item=await getHandoff(p.context,receipt.handoffId);
  if(item.target_id!==receipt.leadId||item.created_by!==p.context.user.id)throw unavailable();
  return {pending:'Awaiting acceptance',accepted:'Handoff accepted',completed:'Handoff completed',cancelled:'Handoff cancelled'}[item.status];
 }
 const lead=await getLead(p.context,receipt.leadId);
 const audit=await getDatabasePool().query(`SELECT 1 FROM audit_logs l JOIN assistant_actions a ON a.id=$1
  WHERE l.workspace_id=$2 AND l.actor_user_id=$3 AND l.action='lead.updated' AND l.target_id=$4
  AND l.metadata->>'actionId'=a.id::text AND a.input->>'nextAction'=$5 AND a.input->>'nextActionAt'=$6`,
  [receipt.id,p.context.workspace.id,p.context.user.id,receipt.leadId,lead?.nextAction,lead?.nextActionAt?.slice(0,10)]);
 return audit.rowCount===1?'Saved and verified':'Check the current prospect';
}
