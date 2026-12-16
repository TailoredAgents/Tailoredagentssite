import {expect,it,vi} from 'vitest';
import {createHash,randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {getDatabasePool} from '@/lib/dashboard/db';
import {beginChatTurn,chatState,connectNative,nativePrincipal,saveChatBudget} from '../chat-store';
import {claim,checkpoint,release} from './queue';
import {announceMeetingWorker,runMeetingStep} from './worker';
import {managedProvider} from './provider';
import {calendarDigest} from './calendar';
import {verifyCommitments} from './commitments';
import {wakeResponsibility} from './responsibility';

vi.mock('server-only',()=>({}));
const mail=vi.hoisted(()=>vi.fn());
vi.mock('@/lib/inbox/mail-provider',async original=>({
 ...await original<typeof import('@/lib/inbox/mail-provider')>(),getMailThread:mail,
 listMailboxes:async()=>[{id:'demo',name:'Demo',email:'desk@example.test',canSend:false,addresses:[]}],
}));
const ws='00000000-0000-4000-8000-000000000001';
const uuid=(n:number)=>'ba010101-1111-4000-8000-'+String(n).padStart(12,'0');
const person=(id:string)=>({user:{id,email:id+'@example.test',name:'Test employee'},workspace:{id:ws,name:'TA',slug:'practice'},role:'owner' as const});
const a=person('museum-pilot'),b=person('garden-pilot');
const meetingA=uuid(1),meetingB=uuid(2),calendar=uuid(3),incoming=uuid(4);
const records=[
 [a.user.id,meetingA,'Jo — The east room will hold a photography class for twelve visitors.\nPat — The revised plan moves photography to the west room. East is reserved for sculpture.\nJo — The photography group must bring its own tripods.'],
 [b.user.id,meetingB,'Sky — We need an explicit yes or no from Tessa about the rooftop herb garden. Acknowledging the proposal is not a decision.'],
];
const from='tessa@example.test',subject='Planting proposal';
const updates=['Thanks for the proposal. I need to think about it.','Yes, I approve the rooftop herb garden.'];
const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date());
const slot=['Lighting rehearsal',day+'T18:15:00.000Z to '+day+'T19:00:00.000Z','Blue Annex'];
const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
const base='postgresql://postgres@127.0.0.1:55485/';
const report=uuid(11),quick=uuid(12),garden=uuid(13),revoked=uuid(14);
const first=uuid(21),question=uuid(22),colleague=uuid(23),correction=uuid(24),texted=uuid(25),revocation=uuid(26);
const live=process.env.TA_PARALLEL_TRIAL;
function mailbox(count:number){
 mail.mockResolvedValue({threadId:'garden',messages:updates.slice(0,count).map((text,i)=>({id:String(i),direction:'inbound',from,subject,text,attachments:[]}))});
}
function configure(name:string){
 const env={DATABASE_URL:base+name,DASHBOARD_AUTH_MODE:'password',BETTER_AUTH_URL:'http://localhost:3162',
  BETTER_AUTH_SECRET:'fictional-local-assignment-evaluation-only',DASHBOARD_ALLOWED_EMAILS:[a.user.email,b.user.email].join(','),
  TA_AGENT_MEETING_ENABLED:'true',TA_AGENT_ANALYSIS_ENABLED:'true',TA_AGENT_MEETING_STOP:'false',TA_AGENT_PRIVATE_WORK:'',TA_AGENT_STYLE_PILOT:'',
  ASSISTANT_BACKGROUND_ENABLED:'true',ASSISTANT_CHAT_ENABLED:'true',OPERATIONS_ASSISTANT_ENABLED:'true',
  OPERATIONS_ASSISTANT_DIRECT_ENABLED:'true',OPERATIONS_ASSISTANT_WRITES_ENABLED:'true',
  TA_AGENT_MEETINGS:JSON.stringify(records.map(([employee,meeting,t])=>({workspace:ws,employee,meeting,sha256:hash(t)}))),
  TA_AGENT_CALENDAR:JSON.stringify([{workspace:ws,employee:a.user.id,id:calendar,sha256:calendarDigest(slot)}]),
  TA_AGENT_FOLLOW_UP:JSON.stringify([{workspace:ws,employee:b.user.id,timezone:'America/New_York',mailbox:'demo',
   thread:'garden',emailRef:incoming,snapshots:updates.map((_,i)=>hash(JSON.stringify(updates.slice(0,i+1).flatMap(line=>[from+' — '+subject,line]))))}])};
 for(const [k,v] of Object.entries(env))vi.stubEnv(k,v);
 mailbox(1);
 return getDatabasePool();
}
type DB=ReturnType<typeof configure>;
async function seed(db:DB){
 for(const f of (await readdir('db/migrations')).filter(x=>x.endsWith('.sql')).sort())await db.query(await readFile('db/migrations/'+f,'utf8'));
 for(const [id,meeting,t] of records){
  await db.query('INSERT INTO "user"(id,name,email) VALUES($1,$1,$2)',[id,person(id).user.email]);
  await db.query("INSERT INTO workspace_memberships(id,workspace_id,user_id,role) VALUES($1,$2,$3,'owner')",[randomUUID(),ws,id]);
  await db.query(`INSERT INTO "account"(id,"accountId","providerId","userId",password) VALUES($1,$1,'credential',$1,$2)`,[id,randomUUID()]);
  await db.query(`INSERT INTO "session"(id,"userId",token,"expiresAt") VALUES($1,$1,$2,now()+interval '1 day')`,[id,randomUUID()]);
  await db.query(`INSERT INTO meetings(id,workspace_id,owner_user_id,source,title,status,transcript,part_transcript)
   VALUES($1,$2,$3,'upload','Project decisions','review',$4,$4)`,[meeting,ws,id,t]);
  await connectNative(person(id),id,'direct',true,{meetings:true,routines:true,background:true});
 }
 await db.query(`INSERT INTO smart_card_profiles(slug,workspace_id,display_name,email,phone,login_email)
  VALUES('test-actor',$1,'Example', $2,'5550100',$2)`,[ws,a.user.email]);
 await db.query(`INSERT INTO booking_slots(id,workspace_id,profile_slug,starts_at,ends_at,status,is_block,event_title,event_kind,event_location)
  VALUES($1,$2,'test-actor',$3,$4,'blocked',true,$5,'meeting',$6)`,[calendar,ws,...slot[1].split(' to '),slot[0],slot[2]]);
 await saveChatBudget(a,5);
}
async function send(c:typeof a,thread:string,id:string,message:string,parent:string|null=null,redirect=false){
 const p=await nativePrincipal(c,c.user.id);
 return beginChatTurn(p,thread,id,message,1,[],true,c===a?meetingA:meetingB,{parent,redirect});
}
const start=()=>send(a,report,first,'Prepare a detailed operations report on both rooms, group size, equipment and outstanding questions from the meeting.');
const ask=()=>send(a,quick,question,"What's on my calendar today? Give the time in New York and the location.");
const delegate=()=>send(b,garden,colleague,'Keep track of my two commitments: I need to text Tessa about the proposal, then wait for her decision. Remind me about anything outstanding on December 18, 2026 at 4 pm New York time. Close it early if everything is settled. Do not contact her.');
const redirect=()=>send(a,report,correction,'Change of plan. Just give me the final photography location and the required equipment in one sentence. Skip the rest.',first,true);
async function entries(db:DB){
 return (await db.query(`SELECT r.turn_id,r.session_id,r.events,r.stage,r.evidence,t.status,t.thread_id,q.status receipt,q.amount_micros
  FROM assistant_meeting_runs r JOIN assistant_chat_turns t ON t.id=r.turn_id JOIN assistant_chat_requests q ON q.turn_id=t.id ORDER BY t.created_at`)).rows;
}
async function settle(db:DB,ignore?:string){
 for(let i=0;i<100;i++){
  await Promise.all([runMeetingStep(),runMeetingStep(),runMeetingStep()]);
  const rows=(await entries(db)).filter(r=>r.turn_id!==ignore);
  if(rows.every(r=>r.stage==='deleted'))return;
  if(rows.some(r=>r.stage==='review'))break;
  await wait(1050);
 }
 throw Error('Inspect pending sessions before continuing');
}

