import {z} from 'zod';
import {headers} from 'next/headers';
import {after} from 'next/server';
import {getOptionalDashboardContext} from '@/lib/dashboard/data';
import {getDashboardAuth} from '@/lib/dashboard/auth';
import {AssistantError,json} from '@/lib/assistant/config';
import {body,checkOrigin,endpoint} from '@/lib/assistant/http';
import {reauthorizeResponsibility,stopResponsibility} from '@/lib/assistant/managed/responsibility';
import {chatRequestSchema} from '@/lib/assistant/chat-contract';
import {chatState,connectNative,nativePrincipal,saveChatBudget,stopChatTurn,beginChatTurn} from '@/lib/assistant/chat-store';
import {teammates} from '@/lib/assistant/team-handoffs';
import {prepareFromBrief} from '@/lib/assistant/team-proposals';
import {briefProgress,runBrief,submitBrief,stopBrief} from '@/lib/assistant/lead-brief';
import {chooseLead,findBriefLeads} from '@/lib/assistant/brief-evidence';
import {runAssistantWorker} from '@/lib/assistant/chat-worker';
import {cardRateLimit} from '@/lib/smart-cards/http';
import {forgetMemory} from '@/lib/assistant/memory';
import {setRoutineEnabled} from '@/lib/assistant/routines';
import {controlAssignment} from '@/lib/assistant/assignments';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=180;
async function identity(){
 const context=await getOptionalDashboardContext();
 const session=await getDashboardAuth()?.api.getSession({headers:await headers()});
 if(!context||!session||session.user.id!==context.user.id)throw new AssistantError('unauthorized','Sign in again to use your assistant.',401);
 return {context,sessionId:session.session.id};
}
export async function GET(request:Request){return endpoint(async()=>{
 const {context,sessionId}=await identity();
 const params=new URL(request.url).searchParams;
 if(params.has('teammates'))return json(await teammates(await nativePrincipal(context,sessionId)));
 if(params.has('lead')||params.has('leads')){
  const p=await nativePrincipal(context,sessionId);
  return json(params.has('lead')?await chooseLead(p,z.uuid().parse(params.get('lead'))):await findBriefLeads(p,z.string().max(100).parse(params.get('leads'))));
 }
 const raw=params.get('thread');const thread=raw?z.uuid().parse(raw):undefined;
 if(thread&&params.has('progress'))return briefProgress(await nativePrincipal(context,sessionId),thread,request.signal);
 return json(await chatState(context,sessionId,thread));
});}
export async function POST(request:Request){return endpoint(async()=>{
 checkOrigin(request,true);
 const {context,sessionId}=await identity();const v=chatRequestSchema.parse(await body(request,40000));
 if(v.operation==='connectIfMissing')await connectNative(context,sessionId,'read',false,{onlyIfMissing:true});
 if(v.operation==='connect')await connectNative(context,sessionId,v.mode,v.conversations,v);
 if(v.operation==='budget')await saveChatBudget(context,v.dollars,v.uncapped);
 if(v.operation==='responsibility'){
  if(v.action==='reauthorize')await reauthorizeResponsibility(await nativePrincipal(context,sessionId),v.threadId,v.revision);
  else await stopResponsibility(context,v.threadId,v.revision,v.action);
 }
 if(v.operation==='stop')await stopChatTurn(context,v.threadId,v.requestId);
 if(v.operation==='assignment'){await controlAssignment(context,v);if(v.action==='resume')after(()=>runAssistantWorker(v.id,30).then(()=>undefined));}
 if(v.operation==='forget')await forgetMemory(await nativePrincipal(context,sessionId),v.id,v.revision);
 if(v.operation==='routine')await setRoutineEnabled(await nativePrincipal(context,sessionId),v.id,v.revision,v.enabled);
 if(v.operation==='teamHandoff'){
  await cardRateLimit('assistant:handoffs',context.user.id,10,60);
  const {threadId,briefId,requestId,recipientUserId,nextAction,context:summary,dueAt}=v;
  await prepareFromBrief(await nativePrincipal(context,sessionId),threadId,briefId,{requestId,recipientUserId,nextAction,context:summary,dueAt});
 }
 if(v.operation==='stopBrief')await stopBrief(context,v.threadId,v.requestId);
 if(v.operation==='brief'){
  await cardRateLimit('assistant:chat',context.user.id,6,60);
  const {threadId,requestId,leadId,sources,message,replaces}=v;
  if(await submitBrief(await nativePrincipal(context,sessionId),{threadId,requestId,leadId,sources,message,replaces}))
   after(()=>runBrief(requestId));
 }
 if(v.operation==='voiceAgent'){
  await cardRateLimit('assistant:chat',context.user.id,6,60);
  const p=await nativePrincipal(context,sessionId);
  if(await beginChatTurn(p,v.threadId,v.requestId,v.message,undefined,[],true,undefined,undefined,'agent')){
   // Start before assembling the dashboard. Reuse the same promise after a bounded
   // wait so a slow turn continues without a second claim, action or provider call.
   const work=runAssistantWorker(v.requestId,30,true).then(()=>undefined);
   after(()=>work);
   let timer:ReturnType<typeof setTimeout>|undefined;
   try{await Promise.race([work,new Promise<void>(resolve=>{timer=setTimeout(resolve,8000);})]);}
   finally{clearTimeout(timer);}
  }
 }
 if(v.operation==='voice'){
  await cardRateLimit('assistant:chat',context.user.id,6,60);
  const p=await nativePrincipal(context,sessionId);
  if(await beginChatTurn(p,v.threadId,v.requestId,v.message,undefined,[],true,undefined,undefined,true))
   after(()=>runAssistantWorker(v.requestId,1).then(()=>undefined));
 }
 if(v.operation==='send'){
  await cardRateLimit('assistant:chat',context.user.id,6,60);
  const p=await nativePrincipal(context,sessionId);
  if(await beginChatTurn(p,v.threadId,v.requestId,v.message,v.maxCostDollars,v.fileIds,v.maxCostDollars===undefined,v.meetingId,v.analysisParent===undefined?undefined:{parent:v.analysisParent,redirect:v.redirect})&&!v.meetingId)after(()=>runAssistantWorker(v.requestId,30).then(()=>undefined));
 }
 return json(await chatState(context,sessionId,'threadId' in v?v.threadId:undefined));
});}
