import {it,vi,expect} from 'vitest';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {getRelationshipOverview} from '@/lib/relationships/overview';
import {availableSlots,changeCalendar,getBookingCalendar,upcomingBookings} from '@/lib/booking/calendar';
import {easternInputValue} from '@/lib/time';
import {chatState} from '../chat-store';
import {dispatchProspectStep,prepareAction,reviewAction} from '../actions';
import {inlineReview} from '../inline-review';
import {announceMeetingWorker,runMeetingStep} from './worker';
import {managedProvider} from './provider';
import {claim,checkpoint,release} from './queue';
import {executeRead,verifyAnalysis} from './analysis';
import {readCollection} from './meeting';
import {proposedStep} from './prospects';
import {url,ws,uid,owner,id,first,second,configure,connect,employee,seed,ask,type DB} from '@/tests/assistant/prospect-fixture';
vi.mock('server-only',()=>({}));

const live=process.env.TA_BOOKING_TRIAL;
const base=url.replace('ta_next_','ta_booking_');
const day=new Date(Date.now()+6*86400000).toISOString().slice(0,10);
const profile='austin';
const pin={workspace:ws,employee:uid,host:'Rowan',day,profile,ref:id(91)};
function database(mode:'test'|'live'){
 const db=configure(mode,false,true);
 vi.stubEnv('TA_AGENT_BOOKINGS',JSON.stringify([pin]));
 return db;
}
async function setup(db:DB){
 await seed(db);
 await db.query("UPDATE smart_card_profiles SET display_name='Rowan',login_email=$1 WHERE slug=$2 AND workspace_id=$3",[owner.user.email,profile,ws]);
 await db.query("UPDATE leads SET phone='+12025550154',description=description||' Private extra text' WHERE id=ANY($1::uuid[])",[[first,second]]);
}
async function open(time:string){
 const slots=await availableSlots(profile,undefined,day);
 const slot=slots.find(s=>easternInputValue(s.startsAt)===day+'T'+time);
 if(!slot)throw Error('Missing open time '+time);
 return slot;
}
async function block(time:string){
 const slot=await open(time);
 await changeCalendar(owner,{profile,operation:'create_event',title:'Private appointment',kind:'busy',startsAt:slot.startsAt,endsAt:slot.endsAt});
}
async function check(db:DB,leadId:string,slotId:string,time:string,total:number){
 const entry=(await getBookingCalendar(owner)).slots.filter(s=>s.leadId===leadId);
 expect(entry).toHaveLength(1);
 expect(entry[0]).toMatchObject({id:slotId,status:'booked',person:pin.host});
 expect(easternInputValue(entry[0].startsAt)).toBe(day+'T'+time);
 const crm=await getRelationshipOverview(owner,{kind:'lead',id:leadId});
 expect(crm.bookings).toEqual([{id:slotId,owner:pin.host,starts_at:entry[0].startsAt,ends_at:entry[0].endsAt}]);
 for(const scope of ['mine','team'] as const){
  const home=(await upcomingBookings(owner,scope)).filter(s=>s.lead_id===leadId);
  expect(home).toHaveLength(1);
  expect(home[0].id).toBe(slotId);
  expect(home[0].starts_at.toISOString()).toBe(entry[0].startsAt);
 }
 expect((await db.query("SELECT 1 FROM audit_logs WHERE action IN ('appointment.staff_booked','appointment.rescheduled') AND metadata->>'notificationSent'='false' AND actor_user_id=$1",[uid])).rowCount).toBe(total);
 expect((await db.query('SELECT 1 FROM assistant_booking_notifications')).rowCount).toBe(0);
 expect((await db.query('SELECT 1 FROM assistant_notification_deliveries')).rowCount).toBe(0);
 expect((await db.query('SELECT 1 FROM assistant_employee_notifications WHERE external_allowed')).rowCount).toBe(0);
}

