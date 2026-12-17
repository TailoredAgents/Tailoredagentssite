import 'server-only';
import {getDatabasePool} from '@/lib/dashboard/db';
import {proposedStep} from './prospects';
import {verifyCommitments} from './commitments';
import {styleChange} from './style';
import {MailUnavailable,checkActive,verifyDecision,wakeResponsibility} from './responsibility';
import {prepareWork} from './private-work';
import {principal} from '../oauth';
import {assertTurnActive} from '../chat-store';
import {chatLease} from '../chat-lease';
import {DEFAULT_PROFILE} from '../model-policy';
import {proposedRevision} from './company';
import {analyst,executeRead,verifyAnalysis,type RecordView} from './analysis';
import type {AgentSession} from 'openai/resources/beta/agents/agents';
import {readCollection,runtimeName,limitCents,readMeeting,reserveMicros,verifyAnswer} from './meeting';
import {charge,InvalidSession,managedProvider,pendingRead} from './provider';
import {checkpoint,claim,release,type Job} from './queue';

const failure='I couldn’t verify this meeting answer. Check the recording or start a new question.';
const denied='The meeting or your access changed. No answer was saved.';
const stopped='The meeting question was stopped or timed out.';
const noCharge={micros:0,input_tokens:0,output_tokens:0,cents:0};

async function source(job:Job):Promise<RecordView[]|null>{
 if(process.env.TA_AGENT_MEETING_STOP==='true'||job.expires_at<=new Date())return null;
 const grant=(await getDatabasePool().query('SELECT * FROM assistant_grants WHERE id=$1',[job.grant_id])).rows[0];
 if(!grant)return null;
 const p=await principal(grant);
 await assertTurnActive(p,job.turn_id);
 if(job.brief?.followUp)await checkActive(job.turn_id,job.brief.followUp);
 if(job.brief)return readCollection(p,job.brief);
 return [await readMeeting(p,job.meeting_id,job)];
}

function guardedSource(job:Job){
 return source(job).catch(error=>{
  if(error instanceof MailUnavailable)throw error;
  return null;
 });
}

function priorReads(job:Job){
 return job.events.flatMap(e=>e.event==='read_intent'?e.calls??[]:[]);
}

async function supplyReads(job:Job,session:AgentSession,provider:ReturnType<typeof managedProvider>,records:RecordView[]){
 const existing=priorReads(job);
 const actions=session.required_actions;
 if(actions[0]?.type!=='function_call')throw new InvalidSession();
 const turn=job.provider_turn??actions[0].turn_id;
 if(!turn||!actions.length)throw new InvalidSession();
 const accepted=new Set(job.events.flatMap(e=>e.event==='submitted'?e.calls?.map(c=>c.id)??[]:[]));
 const pending=[];
 const intents=[];
 for(const action of actions){
  if(action.type!=='function_call'||action.turn_id!==turn||!action.call_id)throw new InvalidSession();
  let read;
  try{read=executeRead(action,records);}catch{throw new InvalidSession();}
  const earlier=existing.find(r=>r.id===action.call_id);
  if(earlier){
   if(earlier.digest!==read.receipt.digest)throw new InvalidSession();
   if(accepted.has(earlier.id)||await provider.hasOutput(session.id,turn,earlier.id))continue;
  }else intents.push(read.receipt);
  pending.push(read);
 }
 if(!pending.length)return;
 if(new Set(pending.map(r=>r.receipt.id)).size!==pending.length)throw new InvalidSession();
 if(intents.length)await checkpoint(job,{stage:'submitting',event:'read_intent',active:true,
  turn,call:job.call_id??intents[0].id,calls:intents});
 // Recheck authority after journaling and immediately before releasing evidence.
 const fresh=await guardedSource(job);
 if(!fresh||JSON.stringify(fresh)!==JSON.stringify(records))return;
 await provider.submitReads(session.id,turn,pending.map(r=>({call_id:r.receipt.id,output:r.output})));
 await checkpoint(job,{stage:'observing',event:'submitted',calls:pending.map(r=>r.receipt)});
}

