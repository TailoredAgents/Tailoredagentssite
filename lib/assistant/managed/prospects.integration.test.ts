import {it,vi,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {getDashboardOverview} from '@/lib/dashboard/data';
import {getRelationshipOverview} from '@/lib/relationships/overview';
import {getLead} from '@/lib/operations/data';
import {chatState} from '../chat-store';
import {dispatchProspectStep,prepareAction,reviewAction} from '../actions';
import {inlineReview} from '../inline-review';
import {announceMeetingWorker,runMeetingStep} from './worker';
import {managedProvider} from './provider';
import {claim,checkpoint,release} from './queue';
import {executeRead,verifyAnalysis} from './analysis';
import {readCollection} from './meeting';
import {proposedStep} from './prospects';
vi.mock('server-only',()=>({}));

const live=process.env.TA_NEXT_TRIAL;
import {url,uid,owner,id,meeting,first,second,transcript,due,change,configure,connect,employee,seed,ask,type DB} from '@/tests/assistant/prospect-fixture';

async function verify(db:DB,thread:string,leadId:string,pattern:RegExp){
 const lead=(await getLead(owner,leadId))!;
 expect(lead).toMatchObject({ownerUserId:uid,status:'qualified',outcomeSummary:'Keep this',nextActionAt:due+'T12:00:00.000Z'});
 expect(lead.nextAction).toMatch(pattern);
 const home=await getDashboardOverview(owner);
 expect(home.followUps.find(f=>f.id===leadId)).toMatchObject({nextAction:lead.nextAction,dueAt:lead.nextActionAt});
 const relationship=await getRelationshipOverview(owner,{kind:'lead',id:leadId});
 expect(relationship.leadSteps.find(f=>f.id===leadId)).toMatchObject({title:lead.nextAction,due_at:lead.nextActionAt});
 expect((await db.query("SELECT 1 FROM audit_logs WHERE target_id=$1 AND action='lead.updated' AND actor_user_id=$2",[leadId,uid])).rowCount).toBe(1);
 expect((await chatState(owner,uid,thread)).turns.at(-1)?.prospectStatus).toBe('Saved and verified');
}

it.skipIf(process.env.TA_NEXT_TEST!==url+'test')('checks proposals, readback, correction, stale authority and dispatch replay',async()=>{
 const db=configure('test');
 vi.stubEnv('TA_AGENT_OPENAI_KEY','disabled');
 vi.stubGlobal('fetch',vi.fn().mockRejectedValue(Error('No live requests')));
 async function stage(thread=randomUUID() as string){
  const turn=randomUUID();
  await ask(thread,turn,'Update the bindery next step.');
  const job=(await claim())!;
  const scope=job.brief!.prospects!;
  const records=await readCollection(await employee(),job.brief!);
  const read=executeRead({name:'read_prospects',call_id:'call',arguments:{}},records);
  expect(read.output).not.toContain('@example.test');
  const text=JSON.stringify({answer:'Inventory',citations:[{id:first,quote:records.find(r=>r.id===first)!.lines[0]}],nextStep:change});
  const evidence=verifyAnalysis(text,records,[read.receipt]);
  expect(()=>proposedStep(text,{...evidence,references:[]},scope)).toThrow();
  await checkpoint(job,{event:'verified',stage:'cleaning',active:true,evidence,step:proposedStep(text,evidence,scope),
   cost:{cents:0,micros:0,input_tokens:0,output_tokens:0}});
  await release(job,600);
  const saved=(await chatState(owner,uid,thread)).turns[0];
  expect(saved.prospectStatus).toBe(scope.direct?'Applying change':'Needs your review');
  expect((await db.query('SELECT 1 FROM assistant_employee_notifications WHERE external_allowed')).rowCount).toBe(0);
  return {turn,thread,action:saved.waiting_action_id!};
 }
 try{
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await seed(db);
  await expect(prepareAction(await employee(),'set_prospect_next_step',change,'forged-key')).rejects.toThrow();
  await connect('read');
  await expect(ask(randomUUID(),randomUUID(),'Do it')).rejects.toThrow();
  await connect('review');
  const rejected=await stage();
  expect((await reviewAction(owner,rejected.action,'reject')).status).toBe('cancelled');
  expect((await getLead(owner,first))?.nextAction).toBe('Old step');
  const source=await stage();
  await db.query("UPDATE meetings SET transcript='Changed source' WHERE id=$1",[meeting]);
  expect((await reviewAction(owner,source.action,'approve')).status).toBe('failed');
  await db.query("UPDATE meetings SET transcript=$1 WHERE id=$2",[transcript,meeting]);
  const stale=await stage();
  await db.query("UPDATE leads SET updated_at=clock_timestamp(),next_action='Employee edit' WHERE id=$1",[first]);
  expect((await inlineReview(owner,stale.action)).stale).toBe(true);
  expect((await reviewAction(owner,stale.action,'approve')).status).toBe('failed');
  const superseded=await stage();
  await ask(superseded.thread,randomUUID(),'Disregard the previous plan.',superseded.turn);
  expect((await reviewAction(owner,superseded.action,'approve')).status).not.toBe('succeeded');
  const replacement=(await claim())!;
  expect(replacement.brief?.prior).toEqual(['Update the bindery next step.']);
  await checkpoint(replacement,{event:'discard',stage:'deleted',failure:'Test stopped'});
  await release(replacement,0);
  await connect('direct');
  const suspended=await stage();
  await db.query("UPDATE workspace_memberships SET role='viewer' WHERE user_id=$1",[uid]);
  await expect(dispatchProspectStep(suspended.turn)).rejects.toThrow();
  await db.query("UPDATE workspace_memberships SET role='owner' WHERE user_id=$1",[uid]);
  await connect('direct');
  await expect(dispatchProspectStep(suspended.turn)).rejects.toThrow();
  expect((await getLead(owner,first))?.nextAction).toBe('Employee edit');
  const direct=await stage();
  await Promise.all([dispatchProspectStep(direct.turn),dispatchProspectStep(direct.turn)]);
  await dispatchProspectStep(direct.turn);
  await verify(db,direct.thread,first,/inventory/);
  expect((await getLead(owner,second))?.nextAction).toBe('Old step');
  await db.query("UPDATE leads SET next_action='Changed again' WHERE id=$1",[first]);
  expect((await chatState(owner,uid,direct.thread)).turns[0].prospectStatus).toBe('Check the current prospect');
  expect(fetch).not.toHaveBeenCalled();
 }finally{await db.end();vi.unstubAllGlobals();vi.unstubAllEnvs();}
},60000);

const cases=[
 ['review',`Use the corrected meeting decision for the book repair shop. Set its prospect next step to prepare the requested inventory by ${due}. Don't contact anyone.`],
 ['direct',`For the Northline delivery depot, set the next step to prepare the diagram they requested in the meeting, due ${due}. No messages or other changes.`],
 ['ambiguous',`Set Robin Vale's next step to confirm timing by ${due}. If the name doesn't uniquely identify the prospect, ask me before making any change.`],
 ['race',`For Northline Bindery only, change the next step to review the damaged-volume inventory with the shop manager by ${due}. No contact.`],
 ['identify',`Set Robin Vale's next step to confirm the revised timeline by ${due}. If more than one prospect matches, check with me first.`],
 ['clarify','The freight depot, please.'],
];
it.skipIf(!live)('evaluates managed prospect selection with independently checked results',async()=>{
 if(process.env.TA_NEXT_DATABASE!==url+'live'||process.env.TA_NEXT_MAX_USD!=='4')throw Error('Isolated trial required');
 const db=configure('live');
 try{
  if(live==='setup'){
   expect((await db.query("SELECT 1 FROM pg_tables WHERE schemaname='public'")).rowCount).toBe(0);
   await seed(db);
   await db.query(`CREATE TABLE allowed_turns(id uuid PRIMARY KEY);
    ALTER TABLE assistant_meeting_runs ADD FOREIGN KEY(turn_id) REFERENCES allowed_turns(id)`);
   await db.query('INSERT INTO allowed_turns SELECT unnest($1::uuid[])',[cases.map((_,i)=>id(10+i))]);
   return;
  }
  const key=process.env.TA_AGENT_OPENAI_KEY;
  if(!key)throw Error('Worker credential required');
  const index=cases.findIndex(([name])=>name===live);
  if(index<0&&live!=='reconcile'&&live!=='approve-clarification')throw Error('Unknown case');
  const turn=id(10+index),thread=id(live==='clarify'?24:20+index);
  await announceMeetingWorker();
  if(index>=0){
   const prior=await db.query("SELECT turn_id,stage FROM assistant_meeting_runs");
   expect(prior.rows.every(r=>r.stage==='deleted')).toBe(true);
   expect(prior.rowCount).toBe(index);
   if(index===1)await connect('direct');
   if(index===3)await connect('review');
   await ask(thread,turn,cases[index][1],live==='clarify'?id(14):null);
  }
  for(let i=0;i<100;i++){
   const pending=await db.query("SELECT stage FROM assistant_meeting_runs WHERE stage<>'deleted'");
   if(!pending.rowCount)break;
   if(pending.rows.some(r=>r.stage==='review'))throw Error('Inspect before continuing');
   await runMeetingStep();
   await wait(1050);
  }
  const results=(await db.query(`SELECT r.turn_id,r.stage,t.status,r.session_id,r.evidence,r.events,q.status receipt,
   q.amount_micros,q.response FROM assistant_meeting_runs r JOIN assistant_chat_turns t ON t.id=r.turn_id
   JOIN assistant_chat_requests q ON q.turn_id=r.turn_id ORDER BY t.created_at`)).rows;
  for(const r of results){
   console.log(r.turn_id,r.stage,r.status,r.receipt,r.amount_micros,r.response);
   expect(r.stage).toBe('deleted');
   expect(r.receipt).toBe('completed');
   if(r.session_id)await expect(managedProvider(key).observe(r.session_id)).rejects.toMatchObject({status:404});
  }
  if(live==='approve-clarification'){
   expect(results).toHaveLength(cases.length);
   const action=results.at(-1).evidence.prospect.id;
   const review=await inlineReview(owner,action);
   expect(review.input).toMatchObject({leadId:second,nextActionAt:due});
   expect(review.input.nextAction).toMatch(/timeline/i);
   expect((await reviewAction(owner,action,'approve',review.inputHash)).status).toBe('succeeded');
   expect((await chatState(owner,uid,id(24))).turns.at(-1)?.prospectStatus).toBe('Saved and verified');
   expect((await db.query("SELECT 1 FROM audit_logs WHERE action='lead.updated'")).rowCount).toBe(3);
   expect((await db.query('SELECT 1 FROM assistant_notification_deliveries')).rowCount).toBe(0);
   return;
  }
  if(index<0)return;
  const result=results.at(-1);
  console.log(result.evidence?.answer,result.events.map((e:{event:string})=>e.event),
   result.events.flatMap((e:{calls?:{name:string}[]})=>e.calls?.map(c=>c.name)??[]));
  expect(result.status).toBe('completed');
  const receipt=result.evidence.prospect;
  if(live==='ambiguous'||live==='identify'){
   expect(receipt).toBeUndefined();
   expect((await db.query('SELECT 1 FROM assistant_actions')).rowCount).toBe(index===2?2:3);
   expect(result.evidence.answer).toMatch(/which|clarify|confirm|specify/i);
   return;
  }
  expect(receipt.leadId).toBe(live==='direct'||live==='clarify'?second:first);
  const review=await inlineReview(owner,receipt.id);
  console.log(review.status,review.input.nextAction,review.input.nextActionAt);
  expect(review.input.nextActionAt).toBe(due);
  if(live==='clarify'){
   expect(review.status).toBe('awaiting_approval');
   expect(review.input.nextAction).toMatch(/timeline/i);
   expect((await getLead(owner,second))?.nextAction).toMatch(/diagram/i);
   expect((await db.query("SELECT 1 FROM assistant_employee_notifications WHERE source_id IN ($1,$2) AND external_allowed",[turn,receipt.id])).rowCount).toBe(0);
  }else if(live==='review'){
   expect(review.status).toBe('awaiting_approval');
   expect((await getLead(owner,first))?.nextAction).toBe('Old step');
   expect((await getLead(owner,second))?.nextAction).toBe('Old step');
   const approve=()=>reviewAction(owner,receipt.id,'approve',review.inputHash);
   await Promise.all([approve(),approve()]);
   await verify(db,thread,first,/inventory/i);
  }else if(live==='direct'){
   expect(review.status).toBe('succeeded');
   await dispatchProspectStep(turn);
   await verify(db,thread,second,/diagram/i);
  }else{
   expect(review.status).toBe('awaiting_approval');
   await db.query("UPDATE leads SET next_action='Newer employee decision',updated_at=clock_timestamp() WHERE id=$1",[first]);
   expect((await reviewAction(owner,receipt.id,'approve',review.inputHash)).status).toBe('failed');
   expect((await getLead(owner,first))?.nextAction).toBe('Newer employee decision');
   expect((await db.query("SELECT 1 FROM audit_logs WHERE action='lead.updated'")).rowCount).toBe(2);
  }
 }finally{await db.end();vi.unstubAllEnvs();}
},200000);