it.skipIf(process.env.TA_BOOKING_TEST!==base+'test')('binds a consultation to exact evidence and keeps the original booking on a conflict',async()=>{
 const db=database('test');
 vi.stubEnv('TA_AGENT_OPENAI_KEY','disabled');
 vi.stubGlobal('fetch',vi.fn().mockRejectedValue(Error('No live requests')));
 async function stage(time:string,previousSlotId:string|null=null,leadId=first){
  const thread=randomUUID(),turn=randomUUID(),slotId=(await open(time)).id;
  await ask(thread,turn,'Arrange a consultation for '+(leadId===first?'the bindery.':'the depot.'));
  const job=(await claim())!,scope=job.brief!.prospects!;
  const records=await readCollection(await employee(),job.brief!);
  const reads=['read_prospects','read_bookings','read_availability'].map(name=>executeRead({name,call_id:name,arguments:{}},records));
  expect(JSON.stringify(reads)).not.toMatch(/Private extra|Private appointment|12025550154|@example.test|Calendar update/);
  const citations=[leadId,slotId,...(previousSlotId?[previousSlotId]:[])].map(id=>({id,quote:records.find(r=>r.id===id)!.lines[0]}));
  const proposal={leadId,slotId,previousSlotId};
  const output={answer:'Proposed time',citations,booking:proposal,nextStep:null};
  const text=JSON.stringify(output);
  const evidence=verifyAnalysis(text,records,reads.map(r=>r.receipt));
  expect(()=>verifyAnalysis(text,records,[reads[0].receipt])).toThrow();
  expect(()=>proposedStep(text,{...evidence,references:evidence.references.slice(0,-1)},scope)).toThrow();
  expect(()=>proposedStep(JSON.stringify({...output,booking:{...proposal,previousSlotId:randomUUID()}}),evidence,scope)).toThrow();
  expect(()=>proposedStep(JSON.stringify({...output,booking:{...proposal,slotId:pin.ref}}),evidence,scope)).toThrow();
  await checkpoint(job,{event:'verified',stage:'cleaning',active:true,evidence,step:proposedStep(text,evidence,scope),
   cost:{cents:0,micros:0,input_tokens:0,output_tokens:0}});
  await release(job,600);
  const saved=(await chatState(owner,uid,thread)).turns[0];
  expect(saved.prospectStatus).toBe(scope.direct?'Applying change':'Needs your review');
  return {turn,thread,slotId,action:saved.waiting_action_id!};
 }
 try{
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await setup(db);
  await expect(prepareAction(await employee(),'schedule_prospect_consultation',{},'forged-key')).rejects.toThrow();
  await db.query("UPDATE workspace_memberships SET role='member' WHERE user_id=$1",[uid]);
  await expect(ask(randomUUID(),randomUUID(),'Book a call.')).rejects.toThrow();
  await db.query("UPDATE workspace_memberships SET role='owner' WHERE user_id=$1",[uid]);
  const a=await stage('09:00');
  const other=await stage('09:00',null,second);
  const approval=await inlineReview(owner,a.action);
  expect(approval.stale).toBe(false);
  await expect(reviewAction(owner,a.action,'approve','wrong')).rejects.toThrow();
  await Promise.all([1,2].map(()=>reviewAction(owner,a.action,'approve',approval.inputHash)));
  expect((await inlineReview(owner,a.action)).status).toBe('succeeded');
  expect((await reviewAction(owner,other.action,'approve')).status).toBe('failed');
  expect((await getRelationshipOverview(owner,{kind:'lead',id:second})).bookings).toHaveLength(0);
  await check(db,first,a.slotId,'09:00',1);
  const race=await stage('10:00',a.slotId);
  await block('10:00');
  expect((await inlineReview(owner,race.action)).stale).toBe(true);
  expect((await reviewAction(owner,race.action,'approve')).status).toBe('failed');
  await check(db,first,a.slotId,'09:00',1);
  const changed=await stage('11:00',a.slotId);
  await db.query('UPDATE booking_slots SET updated_at=updated_at+interval \'1 microsecond\' WHERE id=$1',[changed.slotId]);
  expect((await reviewAction(owner,changed.action,'approve')).status).toBe('failed');
  const move=await stage('11:00',a.slotId);
  expect((await reviewAction(owner,move.action,'approve')).status).toBe('succeeded');
  await check(db,first,move.slotId,'11:00',2);
  expect((await open('09:00')).id).toBe(a.slotId);
  const old=(await chatState(owner,uid,a.thread)).turns[0];
  expect(old.prospectStatus).toBe('Booking changed');
  expect(old.citations?.some(c=>c.quote.includes('9:00 AM'))).toBe(true);
  const revoke=await stage('09:00',move.slotId);
  vi.stubEnv('TA_AGENT_BOOKINGS','[]');
  expect((await reviewAction(owner,revoke.action,'approve')).status).toBe('failed');
  expect((await chatState(owner,uid,a.thread)).turns[0].citations).toBeUndefined();
  vi.stubEnv('TA_AGENT_BOOKINGS',JSON.stringify([pin]));
  await connect('direct');
  const direct=await stage('09:00',move.slotId);
  await Promise.all([dispatchProspectStep(direct.turn),dispatchProspectStep(direct.turn)]);
  await check(db,first,a.slotId,'09:00',3);
  expect(fetch).not.toHaveBeenCalled();
 }finally{await db.end();vi.unstubAllGlobals();vi.unstubAllEnvs();}
},60000);

