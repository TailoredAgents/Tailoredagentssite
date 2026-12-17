import 'server-only';
import {randomUUID} from 'node:crypto';
import {principal} from '../oauth';
import {requireScopes} from '../access';
import {getDatabasePool} from '@/lib/dashboard/db';
import type {Source,verifyAnswer} from './meeting';
import type {Brief,ReadReceipt,Analysis} from './analysis';
import type {prepareWork} from './private-work';
import {stageRevision,type Revision} from './company';
import {stageStep,type Step} from './prospects';
import {commitStyle,type StyleChange} from './style';
import {publishDecision,type Decision} from './responsibility';
import type {charge} from './provider';

type Stage='queued'|'creating'|'observing'|'submitting'|'cleaning'|'deleted'|'review';
export type Job=Source&{
 brief?:Brief;events:{event:string;calls?:ReadReceipt[]}[];
 turn_id:string;grant_id:string;user_message:string;stage:Stage;status:string;expires_at:Date;
 session_id:string|null;provider_turn:string|null;call_id:string|null;token:string;
};

export async function claim(){
 const db=await getDatabasePool().connect();
 try{
  await db.query('BEGIN');
  // Serialize only the claim decision. Responses keeps workspace exclusivity.
  // Separate managed threads can advance together, including during provider latency.
  await db.query('SELECT pg_advisory_xact_lock(8129130055)');
  const job=(await db.query<Job>(`SELECT r.*,t.status,t.grant_id,t.user_message,t.engine_state->'brief' brief FROM assistant_meeting_runs r
   JOIN assistant_chat_turns t ON t.id=r.turn_id JOIN assistant_chat_threads c ON c.id=t.thread_id
   WHERE r.stage NOT IN ('deleted','review') AND r.next_check<=now()
   AND (t.lease_until IS NULL OR t.lease_until<now())
   AND NOT EXISTS(SELECT 1 FROM assistant_chat_turns b JOIN assistant_chat_threads bc ON bc.id=b.thread_id
    WHERE bc.workspace_id=c.workspace_id AND b.lease_until>now()
    AND (b.thread_id=t.thread_id OR b.engine_state->>'runtime' IS DISTINCT FROM 'managed-meeting-v1'))
   ORDER BY r.next_check LIMIT 1 FOR UPDATE OF t SKIP LOCKED`)).rows[0];
  if(job){
   job.token=randomUUID();
   await db.query(`UPDATE assistant_chat_turns SET lease_token=$2,lease_until=now()+interval '90 seconds',
    last_advanced_at=now(),status=CASE WHEN status='queued' THEN 'running' ELSE status END WHERE id=$1`,[job.turn_id,job.token]);
  }
  await db.query('COMMIT');
  return job;
 }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}

