import {bookOutreach,outreachTimes} from "@/lib/outreach/bookings";
import {recordOutcome} from "@/lib/outreach/handoff";
import {sendSmsMessage} from "@/lib/sms/service";
import {getSmsRecipient} from "./sms";
import {importOutreachRows} from "@/lib/outreach/import";
import {editStyle,replyStyle,styleMethod} from './reply-style';
import {styleIntent,defaults} from './style-contract';
import {controlKnowledge,readKnowledge} from './knowledge';
import {changeWatch,watchList,checkBookingWatches,localDue} from './booking-watch';
import {checkRecord} from './record-check';
import {spaceAction,spaceDetail,spaceList,spaceFile,spaceOptions} from './project-spaces';
import {briefEvidence} from './brief-evidence';
import {workView,workAction} from './work-versions';
import * as documentStore from './documents';
import {questionList,questionAction,questionFile,questionNotice} from './private-questions';
import {controlDocument,documentDownload,storeDocument} from './documents';
import {privateDraft} from '../inbox/private-draft';
import {inlineReview} from './inline-review';
import {prepareFromBrief,prepareFromTurn} from './team-proposals';
import {handoffWork} from './team-handoffs';
import {transitionHandoff} from '@/lib/relationships/handoffs';
import * as scopeAccess from '../conversations/access';
import * as mail from '../inbox/mail-provider';
import * as voice from '../voice/data';
import {dialogues,scoreScriptedTurn} from '../../tests/assistant/conversation-trials';
import {submitBrief,stopBrief,runBrief} from './lead-brief';
import {claim} from './managed/queue';
import {UNRECOGNIZED_AUDIO_SECTION} from '../meetings/grouping';
import {announceMeetingWorker,runMeetingStep} from './managed/worker';
import {commitment,meeting,permit,transcript} from '../../tests/assistant/meeting-fixture';
import {beforeAll,beforeEach,afterAll,describe,it,expect,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import type {Pool} from 'pg';
vi.mock('server-only',()=>({}));
const smsGateway=vi.hoisted(()=>({create:vi.fn()}));
vi.mock('@/lib/twilio/provider',async original=>({...await original<typeof import('@/lib/twilio/provider')>(),createSms:smsGateway.create}));
import {getDatabasePool} from '@/lib/dashboard/db';
import {connectNative,nativePrincipal,chatState,beginChatTurn,saveChatBudget,stopChatTurn,assertTurnActive,chatHistory} from './chat-store';
import {invokeNativeTool,nativeCatalog,discoverNativeTools} from './chat-tools';
import {runChatTurn} from './chat-runner';
import {requestChatResponse} from './chat-provider';
import {manageConnection,reviewAction} from './actions';
import {listGoals} from './goals';
import {runAssistantWorker,enqueueDueRoutine} from './chat-worker';
import {saveMemory,searchMemories,forgetMemory,searchChatHistory} from './memory';
import {saveRoutine,nextRoutineTime,setRoutineEnabled} from './routines';
import {availableSlots} from '@/lib/booking/calendar';
import {getCalendarEntry} from '@/lib/booking/staff';
import {runBookingNotificationWorker} from './booking-notifications';
import {refreshPrincipal} from './oauth';
import {controlAssignment,claimAssignment} from './assignments';
import {workPlanSchema} from './assignment-contract';
const url=process.env.ASSISTANT_CHAT_TEST_DATABASE_URL;
const ws='00000000-0000-4000-8000-000000000001';
const owner={user:{id:'chat-owner',name:'Owner',email:'chat-owner@example.test'},workspace:{id:ws,name:'Tailored Agents',slug:'tailored-agents'},role:'owner' as const};
const other={...owner,user:{id:'chat-other',name:'Other',email:'chat-other@example.test'}};
let pool:Pool;
const answer=(text='Done.')=>({status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text}]}],usage:{input_tokens:100,output_tokens:20}});
const call=(name:string,args:unknown)=>({...answer(),output:[{type:'function_call',call_id:randomUUID(),name,arguments:JSON.stringify(args)}]});
async function connection(mode:'read'|'review'|'direct'='direct',conversations=true){await connectNative(owner,'chat-session',mode,conversations);return nativePrincipal(owner,'chat-session');}
async function turn(){const p=await connection(),id=randomUUID(),thread=randomUUID();await beginChatTurn(p,thread,id,'Help with my work.');return{p,id,thread};}
async function background(){
 vi.stubEnv('ASSISTANT_BACKGROUND_ENABLED','true');
 await pool.query(`INSERT INTO "account"(id,"accountId","providerId","userId",password) VALUES('chat-password','chat-owner','credential',$1,'synthetic-password-hash') ON CONFLICT(id) DO UPDATE SET password=EXCLUDED.password`,[owner.user.id]);
 await connectNative(owner,'chat-session','direct',false,{background:true,routines:true});return nativePrincipal(owner,'chat-session');
}
describe.skipIf(!url)('Native employee assistant integration',()=>{
 beforeAll(async()=>{
  const target=new URL(url!);if(!['localhost','127.0.0.1'].includes(target.hostname)||target.pathname!=='/ta_assistant_chat_test')throw Error('Use the dedicated local disposable chat database.');
  vi.stubEnv('DATABASE_URL',url);vi.stubEnv('BETTER_AUTH_URL','http://localhost:3162');vi.stubEnv('DASHBOARD_AUTH_MODE','password');vi.stubEnv('DASHBOARD_ALLOWED_EMAILS','chat-owner@example.test,chat-other@example.test');vi.stubEnv('BETTER_AUTH_SECRET','synthetic-assistant-only-secret-at-least32');
  pool=getDatabasePool();await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  for(const f of (await readdir('db/migrations')).filter(x=>x.endsWith('.sql')).sort())await pool.query(await readFile('db/migrations/'+f,'utf8'));
  for(const c of [owner,other]){await pool.query('INSERT INTO "user"(id,name,email) VALUES($1,$2,$3)',[c.user.id,c.user.name,c.user.email]);await pool.query("INSERT INTO workspace_memberships(id,workspace_id,user_id,role,status) VALUES($1,$2,$3,'owner','active')",[randomUUID(),ws,c.user.id]);}
 },30000);
 beforeEach(async()=>{
  vi.stubEnv('OPENAI_API_KEY','synthetic-never-sent-to-provider');vi.stubEnv('ASSISTANT_CHAT_ENABLED','true');vi.stubEnv('OPERATIONS_ASSISTANT_ENABLED','true');vi.stubEnv('OPERATIONS_ASSISTANT_WRITES_ENABLED','true');vi.stubEnv('OPERATIONS_ASSISTANT_DIRECT_ENABLED','true');
  await pool.query('TRUNCATE assistant_memories,assistant_routines,assistant_chat_turns,assistant_chat_threads,assistant_chat_requests,assistant_chat_usage,assistant_chat_settings,assistant_actions,assistant_grants,assistant_goals,assistant_activity CASCADE');
  await pool.query("UPDATE workspace_memberships SET role='owner',status='active' WHERE user_id=ANY($1)",[[owner.user.id,other.user.id]]);
  await pool.query(`INSERT INTO "session"(id,"userId",token,"expiresAt") VALUES('chat-session',$1,'synthetic-chat-session',now()+interval '2 days'),('other-session',$2,'synthetic-other-session',now()+interval '2 days') ON CONFLICT(id) DO UPDATE SET "expiresAt"=EXCLUDED."expiresAt"`,[owner.user.id,other.user.id]);
  vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('Unexpected provider call in test')));
  smsGateway.create.mockReset();
  vi.stubEnv('ASSISTANT_BACKGROUND_ENABLED','false');
 });
 afterAll(async()=>{await pool?.end();delete (globalThis as {tailoredAgentsDatabasePool?:Pool}).tailoredAgentsDatabasePool;vi.unstubAllEnvs();vi.unstubAllGlobals();});
 it('Private work check-in reads paused, resumed, stopped and uncertain work through the employee worker without a model',async()=>{
  await saveChatBudget(owner,25);
  const {saveWorkPlan}=await import('./assignments');
  const {workIntent}=await import('./employee-work');
  expect(workIntent("Show my open assignments and email the team")).toBeUndefined();
  const {p,id,thread}=await turn();
  await saveWorkPlan(p,id,{steps:[{id:'one',label:'Review test schedule',status:'done',dependsOn:[],evidence:'Hidden evidence'}]});
  const check=async(message='What are you working on for me?')=>{
   const target=randomUUID();
   await runChatTurn(p,target,randomUUID(),message);
   const [response]=(await chatState(owner,'chat-session',target)).turns;
   expect(response.status,response.assistant_message).toBe('completed');
   return response.assistant_message;
  };
  const control={operation:'assignment',id,threadId:thread};
  await controlAssignment(owner,{...control,action:'pause'});
  const first=await check();
  expect(first).toContain('Review test schedule');expect(first).toContain('1/1 reported');expect(first).toContain('Paused');
  expect(first).toContain('?thread='+thread);expect(first).not.toContain('Hidden evidence');
  await controlAssignment(owner,{...control,action:'resume'});
  expect(await check("What's waiting on me in Vision?")).toContain('Queued');
  await stopChatTurn(owner,thread,id);
  expect(await check()).not.toContain(thread);
  expect(await check('Show my recent Vision work')).toContain('Stopped');
  const failure=randomUUID();
  await beginChatTurn(p,randomUUID(),failure,'Private request details');
  await pool.query("UPDATE assistant_chat_turns SET status='blocked' WHERE id=$1",[failure]);
  await pool.query("INSERT INTO assistant_chat_requests(id,turn_id,workspace_id,month,step,amount_micros) VALUES($1,$2,$3,current_date,1,100)",[randomUUID(),failure,ws]);
  expect(await check()).toContain('Outcome uncertain');
  expect((await pool.query("SELECT status FROM assistant_chat_requests WHERE turn_id=$1",[failure])).rows).toEqual([{status:'reserved'}]);
  expect(fetch).not.toHaveBeenCalled();
 });
 it('Private work check-in keeps assigned sales tasks and goals personal even for an owner, rejects routine, stale and delegated access',async()=>{
  await saveChatBudget(owner,25);
  const {p,id}=await turn();
  await pool.query("UPDATE workspace_memberships SET role='member' WHERE user_id=$1",[other.user.id]);
  const rep={...other,role:'member' as const};
  await connectNative(rep,'other-session','read',true);
  const sales=await nativePrincipal(rep,'other-session'),repTurn=randomUUID();
  await beginChatTurn(sales,randomUUID(),repTurn,'Sales private question');
  const biz=randomUUID(),deal=randomUUID();
  await pool.query("INSERT INTO crm_businesses(id,workspace_id,name) VALUES($1,$2,'Example business')",[biz,ws]);
  await pool.query("INSERT INTO crm_opportunities(id,workspace_id,business_id,owner_user_id,title) VALUES($1,$2,$3,$4,'Example deal')",[deal,ws,biz,other.user.id]);
  await pool.query("INSERT INTO crm_tasks(id,workspace_id,opportunity_id,owner_user_id,title,due_at,notes) VALUES($1,$2,$3,$4,'Sales followup',now(),'Private CRM body')",[randomUUID(),ws,deal,other.user.id]);
  for(const c of [rep,owner])await pool.query("INSERT INTO assistant_goals(id,workspace_id,user_id,title,due_date,notes) VALUES($1,$2,$3,$4,current_date-1,'Hidden goal details')",[randomUUID(),ws,c.user.id,c.user.name+' target']);
  const read=async()=>JSON.stringify(await invokeNativeTool(sales,repTurn,'get_my_work','{}'));
  const mine=await read();
  expect(mine).toContain('Sales followup');expect(mine).toContain('Other target');expect(mine).toContain('"overdue":true');
  expect(mine).not.toMatch(/Owner target|Private CRM body|Hidden goal details|private question/);
  const owners=JSON.stringify(await invokeNativeTool(p,id,'get_my_work','{}'));
  expect(owners).toContain('Owner target');expect(owners).not.toMatch(/Sales followup|Other target|private question/);
  await expect(invokeNativeTool(p,repTurn,'get_my_work','{}')).rejects.toThrow();
  await expect(invokeNativeTool(p,id,'get_my_work',JSON.stringify({userId:other.user.id}))).rejects.toThrow();
  const {routinePolicy}=await import('./routine-policy');
  await expect(routinePolicy.run({routine:true,recommendationsOnly:false},read)).rejects.toThrow();
  for(const denied of [{...p,clientId:'external'},{...p,context:{...owner,role:'viewer' as const}},{...p,scopes:p.scopes.filter(s=>s!=='memory:read')}]){
   expect(nativeCatalog(denied).some(t=>t.name==='get_my_work')).toBe(false);
  }
  await pool.query("UPDATE crm_tasks SET owner_user_id=$2 WHERE opportunity_id=$1",[deal,owner.user.id]);
  expect(await read()).not.toContain('Sales followup');
  await manageConnection(rep,sales.grantId,'revoke');await expect(read()).rejects.toThrow();
  await pool.query('DELETE FROM crm_opportunities WHERE id=$1',[deal]);
 });
 it('Private work check-in returns a reviewed action receipt without repeating a change on a paraphrased question',async()=>{
  await saveChatBudget(owner,25);
  const p=await connection('review'),first=randomUUID(),job=randomUUID();
  const responses=[call('use_business_tool',{name:'save_goal',arguments:'{"title":"Sensitive title"}'}),
   call('use_business_tool',{name:'get_my_work',arguments:'{}'}),answer('Review the proposal.'),answer('Saved.')];
  const provider=vi.fn().mockImplementation(async()=>Response.json(responses.shift()));vi.stubGlobal('fetch',provider);
  await runChatTurn(p,first,job,'Save my private goal.');
  const action=(await pool.query('SELECT id FROM assistant_actions')).rows[0].id;
  await runChatTurn(p,randomUUID(),randomUUID(),'Do you have work pending my review?');
  const readback=JSON.stringify(JSON.parse(provider.mock.calls[2][1].body).input);
  expect(readback).toContain('?action='+action);expect(readback).toContain('awaiting_approval');
  expect(readback).not.toContain('Sensitive title');expect((await listGoals(owner)).total).toBe(0);
  await reviewAction(owner,action,'approve');await runAssistantWorker(job,10);
  const thread=randomUUID();await runChatTurn(p,thread,randomUUID(),'Show my recent Vision work');
  const text=(await chatState(owner,'chat-session',thread)).turns[0].assistant_message;
  expect(text).toContain('succeeded');expect(text).toContain('doesn’t confirm delivery');
  expect(provider).toHaveBeenCalledTimes(4);expect((await listGoals(owner)).total).toBe(1);
 });
 it('Private work check-in recovers from a real budget block only after the member resumes and never adopts a different grant',async()=>{
  await saveChatBudget(owner,25);
  await pool.query("UPDATE workspace_memberships SET role='member' WHERE user_id=$1",[other.user.id]);
  const member={...other,role:'member' as const};
  await connectNative(member,'other-session','read',false);
  const p=await nativePrincipal(member,'other-session'),id=randomUUID(),thread=randomUUID();
  await beginChatTurn(p,thread,id,'Summarize the project.',.25);
  await pool.query("INSERT INTO assistant_chat_requests(id,turn_id,workspace_id,month,step,amount_micros,status) VALUES($1,$2,$3,current_date,98,240000,'completed')",[randomUUID(),id,ws]);
  await runAssistantWorker(id,1);
  const check=async()=>{
   const target=randomUUID();await runChatTurn(p,target,randomUUID(),'Show my Vision priorities');
   return (await chatState(member,'other-session',target)).turns[0].assistant_message;
  };
  const blocked=await check();
  expect(blocked).toContain('Blocked');expect(blocked).toContain('Sales tasks weren’t checked');
  expect(fetch).not.toHaveBeenCalled();
  await expect(controlAssignment(owner,{operation:'assignment',id,threadId:thread,action:'resume'})).rejects.toThrow();
  await controlAssignment(member,{operation:'assignment',id,threadId:thread,action:'resume',maxCostDollars:1});
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(Response.json(answer('Summary complete.'))));
  await runAssistantWorker(id,3);
  expect((await chatState(member,'other-session',thread)).turns[0].status).toBe('completed');
  expect(await check()).not.toContain(thread);
  const hidden=randomUUID();await beginChatTurn(p,hidden,randomUUID(),'Different session');
  const session=randomUUID();
  await pool.query(`INSERT INTO "session"(id,"userId",token,"expiresAt") VALUES($1,$2,$3,now()+interval '1 day')`,[session,member.user.id,randomUUID()]);
  await connectNative(member,session,'read',false);
  const separate=await nativePrincipal(member,session),target=randomUUID();
  await runChatTurn(separate,target,randomUUID(),'Show my open assignments');
  expect((await chatState(member,session,target)).turns[0].assistant_message).toContain('on this connection (0)');
  expect(fetch).toHaveBeenCalledTimes(1);
 });
 it('Voice agent uses scoped OpenClaw tools, conversation history and exact review even for direct grants',async()=>{
  vi.stubEnv('ASSISTANT_VOICE_AGENT_ENABLED','true');
  await saveChatBudget(owner,25);
  const p=await connection('direct'),thread=randomUUID(),first=randomUUID(),second=randomUUID();
  const model=[call('use_business_tool',{name:'get_my_work',arguments:'{}'}),answer('No work is waiting.'),
    call('use_business_tool',{name:'save_goal',arguments:'{"title":"Fictional planning day"}'}),answer('Saved after your review.')];
  const provider=vi.fn().mockImplementation(async()=>Response.json(model.shift()));vi.stubGlobal('fetch',provider);
  const start=(id:string,message:string)=>beginChatTurn(p,thread,id,message,undefined,[],true,undefined,undefined,'agent');
  await start(first,'Do I have anything waiting in my other chats?');
  await runAssistantWorker(first,30,true);
  const one=(await chatState(owner,'chat-session',thread)).turns[0];
  expect(one.status,one.assistant_message).toBe('completed');
  const payload=(i:number)=>JSON.parse(provider.mock.calls[i][1].body);
  expect(payload(0).tools.map((t:{name:string})=>t.name)).toEqual(['find_business_tools','use_business_tool','update_work_plan','request_employee_input']);
  expect(payload(0).instructions).toContain('Spoken assent is never approval');
  expect(JSON.stringify(payload(1).input)).toContain('assignments');
  const request='Then save a goal for my fictional planning day.';
  await start(second,request);await runAssistantWorker(second,30,true);
  expect(JSON.stringify(payload(2).input)).toContain('No work is waiting.');
  const latest=(await chatState(owner,'chat-session',thread)).turns.at(-1)!;
  expect(latest.status,latest.assistant_message).toBe('waiting');expect(latest.waiting_action_id).toBeTruthy();
  const check=randomUUID();
  await runChatTurn(p,check,randomUUID(),'Show my open assignments');
  expect((await chatState(owner,'chat-session',check)).turns[0].assistant_message).toContain('?action='+latest.waiting_action_id);
  expect((await listGoals(owner)).total).toBe(0);
  expect(await start(second,request)).toBe(false);
  await expect(beginChatTurn(p,thread,second,request,undefined,[],true,undefined,undefined,true)).rejects.toThrow();
  await expect(reviewAction(other,latest.waiting_action_id!,'approve')).rejects.toThrow();
  await reviewAction(owner,latest.waiting_action_id!,'approve');await runAssistantWorker(second,10);
  expect((await listGoals(owner)).total).toBe(1);expect(provider).toHaveBeenCalledTimes(4);
  expect((await chatState(owner,'chat-session',thread)).turns.at(-1)?.status).toBe('completed');
 });
 it('Voice agent remains read-only without write scopes and stops when revoked',async()=>{
  await saveChatBudget(owner,25);
  const p=await connection('read',false),thread=randomUUID(),id=randomUUID();
  vi.stubEnv('ASSISTANT_VOICE_AGENT_ENABLED','false');
  expect((await chatState(owner,'chat-session')).voiceAgent).toBe(false);
  await expect(beginChatTurn(p,thread,id,'Show my Vision priorities',undefined,[],true,undefined,undefined,'agent')).rejects.toThrow();
  vi.stubEnv('ASSISTANT_VOICE_AGENT_ENABLED','true');
  expect(await chatState(owner,'chat-session')).toMatchObject({voiceConversation:true,voiceAgent:true,connection:{mode:'read'}});
  await beginChatTurn(p,thread,id,'Show my Vision priorities',undefined,[],true,undefined,undefined,'agent');
  await runAssistantWorker(id,5,true);expect(fetch).not.toHaveBeenCalled();
  expect((await chatState(owner,'chat-session',thread)).turns.at(-1)?.assistant_message).toContain('Open Vision work');
  const next=randomUUID();
  await beginChatTurn(p,thread,next,'Save this goal',undefined,[],true,undefined,undefined,'agent');
  await expect(invokeNativeTool(p,next,'save_goal','{"title":"Not allowed"}')).rejects.toThrow();
  await manageConnection(owner,p.grantId,'revoke');
  await runAssistantWorker(next,5,true);
  expect(fetch).not.toHaveBeenCalled();expect((await listGoals(owner)).total).toBe(0);
  expect((await pool.query('SELECT 1 FROM assistant_actions')).rowCount).toBe(0);
  vi.stubEnv('ASSISTANT_VOICE_AGENT_ENABLED','false');
 });
 it("Vision Outreach reconciles manual wrap-ups, a taken slot and a confirmation across both surfaces",async()=>{
  const number="+12125550170",account="AC"+"8".repeat(32),line=randomUUID(),sender=randomUUID();
  for(const [key,value] of Object.entries({TWILIO_ACCOUNT_SID:account,TWILIO_AUTH_TOKEN:"synthetic-token-".repeat(3),TWILIO_API_KEY_SID:"SK"+"8".repeat(32),TWILIO_API_KEY_SECRET:"synthetic-key-".repeat(3),TWILIO_PHONE_NUMBER:number,TWILIO_VOICE_ENABLED:"true",TWILIO_VOICE_APP_SID:"AP"+"8".repeat(32),TWILIO_SMS_ENABLED:"true"}))vi.stubEnv(key,value);
  await pool.query("UPDATE workspace_memberships SET role='member' WHERE user_id=$1",[other.user.id]);
  const rep={...other,role:"member" as const};
  await pool.query("INSERT INTO voice_lines(id,workspace_id,account_sid,phone,provider_sid) VALUES($1,$2,$3,$4,$5)",[line,ws,account,number,"PN"+"8".repeat(32)]);
  await pool.query("INSERT INTO voice_line_grants(workspace_id,line_id,user_id,can_read) VALUES($1,$2,$3,true)",[ws,line,rep.user.id]);
  await pool.query("INSERT INTO sms_numbers(id,workspace_id,account_sid,phone,provider_sid,status) VALUES($1,$2,$3,$4,$5,'active')",[sender,ws,account,number,"PN"+"8".repeat(32)]);
  await pool.query("INSERT INTO sms_number_grants(workspace_id,number_id,user_id,can_send) VALUES($1,$2,$3,true)",[ws,sender,rep.user.id]);
  await connectNative(rep,"other-session","direct",true,{sms:true});
  const p=await nativePrincipal(rep,"other-session"),id=randomUUID();
  await beginChatTurn(p,randomUUID(),id,"Check the results of my calls.");
  const run=(tool:string,input:unknown)=>invokeNativeTool(p,id,tool,JSON.stringify(input));
  const review=async(tool:string,input:unknown)=>{
    const r=await run(tool,input);
    if(!("id" in r)||r.status!=="awaiting_approval")throw Error("Missing proposal");
    return r.id;
  };
  const find=async(input:unknown)=>{
    const r=await run("find_outreach_contact",input);
    if(!("data" in r))throw Error("Missing lookup");
    return r.data as {status:string;revision:string;deal:string;referral:{id:string};draft:{text:string;version:string}};
  };
  const fixture=async(n:number)=>{
    const phone="+1212555017"+n,thread=randomUUID();
    const list=await importOutreachRows(rep,{listName:randomUUID(),rows:[{name:"Taylor Example",business:"Example Field "+n,phone,email:"field"+n+"@example.test"}]});
    const member=(await pool.query("SELECT id FROM outreach_members WHERE list_id=$1",[list.listId])).rows[0].id;
    await pool.query("INSERT INTO voice_conversations(id,workspace_id,line_id,remote_phone) VALUES($1,$2,$3,$4)",[thread,ws,line,phone]);
    async function call(){
      const key=randomUUID();
      await pool.query("INSERT INTO voice_calls(id,workspace_id,line_id,voice_conversation_id,direction,from_phone,to_phone,actor_user_id,status,ended_at) VALUES($1,$2,$3,$4,'outbound',$5,$6,$7,'completed',now())",[key,ws,line,thread,number,phone,rep.user.id]);
      await pool.query("INSERT INTO outreach_attempts(member_id,actor_user_id,event_key,outcome,phone,call_id) VALUES($1,$2,$3,'Called',$4,$5)",[member,rep.user.id,"call:"+key,phone,key]);
      return key;
    }
    const callId=await call();
    const {revision}=await find({member,callId});
    return {member,phone,callId,revision,call};
  };
  for(const [n,outcome] of [[1,"Client interested"],[2,"Partner interested"]] as const){
    const {member,phone,callId,revision}=await fixture(n);
    const note="Asked about a demo",form=new FormData();
    for(const [k,v] of Object.entries({id:member,requestId:randomUUID(),revision,phone,callId,outcome,note}))form.set(k,v);
    const manual=await recordOutcome(rep,form);
    expect(manual.error).toBe("");
    const row=await find({member,callId});
    const again=await review("save_outreach_result",{member,callId,revision:row.revision,outcome,note,phone});
    expect(await reviewAction(rep,again,"approve")).toMatchObject({status:"succeeded",result:{reused:true,review:manual.href,sent:false}});
    expect((await find({member,callId})).revision).toBe(row.revision);
    expect((await pool.query("SELECT 1 FROM outreach_attempts WHERE member_id=$1 AND event_key LIKE 'wrap:%'",[member])).rowCount).toBe(1);
    if(n===1)expect(manual.href).toBe("/dashboard/sales/"+row.deal);
    else expect((await pool.query("SELECT agreement_id,submitted_at FROM crm_partner_prospects WHERE id=$1",[row.referral.id])).rows).toEqual([{agreement_id:null,submitted_at:null}]);
  }
  const {member,callId,phone,revision,call}=await fixture(3);
  const otherCall=await call();
  await pool.query("INSERT INTO voice_call_recordings(id,workspace_id,call_id,status,analysis_status) VALUES($1,$2,$3,'ready','queued')",[randomUUID(),ws,callId]);
  expect((await find({member})).status).toBe("ambiguous");
  const [first,second]=await outreachTimes(rep,"jeffrey","");
  const request={member,callId,revision,phone,slot:first.id,startsAt:first.startsAt,endsAt:first.endsAt,
    profile:"jeffrey",kind:"call",purpose:"client",note:"Review my calendar",agreed:true};
  const manual={...request,person:"Taylor Example",address:"",request:randomUUID(),wrap:{callId,revision,phone,outcome:"Client interested",note:request.note}};
  expect(await bookOutreach(rep,manual)).toBe(first.id);
  const booked=await find({member,callId});
  const again=await review("book_outreach_meeting",{...request,revision:booked.revision});
  expect(await reviewAction(rep,again,"approve")).toMatchObject({status:"succeeded",result:{booking:first.id,reused:true,sent:false}});
  await expect(run("book_outreach_meeting",{...request,callId:otherCall,revision:booked.revision})).rejects.toThrow();
  expect((await pool.query("SELECT booking_id,source_call_id FROM outreach_attempts WHERE member_id=$1 AND event_key LIKE 'wrap:%'",[member])).rows).toEqual([{booking_id:first.id,source_call_id:callId}]);
  expect((await pool.query("SELECT id FROM booking_slots WHERE outreach_member_id=$1 AND status='booked'",[member])).rows).toEqual([{id:first.id}]);
  expect(smsGateway.create).not.toHaveBeenCalled();
  smsGateway.create.mockImplementation(async(input)=>({sid:"SM"+randomUUID().replaceAll("-",""),status:"queued",accountSid:account,from:number,to:input.to}));
  const manualText=await sendSmsMessage(rep,{numberId:sender,to:phone,text:booked.draft.text,requestId:randomUUID(),outreachId:member,outreachReview:booked.draft.version});
  expect(manualText.sendState).toBe("accepted");
  const last=await getSmsRecipient(p,{numberId:sender,to:phone});
  const text=await review("send_outreach_text",{member,callId,revision:booked.revision,to:phone,numberId:sender,requestId:randomUUID(),draftVersion:booked.draft.version,
    requested:true,expectedLastMessageId:last.lastMessageId,expectedConversationId:last.conversationId,text:booked.draft.text});
  expect(await reviewAction(rep,text,"approve")).toMatchObject({status:"succeeded",result:{requestId:manualText.requestId}});
  expect(smsGateway.create).toHaveBeenCalledTimes(1);
  const {member:waiting,callId:pending,revision:rev,phone:to}=await fixture(4);
  const next={...request,slot:second.id,startsAt:second.startsAt,endsAt:second.endsAt,member:waiting,callId:pending,revision:rev,phone:to,note:"Keep this note for the next time"};
  const conflict=await review("book_outreach_meeting",next);
  const winner=await fixture(5);
  await bookOutreach(rep,{...next,member:winner.member,phone:winner.phone,revision:winner.revision,request:randomUUID(),person:"Taylor Example",address:""});
  expect(await reviewAction(rep,conflict,"approve")).toMatchObject({status:"failed",error:"outreach_slot_unavailable"});
  expect((await pool.query("SELECT input->>'note' note FROM assistant_actions WHERE id=$1",[conflict])).rows[0].note).toBe(next.note);
  expect((await pool.query("SELECT 1 FROM outreach_attempts WHERE source_call_id=$1",[pending])).rowCount).toBe(0);
  expect((await find({member:waiting,callId:pending})).revision).toBe(rev);
  expect(fetch).not.toHaveBeenCalled();
  expect(smsGateway.create).toHaveBeenCalledTimes(1);
 });
 it('Vision Outreach resolves one contact, rechecks a proposal and submits only a prefilled referral for Finance',async()=>{
  await pool.query("UPDATE workspace_memberships SET role='member' WHERE user_id=$1",[owner.user.id]);
  const list=await importOutreachRows(owner,{listName:randomUUID(),rows:[
    {name:'Morgan Example',business:'Fictional Heating',phone:'2125550153',email:'morgan@example.test'},
    {name:'Morgan Example',business:'Fictional Supply',phone:'2125550154'}]});
  const {p,id}=await turn();
  const run=(name:string,args:unknown)=>invokeNativeTool(p,id,name,JSON.stringify(args)) as unknown as Promise<{id:string;status:string;data:Record<string,unknown>}>;
  const {routinePolicy}=await import('./routine-policy');
  const names=()=>discoverNativeTools(p,'outreach').tools.map(t=>t.name);
  expect(routinePolicy.run({routine:false,recommendationsOnly:false},names)).toContain('save_outreach_result');
  expect(routinePolicy.run({routine:true,recommendationsOnly:false},names)).not.toContain('save_outreach_result');
  for(const denied of [{...p,clientId:'ta_client_external'},{...p,scopes:[]},{...p,context:{...p.context,role:'viewer' as const}}])
    expect(nativeCatalog(denied).some(t=>t.name==='find_outreach_contact')).toBe(false);
  const find=(name:string)=>run('find_outreach_contact',{name});
  expect((await find('Morgan Example')).data).toEqual(expect.objectContaining({status:'ambiguous'}));
  expect((await find('Morgan Example')).data).not.toHaveProperty('member');
  const r=(await find('Fictional Heating')).data;
  const input={member:r.member,revision:r.revision,phone:'+12125550153',outcome:'Partner interested',note:'Fictional referral'};
  const proposal=await run('save_outreach_result',input);
  expect(proposal.status).toBe('awaiting_approval');
  expect((await run('save_outreach_result',input)).id).toBe(proposal.id);
  await expect(reviewAction(other,proposal.id,'approve')).rejects.toThrow();
  expect((await reviewAction(p.context,proposal.id,'approve')).status).toBe('succeeded');
  const now=(await find('Fictional Heating')).data;
  const prospect=now.referral as {id:string;revision:string;email:string};
  const submit={member:r.member,revision:now.revision,prospect:prospect.id,prospectRevision:prospect.revision,confirmedEmail:prospect.email};
  await expect(run('submit_outreach_partner',{...submit,confirmedEmail:'wrong@example.test'})).rejects.toThrow();
  const next=await run('submit_outreach_partner',submit);
  expect((await reviewAction(p.context,next.id,'approve')).status).toBe('succeeded');
  expect((await find('Fictional Heating')).data.referral).toMatchObject({submitted:true,prepared:false});
  const stale=await run('save_outreach_result',{...input,revision:now.revision,outcome:'Not interested'});
  await pool.query("UPDATE outreach_members SET assigned_user_id=$2 WHERE list_id=$1",[list.listId,other.user.id]);
  expect((await reviewAction(p.context,stale.id,'approve')).status).toBe('failed');
  expect((await find('Fictional Heating')).data.status).toBe('unavailable');
  expect(fetch).not.toHaveBeenCalled();expect(smsGateway.create).not.toHaveBeenCalled();
 });
 it('Vision Outreach links an exact recent call only with line access, and checks again at approval',async()=>{
  const number='+12125550192',to='+12125550193',account='AC'+'4'.repeat(32);
  for(const [key,value] of Object.entries({TWILIO_ACCOUNT_SID:account,TWILIO_AUTH_TOKEN:'synthetic-token-'.repeat(3),TWILIO_API_KEY_SID:'SK'+'4'.repeat(32),TWILIO_API_KEY_SECRET:'synthetic-key-'.repeat(3),TWILIO_PHONE_NUMBER:number,TWILIO_VOICE_ENABLED:'true',TWILIO_VOICE_APP_SID:'AP'+'5'.repeat(32)}))vi.stubEnv(key,value);
  const list=await importOutreachRows(owner,{listName:randomUUID(),rows:[{name:'Drew Example',business:'Garage One',phone:to}]});
  const member=(await pool.query('SELECT id FROM outreach_members WHERE list_id=$1',[list.listId])).rows[0].id;
  const line=randomUUID(),thread=randomUUID();
  await pool.query("INSERT INTO voice_lines(id,workspace_id,account_sid,phone,provider_sid) VALUES($1,$2,$3,$4,$5)",[line,ws,account,number,'PN'+'4'.repeat(32)]);
  await pool.query("INSERT INTO voice_conversations(id,workspace_id,line_id,remote_phone) VALUES($1,$2,$3,$4)",[thread,ws,line,to]);
  const add=async()=>{
    const call=randomUUID();
    await pool.query("INSERT INTO voice_calls(id,workspace_id,line_id,voice_conversation_id,direction,from_phone,to_phone,actor_user_id,status,ended_at) VALUES($1,$2,$3,$4,'outbound',$5,$6,$7,'completed',now())",[call,ws,line,thread,number,to,owner.user.id]);
    await pool.query("INSERT INTO outreach_attempts(member_id,actor_user_id,event_key,outcome,phone,call_id) VALUES($1,$2,$3,'Called',$4,$5)",[member,owner.user.id,'call:'+call,to,call]);
    return call;
  };
  const callId=await add();
  const {p,id}=await turn();
  const find=async(args:unknown)=>{
    const result=await invokeNativeTool(p,id,'find_outreach_contact',JSON.stringify(args));
    if(!('data' in result))throw Error('Missing lookup');
    return result.data as {status:string;member:string;revision:string;callId:string};
  };
  await expect(find({recent:true})).rejects.toThrow();
  await pool.query('INSERT INTO voice_line_grants(workspace_id,line_id,user_id,can_read) VALUES($1,$2,$3,true)',[ws,line,owner.user.id]);
  expect(await find({recent:true})).toMatchObject({status:'matched',member,callId});
  await add();
  expect((await find({member})).status).toBe('ambiguous');
  const row=await find({member,callId});
  const proposal=await invokeNativeTool(p,id,'save_outreach_result',JSON.stringify({member,revision:row.revision,callId,outcome:'Client interested',note:'Demo',phone:to}));
  if(!('id' in proposal))throw Error('Missing receipt');
  await pool.query("DELETE FROM voice_line_grants WHERE line_id=$1",[line]);
  expect((await reviewAction(p.context,proposal.id,'approve')).status).toBe('failed');
  expect((await pool.query('SELECT 1 FROM outreach_attempts WHERE source_call_id=$1',[callId])).rowCount).toBe(0);
  expect(fetch).not.toHaveBeenCalled();
 });
 it('Vision Outreach books the exact reviewed opening, requires consent and stops after a revoked grant',async()=>{
  await pool.query("UPDATE workspace_memberships SET role='member' WHERE user_id=$1",[owner.user.id]);
  await importOutreachRows(owner,{listName:randomUUID(),rows:[{name:'Pat Lee',business:'Example Books',phone:'2125550163'}]});
  const number=randomUUID(),account='AC'+'3'.repeat(32),phone='+16785550101';
  for(const [key,value] of Object.entries({TWILIO_ACCOUNT_SID:account,TWILIO_AUTH_TOKEN:'synthetic-token-'.repeat(3),TWILIO_API_KEY_SID:'SK'+'2'.repeat(32),TWILIO_API_KEY_SECRET:'synthetic-key-'.repeat(3),TWILIO_PHONE_NUMBER:phone,TWILIO_SMS_ENABLED:'true'}))vi.stubEnv(key,value);
  await pool.query("INSERT INTO sms_numbers(id,workspace_id,account_sid,phone,provider_sid,status) VALUES($1,$2,$3,$4,$5,'active')",[number,ws,account,phone,'PN'+'3'.repeat(32)]);
  await pool.query('INSERT INTO sms_number_grants(workspace_id,number_id,user_id,can_send) VALUES($1,$2,$3,true)',[ws,number,owner.user.id]);
  await connectNative(owner,'chat-session','direct',true,{sms:true});const p=await nativePrincipal(owner,'chat-session');
  const id=randomUUID();await beginChatTurn(p,randomUUID(),id,'Book the meeting and text the confirmation.');
  const run=(name:string,args:unknown)=>invokeNativeTool(p,id,name,JSON.stringify(args)) as unknown as Promise<{id:string;status:string;data:Record<string,unknown>}>;
  const contact=(await run('find_outreach_contact',{name:'Example Books'})).data;
  const date=new Date(Date.now()+4*86400000);
  while([0,6].includes(date.getUTCDay()))date.setUTCDate(date.getUTCDate()+1);
  const day=date.toISOString().slice(0,10);
  const slots=(await run('outreach_openings',{profile:'jeffrey',day})).data as unknown as {id:string;startsAt:string;endsAt:string}[];
  const first=slots[0];
  const args={member:contact.member,revision:contact.revision,profile:'jeffrey',slot:first.id,startsAt:first.startsAt,endsAt:first.endsAt,kind:'call',purpose:'client',note:'Agreed intro',phone:'+12125550163',agreed:true};
  await expect(run('book_outreach_meeting',{...args,agreed:false})).rejects.toThrow();
  const proposal=await run('book_outreach_meeting',args);
  expect(proposal.status).toBe('awaiting_approval');
  const done=await reviewAction(p.context,proposal.id,'approve');
  expect(done).toMatchObject({status:'succeeded',result:{booking:first.id,sent:false}});
  const booked=(await run('find_outreach_contact',{name:'Example Books'})).data;
  expect(booked.deal).toBeTruthy();expect(booked.appointment).toMatchObject({id:first.id});
  const draft=booked.draft as {text:string;version:string};
  const sms={member:booked.member,revision:booked.revision,draftVersion:draft.version,requested:true,numberId:number,to:args.phone,
    expectedConversationId:null,expectedLastMessageId:null,requestId:randomUUID(),text:draft.text};
  expect(nativeCatalog({...p,scopes:p.scopes.filter(s=>s!=='conversations:send')}).some(t=>t.name==='send_outreach_text')).toBe(false);
  await expect(run('send_outreach_text',{...sms,to:'+12125550164'})).rejects.toThrow();
  await expect(run('send_outreach_text',{...sms,text:'Different'})).rejects.toThrow();
  const staleText=await run('send_outreach_text',sms);
  expect(staleText.status).toBe('awaiting_approval');
  await pool.query("UPDATE booking_slots SET updated_at=now() WHERE id=$1",[first.id]);
  expect((await reviewAction(p.context,staleText.id,'approve')).status).toBe('failed');
  expect(smsGateway.create).not.toHaveBeenCalled();
  const refreshed=(await run('find_outreach_contact',{member:booked.member})).data.draft as {version:string};
  const send=await run('send_outreach_text',{...sms,draftVersion:refreshed.version,requestId:randomUUID()});
  smsGateway.create.mockImplementation(async(input)=>({sid:'SM'+randomUUID().replaceAll('-',''),status:'queued',accountSid:account,from:phone,to:input.to}));
  expect(smsGateway.create).not.toHaveBeenCalled();
  expect((await reviewAction(p.context,send.id,'approve')).status).toBe('succeeded');
  expect((await reviewAction(p.context,send.id,'approve')).status).toBe('succeeded');
  expect(smsGateway.create).toHaveBeenCalledTimes(1);
  await manageConnection(owner,p.grantId,'revoke');
  await expect(run('find_outreach_contact',{name:'Example Books'})).rejects.toThrow();
  expect(fetch).not.toHaveBeenCalled();expect(smsGateway.create).toHaveBeenCalledTimes(1);
 });
 it('Phase 4 C07 distinguishes a local override, saved corrections and forgetting across sessions and restore',async()=>{
  await saveChatBudget(owner,25);
  const p=await connection(),thread=randomUUID(),style={...defaults,length:'Short'};
  expect(styleIntent('Make it warmer this time.')).toBeUndefined();
  expect(styleIntent('From now on, shorter.')).toEqual({length:'Short'});
  await runChatTurn(p,thread,randomUUID(),'From now on, shorter.');
  expect(fetch).not.toHaveBeenCalled();
  const initial=await replyStyle(owner);
  const current=await editStyle(owner,{revision:initial.revision,style});
  expect((await replyStyle(other)).style).toBeNull();
  const session=randomUUID();
  await pool.query(`INSERT INTO "session"(id,"userId",token,"expiresAt") VALUES($1,$2,$3,now()+interval '1 day')`,[session,owner.user.id,randomUUID()]);
  await connectNative(owner,session,'read',true);
  const second=await nativePrincipal(owner,session);
  const fake=vi.fn().mockResolvedValueOnce(Response.json(answer('With pleasure.')));
  vi.stubGlobal('fetch',fake);
  await runChatTurn(second,randomUUID(),randomUUID(),'Make it warmer this time.');
  expect(JSON.parse(fake.mock.calls[0][1].body).instructions).toContain('"length":"Short"');
  expect(await replyStyle(second.context)).toEqual(current);
  const revised=await editStyle(owner,{revision:current.revision,style:{...defaults,tone:'Direct'}});
  await expect(editStyle(owner,current)).rejects.toThrow('changed');
  expect(styleIntent('Forget that.')).toBe('forget');
  const cleared=await editStyle(owner,{revision:revised.revision,style:null});
  expect(cleared.style).toBeNull();
  await pool.query('UPDATE assistant_reply_style SET choices=$1, revision=$2 WHERE revision=$3',[style,current.revision,cleared.revision]);
  expect((await replyStyle(owner)).style).toBeNull();
  await pool.query('INSERT INTO assistant_style_access VALUES($1)',[current.revision]);
  const epoch=process.env.ASSISTANT_PRIVATE_EPOCH;vi.stubEnv('ASSISTANT_PRIVATE_EPOCH',randomUUID());
  try{expect((await replyStyle(owner)).style).toBeNull();}finally{vi.stubEnv('ASSISTANT_PRIVATE_EPOCH',epoch);await editStyle(owner,{revision:current.revision,style:null});}
 });
 it('Phase 4 C16 creates a source-free writing method and requires exact publication',async()=>{
  const input={operation:'method',id:randomUUID(),style:{...defaults,format:'Bullets'}};
  await expect(styleMethod(owner,{...input,example:'Client notes'})).rejects.toThrow();
  const draft=await styleMethod(owner,input);
  expect(draft.status).toBe('draft');await expect(readKnowledge(other,draft.id)).rejects.toThrow();
  await controlKnowledge(owner,draft.id,{operation:'publish',revision:draft.revision,audience:'workspace',employees:[],confirm:true});
  const shared=await readKnowledge(other,draft.id);
  expect(shared.sources).toEqual([]);expect(shared.content).toContain('bullets');
  expect(JSON.stringify(shared)).not.toContain('Client notes');
 });
 async function watchFixture(){
  const {threadId,leadId}=await handoffBrief();
  const briefId=(await pool.query('SELECT id FROM assistant_lead_briefs WHERE thread_id=$1',[threadId])).rows[0].id;
  const p=await background(),id=randomUUID();
  const day=(n:number)=>new Date(Date.now()+86400000*n).toISOString().slice(0,10);
  const input={operation:'watch',id,briefId,local:day(7)+'T10:00',timezone:'America/New_York'};
  const run=(n:number,hour='12:00')=>new Date(day(n)+'T'+hour+'-04:00');
  const row=async()=>(await watchList(owner)).items.find((x:{id:string})=>x.id===id);
  await changeWatch(owner,input,p);await changeWatch(owner,input,p);
  return {p,leadId,input,id,run,row,control:async(operation:string)=>changeWatch(owner,{operation,id,revision:(await row()).revision},p)};
 }
 it('Phase 4 C10 recovers a missed check across three weeks without duplicate reminders or inherited ownership',async()=>{
  const f=await watchFixture();
  expect((await watchList(other)).items).toHaveLength(0);
  await expect(changeWatch(other,{operation:'cancel',revision:1,id:f.id})).rejects.toThrow();
  await expect(localDue(pool,'2031-03-09T02:30','America/New_York')).rejects.toThrow('clock');
  await expect(localDue(pool,'2031-11-02T01:30','America/New_York')).rejects.toThrow('clock');
  expect(await checkBookingWatches(f.run(4))).toBe(0);
  await f.control('pause');expect(await checkBookingWatches(f.run(8))).toBe(0);
  await f.control('resume');
  await pool.query('UPDATE leads SET owner_user_id=$2 WHERE id=$1',[f.leadId,other.user.id]);
  await checkBookingWatches(f.run(10));expect((await f.row()).state).toBe('transferred');
  await f.control('resume');
  await pool.query("UPDATE leads SET description='Sounds good. How about noon? Handoff accepted.' WHERE id=$1",[f.leadId]);
  await pool.query(`CREATE FUNCTION failed_calendar() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN IF NEW.state='reminded' THEN RAISE EXCEPTION 'outage'; END IF; RETURN NEW; END$$;
   CREATE TRIGGER fail_calendar BEFORE UPDATE ON assistant_booking_watches FOR EACH ROW EXECUTE FUNCTION failed_calendar()`);
  try{await checkBookingWatches(f.run(11));expect((await f.row()).state).toBe('uncertain');}
  finally{await pool.query('DROP TRIGGER fail_calendar ON assistant_booking_watches; DROP FUNCTION failed_calendar()');}
  await checkBookingWatches(f.run(15,'23:00'));expect((await f.row()).state).toBe('watching');
  vi.stubEnv('ASSISTANT_WATCHES_ENABLED','false');
  try{expect(await checkBookingWatches(f.run(18))).toBe(0);}finally{vi.stubEnv('ASSISTANT_WATCHES_ENABLED','true');}
  expect((await Promise.all([checkBookingWatches(f.run(20)),checkBookingWatches(f.run(20))])).sort()).toEqual([0,1]);
  expect((await f.row()).state).toBe('reminded');
  expect(await checkBookingWatches(f.run(21))).toBe(0);
  await f.control('done');expect((await f.row()).state).toBe('done');
 });
 it('Phase 4 C10 stays silent on a real booking, fails closed after revocation and allows cancellation',async()=>{
  const f=await watchFixture();
  await pool.query(`INSERT INTO booking_slots(id,workspace_id,profile_slug,starts_at,ends_at,status,lead_id)
   SELECT $1,$2,slug,$3::timestamptz,$3::timestamptz+interval '30 minutes','booked',$4 FROM smart_card_profiles WHERE workspace_id=$2 LIMIT 1`,[randomUUID(),ws,f.run(14),f.leadId]);
  await checkBookingWatches(f.run(8));expect(await f.row()).toMatchObject({state:'booked',reminded:null});
  const g=await watchFixture();
  await pool.query('UPDATE assistant_grants SET revoked_at=now() WHERE id=$1',[g.p.grantId]);
  await checkBookingWatches(g.run(8));expect((await g.row()).state).toBe('access');
  await g.control('cancel');expect((await g.row()).state).toBe('cancelled');
 });
 it('Phase 4 exercises project delivery and removes a member during download without granting document or conversation access',async()=>{
  const client=randomUUID(),project=randomUUID(),id=randomUUID(),entry=randomUUID();
  await pool.query("INSERT INTO clients(id,workspace_id,name) VALUES($1,$2,'Studio')",[client,ws]);
  await pool.query("INSERT INTO projects(id,workspace_id,client_id,name,owner_user_id) VALUES($1,$2,$3,'Test delivery',$4)",[project,ws,client,owner.user.id]);
  const p=await connection('read');
  const record=await nativeCatalog(p).find(t=>t.name==='get_project'&&t.kind==='read');
  if(record?.kind!=='read')throw Error('Project read unavailable');
  expect(JSON.stringify(await record.run(p,{id:project}))).toContain('Test delivery');
  expect(await checkRecord(p,'project',project)).toMatchObject({status:'planned',completedAt:null});
  expect((await spaceOptions(owner)).projects.some(x=>x.id===project)).toBe(true);
  const file=await storeDocument(owner,{idempotency:randomUUID(),name:'Decision.txt',bytes:Buffer.from('Agreed scope'),generated:true,
   extracted:{kind:'text',mime:'text/plain',chunks:[{key:'c1',location:'page one',text:'Agreed scope'}],warnings:[]}});
  const pin={id:file.id,hash:file.hash,revision:file.revision};
  await spaceAction(owner,{operation:'create',project,id,members:[other.user.id],days:7});
  await spaceAction(owner,{operation:'decision',id,entry,revision:1,decision:'Deliver the first site',file:pin});
  await expect(questionAction(owner,{operation:'ask',recipient:other.user.id,question:'Share again',file:pin,id:randomUUID()})).rejects.toThrow();
  await expect(controlDocument(owner,file.id,{operation:'share',audience:'workspace',revision:file.revision})).rejects.toThrow();
  expect((await spaceDetail(other,id)).entries[0].decision).toBe('Deliver the first site');
  await expect(documentDownload(other,file.id)).rejects.toThrow();
  expect((await spaceFile(other,id,entry)).bytes.toString()).toBe('Agreed scope');
  const remove={operation:'remove',id,revision:2,user:other.user.id};
  await expect(spaceAction(other,remove)).rejects.toThrow();
  const original=documentStore.documentDownload;
  const hook=vi.spyOn(documentStore,'documentDownload').mockImplementationOnce(async(c,key)=>{
   const result=await original(c,key);await spaceAction(owner,remove);return result;
  });
  try{await expect(spaceFile(other,id,entry)).rejects.toThrow();}finally{hook.mockRestore();}
  expect(await spaceList(other)).toEqual([]);
  await expect(spaceDetail(other,id)).rejects.toThrow();
  await expect(spaceAction(other,{operation:'decision',revision:2,id,entry:randomUUID(),decision:'late'})).rejects.toThrow();
  await pool.query("UPDATE assistant_project_spaces SET expires_at=now()-interval '1 hour' WHERE id=$1",[id]);
  await expect(spaceFile(owner,id,entry)).rejects.toThrow();
  expect(await spaceList(owner)).toEqual([]);
 });
 async function selectedLead(description='Dayton first. Pricing open.'){
  const id=randomUUID();
  await pool.query("INSERT INTO leads(id,workspace_id,name,organization,email,source,description) VALUES($1,$2,'Casey','Northline Freight','casey@example.test','manual',$3)",[id,ws,description]);
  return id;
 }
 it('Phase 3 restricts questions and pinned file versions on every route, including after a restore',async()=>{
  const peer={...owner,user:{id:randomUUID(),name:'Peer',email:'peer@example.test'}};
  await pool.query('INSERT INTO "user"(id,name,email) VALUES($1,$2,$3)',[peer.user.id,peer.user.name,peer.user.email]);
  await pool.query("INSERT INTO workspace_memberships(id,workspace_id,user_id,role,status) VALUES($1,$2,$3,'member','active')",[randomUUID(),ws,peer.user.id]);
  const file=await storeDocument(owner,{idempotency:randomUUID(),name:'Private.txt',bytes:Buffer.from('Restricted source'),generated:true,
   extracted:{kind:'text',mime:'text/plain',chunks:[{key:'c1',location:'page one',text:'Restricted source'}],warnings:[]}});
  const id=randomUUID(),question={operation:'ask',id,recipient:other.user.id,question:'Private exercise',file:{id:file.id,revision:file.revision,hash:file.hash}};
  await expect(questionAction(owner,{...question,audience:'crm_team'})).rejects.toThrow();
  await expect(questionAction(owner,{...question,file:{...question.file,hash:'a'.repeat(64)}})).rejects.toThrow();
  await questionAction(owner,question);await questionAction(owner,question);
  const reply={operation:'reply',questionId:id,id:randomUUID(),answer:'Confidential outcome'};
  await expect(questionAction(peer,reply)).rejects.toThrow();await expect(questionFile(peer,id)).rejects.toThrow();
  await expect(documentDownload(other,file.id)).rejects.toThrow();
  expect((await questionFile(other,id)).bytes.toString()).toBe('Restricted source');
  await expect(controlDocument(owner,file.id,{operation:'share',revision:file.revision,audience:'workspace'})).rejects.toThrow('private question');
  await questionAction(other,reply);await questionAction(other,reply);
  expect((await questionList(owner,'outcome')).items).toMatchObject([{incoming:true,answers:[{text:reply.answer}]}]);
  expect((await questionList(peer,'exercise',id)).items).toEqual([]);
  expect((await questionNotice(peer)).awaitingYou).toBe(0);
  expect(JSON.stringify(await questionNotice(owner))).not.toContain('outcome');
  await pool.query("UPDATE workspace_memberships SET role='viewer' WHERE user_id=$1",[other.user.id]);
  expect((await questionList(owner)).items).toHaveLength(0);await expect(questionFile(other,id)).rejects.toThrow();
  await pool.query("UPDATE workspace_memberships SET role='owner' WHERE user_id=$1",[other.user.id]);
  vi.stubEnv('ASSISTANT_PRIVATE_QUESTIONS_ENABLED','false');
  try{expect((await questionList(owner)).enabled).toBe(false);await expect(questionFile(other,id)).rejects.toThrow();}
  finally{vi.stubEnv('ASSISTANT_PRIVATE_QUESTIONS_ENABLED','true');}
  const original=documentStore.documentDownload;
  const download=vi.spyOn(documentStore,'documentDownload').mockImplementationOnce(async(c,fileId)=>{
   const data=await original(c,fileId);
   await questionAction(owner,{operation:'revoke',id});
   return data;
  });
  try{await expect(questionFile(other,id)).rejects.toThrow();}finally{download.mockRestore();}
  expect((await questionList(other,'exercise')).items).toHaveLength(0);
  await expect(questionAction(other,{...reply,id:randomUUID()})).rejects.toThrow();
  await expect(questionFile(other,id)).rejects.toThrow();
  await expect(questionAction(owner,question)).rejects.toThrow();
  // Restore older data without the non-durable live access table.
  await pool.query('UPDATE assistant_questions SET revoked_at=NULL WHERE id=$1',[id]);
  await expect(questionFile(other,id)).rejects.toThrow();
  const epoch=process.env.ASSISTANT_PRIVATE_EPOCH;
  vi.stubEnv('ASSISTANT_PRIVATE_EPOCH',randomUUID());
  try{
   await pool.query('INSERT INTO assistant_question_access VALUES ($1)',[id]);
   expect((await questionList(other)).items).toEqual([]);await expect(questionFile(other,id)).rejects.toThrow();
  }finally{vi.stubEnv('ASSISTANT_PRIVATE_EPOCH',epoch);await pool.query('DELETE FROM assistant_questions WHERE id=$1',[id]);}
 });
 async function workFixture(){
  const {leadId,threadId}=await handoffBrief(),p=await nativePrincipal(owner,'chat-session');
  const briefId=(await pool.query('SELECT id FROM assistant_lead_briefs WHERE thread_id=$1',[threadId])).rows[0].id;
  const sourceId=randomUUID(),conversation=randomUUID(),mailThread=randomUUID();
  await pool.query('INSERT INTO crm_conversations(id,workspace_id,lead_id) VALUES($1,$2,$3)',[conversation,ws,leadId]);
  await pool.query("INSERT INTO crm_conversation_sources(id,workspace_id,conversation_id,channel,mailbox_id,thread_id) VALUES($1,$2,$3,'email','box',$4)",[sourceId,ws,conversation,mailThread]);
  const message={id:'inbound',direction:'inbound',subject:'Dayton',text:'Dayton first. Price still unknown.',from:'casey@example.test',replyTargets:['casey@example.test']};
  const mailbox={id:'box',name:'TA',email:'desk@example.test',canSend:false,addresses:[]};
  const boxes=vi.spyOn(mail,'listMailboxes').mockResolvedValue([mailbox] as Awaited<ReturnType<typeof mail.listMailboxes>>);
  const scopes=vi.spyOn(scopeAccess,'scopes').mockResolvedValue({mailboxes:[mailbox],lines:[]} as unknown as scopeAccess.Scopes);
  const thread=vi.spyOn(mail,'getMailThread').mockImplementation(async()=>({threadId:mailThread,subject:'Dayton',messages:[message]} as Awaited<ReturnType<typeof mail.getMailThread>>));
  const fake=vi.fn().mockRejectedValue(Error('Unexpected call'));
  vi.stubGlobal('fetch',fake);
  const respond=(raw:unknown)=>fake.mockResolvedValueOnce(Response.json(answer(JSON.stringify(raw))));
  const model=(site='Dayton')=>({title:'Discovery',brief:site+' scope. Pricing is unknown.',reply:'Can we confirm '+site+'?',references:[{index:0,quote:'Dayton first.'}]});
  const command=(previous:string|null=null)=>({operation:'prepare',briefId,sourceId,instruction:previous?'Actually, Dayton only. Update both.':'Brief and unsent reply',previous,id:randomUUID()});
  const view=()=>workView(p,briefId),action=(input:unknown)=>workAction(p,input);
  async function prepare(previous:string|null=null){
   const v=command(previous);respond(model(previous?'Dayton only':'Dayton'));await (await action(v))!();
   expect(await action(v)).toBeUndefined();
   const version=(await view()).versions[0];
   expect(version.state).toBe('prepared');
   const save={operation:'save',briefId,id:v.id,hash:version.hash};
   return {id:v.id,save,review:{operation:'review',id:v.id,briefId}};
  }
  return {p,leadId,briefId,threadId,mailThread,sourceId,message,view,action,prepare,command,respond,fake,model,cleanup(){boxes.mockRestore();scopes.mockRestore();thread.mockRestore();}};
 }
 it('Phase 3 saves a verified PDF, resumes only the missing Inbox draft and corrects both exactly once',async()=>{
  const f=await workFixture();try{
   const {save,id,review}=await f.prepare();
   await expect(f.action({...save,hash:'x'.repeat(64)})).rejects.toThrow();
   await pool.query("CREATE FUNCTION interrupt_draft() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'synthetic interruption'; END$$; CREATE TRIGGER interrupt_draft BEFORE INSERT ON inbox_drafts FOR EACH ROW EXECUTE FUNCTION interrupt_draft()");
   try{await expect(f.action(save)).rejects.toThrow();}finally{await pool.query("DROP TRIGGER interrupt_draft ON inbox_drafts;DROP FUNCTION interrupt_draft()");}
   const partial=(await f.view()).versions[0];
   expect(partial).toMatchObject({state:'partial',fileOK:true});
   expect(await privateDraft(owner,'box',f.mailThread)).toBeNull();
   await Promise.all([f.action(save),f.action(save)]);
   const first=(await f.view()).versions[0];expect(first).toMatchObject({fileId:partial.fileId,current:true,state:'saved'});
   expect((await documentDownload(owner,first.fileId!)).bytes.slice(0,4).toString()).toBe('%PDF');
   await expect(documentDownload(other,first.fileId!)).rejects.toThrow();
   expect(await privateDraft(owner,'box',f.mailThread)).toMatchObject({text:'Can we confirm Dayton?',to:'casey@example.test',replyToMessageId:'inbound'});
   f.respond({issues:['The email says Dayton first. Verify any later sites.']});await (await f.action(review))!();
   expect((await f.view()).versions[0]).toMatchObject({review:'issues',reviewCost:expect.any(Number)});
   const correction=await f.prepare(id);await f.action(correction.save);
   await expect(f.action(save)).rejects.toThrow();
   const history=(await f.view()).versions;
   expect(history).toHaveLength(2);expect(history[1].review).toBe('stale');
   expect(history[0].proposal?.brief).toContain('Dayton only');
   expect((await privateDraft(owner,'box',f.mailThread))?.text).toContain('Dayton only');
   expect((await pool.query('SELECT id FROM assistant_documents WHERE id=ANY($1)',[history.map(h=>h.fileId)])).rowCount).toBe(2);
   const session=randomUUID();
   await pool.query(`INSERT INTO "session"(id,"userId",token,"expiresAt") VALUES($1,$2,$3,now()+interval '1 day')`,[session,owner.user.id,randomUUID()]);
   await connectNative(owner,session,'read',true);
   const second=await nativePrincipal(owner,session);
   const reopened=(await workView(second,f.briefId)).versions[0];
   expect(reopened).toMatchObject({id:correction.id,fileOK:true,draftOK:true,current:true,state:'saved'});
   expect(reopened.proposal?.reply).toContain('Dayton only');
   await expect(workAction(second,correction.save)).rejects.toThrow();
   expect(f.fake).toHaveBeenCalledTimes(3);
   for(const args of f.fake.mock.calls)expect(JSON.parse(args[1].body).tools).toEqual([]);
   await pool.query("UPDATE inbox_drafts SET body='Human edit' WHERE thread_key=$1",[f.mailThread]);
   expect((await f.view()).versions[0].draftOK).toBe(false);
   await expect(f.action(f.command(correction.id))).rejects.toThrow('kept your edits');
   await expect(f.action(correction.review)).rejects.toThrow();
   expect((await privateDraft(owner,'box',f.mailThread))?.text).toBe('Human edit');
  }finally{f.cleanup();}
 },35000);
 it('Phase 3 blocks stale references, wrong recipients, crossed owners and changed output bytes',async()=>{
  const f=await workFixture();try{
   f.message.replyTargets=['unrelated@example.test'];await expect(f.action(f.command())).rejects.toThrow('matching');
   f.message.replyTargets=[f.message.from];
   const v=f.command();f.respond({...f.model(),references:[{index:0,quote:'Never happened'}]});await (await f.action(v))!();
   expect((await f.view()).versions[0].state).toBe('failed');
   const next=await f.prepare(v.id);
   f.message.text+=' Updated pricing.';await expect(f.action(next.save)).rejects.toThrow();
   f.message.text='Dayton first. Price still unknown.';await f.action(next.save);
   await connectNative(other,'other-session','direct',true);
   await expect(workView(await nativePrincipal(other,'other-session'),f.briefId)).rejects.toThrow();
   f.respond({issues:[]});await (await f.action(next.review))!();
   expect((await f.view()).versions[0].review).toBe('clear');
   await pool.query("UPDATE assistant_documents SET content_hash='changed' WHERE id=$1",[(await f.view()).versions[0].fileId]);
   expect((await f.view()).versions[0]).toMatchObject({review:'stale',fileOK:false,current:false});
   await pool.query("UPDATE crm_conversation_sources SET visible=false WHERE id=$1",[f.sourceId]);
   expect(await privateDraft(owner,'box',f.mailThread)).toBeNull();
  }finally{f.cleanup();}
 },30000);
 it('Phase 3 requires continued access to secondary evidence in the PDF and Inbox',async()=>{
  const f=await workFixture(), secondary=randomUUID();
  const email=vi.spyOn(mail,'getMailThreadHistory').mockResolvedValue({messages:[{...f.message,createdAt:new Date().toISOString(),text:'Notes from a second email'}]} as unknown as Awaited<ReturnType<typeof mail.getMailThreadHistory>>);
  try{
   await pool.query(`INSERT INTO crm_conversation_sources(id,workspace_id,conversation_id,channel,mailbox_id,thread_id,last_activity_at)
    SELECT $1,workspace_id,conversation_id,'email','box',$2,now()+interval '1 day' FROM crm_conversation_sources WHERE id=$3`,[secondary,randomUUID(),f.sourceId]);
   const evidence=await briefEvidence(f.p,f.leadId,true);
   expect(evidence.sourceIds).toEqual([secondary]);
   await pool.query('UPDATE assistant_lead_briefs SET sources=true,evidence_hash=$2 WHERE id=$1',[f.briefId,evidence.hash]);
   const {save}=await f.prepare();await f.action(save);
   const result=(await f.view()).versions[0];
   expect(result).toMatchObject({fileOK:true,draftOK:true,current:true});
   await pool.query('UPDATE crm_conversation_sources SET visible=false WHERE id=$1',[secondary]);
   await expect(documentDownload(owner,result.fileId!)).rejects.toThrow();
   expect(await privateDraft(owner,'box',f.mailThread)).toBeNull();
   // Both fake Mail histories return identical text. A different source ID still invalidates the preview.
   const unavailable=(await f.view()).versions[0];
   expect(unavailable).toMatchObject({current:false,draftOK:false,fileOK:false,instruction:''});
   expect(unavailable.proposal).toBeUndefined();expect(unavailable.fileId).toBeUndefined();
  }finally{email.mockRestore();f.cleanup();}
 },30000);
 it('Phase 3 compares the same lead output before and after independent checks and enforces the allowance',async()=>{
  const f=await workFixture();try{
   const command=f.command();
   f.respond({...f.model(),brief:'Dayton. 4 x 8 = 35 hours.',reply:'The confirmed price is $5.'});
   await (await f.action(command))!();
   const pair=(await f.view()).versions[0];
   await f.action({operation:'save',briefId:f.briefId,id:command.id,hash:pair.hash});
   const before=(await f.view()).versions[0];
   expect(before.state).toBe('saved');expect(before.review).toBeUndefined();
   const review={operation:'review',briefId:f.briefId,id:command.id};
   await saveChatBudget(owner,0);await expect(f.action(review)).rejects.toThrow('allowance');
   expect(f.fake).toHaveBeenCalledTimes(1);
   await saveChatBudget(owner,25);f.respond({issues:[]});await (await f.action(review))!();
   const after=(await f.view()).versions[0];
   expect(after.review).toBe('issues');
   expect(after.issues?.join(' ')).toMatch(/price.*arithmetic/);
   expect(after.proposal).toEqual(before.proposal);expect(after.fileId).toBe(before.fileId);
   expect(after.reviewCost).toBeGreaterThan(0);
   const turnId=randomUUID();
   await beginChatTurn(f.p,f.threadId,turnId,'What’s holding this up?');
   const status=await invokeNativeTool(f.p,turnId,'get_saved_work_status','{}');
   expect(status).toMatchObject({data:{status:'saved',review:'issues',issues:after.issues}});
   expect(JSON.stringify(status)).not.toContain('casey@example.test');
   expect(await f.action(review)).toBeUndefined();expect(f.fake).toHaveBeenCalledTimes(2);
   expect((await pool.query('SELECT count(*)::int AS n FROM assistant_chat_requests WHERE work_id=$1',[command.id])).rows[0].n).toBe(2);
   vi.stubEnv('ASSISTANT_WORK_ENABLED','false');
   expect((await f.view()).versions[0].fileOK).toBe(true);
   await expect(f.action(f.command(command.id))).rejects.toThrow('paused');
  }finally{vi.stubEnv('ASSISTANT_WORK_ENABLED','true');f.cleanup();}
 },30000);
 it('Phase 3 stops a late reviewer on correction and keeps work if a reviewer times out',async()=>{
  const f=await workFixture();try{
   const first=await f.prepare();await f.action(first.save);
   vi.stubEnv('ASSISTANT_REVIEWER_ENABLED','false');
   await expect(f.action(first.review)).rejects.toThrow('paused');
   vi.stubEnv('ASSISTANT_REVIEWER_ENABLED','true');
   let finish!:(v:Response)=>void;
   f.fake.mockReturnValueOnce(new Promise<Response>(done=>{finish=done;}));
   const pending=(await f.action(first.review))!();
   await vi.waitFor(()=>expect(f.fake).toHaveBeenCalledTimes(2));
   const next=await f.prepare(first.id);
   finish(Response.json(answer('{"issues":[]}')));await pending;
   expect((await pool.query('SELECT review_state FROM assistant_work_versions WHERE id=$1',[first.id])).rows[0].review_state).toBe('stopped');
   await f.action(next.save);
   await (await f.action(next.review))!();
   expect((await f.view()).versions[0]).toMatchObject({state:'saved',review:'incomplete',reserved:true,current:true});
   expect(await f.action(next.review)).toBeUndefined();
  }finally{vi.stubEnv('ASSISTANT_REVIEWER_ENABLED','true');f.cleanup();}
 },30000);
 async function handoffBrief(){
  const p=await connection(),threadId=randomUUID(),leadId=await selectedLead(),briefId=randomUUID();
  await saveChatBudget(owner,25);
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(Response.json(answer('Private preparation only.'))));
  await submitBrief(p,{threadId,requestId:briefId,leadId,message:'Prepare my brief',sources:false});
  await runBrief(briefId);
  const fields={requestId:randomUUID(),recipientUserId:other.user.id,nextAction:'Check the site',context:'Only Dayton',dueAt:'2031-12-01T12:00:00-05:00'};
  const prepare=(input=fields)=>prepareFromBrief(p,threadId,briefId,input);
  return {prepare,threadId,leadId,fields};
 }
 it('Phase 2 returns one outcome after duplicate submissions, approvals and a missed acknowledgement',async()=>{
  const {prepare,threadId,fields,leadId}=await handoffBrief();
  const [a,b]=await Promise.all([prepare(),prepare()]);
  expect(a.id).toBe(b.id);
  await expect(prepare({...fields,nextAction:'Changed'})).rejects.toThrow();
  const review=await inlineReview(owner,a.id);
  expect(review).toMatchObject({canApprove:true,review:{recipientEmail:other.user.email},input:fields});
  await expect(reviewAction(other,a.id,'approve',review.inputHash)).rejects.toThrow();
  await expect(reviewAction(owner,a.id,'approve','stale')).rejects.toThrow();
  const approve=()=>reviewAction(owner,a.id,'approve',review.inputHash);
  expect((await Promise.all([approve(),approve()])).map(r=>r.status)).toEqual(['succeeded','succeeded']);
  const handoffId=fields.requestId,read=async()=>(await chatState(owner,'chat-session',threadId)).handoffs;
  expect(await read()).toMatchObject([{status:'pending',recipient:'Other'}]);
  expect((await handoffWork(owner)).find(h=>h.id===handoffId)).toMatchObject({direction:'outgoing',threadId});
  const incoming=(await handoffWork(other)).find(h=>h.id===handoffId);
  expect(incoming).toMatchObject({direction:'incoming',threadId:undefined});
  expect(JSON.stringify(incoming)).not.toContain('Private preparation');
  await expect(transitionHandoff(owner,{handoffId,revision:1,operation:'accept'})).rejects.toThrow();
  vi.stubEnv('ASSISTANT_HANDOFFS_ENABLED','false');
  await transitionHandoff(other,{handoffId,revision:1,operation:'accept'});
  await transitionHandoff(other,{handoffId,revision:2,operation:'complete',note:'Confirmed Dayton.'});
  expect(await read()).toEqual([]);
  vi.stubEnv('ASSISTANT_HANDOFFS_ENABLED','true');
  const done=await read();
  expect(done).toMatchObject([{status:'completed',outcome:'Confirmed Dayton.',eventId:expect.any(String)}]);
  expect(await read()).toEqual(done);
  expect((await pool.query('SELECT id FROM crm_relationship_handoffs WHERE lead_id=$1',[leadId])).rowCount).toBe(1);
  expect((await pool.query('SELECT id FROM crm_relationship_handoff_events WHERE handoff_id=$1',[handoffId])).rowCount).toBe(3);
  await pool.query("UPDATE workspace_memberships SET role='viewer' WHERE user_id=$1",[other.user.id]);
  expect(await read()).toEqual([]);
 });
 it('Phase 2 refuses stale records, missing recipients and disabled publication, and permits cancellation',async()=>{
  const {prepare,fields,threadId,leadId}=await handoffBrief();
  await expect(prepare({...fields,recipientUserId:owner.user.id})).rejects.toThrow();
  const a=await prepare(),review=await inlineReview(owner,a.id);
  const approve=()=>reviewAction(owner,a.id,'approve',review.inputHash);
  vi.stubEnv('ASSISTANT_HANDOFFS_ENABLED','false');
  try{await expect(approve()).rejects.toThrow();}finally{vi.stubEnv('ASSISTANT_HANDOFFS_ENABLED','true');}
  await pool.query("UPDATE workspace_memberships SET role='viewer' WHERE user_id=$1",[other.user.id]);
  await expect(approve()).rejects.toThrow();
  await pool.query("UPDATE workspace_memberships SET role='owner' WHERE user_id=$1",[other.user.id]);
  await pool.query("UPDATE leads SET description='New terms' WHERE id=$1",[leadId]);
  expect((await inlineReview(owner,a.id)).canApprove).toBe(false);
  await expect(approve()).rejects.toThrow();
  await reviewAction(owner,a.id,'reject',review.inputHash);
  expect((await chatState(owner,'chat-session',threadId)).handoffs).toMatchObject([{status:'declined'}]);
  expect((await pool.query('SELECT id FROM crm_relationship_handoffs WHERE lead_id=$1',[leadId])).rowCount).toBe(0);
 });
 it('C08 refuses confidential instructions and ambiguous first names',async()=>{
  const p=await connection(),id=await selectedLead();
  const input={kind:'lead',id,recipientUserId:other.user.id,nextAction:'Check',context:'',dueAt:'2031-12-01T12:00:00-05:00',requestId:randomUUID()};
  async function propose(text:string){
   const turnId=randomUUID();await beginChatTurn(p,randomUUID(),turnId,text);
   return prepareFromTurn(p,turnId,input);
  }
  await expect(propose('Ask Other in confidence. This is confidential.')).rejects.toThrow('private');
  await expect(propose('Ask Other, but only Other should see this.')).rejects.toThrow('private');
  const safe=await propose('Keep my pricing notes private. Ask Other to check it.');
  expect((await inlineReview(owner,safe.id)).input.nextAction).not.toMatch(/pricing/);
  await reviewAction(owner,safe.id,'reject');
  await pool.query(`INSERT INTO "user"(id,name,email) VALUES('second-other','Other Person','third@example.test')`);
  try{
   await pool.query("INSERT INTO workspace_memberships(id,workspace_id,user_id,role,status) VALUES($1,$2,'second-other','member','active')",[randomUUID(),ws]);
   await expect(propose('Ask Other to check pricing.')).rejects.toThrow('Which teammate');
  }finally{await pool.query("DELETE FROM workspace_memberships WHERE user_id='second-other'");await pool.query(`DELETE FROM "user" WHERE id='second-other'`);}
 });
 it('C01 and C08 show an incoming decision without tasks and keep a cancelled handoff in the originating chat',async()=>{
  const p=await connection(),leadId=await selectedLead(),thread=randomUUID(),turnId=randomUUID();
  const input={kind:'lead',id:leadId,recipientUserId:other.user.id,nextAction:'Do not copy',context:'Private notes',dueAt:'2031-12-01T12:00:00-05:00',requestId:randomUUID()};
  await saveChatBudget(owner,25);
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(Response.json(call('use_business_tool',{name:'request_relationship_handoff',arguments:JSON.stringify(input)}))));
  await runChatTurn(p,thread,turnId,'Keep my notes private. Ask Other to check pricing.');
  const turn=(await chatState(owner,'chat-session',thread)).turns[0];
  expect(turn.status).toBe('waiting');
  const id=turn.waiting_action_id!,review=await inlineReview(owner,id);
  expect(review.input).toMatchObject({context:'',nextAction:'Review the pricing and report what still needs confirmation.'});
  expect((await reviewAction(owner,id,'approve',review.inputHash)).status).toBe('succeeded');
  await connectNative(other,'other-session','read',false);
  const recipient=await nativePrincipal(other,'other-session'),morning=randomUUID();
  await beginChatTurn(recipient,randomUUID(),morning,'Morning. What actually needs me?');
  const result=await invokeNativeTool(recipient,morning,'get_daily_priorities','{"scope":"mine"}') as {data:{tasks:unknown[];appointments:unknown[];handoffs:{id:string}[]}};
  expect(result.data.tasks).toHaveLength(0);expect(result.data.appointments).toHaveLength(0);
  expect(result.data.handoffs.find(h=>h.id===turnId)).toMatchObject({status:'pending',sender:'Owner',recipient:'Other'});
  await transitionHandoff(owner,{handoffId:turnId,revision:1,operation:'cancel',note:'No longer needed.'});
  expect((await chatState(owner,'chat-session',thread)).handoffs).toMatchObject([{status:'cancelled',outcome:'No longer needed.'}]);
 });
 it('C08 holds a direct-mode handoff for approval and strips private context',async()=>{
  const p=await connection(),thread=randomUUID(),id=randomUUID(),lead=await selectedLead();
  await beginChatTurn(p,thread,id,'Keep my notes private. Ask Other to check pricing.');
  const input={kind:'lead',id:lead,recipientUserId:other.user.id,nextAction:'Private note with a margin',context:'Do not copy this aside',dueAt:'2031-12-01T12:00:00-05:00',requestId:randomUUID()};
  const review=await invokeNativeTool(p,id,'request_relationship_handoff',JSON.stringify(input)) as {status:string;id:string};
  expect(review.status).toBe('awaiting_approval');
  const saved=(await pool.query('SELECT input FROM assistant_actions WHERE id=$1',[review.id])).rows[0].input;
  expect(saved.context).toBe('');
  expect(saved.nextAction).not.toContain('margin');
  expect((await pool.query('SELECT 1 FROM crm_relationship_handoffs WHERE lead_id=$1',[lead])).rowCount).toBe(0);
  await reviewAction(owner,review.id,'reject');
  expect((await chatState(owner,'chat-session',thread)).handoffs).toMatchObject([{status:'declined'}]);
 });
 it('C02–C06 replays the same dialogue suite on the existing Responses path with no business effects',async()=>{
  const p=await connection();await saveChatBudget(owner,25);
  const scores=[];
  let thread=randomUUID();
  for(const trial of dialogues){
   const start=performance.now();
   if(trial.id!=='C06b')thread=randomUUID();
   const id=randomUUID();
   const scripted=vi.fn().mockResolvedValueOnce(Response.json(answer(trial.reply)));
   vi.stubGlobal('fetch',scripted);
   await beginChatTurn(p,thread,id,trial.message);
   await runAssistantWorker(id,5);
   const turn=(await chatState(owner,'chat-session',thread)).turns.at(-1)!;
   expect(turn.assistant_message).toBe(trial.reply);
   expect(scripted.mock.calls[0][1].body).toContain(trial.message);
   if(trial.id==='C06b')expect(scripted.mock.calls[0][1].body).toContain('Friday was a suggestion');
   scores.push(scoreScriptedTurn('responses',trial,start,performance.now(),turn.assistant_message));
  }
  expect(scores.filter(s=>s.unnecessaryQuestion)).toEqual([]);
  expect((await pool.query('SELECT 1 FROM assistant_actions')).rowCount).toBe(0);
  if(process.env.TA_DIALOGUE_METRICS==='true')console.log(JSON.stringify(scores));
 });
 it('C04 keeps an independent calendar reply and fences a late result after a retry and correction',async()=>{
  const p=await connection(),threadId=randomUUID(),leadId=await selectedLead(),requestId=randomUUID();
  await selectedLead('Wrong company.');await saveChatBudget(owner,25);
  const task={threadId,leadId,requestId,message:'Prepare the site brief',sources:false};
  expect(await submitBrief(p,task)).toBe(true);
  expect(await submitBrief(p,task)).toBe(false);
  await expect(submitBrief(p,{...task,message:'Different'})).rejects.toThrow();
  let resolve!:(r:Response)=>void;
  const delayed=new Promise<Response>(done=>{resolve=done});
  const provider=vi.fn().mockReturnValueOnce(delayed).mockResolvedValueOnce(Response.json(answer('Calendar clear.'))).mockResolvedValueOnce(Response.json(answer('Dayton first.')));
  vi.stubGlobal('fetch',provider);
  const slow=runBrief(requestId);
  await vi.waitFor(()=>expect(provider).toHaveBeenCalledTimes(1));
  expect(provider.mock.calls[0][1].body).not.toContain('Wrong company');
  expect(JSON.parse(provider.mock.calls[0][1].body).tools).toEqual([]);
  const id=randomUUID();await beginChatTurn(p,threadId,id,'What is on my calendar tomorrow?');
  await runAssistantWorker(id,5);
  expect((await chatState(owner,'chat-session',threadId)).turns[0].assistant_message).toBe('Calendar clear.');
  const change={...task,requestId:randomUUID(),replaces:requestId,message:'Actually, Dayton only.'};
  await expect(submitBrief(p,{...change,leadId:await selectedLead()})).rejects.toThrow();
  await submitBrief(p,change);
  expect(await submitBrief(p,change)).toBe(false);
  await expect(submitBrief(p,{...change,requestId:randomUUID()})).rejects.toThrow();
  resolve(Response.json(answer('Stale result')));await slow;
  await runBrief(change.requestId);
  const state=await chatState(owner,'chat-session',threadId);
  expect(state.briefs).toMatchObject([{id:change.requestId,status:'completed',answer:'Dayton first.',leadId}]);
  expect(JSON.stringify(state)).not.toContain('Stale result');
  expect(provider).toHaveBeenCalledTimes(3);
  expect((await pool.query('SELECT amount_micros FROM assistant_chat_usage')).rows[0].amount_micros).toBe('1350');
  await expect(chatState(other,'other-session',threadId)).rejects.toThrow();
 });
 it('stops only the selected brief, never replays uncertain work and rechecks access on return',async()=>{
  const p=await connection('read',false),threadId=randomUUID(),leadId=await selectedLead();
  const task={threadId,leadId,requestId:randomUUID(),message:'Two opening lines here.',sources:false};
  await expect(submitBrief(p,{...task,sources:true})).rejects.toThrow();
  await saveChatBudget(owner,25);await submitBrief(p,task);
  const second={...task,requestId:randomUUID()};await submitBrief(p,second);
  await stopBrief(other,threadId,second.requestId);
  await stopBrief(owner,threadId,task.requestId);
  const provider=vi.fn().mockResolvedValueOnce(Response.json(answer('Hi Casey.')));vi.stubGlobal('fetch',provider);
  await Promise.all([runBrief(task.requestId),runBrief(second.requestId),runBrief(second.requestId)]);
  expect(provider).toHaveBeenCalledTimes(1);
  expect((await chatState(owner,'chat-session',threadId)).briefs).toMatchObject([{status:'stopped'},{status:'completed',answer:'Hi Casey.'}]);
  await pool.query('UPDATE assistant_grants SET revoked_at=now() WHERE id=$1',[p.grantId]);
  expect(JSON.stringify(await chatState(owner,'chat-session',threadId))).not.toContain('Hi Casey.');
 });
 it('reads a linked partial transcript and later inbound email only with current access and suppresses changed evidence',async()=>{
  const p=await connection('read'),threadId=randomUUID(),leadId=await selectedLead(),requestId=randomUUID();
  const conversation=randomUUID(),phone=randomUUID(),line=randomUUID(),source=randomUUID(),callId=randomUUID();
  await pool.query('INSERT INTO crm_conversations(id,workspace_id,lead_id) VALUES($1,$2,$3)',[conversation,ws,leadId]);
  await pool.query("INSERT INTO voice_lines(id,workspace_id,account_sid,phone,provider_sid) VALUES($1,$2,'test-line','+15555550113','test-provider')",[line,ws]);
  await pool.query("INSERT INTO voice_conversations(id,workspace_id,line_id,remote_phone) VALUES($1,$2,$3,'+15555550114')",[phone,ws,line]);
  await pool.query("INSERT INTO voice_calls(id,workspace_id,line_id,voice_conversation_id,direction,from_phone,to_phone) VALUES($1,$2,$3,$4,'inbound','+15555550114','+15555550113')",[callId,ws,line,phone]);
  await pool.query("INSERT INTO crm_conversation_sources(id,workspace_id,conversation_id,channel,voice_conversation_id) VALUES($1,$2,$3,'call',$4)",[source,ws,conversation,phone]);
  await pool.query("INSERT INTO crm_conversation_sources(id,workspace_id,conversation_id,channel,mailbox_id,thread_id) VALUES($1,$2,$3,'email','box','inbound')",[randomUUID(),ws,conversation]);
  const scopes=vi.spyOn(scopeAccess,'scopes').mockResolvedValue({mailboxes:[{id:'box'}],lines:[{id:line}]} as scopeAccess.Scopes);
  const transcript=vi.spyOn(voice,'getVoiceCall').mockResolvedValue({id:callId,sourceId:source,conversationId:conversation,createdAt:'2026-12-13',recording:{transcript:'Both sites on Friday? [partial]'}} as Awaited<ReturnType<typeof voice.getVoiceCall>>);
  const history=vi.spyOn(mail,'getMailThreadHistory').mockResolvedValue({messages:[{direction:'inbound',text:'Thursday, Dayton only.',createdAt:'2026-12-14'}]} as Awaited<ReturnType<typeof mail.getMailThreadHistory>>);
  try{
   await saveChatBudget(owner,25);
   const provider=vi.fn().mockResolvedValueOnce(Response.json(answer('Thursday was confirmed.')));vi.stubGlobal('fetch',provider);
   await submitBrief(p,{threadId,requestId,leadId,sources:true,message:'Which site and date?'});
   await runBrief(requestId);
   const result=(await chatState(owner,'chat-session',threadId)).briefs![0];
   expect(result.citations).toMatchObject([{kind:'Lead'},{kind:'Call',quote:'Both sites on Friday?',url:'/dashboard/inbox?conversation='+conversation},{kind:'Email',quote:'Thursday, Dayton only.'}]);
   expect(provider.mock.calls[0][1].body).toContain('[partial]');
   scopes.mockResolvedValue({mailboxes:[],lines:[],numbers:[],role:'owner',sync:[]});
   const hidden=JSON.stringify((await chatState(owner,'chat-session',threadId)).briefs);
   expect(hidden).not.toContain('Thursday');
   expect(hidden).not.toContain('Friday');
  }finally{scopes.mockRestore();transcript.mockRestore();history.mockRestore();}
 });
 it('never retries an uncertain brief, stops on a revoked source and honors the company limit',async()=>{
  const p=await connection(),threadId=randomUUID(),leadId=await selectedLead();
  const task={threadId,leadId,requestId:randomUUID(),message:'What should I ask?',sources:false};
  const provider=vi.fn().mockRejectedValue(new Error('Lost response'));vi.stubGlobal('fetch',provider);
  await saveChatBudget(owner,0);await submitBrief(p,task);await runBrief(task.requestId);
  expect(provider).not.toHaveBeenCalled();
  await saveChatBudget(owner,25);
  const second={...task,requestId:randomUUID()};await submitBrief(p,second);await runBrief(second.requestId);
  await runBrief(second.requestId);
  expect(provider).toHaveBeenCalledTimes(1);
  expect((await chatState(owner,'chat-session',threadId)).briefs?.at(-1)?.status).toBe('unknown');
  const third={...task,requestId:randomUUID()};await submitBrief(p,third);
  await pool.query('UPDATE leads SET anonymized_at=now() WHERE id=$1',[leadId]);
  await runBrief(third.requestId);
  expect(provider).toHaveBeenCalledTimes(1);
 });
 it('isolates unknown, conflicting and expired work from both workers and review wakeups',async()=>{
  const p=await connection();
  const ids:string[]=[];
  for(const state of [{runtime:'openclaw'}, {runtime:'future'}, {runtime:null}, {runtime:'managed-meeting-v1'}, {input:[]}]){
   const id=randomUUID(),thread=randomUUID();
   await beginChatTurn(p,thread,id,'Foreign work');
   await pool.query('UPDATE assistant_chat_turns SET engine_state=$2 WHERE id=$1',[id,state]);
   ids.push(id);
  }
  await pool.query("UPDATE assistant_chat_turns SET status='waiting' WHERE id=$1",[ids[1]]);
  await pool.query("UPDATE assistant_chat_turns SET work_expires_at=now()-interval '1 day' WHERE id=$1",[ids[2]]);
  await pool.query("INSERT INTO assistant_meeting_runs(turn_id,meeting_id,revision,transcript_hash) VALUES($1,$2,1,'fixture')",[ids[0],randomUUID()]);
  const snapshot=async()=>(await pool.query('SELECT * FROM assistant_chat_turns ORDER BY id')).rows;
  const before=await snapshot();
  expect(await claimAssignment(ids[0])).toBeNull();
  expect(await claim()).toBeUndefined();
  expect(await runAssistantWorker(undefined,10)).toMatchObject({checked:0,more:false});
  for(const row of before){
   await expect(controlAssignment(owner,{operation:'assignment',id:row.id,threadId:row.thread_id,action:'pause'})).rejects.toThrow();
   await stopChatTurn(owner,row.thread_id,row.id);
   await expect(assertTurnActive(p,row.id)).rejects.toThrow();
  }
  expect(await snapshot()).toEqual(before);
  expect(fetch).not.toHaveBeenCalled();
  expect((await pool.query('SELECT * FROM assistant_chat_requests')).rows).toEqual([]);
  expect((await pool.query('SELECT * FROM assistant_chat_usage')).rows).toEqual([]);
 });
 it('preserves native null and checkpoint ownership alongside an unrelated live lease',async()=>{
  const p=await connection(),foreign=randomUUID();
  await beginChatTurn(p,randomUUID(),foreign,'Unrelated');
  await pool.query(`UPDATE assistant_chat_turns SET engine_state='{"runtime":"future"}',lease_until=now()+interval '1 hour' WHERE id=$1`,[foreign]);
  for(const state of [null,{input:[],instructions:'fictional',step:0}]){
   const id=randomUUID(),threadId=randomUUID();
   await beginChatTurn(p,threadId,id,'Native work');
   await pool.query('UPDATE assistant_chat_turns SET engine_state=$2 WHERE id=$1',[id,state]);
   await controlAssignment(owner,{operation:'assignment',id,threadId,action:'pause'});
   await controlAssignment(owner,{operation:'assignment',id,threadId,action:'resume'});
   expect(await claimAssignment(id)).toMatchObject({id});
   await stopChatTurn(owner,threadId,id);
   await pool.query('UPDATE assistant_chat_turns SET lease_until=NULL WHERE id=$1',[id]);
  }
 });
 it('uses the company allowance for new chat while retaining explicit and routine ceilings',async()=>{
  const p=await connection(),id=randomUUID(),thread=randomUUID();await saveChatBudget(owner,25);
  await beginChatTurn(p,thread,id,'Analyze',.25,[],true);
  await expect(beginChatTurn(p,thread,id,'Analyze',.25,[],false)).rejects.toThrow('identifier');
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json(answer())));
  await requestChatResponse(p,id,0,{input:'x'.repeat(95000)},undefined,{model:'gpt-6.1-sol',effort:'high'});
  expect((await chatState(owner,'chat-session',thread)).turns[0].budget_managed).toBe(true);
 });
 it('uncapped use crosses the monthly ceiling but retains accounting and explicit turn caps',async()=>{
  const p=await connection(),id=randomUUID();await saveChatBudget(owner,0,true);
  await beginChatTurn(p,randomUUID(),id,'Help',1,[],true);
  const fetcher=vi.fn().mockImplementation(async()=>Response.json(answer()));vi.stubGlobal('fetch',fetcher);
  await requestChatResponse(p,id,0,{input:'Hello'});
  const state=await chatState(owner,'chat-session');expect(state.uncapped).toBe(true);expect(state.monthlyUsed).toBeGreaterThan(0);expect(state.modelUsage?.[0].requests).toBe(1);
  const capped=randomUUID();await beginChatTurn(p,randomUUID(),capped,'Bounded routine',.25);
  await expect(requestChatResponse(p,capped,0,{input:'x'.repeat(95000)},undefined,{model:'gpt-6.1-sol',effort:'high'})).rejects.toThrow('spending limit');
  await saveChatBudget(owner,0,false);await expect(requestChatResponse(p,id,1,{input:'Stop'})).rejects.toThrow('monthly');expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('does not let a member enable uncapped spending or change model costs by payload injection',async()=>{
  const {p,id}=await turn();await saveChatBudget(owner,25);
  await pool.query("UPDATE workspace_memberships SET role='member' WHERE user_id=$1",[other.user.id]);
  await expect(saveChatBudget(other,0,true)).rejects.toThrow('owner or administrator');
  const fetcher=vi.fn().mockImplementation(async()=>Response.json(answer()));vi.stubGlobal('fetch',fetcher);
  await requestChatResponse(p,id,0,{model:'gpt-6-astra',reasoning:{effort:'max'},max_output_tokens:100000,input:'Hello'});
  const payload=JSON.parse(fetcher.mock.calls[0][1].body);expect(payload.model).toBe('gpt-6.1-sol');expect(payload.reasoning.effort).toBe('low');expect(payload.max_output_tokens).toBe(3000);
 });
 it('records model choices, caps Astra, safely transfers context and deduplicates paid steps',async()=>{
  const p=await connection(),id=randomUUID();await saveChatBudget(owner,25);await beginChatTurn(p,randomUUID(),id,'Difficult analysis',1,[],true);
  const fetcher=vi.fn().mockImplementation(async()=>Response.json(answer()));vi.stubGlobal('fetch',fetcher);
  const astra={model:'gpt-6-astra',effort:'high'} as const;
  await requestChatResponse(p,id,0,{input:'Analyze'},undefined,astra); // Forced Sol high first.
  const input=[{type:'reasoning',encrypted_content:'sol-only'},{role:'user',content:'Analyze further'}];
  await requestChatResponse(p,id,1,{input},undefined,astra);
  await requestChatResponse(p,id,1,{input},undefined,astra); // Saved response, no charge.
  await requestChatResponse(p,id,2,{input:'Continue'},undefined,astra);
  await requestChatResponse(p,id,3,{input:'Finish'},undefined,astra);
  const payloads=fetcher.mock.calls.map(c=>JSON.parse(c[1].body));expect(payloads.map(p=>p.model)).toEqual(['gpt-6.1-sol','gpt-6-astra','gpt-6-astra','gpt-6.1-sol']);
  expect(payloads[1].input).toEqual(input.slice(1));
  const rows=(await pool.query('SELECT model,effort,amount_micros FROM assistant_chat_requests WHERE turn_id=$1 ORDER BY step',[id])).rows;
  expect(rows[1].effort).toBe('high');expect(Number(rows[1].amount_micros)).toBe(Number(rows[0].amount_micros)*5);
 });
 it('lets the agent change reasoning across saved checkpoints without changing permissions',async()=>{
  const p=await connection('read'),id=randomUUID(),thread=randomUUID();await saveChatBudget(owner,25);await beginChatTurn(p,thread,id,'Compare plans',1,[],true);
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json(call('adjust_reasoning',{model:'gpt-6.1-sol',effort:'medium',reason:'Compare several operational plans and their dependencies.'}))).mockResolvedValueOnce(Response.json(answer('Here is the comparison.')));vi.stubGlobal('fetch',fetcher);
  await runAssistantWorker(id,10);expect((await chatState(owner,'chat-session',thread)).turns[0].status).toBe('completed');
  expect(JSON.parse(fetcher.mock.calls[1][1].body).reasoning.effort).toBe('medium');expect(p.scopes).not.toContain('operations:write');
 });
 it('reports a terminal permission failure once even after the lease is cleared',async()=>{
  const {p,id}=await turn();await pool.query('UPDATE assistant_grants SET revoked_at=now() WHERE id=$1',[p.grantId]);
  expect((await runAssistantWorker(id,1)).failed).toBe(1);expect((await runAssistantWorker(id,1)).failed).toBe(0);expect(fetch).not.toHaveBeenCalled();
 });
 it('keeps chats private across employees and workspaces and rejects forged session ownership',async()=>{
  const {p,id,thread}=await turn();
  expect((await chatState(owner,'chat-session',thread)).turns[0].id).toBe(id);
  await expect(chatState(other,'other-session',thread)).rejects.toThrow('unavailable');
  expect((await chatState(other,'other-session')).threads).toHaveLength(0);
  await expect(connectNative(other,'chat-session','direct',true)).rejects.toThrow();
  await connectNative(other,'other-session','direct',true);const q=await nativePrincipal(other,'other-session');
  await expect(beginChatTurn(q,thread,randomUUID(),'Hijack')).rejects.toThrow();
  expect(await chatHistory(q,thread)).toEqual([]);
  await expect(chatState({...owner,workspace:{...owner.workspace,id:randomUUID()}},'chat-session',thread)).rejects.toThrow();
  await stopChatTurn(other,thread,id);await assertTurnActive(p,id);
 });
 it('charges bounded document vision to the shared assistant ledger and reuses a saved response',async()=>{
  const {p,id}=await turn();await saveChatBudget(owner,25);const fetcher=vi.fn().mockResolvedValue(Response.json(answer('The image shows a discovery checklist.')));vi.stubGlobal('fetch',fetcher);
  const payload={input:[{role:'user',content:[{type:'input_text',text:'Read the checklist.'},{type:'input_image',image_url:'data:image/png;base64,'+'a'.repeat(150000),detail:'high'}]}]};
  await requestChatResponse(p,id,1,payload,'image');await requestChatResponse(p,id,1,payload,'image');expect(fetcher).toHaveBeenCalledTimes(1);expect(Number((await pool.query('SELECT amount_micros FROM assistant_chat_requests WHERE turn_id=$1',[id])).rows[0].amount_micros)).toBeGreaterThan(0);expect(Number((await pool.query('SELECT amount_micros FROM assistant_chat_usage WHERE workspace_id=$1',[ws])).rows[0].amount_micros)).toBeLessThan(25000000);
 });
 it('does not expand read-only/channel permissions, and rechecks viewer membership at action time',async()=>{
  const p=await connection('read',false);
  expect(nativeCatalog(p).some(t=>t.kind==='change'||t.scopes.includes('conversations:read'))).toBe(false);
  expect(nativeCatalog(p).some(t=>t.scopes.includes('conversations:send'))).toBe(false);
  await pool.query("UPDATE workspace_memberships SET role='viewer' WHERE user_id=$1",[owner.user.id]);
  await expect(connectNative({...owner,role:'viewer'},'chat-session','direct',true)).rejects.toThrow();
  await expect(saveChatBudget({...owner,role:'viewer'},25)).rejects.toThrow();
 });
 it('does not automatically recreate a revoked grant and stops on expired sessions',async()=>{
  const {p,id}=await turn();await manageConnection(owner,p.grantId,'revoke');
  await expect(nativePrincipal(owner,'chat-session')).rejects.toThrow('Enable');
  await expect(assertTurnActive(p,id)).rejects.toThrow();
  const renewed=await connection();expect(renewed.grantId).not.toBe(p.grantId);
  await pool.query('UPDATE "session" SET "expiresAt"=now()-interval \'1 second\' WHERE id=\'chat-session\'');
  await expect(nativePrincipal(owner,'chat-session')).rejects.toThrow();
 });
 it('serializes turns and makes retries idempotent without accepting different content',async()=>{
  const p=await connection(),thread=randomUUID(),id=randomUUID();
  expect(await Promise.all([beginChatTurn(p,thread,id,'One'),beginChatTurn(p,thread,id,'One')])).toEqual(expect.arrayContaining([true,false]));
  await expect(beginChatTurn(p,thread,id,'Different')).rejects.toThrow('identifier');
  await expect(beginChatTurn(p,thread,randomUUID(),'Overlapping')).rejects.toThrow('Wait');
  await stopChatTurn(owner,thread,id);await expect(assertTurnActive(p,id)).rejects.toThrow('stopped');
  expect(await beginChatTurn(p,thread,randomUUID(),'Next')).toBe(true);
 });
 it('continues explicit background work after sign-out and preserves selected scopes',async()=>{
  const p=await background();expect(p.authority).toBe('background');expect(p.sessionId).toBeNull();expect(p.scopes).not.toContain('mail:send');
  expect(p.expiresAt.getTime()-Date.now()).toBeLessThan(30*86400000);expect(p.expiresAt.getTime()-Date.now()).toBeGreaterThan(29*86400000);
  await pool.query('DELETE FROM "session" WHERE id=\'chat-session\'');
  const id=randomUUID();await beginChatTurn(p,randomUUID(),id,'Save my goal while away');
  const r=await invokeNativeTool(p,id,'save_goal','{"title":"Background result"}') as {status:string};expect(r.status).toBe('succeeded');
  await expect(invokeNativeTool(p,id,'send_sms','{}')).rejects.toThrow();
  await expect(connectNative(owner,'chat-session','direct',false,{background:true})).rejects.toThrow();
  expect((await refreshPrincipal(p)).grantId).toBe(p.grantId);
 });
 it('permanently revokes background access on a password change even if restored',async()=>{
  const p=await background();await pool.query('UPDATE "account" SET password=\'changed\' WHERE id=\'chat-password\'');
  await pool.query('UPDATE "account" SET password=\'synthetic-password-hash\' WHERE id=\'chat-password\'');
  await expect(refreshPrincipal(p)).rejects.toThrow();
 });
 it('permanently revokes background access when membership is suspended',async()=>{
  const p=await background();await pool.query("UPDATE workspace_memberships SET status='suspended' WHERE user_id=$1",[owner.user.id]);
  await pool.query("UPDATE workspace_memberships SET status='active' WHERE user_id=$1",[owner.user.id]);await expect(refreshPrincipal(p)).rejects.toThrow();
 });
 it('honors background pause, expiry, explicit disconnect and the server switch',async()=>{
  const p=await background(),id=randomUUID();await beginChatTurn(p,randomUUID(),id,'Wait for my next action');
  await manageConnection(owner,p.grantId,'pause');await expect(invokeNativeTool(p,id,'save_goal','{"title":"Paused"}')).rejects.toThrow('paused');
  await manageConnection(owner,p.grantId,'resume');vi.stubEnv('ASSISTANT_BACKGROUND_ENABLED','false');await expect(refreshPrincipal(p)).rejects.toThrow();vi.stubEnv('ASSISTANT_BACKGROUND_ENABLED','true');
  await manageConnection(other,p.grantId,'revoke');expect((await refreshPrincipal(p)).grantId).toBe(p.grantId);
  await pool.query("UPDATE assistant_grants SET expires_at=now()-interval '1 second' WHERE id=$1",[p.grantId]);await expect(refreshPrincipal(p)).rejects.toThrow();
  const renewed=await background();await manageConnection(owner,renewed.grantId,'revoke');await expect(refreshPrincipal(renewed)).rejects.toThrow();
 });
 async function phoneSession(){
  await pool.query(`INSERT INTO "session"(id,"userId",token,"expiresAt") VALUES('phone-session',$1,'synthetic-phone-session',now()+interval '1 day') ON CONFLICT(id) DO UPDATE SET "expiresAt"=EXCLUDED."expiresAt"`,[owner.user.id]);
 }
 const connectPhone=()=>connectNative(owner,'phone-session','read',false,{onlyIfMissing:true});
 it('phone setup keeps desktop authority and work, and serializes repeated taps',async()=>{
  await phoneSession();
  const {p,id}=await turn();
  expect(await chatState(owner,'phone-session')).toMatchObject({connection:null,voiceConversation:false});
  const results=await Promise.allSettled([connectPhone(),connectPhone()]);
  expect(results.filter(x=>x.status==='fulfilled')).toHaveLength(1);
  expect(results.find(x=>x.status==='rejected')?.reason).toMatchObject({code:'connection_changed'});
  expect(await chatState(owner,'phone-session')).toMatchObject({connection:{mode:'read',background:false},voiceConversation:true});
  expect((await nativePrincipal(owner,'phone-session')).scopes).toEqual(['operations:read','personal:read','memory:read','routines:read']);
  expect((await nativePrincipal(owner,'chat-session')).grantId).toBe(p.grantId);
  expect((await pool.query('SELECT grant_id,status FROM assistant_chat_turns WHERE id=$1',[id])).rows[0]).toMatchObject({grant_id:p.grantId,status:'queued'});
 });
 it('phone setup refuses a changed membership and never replaces paused access',async()=>{
  await phoneSession();
  await pool.query("UPDATE workspace_memberships SET role='viewer' WHERE user_id=$1",[owner.user.id]);
  await expect(connectPhone()).rejects.toMatchObject({code:'read_only'});
  await pool.query("UPDATE workspace_memberships SET role='owner' WHERE user_id=$1",[owner.user.id]);
  await connectPhone();
  const p=await nativePrincipal(owner,'phone-session');
  await pool.query('UPDATE assistant_grants SET writes_paused=true WHERE id=$1',[p.grantId]);
  await expect(connectPhone()).rejects.toMatchObject({code:'connection_changed'});
  expect(await nativePrincipal(owner,'phone-session')).toMatchObject({grantId:p.grantId,writesPaused:true});
 });
 it('phone setup refuses a background grant created after the first check and preserves its queue and routine',async()=>{
  await phoneSession();
  expect((await chatState(owner,'phone-session')).connection).toBeNull();
  const p=await background();
  const routine=await saveRoutine(p,{title:'Sample',instruction:'Summarize priorities',cadence:'daily',time:'09:00'});
  const id=randomUUID();
  await beginChatTurn(p,randomUUID(),id,'Prepare a sample');
  await expect(connectPhone()).rejects.toMatchObject({code:'connection_changed'});
  expect((await nativePrincipal(owner,'phone-session')).grantId).toBe(p.grantId);
  expect((await refreshPrincipal(p)).grantId).toBe(p.grantId);
  expect((await pool.query('SELECT grant_id,status FROM assistant_chat_turns WHERE id=$1',[id])).rows[0]).toMatchObject({grant_id:p.grantId,status:'queued'});
  expect((await pool.query('SELECT grant_id,enabled FROM assistant_routines WHERE id=$1',[routine.id])).rows[0]).toMatchObject({grant_id:p.grantId,enabled:true});
 });
 it('switching back to session access ends background work without silently moving routines',async()=>{
  const p=await background();const r=await saveRoutine(p,{title:'Morning priorities',instruction:'Summarize priorities',cadence:'daily',time:'09:00'});
  await connectNative(owner,'chat-session','read',false);await expect(refreshPrincipal(p)).rejects.toThrow();
  expect((await nativePrincipal(owner,'chat-session')).sessionId).toBe('chat-session');expect((await pool.query('SELECT grant_id FROM assistant_routines WHERE id=$1',[r.id])).rows[0].grant_id).toBe(p.grantId);
 });
 it('supports reviewed and direct actions with real receipts, once per parsed intent',async()=>{
  const p=await connection('review'),thread=randomUUID(),id=randomUUID();await beginChatTurn(p,thread,id,'Save my goal');
  const prepared=await invokeNativeTool(p,id,'save_goal','{"title":"Ship client onboarding"}') as {id:string;status:string};
  expect(prepared.status).toBe('awaiting_approval');expect((await listGoals(owner)).total).toBe(0);
  await reviewAction(owner,prepared.id,'approve');expect((await listGoals(owner)).total).toBe(1);
  const direct=await connection(),next=randomUUID();await beginChatTurn(direct,randomUUID(),next,'Save another goal');
  const a=await invokeNativeTool(direct,next,'save_goal','{"title":"Review documents"}') as {id:string;status:string};
  const b=await invokeNativeTool(direct,next,'save_goal','{ "title": "Review documents" }') as {id:string};
  expect(a.status).toBe('succeeded');expect(b.id).toBe(a.id);expect((await listGoals(owner)).total).toBe(2);
  await manageConnection(owner,direct.grantId,'pause');await expect(invokeNativeTool(direct,next,'save_goal','{"title":"Paused"}')).rejects.toThrow('paused');
 });
 it('delegates one scoped brief to an independent specialist and settles it against the parent',async()=>{
  const {thread,id}=await turn();await saveChatBudget(owner,25);
  const args={role:'reviewer',task:'Check this deadline',evidence:'Brief A says Friday.'};
  const responses=[call('consult_specialist',args),answer('Friday is supported.'),call('consult_specialist',{...args,role:'writer'}),answer('The deadline is Friday.')];
  const fetcher=vi.fn().mockImplementation(async()=>Response.json(responses.shift()));vi.stubGlobal('fetch',fetcher);
  await runAssistantWorker(id,15);
  expect(fetcher).toHaveBeenCalledTimes(4);
  const bodies=fetcher.mock.calls.map(c=>JSON.parse(c[1].body));
  expect(bodies[1]).toMatchObject({tool_choice:'none',tools:[],model:'gpt-6.1-sol',store:false,input:[{role:'user',content:JSON.stringify({task:args.task,evidence:args.evidence})}]});
  expect(JSON.stringify(bodies[1])).not.toContain('Help with my work');
  expect(JSON.stringify(bodies[1])).not.toContain(owner.user.email);
  expect(JSON.stringify(bodies[2].input)).toContain('Friday is supported.');
  expect(JSON.stringify(bodies[3].input)).toContain('No additional specialist');
  const result=(await chatState(owner,'chat-session',thread)).turns[0];expect(result.status).toBe('completed');
  expect(result.activity).toContainEqual({label:'Vision reviewer',status:'Returned findings'});
  expect((await pool.query('SELECT c.specialty,r.step,r.status FROM assistant_vision_children c JOIN assistant_chat_requests r ON c.request_id=r.id WHERE c.turn_id=$1',[id])).rows).toEqual([{specialty:'reviewer',step:1,status:'completed'}]);
 },20000);
 it('stops a specialist that asks to use a tool and never treats it as a successful review',async()=>{
  const {id,thread}=await turn();await saveChatBudget(owner,25);
  const responses=[call('consult_specialist',{role:'analyst',task:'Assess',evidence:'Fictional'}),call('use_business_tool',{name:'save_goal',arguments:'{"title":"Forbidden child write"}'})];
  const fetcher=vi.fn().mockImplementation(async()=>Response.json(responses.shift()));vi.stubGlobal('fetch',fetcher);
  await runAssistantWorker(id,10);
  expect(fetcher).toHaveBeenCalledTimes(2);expect((await listGoals(owner)).total).toBe(0);
  const result=(await chatState(owner,'chat-session',thread)).turns[0];expect(result.status).toBe('failed');
  expect(result.activity.some(a=>a.status==='Returned findings')).toBe(false);
 },15000);
 it('keeps an uncertain specialist request reserved across a worker restart',async()=>{
  const {id,thread}=await turn();await saveChatBudget(owner,25);
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json(call('consult_specialist',{role:'writer',task:'Draft',evidence:'Fictional'}))).mockRejectedValueOnce(Error('lost ack'));vi.stubGlobal('fetch',fetcher);
  await runAssistantWorker(id,10);await runAssistantWorker(id,10);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect((await chatState(owner,'chat-session',thread)).turns[0].status).toBe('outcome_unknown');
  expect((await pool.query("SELECT step FROM assistant_chat_requests WHERE turn_id=$1 AND status='reserved'",[id])).rows).toEqual([{step:1}]);
 },15000);
 it('continues an existing pre-OpenClaw conversation without rewriting its messages, receipts or links',async()=>{
  const {id,thread,p}=await turn();await saveChatBudget(owner,25);
  await pool.query("UPDATE assistant_chat_turns SET user_message='Remember the Juniper deadline',assistant_message='Friday, 3 PM',status='completed',finished_at=now(),created_at=now()-interval '3 days' WHERE id=$1",[id]);
  const legacy=async()=>(await pool.query('SELECT * FROM assistant_chat_turns WHERE id=$1',[id])).rows[0];
  const original=await legacy();
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json(answer('Friday, 3 PM.')));vi.stubGlobal('fetch',fetcher);
  const next=randomUUID();await runChatTurn(p,thread,next,'When is that due?');
  expect(JSON.parse(fetcher.mock.calls[0][1].body).input).toEqual([
   {role:'user',content:'Remember the Juniper deadline'},{role:'assistant',content:'Friday, 3 PM'},{role:'user',content:'When is that due?'}]);
  const state=await chatState(owner,'chat-session',thread);
  expect(state.turns).toHaveLength(2);
  expect(state.turns.find(t=>t.id===next)).toMatchObject({status:'completed',assistant_message:'Friday, 3 PM.',activity:[{label:'Vision engine',status:'OpenClaw'}]});
  expect(await legacy()).toEqual(original);
  expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('does not dispatch a model-selected tool outside the OpenClaw registry',async()=>{
  const {id,thread}=await turn();await saveChatBudget(owner,25);
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(Response.json(call('unregistered_tool',{name:'save_goal'}))));
  await runAssistantWorker(id,8);
  const state=await chatState(owner,'chat-session',thread);
  expect(state.turns[0].status).toBe('failed');expect(state.turns[0].assistant_message).toContain('validate');
  expect(fetch).toHaveBeenCalledTimes(1);expect((await listGoals(owner)).total).toBe(0);
 });
 it('lets OpenClaw terminate repetitive tool calls before the assignment ceiling',async()=>{
  const {id,thread}=await turn();await saveChatBudget(owner,25);
  vi.stubGlobal('fetch',vi.fn().mockImplementation(async()=>Response.json(call('update_work_plan',{steps:[{id:'review',label:'Review saved records',status:'working',dependsOn:[],evidence:''}]}))));
  await runAssistantWorker(id,60);
  const state=await chatState(owner,'chat-session',thread);
  expect(state.turns[0].assistant_message).toContain('repeated tool call');expect(fetch).toHaveBeenCalledTimes(20);
 },20000);
 it('runs a real tool round trip, preserves reasoning, and saves a final answer with activity',async()=>{
  const p=await connection();await saveChatBudget(owner,25);
  const responses=[call('find_business_tools',{query:'save_goal'}),{...call('use_business_tool',{name:'save_goal',arguments:'{"title":"Finish agent onboarding"}'}),output:[{type:'reasoning',id:'rs_test',encrypted_content:'synthetic-reasoning',summary:[]},...call('use_business_tool',{name:'save_goal',arguments:'{"title":"Finish agent onboarding"}'}).output]},answer('Your goal is saved.')];
  const fetcher=vi.fn().mockImplementation(async()=>Response.json(responses.shift()));vi.stubGlobal('fetch',fetcher);
  const thread=randomUUID(),id=randomUUID();await runChatTurn(p,thread,id,'Save a goal to finish agent onboarding.');
  const state=await chatState(owner,'chat-session',thread);expect(state.turns[0].status).toBe('completed');expect(state.turns[0].assistant_message).toBe('Your goal is saved.');expect(state.turns[0].activity.some(a=>a.status==='succeeded')).toBe(true);
  expect((await listGoals(owner)).total).toBe(1);expect(state.monthlyUsed).toBeGreaterThan(0);expect(state.monthlyUsed).toBeLessThan(.01);
  const last=JSON.parse(fetcher.mock.calls[2][1].body);expect(last.store).toBe(false);expect(last.input.some((x:{type:string})=>x.type==='reasoning')).toBe(true);expect(last.input.some((x:{type:string})=>x.type==='function_call_output')).toBe(true);
  await runChatTurn(p,thread,id,'Save a goal to finish agent onboarding.');expect(fetcher).toHaveBeenCalledTimes(3);
 });
 it('requires a budget, enforces concurrent shared allowance, and retains unknown usage',async()=>{
  const {p,id}=await turn();await expect(requestChatResponse(p,id,0,{input:'test'})).rejects.toThrow('allowance');expect(fetch).not.toHaveBeenCalled();
  await saveChatBudget(owner,1);await pool.query('UPDATE assistant_chat_settings SET monthly_limit_micros=60000 WHERE workspace_id=$1',[ws]);
  const results=await Promise.allSettled([requestChatResponse(p,id,0,{input:'test'}),requestChatResponse(p,id,1,{input:'test'})]);
  expect(results.every(r=>r.status==='rejected')).toBe(true);expect(fetch,JSON.stringify(results.map(r=>r.status==='rejected'?String(r.reason):r.value))).toHaveBeenCalledTimes(1);
  expect(Number((await pool.query('SELECT amount_micros FROM assistant_chat_usage')).rows[0].amount_micros)).toBeGreaterThan(0);
  await expect(requestChatResponse(p,id,0,{input:'test'})).rejects.toThrow();expect(fetch).toHaveBeenCalledTimes(1);
 });
 it('stops after a failed tool without retrying and rejects external tools',async()=>{
  const p=await connection();await saveChatBudget(owner,25);
  const fetcher=vi.fn().mockResolvedValue(Response.json(call('use_business_tool',{name:'send_sms',arguments:'{}'})));vi.stubGlobal('fetch',fetcher);
  const thread=randomUUID();await runChatTurn(p,thread,randomUUID(),'Plan a text');
  const state=await chatState(owner,'chat-session',thread);expect(state.turns[0].status).toBe('failed');expect(fetcher).toHaveBeenCalledTimes(1);expect((await pool.query('SELECT id FROM assistant_actions')).rowCount).toBe(0);
 });
 it('preserves queued work after the HTTP deadline and blocks model calls after explicit stop',async()=>{
  const {p,id,thread}=await turn();await pool.query("UPDATE assistant_chat_turns SET deadline=now()-interval '1 second' WHERE id=$1",[id]);
  expect((await chatState(owner,'chat-session',thread)).turns[0].status).toBe('queued');
  await stopChatTurn(owner,thread,id);
  await expect(requestChatResponse(p,id,0,{input:'test'})).rejects.toThrow();expect(fetch).not.toHaveBeenCalled();
 });
 it('resumes a saved provider response after worker restart without another paid request or duplicate action',async()=>{
  const {p,id,thread}=await turn();await saveChatBudget(owner,25);
  const fetcher=vi.fn().mockImplementationOnce(async()=>Response.json(call('use_business_tool',{name:'save_goal',arguments:'{"title":"Restart-proof goal"}'}))).mockImplementationOnce(async()=>Response.json(answer('Saved after restart.')));vi.stubGlobal('fetch',fetcher);
  await runAssistantWorker(id,1);
  expect((await pool.query('SELECT engine_state FROM assistant_chat_turns WHERE id=$1',[id])).rows[0].engine_state.response).toBeTruthy();
  await pool.query("UPDATE assistant_chat_turns SET status='running',lease_token=$2,lease_until=now()-interval '1 second' WHERE id=$1",[id,randomUUID()]);
  await runAssistantWorker(id,1);expect((await listGoals(owner)).total).toBe(1);
  // Simulate a crash after the action committed but before its checkpoint.
  const saved=(await pool.query('SELECT response FROM assistant_chat_requests WHERE turn_id=$1 AND step=0',[id])).rows[0].response;
  await pool.query("UPDATE assistant_chat_turns SET engine_state=jsonb_build_object('input','[]'::jsonb,'instructions','test','step',0,'response',$2::jsonb) WHERE id=$1",[id,JSON.stringify(saved)]);
  await runAssistantWorker(id,10);
  expect((await listGoals(owner)).total).toBe(1);expect(fetcher).toHaveBeenCalledTimes(2);
  expect((await chatState(owner,'chat-session',thread)).turns[0].status).toBe('completed');
  await expect(assertTurnActive(p,id)).rejects.toThrow();
 });
 it('does not repeat an uncertain paid request when reclaiming a crashed worker',async()=>{
  const {p,id,thread}=await turn();await saveChatBudget(owner,25);
  await expect(requestChatResponse(p,id,0,{input:'test'})).rejects.toThrow();
  await runAssistantWorker(id,2);
  expect(fetch).toHaveBeenCalledTimes(1);expect((await chatState(owner,'chat-session',thread)).turns[0].status).toBe('outcome_unknown');
 });
 it('waits for exact review, then resumes dependent work from the same plan and allowance',async()=>{
  const p=await connection('review');await saveChatBudget(owner,25);
  const steps=[{id:'goal',label:'Save onboarding goal',status:'working',dependsOn:[],evidence:''}];
  const responses=[call('update_work_plan',{steps}),call('use_business_tool',{name:'save_goal',arguments:'{"title":"Reviewed background goal"}'}),call('update_work_plan',{steps:[{...steps[0],status:'done',evidence:'Saved goal action receipt confirmed success.'}]}),answer('Your reviewed goal is saved.')];
  const fetcher=vi.fn().mockImplementation(async()=>Response.json(responses.shift()));vi.stubGlobal('fetch',fetcher);
  const id=randomUUID(),thread=randomUUID();await beginChatTurn(p,thread,id,'Save this goal after my review.');await runAssistantWorker(id,30);
  expect((await chatState(owner,'chat-session',thread)).turns[0].status).toBe('waiting');expect(fetcher).toHaveBeenCalledTimes(2);expect((await listGoals(owner)).total).toBe(0);
  await runAssistantWorker(id,30);expect(fetcher).toHaveBeenCalledTimes(2);
  const action=(await pool.query('SELECT id FROM assistant_actions')).rows[0].id;await reviewAction(owner,action,'approve');await runAssistantWorker(id,30);
  const state=await chatState(owner,'chat-session',thread);expect(state.turns[0].status).toBe('completed');expect(state.turns[0].work_plan?.[0].status).toBe('done');expect((await listGoals(owner)).total).toBe(1);expect(fetcher).toHaveBeenCalledTimes(4);
  const sent=JSON.parse(fetcher.mock.calls[2][1].body);expect(JSON.stringify(sent.input)).toContain('Exact human review completed');
 });
 it('uses one assignment ceiling across continuations and can raise it only through employee control',async()=>{
  const p=await connection();await saveChatBudget(owner,25);const id=randomUUID(),thread=randomUUID();await beginChatTurn(p,thread,id,'Continue within my cap',.25);
  await pool.query("INSERT INTO assistant_chat_requests(id,turn_id,workspace_id,month,step,amount_micros,status) VALUES($1,$2,$3,current_date,98,240000,'completed')",[randomUUID(),id,ws]);
  await runAssistantWorker(id,1);expect(fetch).not.toHaveBeenCalled();expect((await chatState(owner,'chat-session',thread)).turns[0].status).toBe('blocked');
  await expect(controlAssignment(other,{operation:'assignment',id,threadId:thread,action:'resume',maxCostDollars:1})).rejects.toThrow('unavailable');
  await controlAssignment(owner,{operation:'assignment',id,threadId:thread,action:'resume',maxCostDollars:1});vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json(answer('Completed within the raised ceiling.'))));await runAssistantWorker(id,3);
  expect((await chatState(owner,'chat-session',thread)).turns[0].status).toBe('completed');expect((await pool.query('SELECT count(*) n FROM assistant_chat_turns WHERE thread_id=$1',[thread])).rows[0].n).toBe('1');
 });
 it('asks for missing input without spending while waiting and includes the human reply on resume',async()=>{
  const {id,thread}=await turn();await saveChatBudget(owner,25);const fetcher=vi.fn().mockResolvedValueOnce(Response.json(call('request_employee_input',{question:'Which onboarding project?'}))).mockResolvedValueOnce(Response.json(answer('I have the project context.')));vi.stubGlobal('fetch',fetcher);
  await runAssistantWorker(id,10);expect((await chatState(owner,'chat-session',thread)).turns[0].status).toBe('waiting_input');await runAssistantWorker(id,10);expect(fetcher).toHaveBeenCalledTimes(1);
  await expect(controlAssignment(owner,{operation:'assignment',id,threadId:thread,action:'resume'})).rejects.toThrow('Reply');
  await controlAssignment(owner,{operation:'assignment',id,threadId:thread,action:'resume',message:'Document onboarding for the test client.'});await runAssistantWorker(id,10);
  expect(JSON.parse(fetcher.mock.calls[1][1].body).input.at(-1)).toEqual({role:'user',content:'Document onboarding for the test client.'});expect((await chatState(owner,'chat-session',thread)).turns[0].status).toBe('completed');
 });
 it('pauses during a provider call, retains its response, and resumes without rebilling that request',async()=>{
  const {id,thread}=await turn();await saveChatBudget(owner,25);let finish!:(r:Response)=>void,start!:()=>void;const started=new Promise<void>(r=>{start=r;});
  const fetcher=vi.fn().mockImplementationOnce(()=>{start();return new Promise<Response>(r=>{finish=r;});}).mockResolvedValueOnce(Response.json(answer('Goal saved once.')));vi.stubGlobal('fetch',fetcher);
  const worker=runAssistantWorker(id,1);await started;await controlAssignment(owner,{operation:'assignment',id,threadId:thread,action:'pause'});finish(Response.json(call('use_business_tool',{name:'save_goal',arguments:'{"title":"Pause-safe goal"}'})));await worker;
  expect((await chatState(owner,'chat-session',thread)).turns[0].status).toBe('paused');expect((await listGoals(owner)).total).toBe(0);
  await controlAssignment(owner,{operation:'assignment',id,threadId:thread,action:'resume'});await runAssistantWorker(id,10);expect(fetcher).toHaveBeenCalledTimes(2);expect((await listGoals(owner)).total).toBe(1);
 });
 it('serializes live workspace steps and gives the next employee a turn',async()=>{
  const {id}=await turn();await connectNative(other,'other-session','read',false);const q=await nativePrincipal(other,'other-session'),second=randomUUID();await beginChatTurn(q,randomUUID(),second,'Read my tasks');
  const claims=await Promise.all([claimAssignment(),claimAssignment()]);expect(claims.filter(Boolean)).toHaveLength(1);const first=claims.find(Boolean)!;
  expect([id,second]).toContain(first.id);await pool.query("UPDATE assistant_chat_turns SET lease_token=NULL,lease_until=NULL,status='queued' WHERE id=$1",[first.id]);
  expect((await claimAssignment())?.id).not.toBe(first.id);
 });
 it('rejects cyclic or unproven work plans and stops uncertain work from auto-resuming',async()=>{
  expect(workPlanSchema.safeParse({steps:[{id:'a',label:'Do work',status:'done',dependsOn:['a'],evidence:''}]}).success).toBe(false);
  const {id,thread}=await turn();await saveChatBudget(owner,25);expect((await runAssistantWorker(id,1)).failed).toBe(1);expect((await chatState(owner,'chat-session',thread)).turns[0].status).toBe('outcome_unknown');
  await expect(controlAssignment(owner,{operation:'assignment',id,threadId:thread,action:'resume'})).rejects.toThrow('receipts');expect(fetch).toHaveBeenCalledTimes(1);
 });
 it('continues beyond twelve steps without resetting its total ceiling and stops at thirty-six',async()=>{
  const {id,thread}=await turn();await saveChatBudget(owner,25);
  let record=0;
  vi.stubGlobal('fetch',vi.fn().mockImplementation(async()=>Response.json(call('update_work_plan',{steps:[{id:'review',label:'Review saved record '+(++record),status:'working',dependsOn:[],evidence:''}]}))));
  await runAssistantWorker(id,30);expect((await pool.query('SELECT engine_state FROM assistant_chat_turns WHERE id=$1',[id])).rows[0].engine_state.step).toBe(15);
  await runAssistantWorker(id,60);const t=(await chatState(owner,'chat-session',thread)).turns[0];expect(t.status).toBe('blocked');expect(t.blocked_reason).toContain('36');expect(fetch).toHaveBeenCalledTimes(36);expect(t.max_cost_micros).toBe('1000000');
  await expect(controlAssignment(owner,{operation:'assignment',id,threadId:thread,action:'resume'})).rejects.toThrow('total step limit');
 });
 it('searches durable personal memory and old chats without crossing employee boundaries',async()=>{
  const {p,id}=await turn();const note=await saveMemory(p,{title:'Onboarding preference',body:'Devon handles document onboarding.'});
  expect((await searchMemories(p,'Devon')).items).toHaveLength(1);
  await connectNative(other,'other-session','direct',true);const q=await nativePrincipal(other,'other-session');
  expect((await searchMemories(q,'Devon')).items).toHaveLength(0);
  await expect(forgetMemory(q,note.id,note.revision)).rejects.toThrow();
  await pool.query("UPDATE assistant_chat_turns SET user_message='The archival pineapple preference',created_at=now()-interval '2 years' WHERE id=$1",[id]);
  expect((await searchChatHistory(p,'pineapple')).items).toHaveLength(1);expect((await searchChatHistory(q,'pineapple')).items).toHaveLength(0);
  await forgetMemory(p,note.id,note.revision);expect((await searchMemories(p,'Devon')).items).toHaveLength(0);
 });
 it('replaces corrected private notes before executing a cached response',async()=>{
  const {p,id,thread}=await turn();await saveChatBudget(owner,25);const note=await saveMemory(p,{title:'Meeting preference',body:'Use the obsolete early-morning preference.'});
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json(call('request_employee_input',{question:'Obsolete morning question?'}))).mockResolvedValueOnce(Response.json(answer('Using the corrected afternoon preference.')));vi.stubGlobal('fetch',fetcher);
  await runAssistantWorker(id,1);await saveMemory(p,{id:note.id,expectedRevision:note.revision,title:'Meeting preference',body:'Use the corrected afternoon preference.'});await runAssistantWorker(id,5);
  expect(fetcher).toHaveBeenCalledTimes(2);const prompt=JSON.parse(fetcher.mock.calls[1][1].body).instructions;expect(prompt).toContain('corrected afternoon');expect(prompt).not.toContain('obsolete early-morning');const result=(await chatState(owner,'chat-session',thread)).turns[0];expect(result.status).toBe('completed');expect(result.assistant_message).not.toContain('Obsolete morning');
 });
 it('queues recurring work once, uses Eastern DST, and pauses revoked authorization',async()=>{
  await connectNative(owner,'chat-session','direct',true,{routines:true});const p=await nativePrincipal(owner,'chat-session');
  const r=await saveRoutine(p,{title:'Morning priorities',instruction:'Summarize my priorities',cadence:'weekdays',time:'09:00'});
  await pool.query("UPDATE assistant_routines SET next_run_at=now()-interval '1 day' WHERE id=$1",[r.id]);
  await Promise.all([enqueueDueRoutine(),enqueueDueRoutine()]);expect((await pool.query('SELECT id FROM assistant_chat_turns WHERE routine_id=$1',[r.id])).rowCount).toBe(1);
  expect((await nextRoutineTime(pool,'daily','09:00',1,new Date('2026-03-07T15:00:00Z'))).toISOString()).toBe('2026-03-08T13:00:00.000Z');
  expect((await nextRoutineTime(pool,'weekdays','09:00',1,new Date('2026-10-30T15:00:00Z'))).toISOString()).toBe('2026-11-02T14:00:00.000Z');
  await setRoutineEnabled(p,r.id,r.revision,false);
  expect((await pool.query('SELECT enabled FROM assistant_routines WHERE id=$1',[r.id])).rows[0].enabled).toBe(false);
  await pool.query("UPDATE assistant_routines SET enabled=true,next_run_at=now()-interval '1 day' WHERE id=$1",[r.id]);await manageConnection(owner,p.grantId,'revoke');await enqueueDueRoutine();
  expect((await pool.query('SELECT enabled,last_error FROM assistant_routines WHERE id=$1',[r.id])).rows[0]).toMatchObject({enabled:false,last_error:expect.stringContaining('Reconnect')});
 });
 it('requires opt-in for paid research and includes hosted tool costs in the shared allowance',async()=>{
  const {p,id}=await turn();await saveChatBudget(owner,25);
  await expect(requestChatResponse(p,id,1,{input:'test'},'web')).rejects.toThrow('Enable research');expect(fetch).not.toHaveBeenCalled();
  await connectNative(owner,'chat-session','direct',true,{research:true,sms:true,email:true,calls:true});const q=await nativePrincipal(owner,'chat-session');const next=randomUUID();await beginChatTurn(q,randomUUID(),next,'Research');
  expect(nativeCatalog(q).map(t=>t.name)).toEqual(expect.arrayContaining(['send_sms','send_email','call_customer']));
  expect(nativeCatalog(q).some(t=>t.name==='book_consultation')).toBe(false);
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json({...answer(),output:[{type:'web_search_call'},...answer().output]})));
  await requestChatResponse(q,next,0,{input:'test'},'web');
  const cost=Number((await pool.query('SELECT amount_micros FROM assistant_chat_requests WHERE turn_id=$1',[next])).rows[0].amount_micros);expect(cost).toBe(10450);
  await requestChatResponse(q,next,0,{input:'test'},'web');expect(fetch).toHaveBeenCalledTimes(1);
 });
 it('isolates public research from chat context and preserves clickable source citations',async()=>{
  await connectNative(owner,'chat-session','direct',true,{research:true});const p=await nativePrincipal(owner,'chat-session');await saveChatBudget(owner,25);
  const research={...answer(),output:[{type:'web_search_call'},{type:'message',content:[{type:'output_text',text:'Public result',annotations:[{type:'url_citation',url:'https://example.test/report',title:'Source report'}]}]}]};
  const responses=[call('research_or_calculate',{kind:'web',question:'What is the public benchmark?'}),research,answer('Here is the benchmark.')];
  const fetcher=vi.fn().mockImplementation(async()=>Response.json(responses.shift()));vi.stubGlobal('fetch',fetcher);
  const thread=randomUUID();await runChatTurn(p,thread,randomUUID(),'Research the benchmark. Private internal note: private-fixture-value');
  const isolated=JSON.parse(fetcher.mock.calls[1][1].body);expect(isolated.tools).toEqual([{type:'web_search',return_token_budget:'default'}]);expect(isolated.max_tool_calls).toBe(1);expect(JSON.stringify(isolated)).not.toContain('private-fixture-value');
  const result=(await chatState(owner,'chat-session',thread)).turns[0];expect(result.status).toBe('completed');expect(result.assistant_message).toContain('[Source report](https://example.test/report)');
  expect(nativeCatalog({...p,scopes:['personal:read']}).some(t=>t.name==='search_chat_history'||t.name==='search_memories')).toBe(false);
 });
 it('atomically queues booking texts, suppresses superseded notices, and stops after revocation',async()=>{
  const number=randomUUID(),account='AC'+'1'.repeat(32),phone='+16785550100';
  for(const [key,value] of Object.entries({TWILIO_ACCOUNT_SID:account,TWILIO_AUTH_TOKEN:'synthetic-token-'.repeat(3),TWILIO_API_KEY_SID:'SK'+'2'.repeat(32),TWILIO_API_KEY_SECRET:'synthetic-key-'.repeat(3),TWILIO_PHONE_NUMBER:phone,TWILIO_SMS_ENABLED:'true'}))vi.stubEnv(key,value);
  await pool.query("INSERT INTO sms_numbers(id,workspace_id,account_sid,phone,provider_sid,status) VALUES($1,$2,$3,$4,$5,'active')",[number,ws,account,phone,'PN'+'1'.repeat(32)]);
  await pool.query('INSERT INTO sms_number_grants(workspace_id,number_id,user_id,can_send) VALUES($1,$2,$3,true)',[ws,number,owner.user.id]);
  await connectNative(owner,'chat-session','direct',true,{sms:true,notificationNumberId:number});const p=await nativePrincipal(owner,'chat-session');
  const lead=randomUUID();await pool.query("INSERT INTO leads(id,workspace_id,submission_id,fingerprint,source,status,name,organization,email,phone,description) VALUES($1,$2,$3,'notification-fixture','manual','new','Test customer','Example','notice@example.test','+16785550123','Requested consultation')",[lead,ws,lead]);
  const revision=(await pool.query('SELECT updated_at FROM leads WHERE id=$1',[lead])).rows[0].updated_at.toISOString();
  const slots=await availableSlots('austin',undefined,new Date(Date.now()+35*86400000).toISOString().slice(0,10));
  // A failure while creating the outbox must roll back the calendar mutation.
  await pool.query("INSERT INTO crm_channel_preferences(workspace_id,channel,normalized_address,status) VALUES($1,'sms','+16785550123','blocked')",[ws]);
  const {bookConsultation}=await import('@/lib/booking/staff');const {bookingNotificationHook}=await import('./booking-notifications');
  await expect(bookConsultation(owner,{leadId:lead,expectedLeadUpdatedAt:revision,profile:'austin',slotId:slots[0].id},false,await bookingNotificationHook(p))).rejects.toThrow('opted out');
  expect((await getCalendarEntry(owner,slots[0].id))?.status).toBe('open');expect((await pool.query('SELECT id FROM assistant_booking_notifications')).rowCount).toBe(0);
  await pool.query("DELETE FROM crm_channel_preferences WHERE workspace_id=$1 AND channel='sms' AND normalized_address='+16785550123'",[ws]);
  const id=randomUUID();await beginChatTurn(p,randomUUID(),id,'Book, reschedule and cancel test consultation');
  const result=await invokeNativeTool(p,id,'book_consultation_and_notify',JSON.stringify({leadId:lead,expectedLeadUpdatedAt:revision,profile:'austin',slotId:slots[0].id}));expect(result).toMatchObject({status:'succeeded',result:{notificationStatus:'queued',notificationSent:false}});
  expect(smsGateway.create).not.toHaveBeenCalled();
  smsGateway.create.mockImplementation(async(input)=>({sid:'SM'+randomUUID().replaceAll('-',''),status:'queued',accountSid:account,from:phone,to:input.to}));
  await runBookingNotificationWorker();await runBookingNotificationWorker();expect(smsGateway.create).toHaveBeenCalledTimes(1);
  const original=(await getCalendarEntry(owner,slots[0].id))!;
  await invokeNativeTool(p,id,'reschedule_consultation_and_notify',JSON.stringify({bookingId:original.id,expectedUpdatedAt:original.updatedAt,profile:'austin',slotId:slots[2].id}));
  const moved=(await getCalendarEntry(owner,slots[2].id))!;
  await invokeNativeTool(p,id,'cancel_consultation_and_notify',JSON.stringify({id:moved.id,expectedUpdatedAt:moved.updatedAt}));
  await runBookingNotificationWorker();expect(smsGateway.create).toHaveBeenCalledTimes(1); // moved notice is obsolete
  await runBookingNotificationWorker();expect(smsGateway.create).toHaveBeenCalledTimes(2);
  const cancelled=(await getCalendarEntry(owner,moved.id))!;
  await invokeNativeTool(p,id,'reschedule_consultation_and_notify',JSON.stringify({bookingId:cancelled.id,expectedUpdatedAt:cancelled.updatedAt,profile:'austin',slotId:slots[4].id}));
  await manageConnection(owner,p.grantId,'revoke');await runBookingNotificationWorker();expect(smsGateway.create).toHaveBeenCalledTimes(2);
  const rows=(await pool.query('SELECT status FROM assistant_booking_notifications ORDER BY created_at')).rows;expect(rows.map(r=>r.status)).toEqual(['accepted','failed','accepted','failed']);
  await pool.query('DELETE FROM leads WHERE id=$1',[lead]);expect((await pool.query('SELECT id FROM assistant_booking_notifications')).rowCount).toBe(0);
 });
 it('renders schemas for every permitted tool without replacing runtime validation',async()=>{
  const p=await connection();for(const t of nativeCatalog(p))expect(discoverNativeTools(p,t.name).tools.length).toBeGreaterThan(0);
 });
 describe('Managed meeting pilot v1',()=>{
  const question='What did Lena promise?';
  beforeEach(async()=>{
   vi.stubEnv('TA_AGENT_MEETING_ENABLED','true');vi.stubEnv('TA_AGENT_OPENAI_KEY','fake-meeting');
   vi.stubEnv('TA_AGENT_MEETINGS',JSON.stringify([permit(owner.user.id),permit(other.user.id)]));
   await announceMeetingWorker();
   await saveChatBudget(owner,25);
   await pool.query(`INSERT INTO meetings(id,workspace_id,owner_user_id,source,title,status,transcript,part_transcript)
    VALUES($1,$2,$3,'upload','Fictional kickoff','review',$4,$4)
    ON CONFLICT(id) DO UPDATE SET revision=1,status='review',visibility='private',transcript=$4,part_transcript=$4`,
    [meeting,ws,owner.user.id,transcript]);
   await connectNative(owner,'chat-session','read',false,{meetings:true});
  });
  async function start(employee=owner,login='chat-session',target=meeting){
   const p=await nativePrincipal(employee,login),id=randomUUID(),thread=randomUUID();
   await beginChatTurn(p,thread,id,question,1,[],true,target);
   const state=async()=>(await chatState(employee,login,thread)).turns[0];
   const step=async()=>{
    await pool.query('UPDATE assistant_meeting_runs SET next_check=now() WHERE turn_id=$1',[id]);
    return runMeetingStep();
   };
   const run=async()=>(await pool.query('SELECT * FROM assistant_meeting_runs WHERE turn_id=$1',[id])).rows[0];
   const session={id:'ses_'+id,metadata:{ta_request:id},agent:{model:'gpt-6.1-sol',multi_agent:{enabled:false}},
    environment:{type:'none'},spend_control:{limit:50,consumed:0},usage:{input_tokens:100,output_tokens:20},status:'idle',required_actions:[]};
   const pending={...session,status:'requires_action',required_actions:[{name:'read_transcript',type:'function_call',arguments:{},turn_id:'t1',call_id:'c1'}]};
   const fetcher=vi.fn().mockRejectedValue(new Error('Unexpected API request'));
   vi.stubGlobal('fetch',fetcher);
   function reply(...responses:unknown[]){
    for(const response of responses)fetcher.mockResolvedValueOnce(response===null?new Response(null,{status:204}):Response.json(response));
   }
   function finish(quote:string|string[],finding='commitment'){
    reply(session,{data:[{id:'t1',status:'completed'}],has_more:false},{has_more:false,data:[
     {id:'m',type:'message',role:'assistant',status:'completed',turn_id:'t1',phase:'final_answer',
      content:[{type:'output_text',text:JSON.stringify({finding,quotes:typeof quote==='string'?[quote]:quote})}]},
     {id:'o',type:'function_call_output',call_id:'c1',turn_id:'t1',status:'completed'},
    ]});
   }
   return {p,id,thread,step,state,run,session,pending,fetcher,reply,finish};
  }
  it('runs the same fictional question through the existing Responses runner and meeting service',async()=>{
   const p=await nativePrincipal(owner,'chat-session'),thread=randomUUID();
   const fetcher=vi.fn().mockResolvedValueOnce(Response.json(call('find_business_tools',{query:'meeting'})))
    .mockResolvedValueOnce(Response.json(call('use_business_tool',{name:'get_meeting_transcript',arguments:JSON.stringify({id:meeting,offset:0})})))
    .mockResolvedValueOnce(Response.json(answer(commitment)));
   vi.stubGlobal('fetch',fetcher);
   await runChatTurn(p,thread,randomUUID(),question);
   expect(fetcher).toHaveBeenCalledTimes(3);
   expect(fetcher.mock.calls[2][0]).toBe('https://api.openai.com/v1/responses');
   expect(fetcher.mock.calls[2][1].body).toContain(commitment);
   const state=await chatState(owner,'chat-session',thread);
   expect(state.turns[0].assistant_message).toBe(commitment);
   expect(state.monthlyUsed).toBe(0.00135);
  });
  it('pins the runtime, isolates private meetings and enforces the same company allowance',async()=>{
   const p=await nativePrincipal(owner,'chat-session');
   const send=(who:typeof p)=>beginChatTurn(who,randomUUID(),randomUUID(),question,1,[],true,meeting);
   vi.stubEnv('TA_AGENT_MEETING_ENABLED','false');
   await expect(send(p)).rejects.toThrow('unavailable');
   vi.stubEnv('TA_AGENT_MEETING_ENABLED','true');
   await connectNative(other,'other-session','read',false,{meetings:true});
   await expect(send(await nativePrincipal(other,'other-session'))).rejects.toThrow('unavailable');
   await saveChatBudget(owner,1);
   const {id,thread,fetcher}=await start();
   expect(await beginChatTurn(p,thread,id,question,1,[],true,meeting)).toBe(false);
   await expect(beginChatTurn(p,thread,id,question,1,[],true)).rejects.toThrow('identifier');
   await expect(send(p)).rejects.toThrow('allowance');
   await expect(chatState(other,'other-session',thread)).rejects.toThrow('unavailable');
   vi.stubEnv('TA_AGENT_MEETING_ENABLED','false');
   expect((await runAssistantWorker(id,1)).checked).toBe(0);
   expect(fetcher).not.toHaveBeenCalled();
  });
  it('recovers lost create and result replies without replaying accepted work or double charging',async()=>{
   const {id,thread,step,state,run,session,pending,fetcher,reply,finish}=await start();
   fetcher.mockRejectedValueOnce(new Error('lost'));
   await step();
   expect((await run()).stage).toBe('creating');
   const body=JSON.parse(fetcher.mock.calls[0][1].body);
   expect(body).toMatchObject({environment:{type:'none'},spend_control:{limit:50},input:question});
   expect(body.agent.tools.map((t:{name:string})=>t.name)).toEqual(['read_transcript']);
   expect(JSON.stringify(body)).not.toContain(commitment);
   reply({data:[],has_more:false},{data:[session],has_more:false},pending);
   await step();await step();
   fetcher.mockRejectedValueOnce(new Error('lost acknowledgement'));
   await step();
   expect((await run()).stage).toBe('submitting');
   expect(fetcher.mock.calls.at(-1)![1].body).toContain(commitment);
   finish(commitment);await step();
   expect((await state()).meetingEvidence).toEqual({id:meeting,quotes:[commitment],partial:false});
   expect(JSON.stringify(await run())).not.toContain(commitment);
   reply({deleted:true});
   await step();expect(await step()).toBe(false);
   expect((await run()).stage).toBe('deleted');
   expect(fetcher.mock.calls.filter(([url,init])=>init.method==='POST'&&url.endsWith('/sessions'))).toHaveLength(1);
   expect(fetcher.mock.calls.filter(([url])=>url.endsWith('/events'))).toHaveLength(1);
   const result=await chatState(owner,'chat-session',thread);
   expect(result.monthlyUsed).toBe(0.00045);
   expect(result.turns).toHaveLength(1);
   expect((await pool.query('SELECT status FROM assistant_chat_requests WHERE turn_id=$1',[id])).rows).toEqual([{status:'completed'}]);
   await pool.query('UPDATE meetings SET revision=2 WHERE id=$1',[meeting]);
   expect((await state()).meetingEvidence).toBeUndefined();
  });
  it('cancels after revocation and never discloses the source',async()=>{
   const {p,step,state,session,pending,fetcher,reply}=await start();
   reply(session,pending,null,session,{deleted:true});await step();
   await pool.query('UPDATE assistant_grants SET revoked_at=now() WHERE id=$1',[p.grantId]);
   await step();await step();await step();
   expect((await state()).status).toBe('failed');
   expect(JSON.stringify(fetcher.mock.calls)).toContain('agent.session.input.cancel');
   expect(JSON.stringify(fetcher.mock.calls)).not.toContain(commitment);
   expect((await state()).meetingEvidence).toBeUndefined();
  });
  it('recovers a delayed root receipt after revocation without reading the source',async()=>{
   const {p,step,state,session,pending,fetcher,reply,run}=await start();
   const closed={...session,usage:null};
   const terminal={id:'t1',session_id:session.id,status:'cancelled',subagent_id:null};
   reply(session,pending,null,closed,{...terminal,usage:null},closed,{...terminal,usage:session.usage},{deleted:true});
   await step();
   await pool.query('UPDATE assistant_grants SET revoked_at=now() WHERE id=$1',[p.grantId]);
   await step();await step();
   expect((await run()).events.at(-1).event).toBe('awaiting_usage');
   expect((await state()).status).toBe('failed');
   await step();await step();
   expect((await state()).used_micros).toBe('450');
   expect((await run()).stage).toBe('deleted');
   expect(JSON.stringify(fetcher.mock.calls)).not.toContain(commitment);
  });
  it('bounds receipt checks and retains the hold when a cancelled turn cannot be attributed',async()=>{
   const {p,step,state,session,pending,reply,run}=await start();
   reply(session,pending,null);
   await step();
   await pool.query('UPDATE assistant_grants SET revoked_at=now() WHERE id=$1',[p.grantId]);
   await step();
   for(let i=0;i<7;i++){
    reply({...session,usage:null},{id:'t1',session_id:'foreign',status:'cancelled',usage:session.usage});
    await step();
   }
   reply({deleted:true});await step();
   expect((await run()).stage).toBe('deleted');
   expect((await state()).used_micros).toBe('1000000');
   expect((await state()).status).toBe('failed');
  });
  it('rejects made-up quotes and preserves the terminal receipt',async()=>{
   const {step,state,session,pending,reply,finish,run}=await start();
   reply(session,pending,null);await step();await step();
   finish('Lena accepted a contract.');await step();
   expect((await state()).status).toBe('failed');
   expect((await run()).events.at(-1).event).toBe('invalid_quotes');
   expect((await state()).used_micros).toBe('450');
  });
  it('resumes a lost lease, ignores repeated pending calls and recovers a failed delete',async()=>{
   const {id,step,state,session,pending,reply,finish,run,fetcher}=await start();
   const lease=await claim();
   expect(lease?.turn_id).toBe(id);
   expect(await runMeetingStep()).toBe(false);
   await pool.query("UPDATE assistant_chat_turns SET lease_until=now()-interval '1 second' WHERE id=$1",[id]);
   reply(session,pending,null,pending);
   await step();await step();await step();
   expect(fetcher.mock.calls.filter(([url])=>url.endsWith('/events'))).toHaveLength(1);
   finish(commitment);await step();
   fetcher.mockRejectedValueOnce(new Error('lost delete response'));await step();
   expect((await run()).stage).toBe('cleaning');
   fetcher.mockResolvedValueOnce(Response.json({error:{message:'Gone'}},{status:404}));await step();
   expect((await run()).stage).toBe('deleted');
   expect((await state()).status).toBe('completed');
   expect((await state()).used_micros).toBe('450');
  });
  it('surfaces ambiguity and transcript gaps with source lines only',async()=>{
   const also='Lena West — I will book the training session.';
   const text=[commitment,also,UNRECOGNIZED_AUDIO_SECTION].join('\n');
   vi.stubEnv('TA_AGENT_MEETINGS',JSON.stringify([permit(owner.user.id,meeting,text)]));
   await pool.query('UPDATE meetings SET transcript=$2 WHERE id=$1',[meeting,text]);
   const {step,state,session,pending,reply,finish}=await start();
   reply(session,pending,null);await step();await step();
   finish([commitment,also],'ambiguous');await step();
   const result=await state();
   expect(result.assistant_message).toBe('Which person did you mean?');
   expect(result.meetingEvidence).toEqual({id:meeting,partial:true,quotes:[commitment,also]});
  });
  it('isolates a second employee after the first grant is revoked mid-session',async()=>{
   const second=randomUUID(),quote='Lena Park — I will review the contract on Monday.';
   await pool.query(`INSERT INTO meetings(id,workspace_id,owner_user_id,source,title,status,transcript,part_transcript)
    VALUES($1,$2,$3,'upload','Fictional kickoff','review',$4,$4)`,[second,ws,other.user.id,quote]);
   vi.stubEnv('TA_AGENT_MEETINGS',JSON.stringify([permit(owner.user.id),permit(other.user.id,second,quote)]));
   const {p,step,state,session,pending,reply,fetcher}=await start();
   reply(session,pending,null,session,{deleted:true});await step();await step();
   await pool.query('UPDATE assistant_grants SET revoked_at=now() WHERE id=$1',[p.grantId]);
   await step();await step();
   expect((await state()).meetingEvidence).toBeUndefined();
   expect((await state()).status).toBe('failed');
   await connectNative(other,'other-session','read',false,{meetings:true});
   const secondJob=await start(other,'other-session',second);
   secondJob.reply(secondJob.session,secondJob.pending,null);
   await secondJob.step();await secondJob.step();
   secondJob.finish(quote);await secondJob.step();
   expect((await secondJob.state()).meetingEvidence?.quotes).toEqual([quote]);
   expect(JSON.stringify(secondJob.fetcher.mock.calls)).not.toContain(commitment);
   expect(JSON.stringify(fetcher.mock.calls)).not.toContain(quote);
  });
  it('keeps a managed correction bound to the latest employee question and actual tool output',async()=>{
   const p=await nativePrincipal(owner,'chat-session'),thread=randomUUID(),id=randomUUID();
   const send=(request:string,parent:string|null)=>beginChatTurn(p,thread,request,question,1,[],true,meeting,{parent});
   await expect(send(id,null)).rejects.toThrow('unavailable');
   vi.stubEnv('TA_AGENT_ANALYSIS_ENABLED','true');
   expect((await chatState(owner,'chat-session')).analysisContext).toEqual({parent:null,meetingId:meeting});
   await send(id,null);
   const session={id:'ses_multi',metadata:{ta_request:id},agent:{model:'gpt-6.2-sol',multi_agent:{enabled:false}},
    environment:{type:'none'},spend_control:{limit:50,consumed:0},usage:null,status:'idle',required_actions:[]};
   const calls=[{type:'function_call',name:'read_meeting',arguments:{id:meeting},call_id:'source',turn_id:'t'},
    {type:'function_call',name:'calculate',arguments:{expression:'1+1'},call_id:'math',turn_id:'t'}];
   const step=async()=>{
    await pool.query('UPDATE assistant_meeting_runs SET next_check=now() WHERE turn_id=$1',[id]);
    await runMeetingStep();
   };
   const fetcher=vi.fn().mockResolvedValueOnce(Response.json(session))
    .mockResolvedValueOnce(Response.json({...session,status:'requires_action',required_actions:calls}))
    .mockResolvedValueOnce(new Response(null,{status:204}))
    .mockResolvedValueOnce(Response.json(session))
    .mockResolvedValueOnce(Response.json({id:'t',status:'completed',usage:null}))
    .mockResolvedValueOnce(Response.json(session))
    .mockResolvedValueOnce(Response.json({id:'t',status:'completed',usage:{input_tokens:100,input_tokens_details:{cached_tokens:50},output_tokens:10,total_tokens:110}}))
    .mockResolvedValueOnce(Response.json({data:[{id:'t',status:'completed'}],has_more:false}))
    .mockResolvedValueOnce(Response.json({has_more:false,data:[
     ...calls.map(c=>({type:'function_call_output',turn_id:'t',call_id:c.call_id,status:'completed'})),
     {type:'message',role:'assistant',phase:'final_answer',turn_id:'t',status:'completed',content:[{type:'output_text',
      text:JSON.stringify({answer:'She agreed to send a quote.',citations:[{id:meeting,quote:commitment}]})}]}]}));
   vi.stubGlobal('fetch',fetcher);
   await step();await step();await step();
   expect((await chatState(owner,'chat-session',thread)).turns[0].used_micros).toBe('1000000');
   await step();
   const result=await chatState(owner,'chat-session',thread);
   expect(result.turns[0].citations).toEqual([{id:meeting,quote:commitment}]);
   expect(result.turns[0].used_micros).toBe('230');
   expect(result.analysisContext?.parent).toBe(id);
   await expect(send(randomUUID(),null)).rejects.toThrow('unavailable');
   const reply=randomUUID();
   await send(reply,id);
   expect((await chatState(owner,'chat-session',thread)).analysisContext).toMatchObject({redirect:true,parent:reply,meetingId:meeting});
   await expect(send(randomUUID(),reply)).rejects.toThrow('Wait for the current reply');
   expect((await pool.query('SELECT engine_state FROM assistant_chat_turns WHERE id=$1',[reply])).rows[0].engine_state.brief.prior).toEqual([question]);
   await pool.query('UPDATE meetings SET revision=revision+1 WHERE id=$1',[meeting]);
   const changed=await chatState(owner,'chat-session',thread);
   expect(changed.turns[0].citations).toBeUndefined();
   expect(changed.turns[0].assistant_message).not.toContain('agreed');
   vi.stubEnv('TA_AGENT_ANALYSIS_ENABLED','false');
  });
  it('hides intake and fails closed if the managed worker is offline',async()=>{
   await pool.query("UPDATE assistant_meeting_worker SET seen_at=now()-interval '2 minutes'");
   expect((await chatState(owner,'chat-session')).meetingPilot).toBeUndefined();
   await expect(start()).rejects.toThrow('offline');
   expect((await chatState(owner,'chat-session')).monthlyUsed).toBe(0);
  });
  it('holds the reservation when creation remains uncertain and never switches to Responses',async()=>{
   const {id,step,fetcher,run,reply,state}=await start();
   await step();
   await pool.query("UPDATE assistant_meeting_runs SET expires_at=now()-interval '16 minutes' WHERE turn_id=$1",[id]);
   reply({data:[],has_more:false});await step();
   expect((await run()).stage).toBe('review');
   expect((await state()).status).toBe('failed');
   expect((await state()).used_micros).toBe('1000000');
   expect((await runAssistantWorker(id,2)).checked).toBe(0);
   expect(fetcher.mock.calls.filter(([,init])=>init.method==='POST')).toHaveLength(1);
  });
  it('releases undispatched reservations on stop and rejects cross-runtime follow-ups',async()=>{
   const {id,p,thread,step,state,fetcher}=await start();
   await stopChatTurn(owner,thread,id);await step();
   expect((await state()).status).toBe('interrupted');
   expect((await state()).used_micros).toBe('0');
   await expect(beginChatTurn(p,thread,randomUUID(),'Again')).rejects.toThrow('new chat');
   expect(fetcher).not.toHaveBeenCalled();
  });
 });
});
