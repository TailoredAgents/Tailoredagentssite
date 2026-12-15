import 'server-only';
import {getDatabasePool} from '@/lib/dashboard/db';
import {principal} from '../oauth';
import {assertTurnActive} from '../chat-store';
import {chatLease} from '../chat-lease';
import {DEFAULT_PROFILE} from '../model-policy';
import {runtimeName,limitCents,readMeeting,reserveMicros,verifyAnswer} from './meeting';
import {charge,InvalidSession,managedProvider,pendingRead} from './provider';
import {checkpoint,claim,release,type Job} from './queue';

const failure='I couldn’t verify this meeting answer. Check the recording or start a new question.';
const denied='The meeting or your access changed. No answer was saved.';
const stopped='The meeting question was stopped or timed out.';
const noCharge={micros:0,input_tokens:0,output_tokens:0,cents:0};

async function source(job:Job){
 if(process.env.TA_AGENT_MEETING_STOP==='true'||job.expires_at<=new Date())return null;
 const grant=(await getDatabasePool().query('SELECT * FROM assistant_grants WHERE id=$1',[job.grant_id])).rows[0];
 if(!grant)return null;
 const p=await principal(grant);
 await assertTurnActive(p,job.turn_id);
 return readMeeting(p,job.meeting_id,job);
}

async function advance(job:Job,provider:ReturnType<typeof managedProvider>){
 const expired=job.expires_at<=new Date();
 const abandoned=Date.now()-job.expires_at.getTime()>15*60_000;
 if(job.stage==='cleaning'){
  await provider.remove(job.session_id!);
  return checkpoint(job,{stage:'deleted',event:'session_deleted'});
 }
 if(job.stage==='queued'){
  if(!await source(job).catch(()=>null))
   return checkpoint(job,{stage:'deleted',event:'not_dispatched',failure:expired?stopped:denied,cost:noCharge});
  await checkpoint(job,{stage:'creating',event:'create_intent',active:true});
  // A crash after this checkpoint is ambiguous. Only look up the original request.
  const session=await provider.start(job.turn_id,job.user_message);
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
 const current=active?await source(job).catch(()=>null):null;
 const valid=session.agent.model===DEFAULT_PROFILE.model&&session.environment.type==='none'&&
  session.spend_control.limit===limitCents&&!session.agent.multi_agent.enabled;
 const running=session.status==='in_progress'||session.status==='requires_action';
 if(!current||!valid||session.status==='failed'||session.status==='budget_reached'){
  const reason=expired?stopped:current?failure:denied;
  if(running&&abandoned&&job.status==='failed')return checkpoint(job,{stage:'review',event:'cancellation_unknown',failure:reason});
  if(running){
   await checkpoint(job,{stage:job.stage,event:'cancel_requested',failure:reason});
   await provider.cancel(id);
   return;
  }
  return checkpoint(job,{stage:'cleaning',event:'closed',failure:reason,cost:charge(session)});
 }
 if(session.status==='in_progress')return;
 if(session.status==='requires_action'){
  const call=pendingRead(session);
  if(job.call_id&&(call.call_id!==job.call_id||call.turn_id!==job.provider_turn))throw new InvalidSession();
  // Acknowledged submissions may remain visible while the session catches up.
  if(job.call_id&&job.stage==='observing')return;
  if(job.call_id&&await provider.hasOutput(id,call.turn_id,call.call_id))return;
  if(!job.call_id){
   await checkpoint(job,{stage:'submitting',event:'read_intent',turn:call.turn_id,call:call.call_id,active:true});
  }
  // A lost acknowledgement is reconciled from required_actions on the next poll.
  const fresh=await source(job).catch(()=>null);
  if(!fresh)return;
  await provider.submit(id,call.turn_id,call.call_id,fresh.lines,fresh.partial);
  return checkpoint(job,{stage:'observing',event:'submitted'});
 }
 if(session.status!=='idle')throw new InvalidSession();
 const cost=charge(session);
 if(!job.call_id||!job.provider_turn||!cost||cost.micros>reserveMicros)
  return checkpoint(job,{stage:'cleaning',event:'incomplete',failure,cost});
 const output=await provider.result(id,job.provider_turn,job.call_id);
 const fresh=await source(job).catch(()=>null);
 if(!fresh)return checkpoint(job,{stage:'cleaning',event:'source_changed',failure:denied,cost});
 let evidence;
 try{evidence=verifyAnswer(output,fresh.lines);}
 catch{return checkpoint(job,{stage:'cleaning',event:'invalid_quotes',failure,cost});}
 await checkpoint(job,{stage:'cleaning',event:'verified',active:true,evidence,cost});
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
 if(!job)return false;
 let delay=2;
 try{
  await chatLease.run({turnId:job.turn_id,token:job.token},()=>advance(job,managedProvider(key)));
 }catch(e){
  delay=15;
  const abandoned=Date.now()-job.expires_at.getTime()>15*60_000;
  if(abandoned||e instanceof InvalidSession){
   const review=abandoned||!job.session_id||job.status==='failed';
   await checkpoint(job,{stage:review?'review':job.stage,event:'reconcile',failure});
  }else if(job.expires_at<=new Date()&&job.status==='running'){
   await checkpoint(job,{stage:job.stage,event:'timeout',failure:stopped});
  }
 }finally{await release(job,delay);}
 return true;
}