type Change={
 revision?:Revision;step?:Step;decision?:Decision;style?:StyleChange;
 stage:Stage;event:string;session?:string;turn?:string;call?:string;
 publish?:Awaited<ReturnType<typeof prepareWork>>;calls?:ReadReceipt[];evidence?:ReturnType<typeof verifyAnswer>|Analysis;failure?:string;cost?:ReturnType<typeof charge>;active?:boolean;
};
export async function checkpoint(job:Job,change:Change){
 const db=await getDatabasePool().connect();
 try{
  await db.query('BEGIN');
  const locked=await db.query(`SELECT status FROM assistant_chat_turns WHERE id=$1 AND lease_token=$2
    AND lease_until>now() FOR UPDATE`,[job.turn_id,job.token]);
  if(!locked.rowCount||(change.active&&locked.rows[0].status!=='running'))throw Error('Lease lost');
  if(change.evidence&&!job.brief?.style&&!job.brief?.followUp&&!change.publish){
   const grant=(await db.query('SELECT * FROM assistant_grants WHERE id=$1 FOR SHARE',[job.grant_id])).rows[0];
   const p=await principal(grant,db);
   if(change.step){
    if(!job.brief?.prospects||!('references' in change.evidence)||!change.active)throw Error('Unbound prospect change');
    change.evidence.prospect=await stageStep(db,p,job,change.step);
   }
   if(change.revision){
    if(!job.brief?.company||!('references' in change.evidence)||!change.active)throw Error('Unbound company change');
    change.evidence.companyReview=await stageRevision(db,p,job,change.revision);
   }
   requireScopes(p,job.brief?.company||job.brief?.calendar?['meetings:read','operations:read']:['meetings:read']);
   if(process.env.TA_AGENT_MEETING_STOP==='true'||process.env.ASSISTANT_CHAT_ENABLED==='false')throw Error('Stopped');
  }
  if(job.brief?.style&&change.evidence){
   if(!change.style)throw Error('Missing preference decision');
   await commitStyle(db,job.grant_id,job.brief.style,change.style);
  }
  if(job.brief?.followUp){
   if(change.evidence){
    if(!change.decision)throw Error('Missing responsibility decision');
    await publishDecision(db,job.turn_id,job.grant_id,job.brief.followUp,change.decision);
   }else if(change.event==='mail_unavailable'){
    await db.query("UPDATE assistant_responsibilities SET inconclusive=true,updated_at=now() WHERE turn_id=$1 AND state='checking'",[job.turn_id]);
   }else if(change.failure||locked.rows[0].status==='interrupted'){
    await db.query("UPDATE assistant_responsibilities SET state='blocked',inconclusive=true,updated_at=now() WHERE turn_id=$1 AND state='checking'",[job.turn_id]);
   }
  }
  if(change.publish&&change.evidence&&'references' in change.evidence){
   change.evidence.work=await change.publish(db);
  }
  // Check the real clock after any transactional publication. The transaction timestamp is fixed.
  if(change.evidence&&
    !(await db.query('SELECT 1 FROM assistant_chat_turns WHERE id=$1 AND lease_until>clock_timestamp()',[job.turn_id])).rowCount)
   throw Error('Lease lost');
  const updated=await db.query(`UPDATE assistant_meeting_runs SET stage=$2,session_id=COALESCE($3,session_id),
   provider_turn=COALESCE($4,provider_turn),call_id=COALESCE($5,call_id),evidence=COALESCE($6,evidence),
   events=events||jsonb_strip_nulls(jsonb_build_object('at',now(),'event',$7::text,'calls',$9::jsonb)),updated_at=now()
   WHERE turn_id=$1 AND stage=$8`,[job.turn_id,change.stage,change.session,change.turn,change.call,change.evidence,change.event,job.stage,change.calls?JSON.stringify(change.calls):null]);
  if(!updated.rowCount)throw Error('Stale stage');
  if(change.cost){
   const receipt=(await db.query(`SELECT workspace_id,month,amount_micros FROM assistant_chat_requests
    WHERE turn_id=$1 AND status='reserved' FOR UPDATE`,[job.turn_id])).rows[0];
   if(receipt){
    await db.query(`UPDATE assistant_chat_requests SET status='completed',amount_micros=$2,response=$3 WHERE turn_id=$1`,
     [job.turn_id,change.cost.micros,change.cost]);
    await db.query(`UPDATE assistant_chat_usage SET amount_micros=amount_micros-$3+$4 WHERE workspace_id=$1 AND month=$2`,
     [receipt.workspace_id,receipt.month,receipt.amount_micros,change.cost.micros]);
   }
  }
  if(change.failure||change.evidence){
   await db.query(`UPDATE assistant_chat_turns SET status=$2,finished_at=now(),assistant_message=$3
    WHERE id=$1 AND status='running'`,[job.turn_id,change.evidence?'completed':'failed',
     change.failure??'The original meeting is unavailable or has changed.']);
  }
  if(job.brief?.company||job.brief?.prospects||job.brief?.work?.target.reviewRef){
   // No external alert for a pilot action or its chat answer.
   await db.query(`UPDATE assistant_employee_notifications SET external_allowed=false
    WHERE (source_type='turn' AND source_id=$1) OR (source_type='action' AND source_id=$2)`,
    [job.turn_id,change.evidence&&'references' in change.evidence?(change.evidence.companyReview??change.evidence.prospect?.id??change.evidence.work?.reviewId):null]);
  }
  await db.query('COMMIT');
  job.stage=change.stage;
 }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
}

export async function release(job:Job,delaySeconds:number){
 await getDatabasePool().query(`WITH released AS (
  UPDATE assistant_chat_turns SET lease_token=NULL,lease_until=NULL WHERE id=$1 AND lease_token=$2 RETURNING id)
  UPDATE assistant_meeting_runs SET next_check=now()+$3*interval '1 second' WHERE turn_id IN (SELECT id FROM released)`,
  [job.turn_id,job.token,delaySeconds]);
}
