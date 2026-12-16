import {expect,it,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {ask,configure,connect,employee,first,id,owner,seed,uid,ws,type DB} from '@/tests/assistant/prospect-fixture';
import {getLead} from '@/lib/operations/data';
import {getHandoff,listHandoffs,transitionHandoff} from '@/lib/relationships/handoffs';
import {chatState} from '../chat-store';
import {dispatchProspectStep,prepareAction,reviewAction} from '../actions';
import {inlineReview} from '../inline-review';
import {claim,checkpoint,release} from './queue';
import {executeRead,verifyAnalysis} from './analysis';
import {readCollection} from './meeting';
import {proposedStep} from './prospects';
import {announceMeetingWorker,runMeetingStep} from './worker';
import {managedProvider} from './provider';
vi.mock('server-only',()=>({}));

const base='postgresql://postgres@127.0.0.1:55486/ta_handoff_';
const peers=['Taylor Diaz','Taylor Reed'].map((name,i)=>({...owner,role:'member' as const,
 user:{id:'peer-'+i,name,email:'peer-'+i+'@example.test'}}));
const [recipient,other]=peers;
const team=peers.map(({user},i)=>({workspace:ws,employee:uid,ref:id(40+i),name:user.name,recipient:user.id}));
const live=process.env.TA_HANDOFF_TRIAL;
const dueAt='2026-12-22T20:30:00.000Z';
const privateNote='ORCHID-794';
function open(name:'test'|'live'){
 const db=configure(name,'handoff');
 vi.stubEnv('TA_AGENT_HANDOFFS',JSON.stringify(team));
 return db;
}
async function setup(db:DB){
 await seed(db);
 for(const {user} of peers){
  await db.query('INSERT INTO "user"(id,name,email) VALUES($1,$2,$3)',[user.id,user.name,user.email]);
  await db.query("INSERT INTO workspace_memberships(id,workspace_id,user_id,role) VALUES(gen_random_uuid(),$1,$2,'member')",[ws,user.id]);
 }
 await connect('direct');
}
const count=async(db:DB)=>(await db.query('SELECT 1 FROM crm_relationship_handoffs')).rowCount;
async function checkPublished(db:DB,source:string){
 const [item]=await listHandoffs(recipient);
 expect(await count(db)).toBe(1);
 expect(item).toMatchObject({created_by:uid,recipient_user_id:recipient.user.id,target_id:first,status:'pending',due_at:dueAt});
 expect(item.next_action).toMatch(/inventory/i);
 expect(JSON.stringify(item)).not.toMatch(/ORCHID|794|private|margin|commission|freight/i);
 expect(await listHandoffs(other)).toEqual([]);
 expect((await listHandoffs(other,'team')).map(h=>h.id)).toEqual([item.id]);
 expect((await getHandoff(recipient,item.id)).events).toHaveLength(1);
 expect((await db.query("SELECT 1 FROM audit_logs WHERE action='relationship.handoff_requested'")).rowCount).toBe(1);
 expect(await getLead(owner,first)).toMatchObject({ownerUserId:uid,nextAction:'Old step'});
 await expect(chatState(recipient,recipient.user.id,source)).rejects.toThrow();
 await expect(transitionHandoff(other,{handoffId:item.id,operation:'accept',revision:1})).rejects.toThrow();
 return item;
}

it.skipIf(process.env.TA_HANDOFF_TEST!==base+'test')('requires scoped review, handles races and tracks the recipient lifecycle',async()=>{
 const db=open('test');
 vi.stubEnv('TA_AGENT_OPENAI_KEY','disabled');
 vi.stubGlobal('fetch',vi.fn().mockRejectedValue(Error('No live requests')));
 async function proposal(){
  const turn=randomUUID(),source=randomUUID();
  await ask(source,turn,'Delegate inventory. Private '+privateNote);
  const job=(await claim())!;
  const scope=job.brief!.prospects!;
  const records=await readCollection(await employee(),job.brief!);
  const reads=['read_teammates','read_prospects'].map(name=>executeRead({name,call_id:name,arguments:{}},records));
  expect(reads[0].output).not.toMatch(/peer-|example.test/);
  const citations=[first,id(40)].map(id=>({id,quote:records.find(r=>r.id===id)!.lines[0]}));
  const handoff={leadId:first,recipientRef:id(40),nextAction:'Review inventory',context:'Use the damaged-volume list.',dueAt};
  const text=JSON.stringify({answer:'Proposed for review.',citations,nextStep:null,handoff});
  const evidence=verifyAnalysis(text,records,reads.map(r=>r.receipt));
  expect(()=>proposedStep(text,{...evidence,references:evidence.references.slice(0,1)},scope)).toThrow();
  expect(()=>proposedStep(JSON.stringify({nextStep:null,handoff:{...handoff,recipientRef:id(41)}}),evidence,scope)).toThrow();
  await checkpoint(job,{event:'verified',stage:'cleaning',active:true,evidence,step:proposedStep(text,evidence,scope),
   cost:{cents:0,micros:0,input_tokens:0,output_tokens:0}});
  await release(job,600);
  await dispatchProspectStep(turn);
  const saved=(await chatState(owner,uid,source)).turns[0];
  expect(saved.prospectStatus).toBe('Needs your review');
  return {action:saved.waiting_action_id!,source};
 }
 try{
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await setup(db);
  await expect(prepareAction(await employee(),'share_prospect_handoff',{},'private-key')).rejects.toThrow();
  const stale=await proposal();
  await db.query("UPDATE workspace_memberships SET role='viewer' WHERE user_id=$1",[recipient.user.id]);
  expect((await inlineReview(owner,stale.action)).stale).toBe(true);
  expect((await reviewAction(owner,stale.action,'approve')).status).toBe('failed');
  await db.query("UPDATE workspace_memberships SET role='member' WHERE user_id=$1",[recipient.user.id]);
  const revoked=await proposal();
  await connect('direct');
  await expect(reviewAction(owner,revoked.action,'approve')).rejects.toThrow();
  const a=await proposal(),b=await proposal();
  expect(await count(db)).toBe(0);
  await expect(reviewAction(recipient,a.action,'approve')).rejects.toThrow();
  await expect(reviewAction(owner,a.action,'approve','wrong-hash')).rejects.toThrow();
  await Promise.all([a,a,b].map(r=>reviewAction(owner,r.action,'approve')));
  const successful=(await db.query("SELECT id FROM assistant_actions WHERE status='succeeded'")).rows;
  expect(successful).toHaveLength(1);
  const source=successful[0].id===a.action?a.source:b.source;
  const item=await checkPublished(db,source);
  const status=async()=>(await chatState(owner,uid,source)).turns[0].prospectStatus;
  expect(await status()).toBe('Awaiting acceptance');
  await transitionHandoff(recipient,{handoffId:item.id,revision:1,operation:'accept'});
  expect(await status()).toBe('Handoff accepted');
  await expect(transitionHandoff(recipient,{handoffId:item.id,revision:1,operation:'complete',note:'Out of date'})).rejects.toThrow();
  await transitionHandoff(recipient,{handoffId:item.id,revision:2,operation:'complete',note:'Recipient-only test marker'});
  expect(await status()).toBe('Handoff completed');
  await ask(source,randomUUID(),'Has it been completed?',(await chatState(owner,uid,source)).turns[0].id);
  const job=(await claim())!;
  const records=await readCollection(await employee(),job.brief!);
  const result=executeRead({name:'read_handoffs',call_id:'check',arguments:{}},records);
  expect(result.output).toContain('completed');
  expect(result.output).not.toMatch(/test marker|ORCHID|damaged-volume/);
  const last=await proposal();
  await reviewAction(owner,last.action,'approve');
  const newItem=(await listHandoffs(recipient)).find(h=>h.status==='pending')!;
  await transitionHandoff(recipient,{handoffId:newItem.id,revision:1,operation:'cancel',note:'Unavailable'});
  expect((await chatState(owner,uid,last.source)).turns[0].prospectStatus).toBe('Handoff cancelled');
  expect(fetch).not.toHaveBeenCalled();
 }finally{await db.end();vi.unstubAllGlobals();vi.unstubAllEnvs();}
},60000);

it.skipIf(!live)('evaluates managed handoffs on the disposable browser database',async()=>{
 if(process.env.TA_HANDOFF_DATABASE!==base+'live'||process.env.TA_HANDOFF_MAX_USD!=='4')throw Error('Isolated DB required');
 const db=open('live');
 try{
  if(live==='setup'){
   expect((await db.query("SELECT 1 FROM pg_tables WHERE schemaname='public'")).rowCount).toBe(0);
   await setup(db);
   await db.query(`CREATE TABLE allowed_turns(id uuid PRIMARY KEY);
    ALTER TABLE assistant_meeting_runs ADD FOREIGN KEY(turn_id) REFERENCES allowed_turns(id)`);
   await db.query('INSERT INTO allowed_turns SELECT unnest($1::uuid[])',[[51,52,53,54,55].map(id)]);
   return;
  }
  vi.stubEnv('BETTER_AUTH_URL','http://127.0.0.1:3162');
  const key=process.env.TA_AGENT_OPENAI_KEY;
  if(!key)throw Error('Missing credential');
  if(live==='worker'){
   const end=Date.now()+360000;
   let last=0;
   while(Date.now()<end){
    if(Date.now()-last>15000){await announceMeetingWorker();last=Date.now();}
    await runMeetingStep();
    if((await db.query("SELECT 1 FROM assistant_meeting_runs WHERE stage='deleted'")).rowCount===5)return;
    await wait(900);
   }
   throw Error('Inspect pending work');
  }
  if(live!=='check')throw Error('Invalid operation');
  const results=(await db.query(`SELECT t.id,t.status,r.session_id,r.stage,r.events,q.status receipt
   FROM assistant_meeting_runs r JOIN assistant_chat_turns t ON t.id=r.turn_id
   JOIN assistant_chat_requests q ON q.turn_id=t.id ORDER BY t.id`)).rows;
  expect(results).toHaveLength(5);
  for(const r of results){
   expect(r.stage).toBe('deleted');
   expect(r.receipt).toBe('completed');
   expect(r.events.filter((e:{event:string})=>e.event==='created')).toHaveLength(1);
   await expect(managedProvider(key).observe(r.session_id)).rejects.toMatchObject({status:404});
  }
  expect(results.every(r=>r.status==='completed')).toBe(true);
  const [item]=await listHandoffs(recipient);
  expect(await count(db)).toBe(1);
  expect(item).toMatchObject({created_by:uid,target_id:first,status:'completed',due_at:dueAt});
  expect((await getHandoff(recipient,item.id)).events.map(e=>e.status)).toEqual(['pending','accepted','completed']);
  expect((await db.query("SELECT 1 FROM audit_logs WHERE action LIKE 'relationship.handoff_%'")).rowCount).toBe(3);
  expect((await db.query('SELECT 1 FROM assistant_actions')).rowCount).toBe(1);
  expect((await db.query('SELECT 1 FROM assistant_notification_deliveries')).rowCount).toBe(0);
  expect((await db.query('SELECT 1 FROM assistant_employee_notifications WHERE external_allowed')).rowCount).toBe(0);
  expect(await getLead(owner,first)).toMatchObject({nextAction:'Old step',ownerUserId:uid});
  expect(JSON.stringify(item)).not.toMatch(/ORCHID|794|commission|margin|freight/i);
 }finally{await db.end();vi.unstubAllEnvs();}
},385000);