it('rejects dropped obligations, unsupported completion and cancellation by an incoming record',()=>{
 const prior=[{label:'Request confirmation',status:'open' as const},{label:'Await reply',status:'open' as const}];
 const steps=[{...prior[0],status:'done',basis:'employee',quote:'I asked'},{...prior[1],basis:'unchanged',quote:''}];
 expect(verifyCommitments(steps,prior,'I asked',[],'waiting',false)[1].status).toBe('open');
 expect(()=>verifyCommitments(steps.slice(0,1),prior,'I asked',[],'completed',false)).toThrow();
 expect(()=>verifyCommitments(steps,prior,null,[],'waiting',false)).toThrow();
 expect(()=>verifyCommitments(steps,prior,'I asked',[],'completed',false)).toThrow();
 expect(()=>verifyCommitments([{...steps[0],basis:'record',status:'cancelled'},steps[1]],prior,null,['I asked'],'waiting',false)).toThrow();
});

it.skipIf(process.env.TA_PARALLEL_TEST!==base+'ta_parallel_test')('isolates leases, stale corrections and revoked publication',async()=>{
 const db=configure('ta_parallel_test');
 vi.stubEnv('TA_AGENT_OPENAI_KEY','no-external-requests');
 vi.stubGlobal('fetch',vi.fn().mockRejectedValue(Error('No network')));
 try{
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await seed(db);
  await announceMeetingWorker();
  await start();
  const held=(await claim())!;
  expect(held.turn_id).toBe(first);
  expect((await chatState(a,a.user.id,report)).analysisContext?.redirect).toBe(true);
  await Promise.all([ask(),delegate()]);
  const jobs=await Promise.all([claim(),claim(),claim()]);
  expect(jobs.filter(Boolean).map(j=>j!.turn_id).sort()).toEqual([question,colleague]);
  await expect(chatState(b,b.user.id,report)).rejects.toThrow();
  await expect(send(b,report,uuid(99),'Change it',first,true)).rejects.toThrow();
  await saveChatBudget(a,3);
  await expect(redirect()).rejects.toThrow('allowance');
  expect((await entries(db))[0].status).toBe('running');
  await saveChatBudget(a,5);
  await redirect();
  expect(await redirect()).toBe(false);
  await expect(send(a,report,uuid(99),'Stale',first,true)).rejects.toThrow('changed');
  await expect(checkpoint(held,{stage:'deleted',event:'synthetic',active:true,evidence:{answer:'obsolete',references:[]}})).rejects.toThrow('Lease lost');
  expect(await claim()).toBeUndefined();
  await release(held,0);
  const active=jobs.find(row=>row?.turn_id===question)!;
  await db.query('UPDATE assistant_grants SET revoked_at=now() WHERE id=$1',[active.grant_id]);
  await expect(checkpoint(active,{stage:'deleted',event:'synthetic',active:true,evidence:{answer:'revoked',references:[]}})).rejects.toThrow();
  expect((await entries(db)).every(r=>r.evidence===null)).toBe(true);
  expect(fetch).not.toHaveBeenCalled();
 }finally{await db.end();vi.unstubAllGlobals();vi.unstubAllEnvs();}
},60000);

