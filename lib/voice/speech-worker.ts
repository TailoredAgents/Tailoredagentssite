import "server-only";
import {createHash,randomUUID} from "node:crypto";
import {z} from "zod";
import {getDatabasePool} from "@/lib/dashboard/db";
import {getVoiceConfiguration} from "@/lib/voice-provider/config";
import {fetchStereoMedia} from "@/lib/voice-provider/provider";
import {analysisConfigured,transcribeCallAudio} from "./analysis-provider";
import {splitSpeech,UnusableAudio,type SpeechSegment} from "./speech-audio";

// Pilot IDs permit individual consented tests. Automatic intake additionally
// requires an activation instant and explicit approval of each routing method.
function policy(){
  const env=process.env;
  const config=getVoiceConfiguration();
  const workspace=z.uuid().safeParse(env.OUTREACH_SPEECH_WORKSPACE);
  const cap=Number(env.OUTREACH_SPEECH_SECONDS);
  if(!config.restReady||!analysisConfigured()||!workspace.success||!Number.isSafeInteger(cap)||cap<=0)return;
  const ids=(env.OUTREACH_SPEECH_PILOT_IDS||"").split(",").map(s=>s.trim()).filter(s=>z.uuid().safeParse(s).success);
  const since=z.iso.datetime().safeParse(env.OUTREACH_SPEECH_FROM);
  const methods=since.success?(env.OUTREACH_SPEECH_METHODS||"").split(",").filter(m=>m==="browser"||m==="phone"):[];
  if(!ids.length&&!methods.length)return;
  return {cap,scope:[workspace.data,config.accountSid,config.phoneNumber,ids,since.data??null,methods]};
}

const method="CASE WHEN c.callback_phone IS NULL THEN 'browser' ELSE 'phone' END";
// Same eligibility check at discovery, lease, upload and publication.
const eligible=`SELECT r.id,r.workspace_id,r.recording_sid,r.duration,c.parent_sid,${method} AS method
  FROM voice_call_recordings r JOIN voice_calls c ON c.id=r.call_id AND c.workspace_id=r.workspace_id
  JOIN outreach_attempts a ON a.call_id=c.id AND a.actor_user_id=c.actor_user_id
  JOIN voice_conversations t ON t.id=c.voice_conversation_id AND t.deleted_at IS NULL
  JOIN voice_lines l ON l.id=c.line_id AND l.workspace_id=c.workspace_id
  JOIN voice_line_grants g ON g.line_id=l.id AND g.workspace_id=l.workspace_id AND g.user_id=c.actor_user_id
  JOIN workspace_memberships m ON m.workspace_id=c.workspace_id AND m.user_id=c.actor_user_id
  JOIN workspaces w ON w.id=m.workspace_id
  WHERE r.workspace_id=$1 AND l.account_sid=$2 AND l.phone=$3 AND w.status='active'
    AND g.can_read AND m.status='active' AND m.role<>'viewer' AND c.direction='outbound'
    AND c.customer_sid IS NOT NULL AND c.parent_sid IS NOT NULL AND c.recording_requested
    AND (c.callback_phone IS NULL OR c.callback_accepted_at IS NOT NULL)
    AND r.recording_sid IS NOT NULL AND r.duration>0 AND r.status='ready' AND r.analysis_status='ready'
    AND r.expires_at>now() AND (r.id=ANY($4::uuid[]) OR (l.auto_transcribe AND r.created_at>=$5::timestamptz
      AND (${method})=ANY($6::text[])))`;

type Job={recording_id:string;recording_sid:string;parent_sid:string;duration:number;attempts:number;
  segments:SpeechSegment[];audio_hash:string|null;workspace_id:string};

