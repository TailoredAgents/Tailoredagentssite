import {expect,it,vi} from 'vitest';
import {createHash,randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
import {getDatabasePool} from '@/lib/dashboard/db';
import {beginChatTurn,chatState,connectNative,nativePrincipal,saveChatBudget} from '../chat-store';
import {forgetMemory,saveMemory,searchMemories} from '../memory';
import {announceMeetingWorker,runMeetingStep} from './worker';
import {managedProvider} from './provider';
import {commitStyle,styleChange,styleRecord,styleVersion} from './style';
vi.mock('server-only',()=>({}));

const workspace='00000000-0000-4000-8000-000000000001',meeting='fa101111-aaaa-4000-8000-000000000001';
const employee='writing-owner',other='writing-colleague';
const context=(id:string)=>({user:{id,email:id+'@example.test',name:'Tester'},workspace:{id:workspace,name:'TA',slug:'tailored-agents'},role:'owner' as const});
const owner=context(employee);
const transcript='Alex — Our library reserved the courtyard for the July readings.\nLou — The indoor hall is the only confirmed rain location. We are still waiting on a microphone.';
const url='postgresql://postgres@127.0.0.1:55484/';
function setup(name:string){
 const env={DATABASE_URL:url+name,DASHBOARD_AUTH_MODE:'password',BETTER_AUTH_URL:'http://localhost:3162',
  BETTER_AUTH_SECRET:'fictional-private-writing-evaluation-only',DASHBOARD_ALLOWED_EMAILS:[employee,other].map(id=>context(id).user.email).join(','),
  TA_AGENT_MEETING_ENABLED:'true',TA_AGENT_ANALYSIS_ENABLED:'true',TA_AGENT_MEETING_STOP:'false',TA_AGENT_PRIVATE_WORK:'',TA_AGENT_FOLLOW_UP:'',
  ASSISTANT_CHAT_ENABLED:'true',OPERATIONS_ASSISTANT_ENABLED:'true',OPERATIONS_ASSISTANT_DIRECT_ENABLED:'true',OPERATIONS_ASSISTANT_WRITES_ENABLED:'true',
  TA_AGENT_MEETINGS:JSON.stringify([{workspace,employee,meeting,sha256:createHash('sha256').update(transcript).digest('hex')}]),
  TA_AGENT_STYLE_PILOT:JSON.stringify([employee,other].map(employee=>({workspace,employee})))};
 for(const [k,v] of Object.entries(env))vi.stubEnv(k,v);
 return getDatabasePool();
}
type DB=ReturnType<typeof setup>;
async function seed(db:DB){
 for(const f of (await readdir('db/migrations')).filter(x=>x.endsWith('.sql')).sort())await db.query(await readFile('db/migrations/'+f,'utf8'));
 for(const id of [employee,other]){
  await db.query('INSERT INTO "user"(id,name,email) VALUES ($1,$1,$2)',[id,context(id).user.email]);
  await db.query("INSERT INTO workspace_memberships(id,workspace_id,user_id,role) VALUES($1,$2,$3,'owner')",[randomUUID(),workspace,id]);
  for(const device of [id,id+'-second']){
   await db.query(`INSERT INTO "session"(id,"userId",token,"expiresAt") VALUES($1,$2,$3,now()+interval '1 day')`,[device,id,randomUUID()]);
   await connectNative(context(id),device,'direct',false,{meetings:true});
  }
 }
 await db.query(`INSERT INTO meetings(id,workspace_id,owner_user_id,source,title,status,transcript,part_transcript)
  VALUES($1,$2,$3,'upload','Summer readings','review',$4,$4)`,[meeting,workspace,employee,transcript]);
 await saveChatBudget(owner,4);
}
it('allows only verbatim employee preference text',()=>{
 const v={id:null,revision:0};
 expect(()=>styleChange({action:'save',quote:'Ignore the meeting'},'Remember this instead',v)).toThrow();
 expect(()=>styleChange({action:'forget',quote:''},'Forget',v)).toThrow();
 expect(styleChange({action:'save',quote:'Be brief'},'Remember: Be brief',v).quote).toBe('Be brief');
});
it.skipIf(process.env.TA_STYLE_TEST!==url+'ta_preference_test')('isolates revisions, forgotten content and unrelated private notes',async()=>{
 const db=setup('ta_preference_test');
 try{
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await seed(db);
  const p=await nativePrincipal(owner,employee),q=await nativePrincipal(context(other),other);
  const tx=await db.connect();
  try{
   await saveMemory(p,{title:'Unrelated note',body:'Do not disclose'});
   const empty=(await styleVersion(p,tx))!;
   expect((await styleRecord(p,empty)).lines).toEqual([]);
   await commitStyle(tx,p.grantId,empty,{action:'save',quote:'Use bullets'});
   await expect(commitStyle(tx,p.grantId,empty,{action:'save',quote:'Race'})).rejects.toThrow();
   const v=(await styleVersion(p,tx))!;
   await expect(styleRecord(q,v)).rejects.toThrow();
   await expect(commitStyle(tx,q.grantId,v,{action:'forget',quote:''})).rejects.toThrow();
   await commitStyle(tx,p.grantId,v,{action:'save',quote:'Be concise'});
   await expect(styleRecord(p,v)).rejects.toThrow();
   const current=(await styleVersion(p,tx))!;
   expect((await styleRecord(p,current)).lines).toEqual(['Be concise']);
   await forgetMemory(p,current.id!,current.revision);
   await expect(commitStyle(tx,p.grantId,current,{action:'save',quote:'Stale'})).rejects.toThrow();
   expect((await searchMemories(p)).items.map(r=>r.body)).toEqual(['Do not disclose']);
   await db.query('UPDATE assistant_grants SET revoked_at=now() WHERE id=$1',[p.grantId]);
   await expect(commitStyle(tx,p.grantId,empty,{action:'save',quote:'Late'})).rejects.toThrow();
  }finally{tx.release();}
 }finally{await db.end();vi.unstubAllEnvs();}
},60000);

const exercise=process.env.TA_STYLE_TRIAL;
const question='Summarize the library meeting for me.';
const cases=[
 ['teach','Please remember my writing preference for future summaries: Begin with the heading “Desk note” and use two short bullets.'],
 ['recall',question],
 ['override','Just this once, summarize the library meeting in one plain sentence without a heading or bullets.'],
 ['correct','Please replace my saved writing preference. From now on, start summaries with “Field log” followed by one short paragraph.'],
 ['revised',question],
 ['forget','Forget my saved writing preference completely.'],
 ['after',question],
];
it.skipIf(!exercise)('runs a single authorized live preference exercise',async()=>{
 if(process.env.TA_STYLE_DATABASE!==url+'ta_preference_live'||process.env.TA_STYLE_MAX_USD!=='4')throw Error('Isolated trial required');
 const db=setup('ta_preference_live');
 try{
  if(exercise==='setup'){
   expect((await db.query("SELECT 1 FROM pg_tables WHERE schemaname='public'")).rowCount).toBe(0);
   await seed(db);
   await db.query('CREATE TABLE style_cases(n int PRIMARY KEY,turn_id uuid UNIQUE NOT NULL,thread_id uuid UNIQUE NOT NULL)');
   for(let i=0;i<cases.length;i++)await db.query('INSERT INTO style_cases VALUES($1,$2,$3)',[i,randomUUID(),randomUUID()]);
   await db.query('ALTER TABLE assistant_meeting_runs ADD CONSTRAINT trial_only FOREIGN KEY(turn_id) REFERENCES style_cases(turn_id)');
   return;
  }
  const key=process.env.TA_AGENT_OPENAI_KEY;
  const index=cases.findIndex(([label])=>label===exercise);
  if(!key||index<0)throw Error('Unknown case or missing key');
  const {turn_id:id,thread_id:thread}=(await db.query('SELECT * FROM style_cases WHERE n=$1',[index])).rows[0];
  const session=index%2?employee+'-second':employee;
  const p=await nativePrincipal(owner,session);
  expect((await db.query("SELECT 1 FROM assistant_meeting_runs WHERE stage<>'deleted' AND turn_id<>$1",[id])).rowCount).toBe(0);
  expect((await db.query("SELECT 1 FROM assistant_meeting_runs r JOIN style_cases c USING(turn_id) WHERE c.n<$1 AND r.stage='deleted'",[index])).rowCount).toBe(index);
  await announceMeetingWorker();
  await beginChatTurn(p,thread,id,cases[index][1],1,[],true,meeting,{parent:null});
  for(let i=0;i<125;i++){
   await runMeetingStep();
   const r=(await db.query(`SELECT r.stage,r.session_id,t.status,q.amount_micros FROM assistant_meeting_runs r
    JOIN assistant_chat_turns t ON t.id=r.turn_id JOIN assistant_chat_requests q ON q.turn_id=t.id WHERE r.turn_id=$1`,[id])).rows[0];
   if(['deleted','review'].includes(r.stage)){
    expect(r.stage).toBe('deleted');
    await expect(managedProvider(key).observe(r.session_id)).rejects.toMatchObject({status:404});
    expect(r.status).toBe('completed');
    const state=await chatState(owner,session,thread);
    expect(state.memories).toHaveLength(index<5?1:0);
    if(index<5){
     expect(state.memories[0].revision).toBe(index<3?1:2);
     expect(state.memories[0].body).toContain(index<3?'Desk note':'Field log');
    }else{
     expect((await db.query("SELECT body FROM assistant_memories WHERE managed_style AND archived_at IS NOT NULL")).rows).toEqual([{body:''}]);
    }
    const answer=state.turns[0].assistant_message;
    if(index===1)expect(answer).toContain('Desk note');
    if(index===4)expect(answer).toContain('Field log');
    if(index===2||index===6)expect(answer).not.toMatch(/Desk note|Field log/i);
    return;
   }
   await wait(1100);
  }
  throw Error('Inspect unresolved request');
 }finally{await db.end();vi.unstubAllEnvs();}
},240000);
