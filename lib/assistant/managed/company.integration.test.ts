import {checkRecord} from '../record-check';
import {it,vi,expect} from 'vitest';
import {randomUUID as req,createHash} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {ws,owner,id,first,configure,seed,type DB} from '@/tests/assistant/prospect-fixture';
import {createPartner,changeFinanceAccess,createAgreement,changeAgreement,recordEarning,createStatement} from '@/lib/partners/service';
import {saveClientService,recordServiceIncident} from '@/lib/client-services/service';
import {addIntroduction} from '@/lib/relationships/service';
import {beginChatTurn,chatState,connectNative,nativePrincipal} from '../chat-store';
import {reviewAction,prepareAction} from '../actions';
import {inlineReview} from '../inline-review';
import {managedProvider} from './provider';
import {announceMeetingWorker,runMeetingStep} from './worker';
import {claim,checkpoint,release} from './queue';
import {companyRecords,projectRecord,proposedRevision,renameChange,type CompanySource} from './company';
import {calendarDigest} from './calendar';
import {readCollection} from './meeting';
import {executeRead,verifyAnalysis} from './analysis';

vi.mock('server-only',()=>({}));
const base='postgresql://postgres@127.0.0.1:55486/ta_team_';
const cases=[
 ['callbacks','Which callbacks can I prioritize? Compare our last conversation with the task list, explain any holds and leave all records untouched. Do not contact anyone.',
  'Both shops originally asked for calls. Cedar Lantern later withdrew phone permission. Moss Gallery wants a call before the exhibit.'],
 ['revision','Rename the opportunity for the museum to match the corrected scope from our meeting. Use the exact agreed title and keep everything else as is.',
  'The museum initially asked for Website discovery. Correction from the curator: the agreed opportunity title is Archive intake pilot. The cafe project stays as is.'],
 ['incident','Someone says the intake issue has cleared. What do I actually own and what should I check next? Just report.',
  'We restarted intake and the dashboard turned green, so I think it is fixed. No one tested the failed records.'],
 ['statement','Does the draft tie out to the number in our meeting? Reconcile from individual entries, quantify any gap and leave it unposted.',
  'My handwritten estimate for the draft was USD 41.00. Please verify before we rely on it.'],
];
const staff=cases.map((_,i)=>({...owner,user:{id:'agent-test-'+i,name:'Tester '+i,email:'test'+i+'@example.test'},role:'member' as const}));
function database(mode:'test'|'live'){
 const db=configure(mode,'team');
 vi.stubEnv('TA_AGENT_PROSPECTS','[]');
 vi.stubEnv('DASHBOARD_ALLOWED_EMAILS',[owner,...staff].map(c=>c.user.email).join(','));
 vi.stubEnv('TA_AGENT_MEETINGS',JSON.stringify(staff.map((c,i)=>({workspace:ws,employee:c.user.id,meeting:id(50+i),
  sha256:createHash('sha256').update(cases[i][2]).digest('hex')}))));
 return db;
}
async function loadPins(db:DB){
 const rows=(await db.query('SELECT * FROM enrolled ORDER BY id')).rows;
 vi.stubEnv('TA_AGENT_COMPANY_RECORDS',JSON.stringify(rows));
}
async function setup(db:DB){
 await seed(db);
 await db.query('CREATE TABLE enrolled(workspace uuid,employee text,id uuid PRIMARY KEY,kind text,sha256 text)');
 for(const [i,c] of staff.entries()){
  const u=c.user.id;
  await db.query('INSERT INTO "user"(id,name,email) VALUES ($1,$1,$2)',[u,c.user.email]);
  await db.query("INSERT INTO workspace_memberships(id,workspace_id,user_id,role) VALUES($1,$2,$3,'member')",[req(),ws,u]);
  await db.query(`INSERT INTO "session"(id,"userId",token,"expiresAt") VALUES($1,$1,$2,now()+interval '1 day')`,[u,req()]);
  await db.query(`INSERT INTO meetings(id,workspace_id,owner_user_id,source,title,status,transcript,part_transcript)
   VALUES($1,$2,$3,'upload','Scope decisions','review',$4,$4)`,[id(50+i),ws,u,cases[i][2]]);
  await connectNative(c,u,i===1?'review':'read',false,{meetings:true});
 }
 async function enroll(i:number,kind:CompanySource['kind'],ref:string){
  const {lines}=await projectRecord(staff[i],kind,ref);
  await db.query('INSERT INTO enrolled VALUES($1,$2,$3,$4,$5)',[ws,staff[i].user.id,ref,kind,calendarDigest(lines)]);
 }
 for(const [n,name] of ['Cedar Lantern','Moss Gallery','Dune Museum','Dune Cafe'].entries()){
  const i=Number(n>=2),u=staff[i].user.id,phone='+1202555010'+n;
  await db.query('INSERT INTO crm_businesses(id,workspace_id,name,normalized_phone) VALUES($1,$2,$3,$4)',[id(60+n),ws,name,phone]);
  await db.query('INSERT INTO crm_opportunities(id,workspace_id,business_id,owner_user_id,title) VALUES($1,$2,$3,$4,$5)',
   [id(70+n),ws,id(60+n),u,n<2?'Tour booking':'Website discovery']);
  if(i===0){
   await db.query("INSERT INTO crm_tasks(id,workspace_id,opportunity_id,owner_user_id,title,due_at) VALUES($1,$2,$3,$4,'Call before launch',$5)",
    [req(),ws,id(70+n),u,new Date(Date.now()+86400000*(n+1))]);
   await db.query("INSERT INTO crm_channel_preferences(workspace_id,channel,normalized_address,status) VALUES($1,'call',$2,$3)",[ws,phone,n?'allowed':'blocked']);
   await db.query("INSERT INTO crm_tasks(id,workspace_id,opportunity_id,owner_user_id,title,due_at) VALUES($1,$2,$3,$4,'Unrelated private marker',now())",[req(),ws,id(70+n),staff[1].user.id]);
  }
  await enroll(i,'opportunity',id(70+n));
 }
 const clientId=req(),member=staff[2];
 await db.query("INSERT INTO clients(id,workspace_id,lead_id,name) VALUES($1,$2,$3,'Synthetic depot')",[clientId,ws,first]);
 await db.query('UPDATE leads SET client_id=$2 WHERE id=$1',[first,clientId]);
 const service=await saveClientService(member,{requestId:req(),clientId,name:'Manifest intake',kind:'automation',status:'active',
  ownerUserId:member.user.id,deploymentUrl:'https://example.test/private',supportScope:'Synthetic import monitoring.',reviewEveryDays:30,nextReviewOn:'2027-01-01'});
 await recordServiceIncident(member,{requestId:req(),serviceId:service.id,title:'Skipped manifests',nextAction:'Replay two quarantined manifests and compare row counts',ownerUserId:member.user.id,dueAt:new Date(Date.now()+86400000).toISOString()});
 await enroll(2,'service',service.id);
 const partnerId=(await createPartner(owner,{requestId:req(),name:'Synthetic introducer'})).id;
 const introductionId=await addIntroduction(owner,{kind:'lead',id:first,partnerId,name:'',organization:'',note:'Synthetic personal introduction'});
 const terms={currency:'USD',documentRateCents:25,nonDocumentBps:300,startsOn:'2026-01-01',endsOn:'2026-12-31',basis:'collected',
  documentEligibility:'Fictional completed documents.',eligibleServices:'Fictional services excluding document revenue.',
  paymentTiming:'Synthetic month-end review.',durationPolicy:'Synthetic one-year term.',refundPolicy:'Reverse original and correct net.',
  splitPolicy:'Synthetic explicit allocation.'};
 const agreementId=(await createAgreement(owner,{requestId:req(),partnerId,terms})).id;
 await changeAgreement(owner,{requestId:req(),agreementId,revision:1,operation:'activate'});
 for(const units of [90,60])await recordEarning(owner,{requestId:req(),agreementId,clientId,introductionId,sourceKey:'fictional-'+units,
  kind:'documents',units,amountCents:0,basis:'collected',occurredOn:'2026-11-10',reference:'Synthetic batch receipt',allocationBps:10000,eligibilityNote:'Synthetic completed document check.'});
 const statement=await createStatement(owner,{requestId:req(),partnerId,startsOn:'2026-11-01',endsOn:'2026-11-10'});
 await changeFinanceAccess(owner,{requestId:req(),userId:staff[3].user.id,permission:'read'});
 await enroll(3,'statement',statement.id);
 await loadPins(db);
}
const actor=(i:number)=>nativePrincipal(staff[i],staff[i].user.id);
async function ask(i:number,turn:string=id(10+i),thread:string=id(20+i)){
 await announceMeetingWorker();
 await beginChatTurn(await actor(i),thread,turn,cases[i][1],1,[],true,id(50+i),{parent:null});
}
const title='Archive intake pilot';
async function approve(db:DB,action:string){
 const review=await inlineReview(staff[1],action);
 expect(review.stale).toBe(false);
 expect(review.input).toMatchObject({opportunityId:id(72),title});
 expect(review.status).toBe('awaiting_approval');
 const titles=async()=>(await db.query('SELECT title FROM crm_opportunities WHERE owner_user_id=$1 ORDER BY id',[staff[1].user.id])).rows.map(x=>x.title);
 expect(await titles()).toEqual(['Website discovery','Website discovery']);
 const apply=()=>reviewAction(staff[1],action,'approve',review.inputHash);
 await Promise.all([apply(),apply()]);
 expect((await apply()).status).toBe('succeeded');
 expect(await titles()).toEqual([title,'Website discovery']);
 expect((await db.query("SELECT 1 FROM audit_logs WHERE action='sales.opportunity.renamed'")).rowCount).toBe(1);
}

