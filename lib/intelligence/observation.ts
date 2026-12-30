import 'server-only';
import type {PoolClient} from 'pg';
import {AssistantError} from '@/lib/assistant/config';

// All mutations and reservation checks below run under the workspace settings lock.
// Spend attribution survives restarts, release of unused holds and late settlement.
export async function observation(db:PoolClient,ws:string) {
  const o=(await db.query(`SELECT o.*,clock_timestamp()>=deadline AS expired,
    (SELECT sum(reserved_micros) FROM intelligence_spend WHERE observation_id=o.id) AS committed,
    (SELECT sum(reserved_micros) FROM intelligence_spend WHERE observation_id=o.id AND actual_micros IS NULL) AS pending
    FROM intelligence_observations o WHERE workspace_id=$1 ORDER BY started_at DESC LIMIT 1`,[ws])).rows[0];
  return o ? {id:String(o.id),start:o.started_at.toISOString() as string,until:o.deadline.toISOString() as string,
    ceiling:Number(o.ceiling_micros),committed:Number(o.committed),pending:Number(o.pending),
    expired:Boolean(o.expired),closed:Boolean(o.closed_at),reason:o.reason as string|null} : null;
}

export async function requireNoObservation(db:PoolClient,ws:string) {
  const o=await observation(db,ws);
  if(o&&!o.closed) throw new AssistantError('observation_active','Stop the observation before changing settings or permissions.',409);
}

export async function closeObservation(db:PoolClient,ws:string,id:string,reason:string) {
  const row=(await db.query(`UPDATE intelligence_observations SET closed_at=clock_timestamp(),reason=$3
    WHERE workspace_id=$1 AND id=$2 AND closed_at IS NULL RETURNING source_ids`,[ws,id,reason])).rows[0];
  if(!row)return;
  await db.query('UPDATE intelligence_settings SET enabled=false,updated_at=now() WHERE workspace_id=$1',[ws]);
  await db.query(`UPDATE intelligence_sources SET enabled=false,approval_ref=NULL,approved_until=NULL
    WHERE workspace_id=$1 AND id=ANY($2::uuid[])`,[ws,row.source_ids]);
  // An already accepted run must still be priced. Never import it in a later window.
  await db.query(`UPDATE intelligence_runs r SET status='failed',error_code='observation_closed',lease_until=NULL
    FROM intelligence_spend p WHERE p.observation_id=$1 AND r.spend_id=p.id AND r.status='importing'`,[id]);
}

// The deadline and ceiling guard each reservation independently of cron cleanup.
export async function sweepObservations(db:PoolClient) {
  const {rows}=await db.query(`SELECT s.workspace_id,s.enabled,s.provider_block,o.id
    FROM intelligence_settings s JOIN intelligence_observations o USING(workspace_id)
    WHERE o.closed_at IS NULL ORDER BY s.workspace_id FOR UPDATE OF s SKIP LOCKED`);
  for(const s of rows) {
    const o=await observation(db,s.workspace_id);
    if(!o||o.closed||o.id!==s.id)continue;
    let reason=o.expired?'expired':!s.enabled||s.provider_block?'provider_stop':null;
    if(!reason&&o.pending){
      const uncertain=await db.query(`SELECT 1 FROM intelligence_spend p WHERE p.observation_id=$1
        AND p.actual_micros IS NULL AND p.reserved_micros>0 AND (
          (p.kind='collection' AND EXISTS(SELECT 1 FROM intelligence_runs r WHERE r.spend_id=p.id AND r.status='unknown'))
          OR (p.kind='ai' AND NOT EXISTS(SELECT 1 FROM intelligence_opportunities a
            WHERE a.workspace_id=p.workspace_id AND a.qualification_status='working' AND a.lease_until>clock_timestamp())))
        LIMIT 1`,[o.id]);
      if(uncertain.rowCount)reason='uncertain_charge';
    }
    if(!reason && !o.pending && o.ceiling-o.committed<47000) {
      // $0.047 is the smallest adaptive start. Allow in-budget reviews to finish.
      const busy=await db.query(`SELECT 1 FROM intelligence_runs WHERE workspace_id=$1
          AND status IN ('starting','running','importing','unknown')
        UNION ALL SELECT 1 FROM intelligence_opportunities WHERE workspace_id=$1
          AND qualification_status IN ('working','pending') AND $2::int>=10000 LIMIT 1`,
        [s.workspace_id,o.ceiling-o.committed]);
      if(!busy.rowCount)reason='budget';
    }
    if(reason)await closeObservation(db,s.workspace_id,o.id,reason);
  }
}

export async function observationReservation(db:PoolClient,ws:string,kind:string,amount:number) {
  const current=await observation(db,ws);
  if(!current||current.closed)return null;
  if(kind==='sms'||current.expired||amount+current.committed>current.ceiling)return false;
  const valid=await db.query(`SELECT 1 FROM intelligence_observations o JOIN intelligence_settings s USING(workspace_id)
    WHERE o.id=$1 AND s.adaptive AND NOT s.alerts_enabled AND s.provider_block IS NULL
      AND clock_timestamp()<o.deadline AND o.closed_at IS NULL
      AND (SELECT array_agg(g.id ORDER BY g.id) FROM intelligence_sources g
        WHERE g.workspace_id=o.workspace_id AND g.enabled AND g.approval_ref IS NOT NULL
          AND g.approved_until=o.deadline)=o.source_ids`,[current.id]);
  return valid.rowCount ? current.id : false;
}

export async function withinObservation(db:Pick<PoolClient,'query'>,spendId:string) {
  const valid=await db.query(`SELECT 1 FROM intelligence_spend p LEFT JOIN intelligence_observations o
    ON p.observation_id=o.id WHERE p.id=$1 AND (p.observation_id IS NULL OR
    (o.closed_at IS NULL AND o.deadline>clock_timestamp()))`,[spendId]);
  return !!valid.rowCount;
}
