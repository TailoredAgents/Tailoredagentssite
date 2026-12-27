import 'server-only';
import {createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {getDatabasePool} from '@/lib/dashboard/db';
import {prospectPilot,prospectScope,prospectRecords,stepStatus} from './prospects';
import {companyScope,companyRecords} from './company';
import {calendarScope,readCalendar} from './calendar';
import {styleVersion,styleRecord,enrolled} from './style';
import {enrollment,prepareFollowUp,readFollowUp,type Wake} from './responsibility';
import {originVisible} from './origin';
import {businessRecords,workScope,displayWork,bindingFor} from './private-work';
import {getMeeting} from '@/lib/meetings/access';
import {UNRECOGNIZED_AUDIO_SECTION} from '@/lib/meetings/grouping';
import {asAssistant} from '../access';
import {AssistantError} from '../config';
import type {Principal} from '../oauth';
import type {ChatTurn} from '../chat-contract';
import {analyst,type Brief,type Analysis,type RecordView} from './analysis';
import {DEFAULT_PROFILE} from '../model-policy';

export const runtimeName='managed-meeting-v1';
export const limitCents=50;
export const reserveMicros=1_000_000;
const config=z.array(z.object({
 workspace:z.uuid(),employee:z.string().min(1),meeting:z.uuid(),sha256:z.string().regex(/^[a-f0-9]{64}$/),
}).strict()).max(20);
function allowed(p:Principal){
 try{
  return config.parse(JSON.parse(process.env.TA_AGENT_MEETINGS??'[]')).filter(
   row=>row.workspace===p.context.workspace.id&&row.employee===p.context.user.id);
 }catch{return [];}
}
const unavailable=()=>new AssistantError('meeting_unavailable','This test meeting is unavailable or has changed.',403);
export type Source={meeting_id:string;revision:number;transcript_hash:string};

export async function readMeeting(p:Principal,id:string,previous?:Source){
 return asAssistant(p,['meetings:read'],false,async fresh=>{
  const entry=allowed(fresh).find(row=>row.meeting===id);
  if(!entry)throw unavailable();
  const m=await getMeeting(fresh.context,id);
  const text=m.transcript??'';
  const hash=createHash('sha256').update(text).digest('hex');
  if(m.status!=='review'||!text.trim()||text.length>12000||entry.sha256!==hash||
     (previous&&(previous.meeting_id!==id||previous.revision!==m.revision||previous.transcript_hash!==hash)))throw unavailable();
  const lines=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const partial=m.receiving||m.parts.some(part=>part.partial_transcript||part.no_speech||part.gap_before_seconds>0||!part.transcribed)
   ||text.includes(UNRECOGNIZED_AUDIO_SECTION);
  return {id,title:m.title,hash,revision:m.revision,lines,partial};
 });
}
async function workerReady(db:PoolClient|ReturnType<typeof getDatabasePool>){
 return !!(await db.query("SELECT 1 FROM assistant_meeting_worker WHERE runtime=$1 AND seen_at>now()-interval '90 seconds'",[runtimeName])).rowCount;
}
export async function pilotOption(p:Principal|null){
 if(!p?.scopes.includes('meetings:read')||process.env.TA_AGENT_MEETING_STOP==='true'||process.env.TA_AGENT_MEETING_ENABLED!=='true')return;
 const entry=allowed(p)[0];
 if(!entry||!await workerReady(getDatabasePool()))return;
 const source=await readMeeting(p,entry.meeting).catch(()=>null);
 if(source)return {id:source.id,title:source.title,prospects:prospectPilot(p)||undefined,style:enrolled(p)?true:undefined,followUp:enrollment(p)?true:undefined,reviewReplies:bindingFor(p)?.reviewRef?true:undefined,privateWork:bindingFor(p)?true:undefined};
}

// Internal evaluation only. An API client cannot supply a collection or historical messages.
export async function buildBrief(db:PoolClient,p:Principal,thread:string,parent:string|null,wake?:Wake):Promise<Brief>{
 if(process.env.TA_AGENT_ANALYSIS_ENABLED!=='true')throw unavailable();
 const history=(await db.query(`SELECT t.id,t.grant_id,t.user_message,t.status,t.engine_state FROM assistant_managed_turns t
  JOIN assistant_chat_threads c ON c.id=t.thread_id WHERE c.id=$1 AND c.workspace_id=$2 AND c.user_id=$3
  ORDER BY t.created_at DESC,t.id DESC LIMIT 21`,[thread,p.context.workspace.id,p.context.user.id])).rows;
 const prior=history[0]?.engine_state?.brief?.followUp;
 if((history[0]?.id??null)!==parent||history.length>20||history.some(t=>!t.engine_state?.brief||!prior&&t.status!=='completed'&&!t.engine_state.redirected))throw unavailable();
 const sources:Source[]=[];
 for(const entry of allowed(p)){
  const record=await readMeeting(p,entry.meeting);
  sources.push({meeting_id:entry.meeting,revision:record.revision,transcript_hash:record.hash});
 }
 if(!sources.length||sources.length>10)throw unavailable();
 if(history.some(t=>t.engine_state.brief.sources.some((s:Source)=>!sources.some(n=>n.meeting_id===s.meeting_id))))throw unavailable();
 if(prior&&JSON.stringify(history[0].engine_state.brief.sources.map((s:Source)=>[s.meeting_id,s.revision,s.transcript_hash]))!==
    JSON.stringify(sources.map(s=>[s.meeting_id,s.revision,s.transcript_hash])))throw unavailable();
 const work=await workScope(db,p,thread,history);
 const followUp=await prepareFollowUp(db,p,thread,prior,wake,!!history[0]?.engine_state?.redirected&&!!prior);
 if(followUp&&(work||history.some(t=>!t.engine_state.brief.followUp)))throw unavailable();
 const style=await styleVersion(p,db);
 const prospects=await prospectScope(p,thread,db);
 if(history.some(t=>!!t.engine_state.brief.prospects!==!!prospects)||prospects&&(style||work||followUp))throw unavailable();
 if(prospects){
  if(history.some(t=>t.grant_id!==p.grantId||t.engine_state.brief.prospects.direct!==prospects.direct))throw unavailable();
  // Intake already holds the thread lock. A new request retires an outstanding
  // proposal atomically with its replacement, including when intake rolls back.
  if(parent)await db.query(`UPDATE assistant_actions SET status='cancelled',error_code='superseded',updated_at=now()
   WHERE grant_id=$1 AND idempotency_key=$2 AND tool IN ('set_prospect_next_step','share_prospect_handoff','schedule_prospect_consultation') AND status='awaiting_approval'`,
   [p.grantId,'prospect-'+parent]);
 }
 const calendar=calendarScope(p);
 const company=await companyScope(p,db);
 if(history.some(t=>!!t.engine_state.brief.company!==!!company)||company&&(work||followUp||style||prospects||calendar||
   history.some(t=>t.grant_id!==p.grantId||t.engine_state.brief.company.some((s:import('./company').CompanySource)=>
    !company.some(n=>n.id===s.id&&n.kind===s.kind&&n.sha256===s.sha256)))))throw unavailable();
 if(company&&parent)await db.query(`UPDATE assistant_actions SET status='cancelled',error_code='superseded',updated_at=now()
   WHERE grant_id=$1 AND idempotency_key=$2 AND tool='rename_managed_opportunity' AND status='awaiting_approval'`,[p.grantId,'rename-'+parent]);
 if(calendar&&(work||followUp||style||prospects))throw unavailable();
 if(calendar)await readCalendar(p,calendar);
 if(style&&(work||followUp)||history.some(t=>!!t.engine_state.brief.style!==!!style))throw unavailable();
 // The preference cohort uses fresh requests. Do not replay forgotten preferences from old instructions.
 return {sources,company,calendar,work,followUp,style,prospects,prior:style?[]:history.reverse().filter(t=>!followUp||t.engine_state.brief.followUp.trigger==='employee'&&(t.status==='completed'||t.engine_state.redirected)).map(t=>t.user_message)};
}
export async function readCollection(p:Principal,brief:Brief,display=false){
 const records:RecordView[]=[];
 for(const ref of brief.sources)records.push(await readMeeting(p,ref.meeting_id,ref));
 if(brief.prospects)records.push(...await prospectRecords(p,brief.prospects,display));
 if(brief.company)records.push(...await companyRecords(p,brief.company,display));
 if(brief.calendar)records.push(...await readCalendar(p,brief.calendar));
 if(brief.style&&!display)records.push(await styleRecord(p,brief.style));
 if(brief.followUp)records.push(await readFollowUp(p,brief.followUp,display));
 if(brief.work)records.push(...await businessRecords(p,brief.work,display));
 if(new Set(records.map(r=>r.id)).size!==records.length)throw unavailable();
 return records;
}

// Called inside the existing intake transaction. Both runtimes debit the same monthly allowance.
export async function enqueueMeeting(db:PoolClient,p:Principal,turn:string,id:string,brief?:Brief){
 if(process.env.TA_AGENT_MEETING_STOP==='true'||process.env.TA_AGENT_MEETING_ENABLED!=='true'||process.env.ASSISTANT_CHAT_ENABLED==='false')throw unavailable();
 if(!await workerReady(db))throw new AssistantError('worker_offline','The meeting pilot is offline. Please try again later.',503);
 const source=await readMeeting(p,id,brief?.sources[0]);
 const profile=brief?analyst:DEFAULT_PROFILE;
 const workspace=p.context.workspace.id;
 const settings=(await db.query("SELECT monthly_limit_micros,uncapped FROM assistant_chat_settings WHERE workspace_id=$1 FOR UPDATE",[workspace])).rows[0];
 const month=(await db.query("SELECT to_char(now() AT TIME ZONE 'America/New_York','YYYY-MM-01') AS month")).rows[0].month;
 await db.query("INSERT INTO assistant_chat_usage(workspace_id,month) VALUES($1,$2) ON CONFLICT DO NOTHING",[workspace,month]);
 if(!settings||!(await db.query(`UPDATE assistant_chat_usage SET amount_micros=amount_micros+$3
  WHERE workspace_id=$1 AND month=$2 AND ($4 OR amount_micros+$3<=$5)`,
  [workspace,month,reserveMicros,settings.uncapped,settings.monthly_limit_micros])).rowCount)
  throw new AssistantError('budget_exhausted','The meeting pilot needs $1 available in the company allowance.',429);
 await db.query(`INSERT INTO assistant_chat_requests(id,turn_id,workspace_id,month,step,amount_micros,model,effort)
  VALUES($1,$1,$2,$3,1,$4,$5,$6)`,[turn,workspace,month,reserveMicros,profile.model,profile.effort]);
 await db.query(`INSERT INTO assistant_meeting_runs(turn_id,meeting_id,revision,transcript_hash) VALUES($1,$2,$3,$4)`,
  [turn,id,source.revision,source.hash]);
}

const labels={
 commitment:'Possible commitment',suggestion:'Suggestion',passage:'Relevant passage',
 ambiguous:'Which person did you mean?',missing:'I couldn’t find a clear answer in the available transcript.',
};
export const answerSchema={
 type:'object',additionalProperties:false,required:['finding','quotes'],
 properties:{finding:{type:'string',enum:Object.keys(labels)},quotes:{type:'array',items:{type:'string'}}},
};
const finding=z.enum(['commitment','suggestion','passage','ambiguous','missing']);
const answer=z.object({finding,quotes:z.array(z.string().min(1).max(2000)).max(3)}).strict();
const evidence=z.object({finding,indices:z.array(z.number().int().nonnegative()).max(3)}).strict();

export function verifyAnswer(text:string,lines:string[]){
 const parsed=answer.parse(JSON.parse(text));
 const indices=parsed.quotes.map(q=>lines.indexOf(q));
 if(indices.some(i=>i<0)||new Set(indices).size!==indices.length||
    (parsed.finding==='missing'?indices.length!==0:indices.length<(parsed.finding==='ambiguous'?2:1)))
  throw new Error('Unsupported evidence');
 return {finding:parsed.finding,indices};
}

// Store citation positions. Resolve text and links again under the viewing employee's current access.
export async function showMeetingAnswer(p:Principal|null,turn:ChatTurn){
 if(!p||turn.status!=='completed')return;
 const run=(await getDatabasePool().query('SELECT * FROM assistant_meeting_runs WHERE turn_id=$1',[turn.id])).rows[0];
 if(!run?.evidence)return;
 if(run.evidence.references){
  const entry=(await getDatabasePool().query(`SELECT t.engine_state FROM assistant_managed_turns t JOIN assistant_chat_threads c ON t.thread_id=c.id
   WHERE t.id=$1 AND c.workspace_id=$2 AND c.user_id=$3`,[turn.id,p.context.workspace.id,p.context.user.id])).rows[0];
  if((entry?.engine_state?.brief?.work?.target?.reviewRef||entry?.engine_state?.brief?.prospects||entry?.engine_state?.brief?.company||entry?.engine_state?.brief?.calendar||entry?.engine_state?.brief?.followUp||entry?.engine_state?.brief?.style)&&!(await getDatabasePool().query('SELECT 1 FROM assistant_chat_turns WHERE id=$1 AND grant_id=$2',[turn.id,p.grantId])).rowCount)return;
  const records=await readCollection(p,entry?.engine_state?.brief,true).catch(()=>null);
  if(!records)return;
  const check=entry.engine_state.brief.followUp;
  if(check?.trigger==='deadline'&&check.deadline)turn.checkTime={asOf:check.asOf,deadline:check.deadline,timezone:check.timezone};
  const saved=run.evidence as Analysis;
  if(saved.companyReview){
   const {readAction}=await import('../actions');
   const action=await readAction(p,saved.companyReview).catch(()=>null);
   if(!action)return;
   turn.waiting_action_id=action.id;
   turn.prospectStatus=action.status==='succeeded'?'Saved and verified':action.status==='awaiting_approval'?
    (action.expiresAt<=new Date()?'Expired':'Needs your review'):['cancelled','failed'].includes(action.status)?'Not applied':'Check the outcome';
  }
  if(saved.prospect){
   const status=await stepStatus(p,saved.prospect).catch(()=>null);
   if(!status)return;
   const applying=saved.prospect.direct&&run.stage==='cleaning'&&run.expires_at>new Date()&&
    (status==='Needs your review'||status==='Check the outcome');
   turn.prospectStatus=applying?'Applying change':status;
   if(!applying)turn.waiting_action_id=saved.prospect.id;
  }
  if(saved.commitments?.length)turn.commitments=saved.commitments;
  if(saved.work){
   if(!await originVisible(p.context,turn.id))return;
   const work=await displayWork(p,entry.engine_state.brief.work,saved.work).catch(()=>null);
   if(!work)return;
   if(saved.work.reviewId){
    const {readAction}=await import('../actions');
    const {emailOutcome}=await import('../email-contract');
    const action=await readAction(p,saved.work.reviewId).catch(()=>null);
    if(!action)return;
    turn.waiting_action_id=saved.work.reviewId;
    turn.prospectStatus=emailOutcome(action.status,action.result);
   }
   if(work.file||work.reply)turn.privateWork=work;
  }
  turn.assistant_message=saved.answer;
  turn.citations=saved.references.flatMap(({id,line})=>{
   const record=records.find(r=>r.id===id);
   return record&&record.kind!=='style'?[{id,kind:record.kind,quote:record.lines[line]}]:[];
  });
  return;
 }
 const source=await readMeeting(p,run.meeting_id,run).catch(()=>null);
 if(!source)return;
 const result=evidence.parse(run.evidence);
 turn.assistant_message=labels[result.finding];
 turn.meetingEvidence={id:source.id,partial:source.partial,quotes:result.indices.map(i=>source.lines[i])};
}
