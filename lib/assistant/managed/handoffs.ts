import 'server-only';
import {createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {getDatabasePool} from '@/lib/dashboard/db';
import {getHandoff,requestHandoffInTransaction} from '@/lib/relationships/handoffs';
import {SalesAccessError} from '@/lib/sales/data';
import {AssistantError} from '../config';
import type {Principal} from '../oauth';
import type {RecordView} from './analysis';

const enrollment=z.array(z.object({workspace:z.uuid(),employee:z.string(),recipient:z.string().min(1),
 ref:z.uuid(),name:z.string().trim().min(1).max(160)}).strict()).max(40);
export const handoff=z.object({leadId:z.uuid(),recipientRef:z.uuid(),nextAction:z.string().trim().min(2).max(220),
 context:z.string().trim().max(1000),dueAt:z.iso.datetime({offset:true})}).strict();
export type HandoffProposal=z.infer<typeof handoff>;
type Member={ref:string;name:string;recipient:string};
type RecordRef={id:string;lead:string;recipient:string;status:string;revision:number;due:string};
export type TeamScope={members:Member[];history:RecordRef[];thread:string};
type Query=Pick<PoolClient,'query'>;
const denied=()=>new AssistantError('handoff_changed','The handoff, recipient or permissions changed. Review the relationship again.',409);

function members(p:Principal){
 const rows=enrollment.parse(JSON.parse(process.env.TA_AGENT_HANDOFFS||'[]'))
  .filter(r=>r.workspace===p.context.workspace.id&&r.employee===p.context.user.id);
 if(rows.some(r=>r.recipient===p.context.user.id)||new Set(rows.map(r=>r.recipient)).size!==rows.length||
    new Set(rows.map(r=>r.ref)).size!==rows.length)throw denied();
 return rows.map(({ref,name,recipient})=>({ref,name,recipient}));
}
async function eligible(db:Query,p:Principal,team:Member[],lock=false){
 const rows=await db.query(`SELECT u.id,u.name FROM workspace_memberships m JOIN "user" u ON u.id=m.user_id
  WHERE m.workspace_id=$1 AND m.user_id=ANY($2::text[]) AND m.status='active'
  AND m.role IN ('owner','admin','member') AND u.email LIKE '%@example.test'
  ORDER BY u.id ${lock?'FOR SHARE OF m,u':''}`,[p.context.workspace.id,team.map(m=>m.recipient)]);
 if(!team.every(m=>rows.rows.some(r=>r.id===m.recipient&&r.name===m.name)))throw denied();
}

// Only the sender's previously published handoffs in this thread and grant.
// Neither private chat text nor the recipient's event notes enter these records.
async function history(db:Query,p:Principal,thread:string){
 const rows=await db.query(`SELECT h.id,h.lead_id,h.recipient_user_id,h.status,h.revision,h.due_at
  FROM assistant_managed_turns t JOIN assistant_meeting_runs r ON r.turn_id=t.id
  JOIN assistant_actions a ON a.id::text=r.evidence#>>'{prospect,id}' AND a.grant_id=t.grant_id
  JOIN crm_relationship_handoffs h ON h.id::text=a.input->>'requestId'
  WHERE t.thread_id=$1 AND t.grant_id=$2 AND h.workspace_id=$3 AND h.created_by=$4
  AND a.tool='share_prospect_handoff' AND a.status='succeeded' ORDER BY h.id`,
  [thread,p.grantId,p.context.workspace.id,p.context.user.id]);
 return rows.rows.map((r):RecordRef=>({id:r.id,lead:r.lead_id,recipient:r.recipient_user_id,
  status:r.status,revision:r.revision,due:r.due_at.toISOString()}));
}
export async function teamScope(p:Principal,thread:string,db:Query){
 const team=members(p);
 if(!team.length)return;
 await eligible(db,p,team);
 return {members:team,thread,history:await history(db,p,thread)};
}
function record(id:string,title:string,kind:'teammate'|'handoff',line:string,revision=1):RecordView{
 return {id,title,kind,lines:[line],revision,partial:false,hash:createHash('sha256').update(line).digest('hex')};
}
export async function teamRecords(p:Principal,scope:TeamScope,leads:RecordView[],display:boolean,db:Query=getDatabasePool()){
 const current=members(p);
 if(current.length!==scope.members.length||current.some((m,i)=>m.name!==scope.members[i].name||
    m.ref!==scope.members[i].ref||m.recipient!==scope.members[i].recipient))throw denied();
 await eligible(db,p,current);
 const now=await history(db,p,scope.thread);
 if(!display&&now.length!==scope.history.length)throw denied();
 const records=current.map(m=>record(m.ref,m.name,'teammate',m.name));
 for(const saved of scope.history){
  const latest=now.find(r=>r.id===saved.id);
  const lead=leads.find(r=>r.id===saved.lead),member=current.find(m=>m.recipient===saved.recipient);
  if(!lead||!member||!latest||latest.lead!==lead.id||latest.recipient!==member.recipient||latest.due!==saved.due||
    latest.revision<saved.revision||(!display&&(latest.revision!==saved.revision||latest.status!==saved.status)))throw denied();
  // Keep the original citation intact when a later event moves the live card forward.
  records.push(record(saved.id,lead.title,'handoff',
   `${lead.title} — ${member.name} — ${saved.status} at revision ${saved.revision} — due ${saved.due}`,saved.revision));
 }
 return records;
}

export const handoffInput=handoff.extend({requestId:z.uuid(),turnId:z.uuid(),version:z.string(),recipientUserId:z.string()}).strict();
type Input=z.infer<typeof handoffInput>;
export async function publishHandoff(db:PoolClient,p:Principal,scope:TeamScope,v:Input){
 const selected=scope.members.find(m=>m.ref===v.recipientRef&&m.recipient===v.recipientUserId);
 if(!selected)throw denied();
 await eligible(db,p,[selected],true);
 // The parent prospect row is locked by the caller. Block duplicate open
 // requests from separate conversations as well as retries of one approval.
 const duplicate=await db.query(`SELECT 1 FROM crm_relationship_handoffs WHERE workspace_id=$1 AND lead_id=$2
  AND recipient_user_id=$3 AND created_by=$4 AND status IN ('pending','accepted')
  AND lower(next_action)=lower($5) AND due_at=$6 AND id<>$7`,
  [p.context.workspace.id,v.leadId,v.recipientUserId,p.context.user.id,v.nextAction,v.dueAt,v.requestId]);
 if(duplicate.rowCount)throw denied();
 try{
  return await requestHandoffInTransaction(db,p.context,{id:v.leadId,kind:'lead',requestId:v.requestId,
   recipientUserId:v.recipientUserId,nextAction:v.nextAction,context:v.context,dueAt:v.dueAt});
 }catch(e){if(e instanceof SalesAccessError)throw denied();throw e;}
}

export async function verifyHandoff(p:Principal,v:Input){
 const item=await getHandoff(p.context,v.requestId);
 const audit=await getDatabasePool().query(`SELECT 1 FROM audit_logs WHERE workspace_id=$1 AND actor_user_id=$2
  AND action='relationship.handoff_requested' AND target_id=$3 AND metadata->>'handoffId'=$4`,
  [p.context.workspace.id,p.context.user.id,v.leadId,v.requestId]);
 if(item.created_by!==p.context.user.id||item.target_id!==v.leadId||item.recipient_user_id!==v.recipientUserId||
    item.next_action!==v.nextAction||item.context!==v.context||item.due_at!==new Date(v.dueAt).toISOString()||
    item.events.filter(e=>e.status==='pending').length!==1||audit.rowCount!==1)throw Error('Check the handoff before retrying.');
}
