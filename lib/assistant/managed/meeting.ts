import 'server-only';
import {createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {getDatabasePool} from '@/lib/dashboard/db';
import {getMeeting} from '@/lib/meetings/access';
import {UNRECOGNIZED_AUDIO_SECTION} from '@/lib/meetings/grouping';
import {asAssistant} from '../access';
import {AssistantError} from '../config';
import type {Principal} from '../oauth';
import type {ChatTurn} from '../chat-contract';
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
 if(source)return {id:source.id,title:source.title};
}

// Called inside the existing intake transaction. Both runtimes debit the same monthly allowance.
export async function enqueueMeeting(db:PoolClient,p:Principal,turn:string,id:string){
 if(process.env.TA_AGENT_MEETING_STOP==='true'||process.env.TA_AGENT_MEETING_ENABLED!=='true'||process.env.ASSISTANT_CHAT_ENABLED==='false')throw unavailable();
 if(!await workerReady(db))throw new AssistantError('worker_offline','The meeting pilot is offline. Please try again later.',503);
 const source=await readMeeting(p,id);
 const workspace=p.context.workspace.id;
 const settings=(await db.query("SELECT monthly_limit_micros,uncapped FROM assistant_chat_settings WHERE workspace_id=$1 FOR UPDATE",[workspace])).rows[0];
 const month=(await db.query("SELECT to_char(now() AT TIME ZONE 'America/New_York','YYYY-MM-01') AS month")).rows[0].month;
 await db.query("INSERT INTO assistant_chat_usage(workspace_id,month) VALUES($1,$2) ON CONFLICT DO NOTHING",[workspace,month]);
 if(!settings||!(await db.query(`UPDATE assistant_chat_usage SET amount_micros=amount_micros+$3
  WHERE workspace_id=$1 AND month=$2 AND ($4 OR amount_micros+$3<=$5)`,
  [workspace,month,reserveMicros,settings.uncapped,settings.monthly_limit_micros])).rowCount)
  throw new AssistantError('budget_exhausted','The meeting pilot needs $1 available in the company allowance.',429);
 await db.query(`INSERT INTO assistant_chat_requests(id,turn_id,workspace_id,month,step,amount_micros,model,effort)
  VALUES($1,$1,$2,$3,1,$4,$5,$6)`,[turn,workspace,month,reserveMicros,DEFAULT_PROFILE.model,DEFAULT_PROFILE.effort]);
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

// Only store line numbers. Resolve text and links again under the viewing employee's current access.
export async function showMeetingAnswer(p:Principal|null,turn:ChatTurn){
 if(!p||turn.status!=='completed')return;
 const run=(await getDatabasePool().query('SELECT * FROM assistant_meeting_runs WHERE turn_id=$1',[turn.id])).rows[0];
 if(!run?.evidence)return;
 const source=await readMeeting(p,run.meeting_id,run).catch(()=>null);
 if(!source)return;
 const result=evidence.parse(run.evidence);
 turn.assistant_message=labels[result.finding];
 turn.meetingEvidence={id:source.id,partial:source.partial,quotes:result.indices.map(i=>source.lines[i])};
}