export async function runSpeechWorker(){
  const db=getDatabasePool();
  const idle={checked:0,failed:0,more:false};
  await db.query(`DELETE FROM outreach_speech s USING voice_call_recordings r WHERE s.recording_id=r.id
    AND (r.expires_at<=now() OR r.status<>'ready')`);
  const settings=policy();
  if(!settings)return idle;
  const {scope,cap}=settings;
  const lease=randomUUID();
  await db.query(`INSERT INTO outreach_speech(recording_id,workspace_id,method)
    SELECT e.id,e.workspace_id,e.method FROM (${eligible}) e WHERE NOT EXISTS
    (SELECT FROM outreach_speech s WHERE s.recording_id=e.id AND s.version=1)
    LIMIT 20 ON CONFLICT DO NOTHING`,scope);
  await db.query(`UPDATE outreach_speech SET state='failed',segments='[]',issue='interrupted',lease=NULL,lease_until=NULL
    WHERE version=1 AND state='running' AND lease_until<=now() AND attempts>=3`);
  const job=(await db.query<Job>(`WITH pick AS (
    SELECT s.recording_id,e.recording_sid,e.duration,e.parent_sid FROM outreach_speech s
    JOIN (${eligible}) e ON e.id=s.recording_id AND e.method=s.method
    WHERE s.version=1 AND s.attempts<3 AND (s.state='queued' OR (s.state='running' AND s.lease_until<=now()))
    ORDER BY s.updated_at LIMIT 1 FOR UPDATE OF s SKIP LOCKED)
    UPDATE outreach_speech s SET state='running',attempts=s.attempts+1,lease=$7,lease_until=now()+interval '2 minutes',
      updated_at=now() FROM pick p WHERE s.recording_id=p.recording_id AND s.version=1
    RETURNING s.*,p.recording_sid,p.duration,p.parent_sid`,[...scope,lease])).rows[0];
  if(!job)return idle;

  const valid=`EXISTS(SELECT FROM (${eligible}) e WHERE e.id=s.recording_id AND e.method=s.method
    AND e.recording_sid=$9 AND e.parent_sid=$10)`;
  const guard=`s.recording_id=$7 AND s.version=1 AND s.lease=$8 AND s.lease_until>now() AND ${valid}`;
  const args=[...scope,job.recording_id,lease,job.recording_sid,job.parent_sid];
  async function finish(state:"paused"|"failed"|"queued",issue:string){
    await db.query(`UPDATE outreach_speech SET state=$3,issue=$4,lease=NULL,lease_until=NULL,
      segments=CASE WHEN $3='failed' THEN '[]'::jsonb ELSE segments END,updated_at=now()
      WHERE recording_id=$1 AND version=1 AND lease=$2`,[job.recording_id,lease,state,issue]);
    return {checked:1,failed:state==="failed"?1:0,more:state!=="paused"};
  }
  try{
    const response=await fetchStereoMedia({recordingSid:job.recording_sid,callSid:job.parent_sid});
    const wav=Buffer.from(await response.arrayBuffer());
    const hash=createHash("sha256").update(wav).digest("hex");
    if(job.audio_hash && job.audio_hash!==hash)return finish("failed","changed");
    const {windows,audio}=splitSpeech(wav,job.duration);
    const done=job.segments;
    if(windows.length>1500||done.some((s,i)=>s.id!==windows[i]?.id))return finish("failed","layout");
    // At most three concurrent requests. Only complete batches commit.
    const batch=windows.slice(done.length,done.length+3);
    const seconds=batch.reduce((sum,w)=>sum+Math.ceil((w.endMs-w.startMs)/1000),0);
    if(!batch.length||!policy())return finish("paused","configuration");
    const reserved=await db.query(`INSERT INTO outreach_speech_usage(workspace_id,reserved_seconds)
      SELECT s.workspace_id,$11::bigint FROM outreach_speech s WHERE ${guard} AND $11<=$12::bigint
      ON CONFLICT(workspace_id) DO UPDATE SET reserved_seconds=outreach_speech_usage.reserved_seconds+$11
      WHERE outreach_speech_usage.reserved_seconds+$11<=$12`,[...args,seconds,cap]);
    if(!reserved.rowCount)return finish("paused","budget_or_access");
    const results=await Promise.allSettled(batch.map(async w=>{
      const result=await transcribeCallAudio(audio(w),"wav");
      return {...w,text:result.text};
    }));
    const confirmed=results.flatMap(r=>r.status==="fulfilled"?[r.value]:[]);
    await db.query("UPDATE outreach_speech_usage SET confirmed_seconds=confirmed_seconds+$2 WHERE workspace_id=$1",
      [job.workspace_id,confirmed.reduce((n,s)=>n+Math.ceil((s.endMs-s.startMs)/1000),0)]);
    if(confirmed.length!==batch.length)throw Error("Incomplete batch");
    const segments=done.concat(confirmed);
    if(segments.reduce((n,s)=>n+s.text.length,0)>150000)return finish("failed","size");
    const complete=segments.length===windows.length;
    if(complete && segments.some((s,i)=>s.text.length>10 && segments.slice(i+1).some(t=>
      t.role!==s.role && t.startMs<s.endMs && t.text.toLowerCase()===s.text.toLowerCase())))
      return finish("failed","possible_echo");
    if(!policy())return finish("paused","configuration");
    const saved=await db.query(`UPDATE outreach_speech s SET segments=$11,audio_hash=$12,state=$13,attempts=0,
      lease=NULL,lease_until=NULL,issue=NULL,updated_at=now() WHERE ${guard}`,
      [...args,JSON.stringify(segments),hash,complete?"ready":"queued"]);
    if(!saved.rowCount)return finish("paused","access");
    return {checked:1,failed:0,more:true};
  }catch(e){
    const invalid=e instanceof UnusableAudio;
    return finish(invalid||job.attempts>=3?"failed":"queued",invalid?"audio":"interrupted");
  }
}