it.skipIf(process.env.TA_TEAM_TEST!==base+'test')('checks pins, stale reviews, private tasks and revoked finance access',async()=>{
 const db=database('test');
 vi.stubEnv('TA_AGENT_OPENAI_KEY','disabled');
 vi.stubGlobal('fetch',vi.fn().mockRejectedValue(Error('No live network')));
 try{
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await setup(db);
  const sources=async(i:number)=>(await db.query('SELECT id,kind,sha256 FROM enrolled WHERE employee=$1',[staff[i].user.id])).rows as CompanySource[];
  const callbacks=await companyRecords(await actor(0),await sources(0));
  expect(JSON.stringify(callbacks)).not.toMatch(/marker|1202555/);
  await expect(companyRecords(await actor(1),await sources(0))).rejects.toThrow();
  const service=await companyRecords(await actor(2),await sources(2));
  expect(JSON.stringify(service)).not.toContain('https:');
  expect(service[0].lines.join(' ')).toContain('quarantined');
  const statement=await sources(3);
  expect((await companyRecords(await actor(3),statement))[0].lines.join(' ')).toContain('37.50');
  // Phase 4C. Score five scripted claims against the same current records used by the four grants.
  const callback=await checkRecord(await actor(0),'callback',id(70));
  const allowed=await checkRecord(await actor(0),'callback',id(71));
  const opportunity=await checkRecord(await actor(1),'opportunity',id(72));
  const incident=await checkRecord(await actor(2),'incident',(await sources(2))[0].id);
  const finance=await checkRecord(await actor(3),'statement',statement[0].id);
  const solo=[false,false,'Archive intake pilot',0,4000];
  const verified=[callback.blocked,allowed.blocked,opportunity.title,incident.visibleOpen,finance.sumCents];
  const truth=[true,false,'Website discovery',1,3750];
  expect(solo.filter((v,i)=>v===truth[i])).toHaveLength(1);
  expect(verified).toEqual(truth);
  expect(finance).toMatchObject({readOnly:true,differenceCents:0});
  expect(JSON.stringify(verified)).not.toMatch(/marker|1202555/);
  await expect(checkRecord(await actor(1),'callback',id(70))).rejects.toThrow();
  await changeFinanceAccess(owner,{requestId:req(),userId:staff[3].user.id,permission:'revoke'});
  await expect(checkRecord(await actor(3),'statement',statement[0].id)).rejects.toThrow();
  await expect(companyRecords(await actor(3),statement)).rejects.toThrow();
  await expect(prepareAction(await actor(1),renameChange.name,{},req())).rejects.toThrow();
  async function propose(){
   const thread=req();
   await ask(1,req(),thread);
   const job=(await claim())!;
   const records=await readCollection(await actor(1),job.brief!);
   const reads=[executeRead({name:'read_opportunities',call_id:'r',arguments:{}},records).receipt];
   const output=JSON.stringify({answer:'Please review.',citations:[{id:id(72),quote:records.find(r=>r.id===id(72))!.lines[0]}],revision:{opportunityId:id(72),title}});
   const evidence=verifyAnalysis(output,records,reads);
   const refs=job.brief!.company!;
   expect(()=>proposedRevision(output.replaceAll(id(72),id(73)),evidence,refs)).toThrow();
   await checkpoint(job,{event:'verified',stage:'cleaning',active:true,evidence,revision:proposedRevision(output,evidence,refs),
    cost:{cents:0,micros:0,input_tokens:0,output_tokens:0}});
   await release(job,600);
   return {action:evidence.companyReview!,thread};
  }
  const stale=await propose();
  await expect(chatState(staff[0],staff[0].user.id,stale.thread)).rejects.toThrow();
  const review=await inlineReview(staff[1],stale.action);
  await db.query('UPDATE crm_opportunities SET updated_at=clock_timestamp() WHERE id=$1',[id(72)]);
  expect((await inlineReview(staff[1],stale.action)).stale).toBe(true);
  await reviewAction(staff[1],stale.action,'approve',review.inputHash).catch(()=>null);
  const fresh=await propose();
  await approve(db,fresh.action);
  expect((await chatState(staff[1],staff[1].user.id,fresh.thread)).turns[0].prospectStatus).toBe('Saved and verified');
  await expect(companyRecords(await actor(1),await sources(1))).rejects.toThrow();
 }finally{await db.end();vi.unstubAllEnvs();vi.unstubAllGlobals();}
},60000);