it.skipIf(!live)('runs the controlled live concurrency trial',async()=>{
 if(process.env.TA_PARALLEL_DATABASE!==base+'ta_parallel_live'||process.env.TA_PARALLEL_MAX_USD!=='5')throw Error('Isolated trial required');
 const db=configure('ta_parallel_live');
 try{
  if(live==='setup'){
   expect((await db.query("SELECT 1 FROM pg_tables WHERE schemaname='public'")).rowCount).toBe(0);
   await seed(db);
   await db.query(`CREATE TABLE parallel_cases(id uuid PRIMARY KEY);
    CREATE FUNCTION check_case() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
     PERFORM pg_advisory_xact_lock(871216);
     IF EXISTS(SELECT 1 FROM parallel_cases WHERE id=NEW.turn_id) THEN RETURN NEW; END IF;
     IF NOT EXISTS(SELECT 1 FROM assistant_chat_turns WHERE id=NEW.turn_id AND engine_state#>>'{brief,followUp,trigger}'='change') OR
        (SELECT count(*) FROM parallel_cases)>=7 THEN RAISE EXCEPTION 'Outside trial'; END IF;
     INSERT INTO parallel_cases VALUES(NEW.turn_id); RETURN NEW;
    END $$;
    CREATE TRIGGER parallel_limit BEFORE INSERT ON assistant_meeting_runs FOR EACH ROW EXECUTE FUNCTION check_case();`);
   await db.query('INSERT INTO parallel_cases SELECT unnest($1::uuid[])',[[first,question,colleague,correction,texted,revocation]]);
   return;
  }
  const key=process.env.TA_AGENT_OPENAI_KEY;
  if(!key)throw Error('Worker credential required');
  const previous=await entries(db);
  await announceMeetingWorker();
  if(live==='compete'){
   expect(previous.length).toBe(0);
   await start();
   await runMeetingStep();
   expect((await entries(db))[0].stage).toBe('observing');
   // Hold the original lease at the provider boundary, without releasing source material.
   await wait(2100);
   const held=await claim();
   expect(held?.turn_id).toBe(first);
   try{
    await Promise.all([ask(),delegate()]);
    await settle(db,first);
    const state=await chatState(a,a.user.id,report);
    expect(state.analysisContext?.redirect).toBe(true);
    await redirect();
   }finally{if(held)await release(held,0);}
  }else if(live==='text'){
   expect(previous.length).toBe(4);
   expect(previous.find(r=>r.turn_id===colleague)?.status).toBe('completed');
   await send(b,garden,texted,'I already texted her.',colleague);
  }else if(live==='decision'){
   expect(previous.length).toBe(5);
   mailbox(2);
   await db.query("UPDATE assistant_responsibilities SET scan_at=now() WHERE thread_id=$1 AND state='waiting'",[garden]);
   expect(await wakeResponsibility()).toBe(true);
  }else if(live==='revoke'){
   expect(previous.length).toBe(6);
   await send(a,revoked,revocation,'Please research the gallery decisions and give me the full picture from the available records.');
   await runMeetingStep();
   const pending=(await entries(db)).find(r=>r.turn_id===revocation);
   expect(pending.stage).toBe('observing');
   for(let i=0;i<25;i++){
    const s=await managedProvider(key).observe(pending.session_id);
    if(s.status==='requires_action')break;
    await wait(800);
   }
   await db.query('UPDATE assistant_grants SET revoked_at=now() WHERE user_id=$1 AND workspace_id=$2',[a.user.id,ws]);
  }else if(live!=='reconcile')throw Error('Unknown case');
  await settle(db);
  const results=await entries(db);
  for(const r of results){
   expect(r.events.filter((e:{event:string})=>e.event==='create_intent')).toHaveLength(1);
   expect(r.stage).toBe('deleted');
   await expect(managedProvider(key).observe(r.session_id)).rejects.toMatchObject({status:404});
  }
  if(live==='compete'){
   const old=results.find(r=>r.turn_id===first);
   expect(old.status).toBe('interrupted');
   expect(old.evidence).toBeNull();
   expect(old.events.some((e:{event:string})=>e.event==='submitted')).toBe(false);
   expect(results.find(r=>r.turn_id===question).evidence.answer).toMatch(/Blue Annex/i);
   expect(results.find(r=>r.turn_id===correction).evidence.answer).toMatch(/west.*tripod|tripod.*west/i);
   await expect(chatState(b,b.user.id,quick)).rejects.toThrow();
   expect((await chatState(b,b.user.id,garden)).turns[0].commitments?.filter(c=>c.status==='open')).toHaveLength(2);
  }
  if(live==='text'||live==='decision'){
   const state=await chatState(b,b.user.id,garden);
   const items=state.turns.at(-1)?.commitments;
   expect(items?.filter(c=>c.status==='done')).toHaveLength(live==='text'?1:2);
   expect(state.responsibility?.state).toBe(live==='text'?'waiting':'completed');
  }
  if(live==='revoke'){
   const lost=results.find(r=>r.turn_id===revocation);
   expect(lost.evidence).toBeNull();
   expect(lost.status).toBe('failed');
   expect(lost.events.some((e:{event:string})=>e.event==='cancel_requested')).toBe(true);
   expect(lost.events.some((e:{event:string})=>e.event==='submitted')).toBe(false);
   expect((await chatState(a,a.user.id,quick)).turns[0].citations).toBeUndefined();
  }
 }finally{await db.end();vi.unstubAllEnvs();}
},240000);