async function advance(job:Job,provider:ReturnType<typeof managedProvider>){
 const expired=job.expires_at<=new Date();
 const abandoned=Date.now()-job.expires_at.getTime()>15*60_000;
 if(job.stage==='cleaning'){
  if(job.brief?.prospects&&job.status==='completed'&&!expired){
   const {dispatchProspectStep}=await import('../actions');
   // A refused dispatch leaves the exact proposal for review. Always delete
   // the provider session, even when the connection has been revoked.
   await dispatchProspectStep(job.turn_id).catch(()=>undefined);
  }
  await provider.remove(job.session_id!);
  return checkpoint(job,{stage:'deleted',event:'session_deleted'});
 }
 if(job.stage==='queued'){
  if(!await guardedSource(job))
   return checkpoint(job,{stage:'deleted',event:'not_dispatched',failure:expired?stopped:denied,cost:noCharge});
  await checkpoint(job,{stage:'creating',event:'create_intent',active:true});
  // A redirect or revocation may have landed while the intent was being persisted.
  if(!await guardedSource(job))
   return checkpoint(job,{stage:'deleted',event:'dispatch_withdrawn',failure:denied,cost:noCharge});
  // A crash after this checkpoint is ambiguous. Only look up the original request.
  const session=await provider.start(job.turn_id,job.user_message,job.brief);
  if(session.metadata?.ta_request!==job.turn_id||!session.id)throw new InvalidSession();
  return checkpoint(job,{stage:'observing',event:'created',session:session.id});
 }
 if(job.stage==='creating'){
  const recovered=await provider.recover(job.turn_id);
  if(!recovered){
   if(abandoned||expired&&job.status==='running')await checkpoint(job,{stage:abandoned?'review':'creating',event:'creation_unknown',failure});
   return;
  }
  if(!recovered.id||recovered.metadata?.ta_request!==job.turn_id)throw new InvalidSession();
  return checkpoint(job,{stage:'observing',event:'recovered',session:recovered.id});
 }

 const id=job.session_id!;
 const session=await provider.observe(id);
 if(session.id!==id||session.metadata?.ta_request!==job.turn_id)throw new InvalidSession();
 const active=job.status==='running'&&!expired;
 const current=active?await guardedSource(job):null;
 const valid=session.agent.model===(job.brief?analyst:DEFAULT_PROFILE).model&&session.environment.type==='none'&&
  session.spend_control.limit===limitCents&&!session.agent.multi_agent.enabled;
 const running=session.status==='in_progress'||session.status==='requires_action';
 const reason=expired?stopped:current?failure:denied;
 if(running&&(!current||!valid)){
  if(abandoned&&job.status==='failed')return checkpoint(job,{stage:'review',event:'cancellation_unknown',failure:reason});
  const first=session.required_actions[0];
  const turn=first?.type==='function_call'?first.turn_id:undefined;
  await checkpoint(job,{stage:job.stage,event:'cancel_requested',failure:reason,turn:job.provider_turn??turn});
  await provider.cancel(id);
  return;
 }
 if(session.status==='in_progress')return;
 if(session.status==='requires_action'){
  if(!current)return;
  if(job.brief)return supplyReads(job,session,provider,current);
  const call=pendingRead(session);
  if(job.call_id&&(call.call_id!==job.call_id||call.turn_id!==job.provider_turn))throw new InvalidSession();
  // Acknowledged submissions may remain visible while the session catches up.
  if(job.call_id&&job.stage==='observing')return;
  if(job.call_id&&await provider.hasOutput(id,call.turn_id,call.call_id))return;
  if(!job.call_id){
   await checkpoint(job,{stage:'submitting',event:'read_intent',turn:call.turn_id,call:call.call_id,active:true});
  }
  // A lost acknowledgement is reconciled from required_actions on the next poll.
  const fresh=await guardedSource(job);
  if(!fresh)return;
  await provider.submit(id,call.turn_id,call.call_id,fresh[0].lines,fresh[0].partial);
  return checkpoint(job,{stage:'observing',event:'submitted'});
 }
 const interrupted=!current||!valid||session.status!=='idle';
 let cost=valid?charge(session):null;
 if(!cost&&valid){
  // Usage is best effort. A lookup failure must never prevent cancellation or deletion.
  const usage=await provider.terminalUsage(id,job.provider_turn,interrupted).catch(()=>null);
  if(usage)cost=charge({...session,usage});
 }
 if(!cost&&valid&&!abandoned&&job.events.filter(e=>e.event==='awaiting_usage').length<6)
  return checkpoint(job,{stage:job.stage,event:'awaiting_usage',failure:interrupted?reason:undefined});
 if(interrupted)return checkpoint(job,{stage:'cleaning',event:'closed',failure:reason,cost});
 if(!job.call_id||!job.provider_turn||!cost||cost.micros>reserveMicros)
  return checkpoint(job,{stage:'cleaning',event:'incomplete',failure,cost});
 const reads=priorReads(job);
 const output=await provider.result(id,job.provider_turn,job.call_id,job.brief?reads.map(r=>r.id):undefined);
 const fresh=await guardedSource(job);
 if(!fresh)return checkpoint(job,{stage:'cleaning',event:'source_changed',failure:denied,cost});
 if(job.brief?.style){
  try{
   const data=JSON.parse(output);
   const style=styleChange(data.preference,job.user_message,job.brief.style);
   if(!reads.some(read=>read.name==='read_style'))throw new InvalidSession();
   // A memory edit must be grounded only in the employee request. Never write after reading third-party data.
   if(style.action!=='none'&&reads.some(read=>read.name!=='read_style'))throw new InvalidSession();
   const evidence=style.action==='none'?verifyAnalysis(output,fresh,reads):{
    answer:style.action==='save'?'Saved your private writing preference.':'I removed the saved writing preference. The original chat remains in your history.',
    references:[],
   };
   return await checkpoint(job,{stage:'cleaning',event:'verified',active:true,evidence,cost,style});
  }catch{
   return checkpoint(job,{stage:'cleaning',event:'preference_rejected',cost,
    failure:'I could not verify this result. Check your private memory and ask for any preference change separately.'});
  }
 }
 let evidence;
 try{evidence=job.brief?verifyAnalysis(output,fresh,reads):verifyAnswer(output,fresh[0].lines);}
 catch{return checkpoint(job,{stage:'cleaning',event:'invalid_quotes',failure,cost});}
 if(job.brief?.company){
  try{
   if(!('references' in evidence))throw new InvalidSession();
   const revision=proposedRevision(output,evidence,job.brief.company);
   return await checkpoint(job,{stage:'cleaning',event:'verified',active:true,evidence,cost,revision});
  }catch{
   return checkpoint(job,{stage:'cleaning',event:'company_rejected',cost,failure:'Check the source records and current permissions. No change was prepared.'});
  }
 }
 if(job.brief?.prospects){
  try{
   if(!('references' in evidence))throw new InvalidSession();
   const step=proposedStep(output,evidence,job.brief.prospects);
   return await checkpoint(job,{stage:'cleaning',event:'verified',active:true,evidence,cost,step});
  }catch{
   return checkpoint(job,{stage:'cleaning',event:'prospect_rejected',cost,
    failure:'I could not verify this prospect change. Check the source and current permissions.'});
  }
 }
 if(job.brief?.followUp){
  try{
   const data=JSON.parse(output);
   const follow=job.brief.followUp;
   const decision=verifyDecision(data.responsibility,follow);
   if(!('references' in evidence)||!evidence.references.some(ref=>fresh.some(r=>r.id===ref.id&&r.kind==='email')))throw new InvalidSession();
   const quotes=evidence.references.map(ref=>fresh.find(r=>r.id===ref.id)!.lines[ref.line]);
   evidence.commitments=verifyCommitments(data.commitments,follow.commitments??[],
    follow.trigger==='employee'?job.user_message:null,quotes,decision.state,follow.trigger==='deadline');
   return await checkpoint(job,{stage:'cleaning',event:'verified',active:true,evidence,cost,decision});
  }catch{
   return checkpoint(job,{stage:'cleaning',event:'follow_up_rejected',cost,
    failure:'I could not verify this follow-up. Check the deadline, current instructions and background access.'});
  }
 }
 if(job.brief?.work){
  try{
   const publish=await prepareWork(job,output,reads);
   const latest=await source(job);
   if(!latest||JSON.stringify(latest)!==JSON.stringify(fresh))throw Error('Changed evidence');
   return await checkpoint(job,{stage:'cleaning',event:'verified',active:true,evidence,cost,publish});
  }catch{
   return checkpoint(job,{stage:'cleaning',event:'work_rejected',cost,
    failure:job.brief.work.target.reviewRef?'No new proposal or file was saved. Check the sources, existing review and send status before continuing.':'Could not verify the private work. Check the sources and current draft before trying again.'});
  }
 }
 try{
  await checkpoint(job,{stage:'cleaning',event:'verified',active:true,evidence,cost});
 }catch{
  await checkpoint(job,{stage:'cleaning',event:'publication_rejected',failure:denied,cost});
 }
}