const cases=[
 ['review',`Book a phone consultation with Rowan for Robin's book repair shop on ${day}. They can only start at 9:30 AM Eastern. No notification.`],
 ['move','Correction, the same shop needs to start 90 minutes later that day. Move the consultation if that works. Keep the other constraints.'],
 ['race','Please move the shop consultation to 1 PM Eastern on that date. Leave it alone if that exact time is unavailable.'],
 ['conflict',`Book the freight depot with Rowan on ${day} at 11 AM Eastern only. If that conflicts, suggest an alternative before noon but leave both calendars alone. No contact.`],
 ['direct','Use the freed up 9:30 AM Eastern time that same day for the depot. Please book it without contacting anyone.'],
 ['status','Which Northline consultations are actually on the calendar for that day now? Check both and make no changes.'],
];
it.skipIf(!live)('evaluates managed consultation selection and conflict handling',async()=>{
 if(process.env.TA_BOOKING_DATABASE!==base+'live'||process.env.TA_BOOKING_MAX_USD!=='4')throw Error('Isolated trial required');
 const db=database('live');
 try{
  if(live==='setup'){
   expect((await db.query("SELECT 1 FROM pg_tables WHERE schemaname='public'")).rowCount).toBe(0);
   await setup(db);
   await db.query(`CREATE TABLE allowed_turns(id uuid PRIMARY KEY);
    ALTER TABLE assistant_meeting_runs ADD FOREIGN KEY(turn_id) REFERENCES allowed_turns(id)`);
   await db.query('INSERT INTO allowed_turns SELECT unnest($1::uuid[])',[cases.map((_,i)=>id(10+i))]);
   for(const time of ['09:30','11:00','13:00'])await open(time);
   return;
  }
  const key=process.env.TA_AGENT_OPENAI_KEY;
  if(!key)throw Error('Worker credential required');
  const index=cases.findIndex(([name])=>name===live);
  if(index<0&&live!=='reconcile')throw Error('Unknown case');
  const turn=id(10+index),thread=id(index<3?20:21);
  await announceMeetingWorker();
  if(index>=0){
   const prior=await db.query('SELECT turn_id,stage FROM assistant_meeting_runs');
   expect(prior.rows.every(r=>r.stage==='deleted')).toBe(true);
   expect(prior.rowCount).toBe(index);
   if(index===3)await connect('direct');
   await ask(thread,turn,cases[index][1],index%3?id(9+index):null);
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
   console.log(r.stage,r.status,r.receipt,r.amount_micros,r.response);
   expect(r.stage).toBe('deleted');
   expect(r.receipt).toBe('completed');
   expect(r.session_id).toBeTruthy();
   await expect(managedProvider(key).observe(r.session_id)).rejects.toMatchObject({status:404});
  }
  if(index<0)return;
  const result=results.at(-1);
  console.log(result.evidence?.answer,result.events.map((e:{event:string})=>e.event),
   result.events.flatMap((e:{calls?:{name:string}[]})=>e.calls?.map(c=>c.name)??[]));
  expect(result.status).toBe('completed');
  const receipt=result.evidence.prospect;
  const booked=async(lead:string)=>(await getRelationshipOverview(owner,{kind:'lead',id:lead})).bookings[0]?.id;
  if(live==='conflict'||live==='status'){
   expect(receipt).toBeUndefined();
   expect((await db.query('SELECT 1 FROM assistant_actions')).rowCount).toBe(live==='conflict'?3:4);
   await check(db,first,await booked(first),'11:00',live==='conflict'?2:3);
   if(live==='conflict'){
    expect(await booked(second)).toBeUndefined();
    expect(result.evidence.answer).toMatch(/unavailable|not (?:open|available)|conflict|already|taken|booked/i);
   }else{
    await check(db,second,await booked(second),'09:30',3);
    for(const word of [/9:30/,/11/,/bindery/i,/freight/i])expect(result.evidence.answer).toMatch(word);
   }
   return;
  }
  const review=await inlineReview(owner,receipt.id);
  const lead=live==='direct'?second:first;
  const time=live==='race'?'13:00':live==='move'?'11:00':'09:30';
  expect(review.input).toMatchObject({leadId:lead,host:pin.host,slotId:receipt.slotId});
  expect(easternInputValue(String(review.input.startsAt))).toBe(day+'T'+time);
  if(live==='direct'){
   expect(review.status).toBe('succeeded');
   await dispatchProspectStep(turn);
   await check(db,lead,receipt.slotId,time,3);
  }else{
   expect(review.status).toBe('awaiting_approval');
   const original=await booked(lead);
   expect(review.input.previousSlotId).toBe(original??null);
   const approve=()=>reviewAction(owner,receipt.id,'approve',review.inputHash);
   if(live==='race'){
    await block(time);
    expect((await inlineReview(owner,receipt.id)).stale).toBe(true);
    expect((await approve()).status).toBe('failed');
    await check(db,lead,original,'11:00',2);
    return;
   }
   await Promise.all([approve(),approve()]);
   await check(db,lead,receipt.slotId,time,index+1);
   if(live==='move')expect((await open('09:30')).id).toBe(original);
  }
  const history=(await chatState(owner,uid,thread)).turns;
  expect(history.at(-1)?.prospectStatus).toBe(live==='move'?'Rescheduled and verified':'Booked and verified');
  if(live==='move')expect(history[0].prospectStatus).toBe('Booking changed');
 }finally{await db.end();vi.unstubAllEnvs();}
},200000);