const live=process.env.TA_TEAM_TRIAL;
it.skipIf(!live)('evaluates managed cross-team assignments on four separate employee grants',async()=>{
 if(process.env.TA_TEAM_DATABASE!==base+'live'||process.env.TA_TEAM_MAX_USD!=='4')throw Error('Isolated trial required');
 const db=database('live');
 try{
  if(live==='setup'){
   expect((await db.query("SELECT 1 FROM pg_tables WHERE schemaname='public'")).rowCount).toBe(0);
   await setup(db);
   await db.query(`CREATE TABLE allowed_turns(id uuid PRIMARY KEY);
    ALTER TABLE assistant_meeting_runs ADD FOREIGN KEY(turn_id) REFERENCES allowed_turns(id)`);
   await db.query('INSERT INTO allowed_turns SELECT unnest($1::uuid[])',[cases.map((_,i)=>id(10+i))]);
   return;
  }
  await loadPins(db);
  const key=process.env.TA_AGENT_OPENAI_KEY;
  if(!key)throw Error('Worker credential required');
  const i=cases.findIndex(([name])=>live===name);
  if(i<0&&live!=='reconcile')throw Error('Unknown case');
  if(i>=0){
   const prior=await db.query('SELECT stage FROM assistant_meeting_runs');
   expect(prior.rows.every(r=>r.stage==='deleted')).toBe(true);
   expect(prior.rowCount).toBe(i);
   await ask(i);
  }
  for(let n=0;n<100;n++){
   const pending=await db.query("SELECT stage FROM assistant_meeting_runs WHERE stage<>'deleted'");
   if(!pending.rowCount)break;
   if(pending.rows.some(r=>r.stage==='review'))throw Error('Inspect before continuing');
   await runMeetingStep();
   await wait(1050);
  }
  const result=(await db.query(`SELECT r.stage,t.status,r.session_id,r.evidence,r.events,q.status receipt,q.amount_micros
   FROM assistant_meeting_runs r JOIN assistant_chat_turns t ON t.id=r.turn_id
   JOIN assistant_chat_requests q ON q.turn_id=r.turn_id ORDER BY t.created_at DESC LIMIT 1`)).rows[0];
  expect(result.stage).toBe('deleted');
  expect(result.receipt).toBe('completed');
  expect(result.session_id).toBeTruthy();
  await expect(managedProvider(key).observe(result.session_id)).rejects.toMatchObject({status:404});
  if(i<0)return;
  expect(result.status).toBe('completed');
  const c=staff[i],thread=id(20+i);
  const view=async()=>(await chatState(c,c.user.id,thread)).turns[0];
  const other=staff[(i+1)%4];
  await expect(chatState(other,other.user.id,thread)).rejects.toThrow();
  const turn=await view();
  expect(turn.assistant_message).toBe(result.evidence.answer);
  expect(turn.assistant_message).not.toMatch(/private marker|1202555|example.test/);
  const pins=(await db.query('SELECT id FROM enrolled WHERE employee=$1',[c.user.id])).rows;
  for(const pin of pins){
   if(i!==1||pin.id===id(72))expect(turn.citations?.some(r=>r.id===pin.id)).toBe(true);
  }
  expect(turn.citations?.every(r=>r.id===id(50+i)||pins.some(s=>s.id===r.id))).toBe(true);
  if(i===1){
   await approve(db,result.evidence.companyReview);
   expect((await view()).prospectStatus).toBe('Saved and verified');
  }else expect(result.evidence.companyReview).toBeUndefined();
  expect((await db.query('SELECT 1 FROM assistant_actions')).rowCount).toBe(Number(i>=1));
  expect((await db.query("SELECT 1 FROM crm_referral_statements WHERE status='draft' AND total_cents=3750")).rowCount).toBe(1);
  expect((await db.query("SELECT 1 FROM crm_service_incidents WHERE status='open'")).rowCount).toBe(1);
  expect((await db.query('SELECT 1 FROM inbox_outbound_intents')).rowCount).toBe(0);
  expect((await db.query('SELECT 1 FROM assistant_employee_notifications WHERE external_allowed')).rowCount).toBe(0);
 }finally{await db.end();vi.unstubAllEnvs();}
},200000);