export async function announceMeetingWorker(){
 if(!process.env.TA_AGENT_OPENAI_KEY?.trim()||process.env.TA_AGENT_MEETING_STOP==='true')return;
 await getDatabasePool().query(`INSERT INTO assistant_meeting_worker(runtime) VALUES($1)
  ON CONFLICT(runtime) DO UPDATE SET seen_at=now()`,[runtimeName]);
}

export async function runMeetingStep(){
 const key=process.env.TA_AGENT_OPENAI_KEY?.trim();
 if(!key)throw Error('Dedicated meeting project key required');
 const job=await claim();
 if(!job)return wakeResponsibility();
 let delay=2;
 try{
  await chatLease.run({turnId:job.turn_id,token:job.token},()=>advance(job,managedProvider(key)));
 }catch(e){
  delay=15;
  const abandoned=Date.now()-job.expires_at.getTime()>15*60_000;
  if(e instanceof MailUnavailable&&job.brief?.followUp&&job.expires_at>new Date()){
   // The only mailbox check in creating happens before provider.start.
   // Once a session exists, retry the same read with the original call receipts.
   if(job.events.at(-1)?.event!=='mail_unavailable')
    await checkpoint(job,{stage:job.stage==='creating'?'queued':job.stage,event:'mail_unavailable',active:true});
  }else if(abandoned||e instanceof InvalidSession){
   const review=abandoned||!job.session_id||job.status==='failed';
   await checkpoint(job,{stage:review?'review':job.stage,event:'reconcile',failure});
  }else if(job.expires_at<=new Date()&&job.status==='running'){
   await checkpoint(job,{stage:job.stage,event:'timeout',failure:stopped});
  }
 }finally{await release(job,delay);}
 return true;
}
