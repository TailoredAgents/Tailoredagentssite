import 'server-only';
import { randomUUID } from 'node:crypto';
import { getDatabasePool } from '@/lib/dashboard/db';
import { transaction, reserve, lockSettings } from './service';
import { ReviewFailure } from './review-error';
import {promoteNextSlot} from './promote';
import {grantCondition} from './thedoor';
import { qualifyPost } from './provider';
import { refusalProjection } from './refusal';
import { type Post } from './contract';
import { runAlert } from './alerts';
import { reconcileSmsCosts } from './sms-costs';
import { collect } from './collection';
import { reviewEmptyReceipt } from './empty-review';
import { twoSlots } from './serial-slots';
import { sweepObservations, withinObservation } from './observation';
import { openSummaryWindow, prepareGrokHandoffs } from './grok-handoff';
import { runGrokDelivery } from './grok-delivery';
import { finishReview, reviewOrder } from './ingest';
export { importPost } from './ingest';

async function qualify(receipt?:string) {
  if (!process.env.OPENAI_API_KEY) return false;
  const pool = getDatabasePool();
  if (!receipt) await pool.query(
    `UPDATE intelligence_opportunities SET
      qualification_status=CASE WHEN error_code='review_superseded' THEN 'pending' ELSE 'failed' END,
      error_code=CASE WHEN error_code='review_superseded' THEN NULL ELSE 'qualification_unknown' END,
      lease_token=NULL,lease_until=NULL
      WHERE qualification_status='working' AND lease_until<now()`,
  );
  const job = await transaction(async (db) => {
    // Settlement locks the budget before updating the opportunity. Claim in
    // that same order. After waiting, reselect against a fresh snapshot so
    // parallel reviewers can still claim distinct posts in priority order.
    const eligible = `FROM intelligence_opportunities o JOIN intelligence_settings s ON s.workspace_id=o.workspace_id JOIN workspaces w ON w.id=o.workspace_id AND w.status='active' JOIN intelligence_sources g ON g.id=o.source_id AND g.enabled AND g.approval_ref IS NOT NULL AND g.approved_until>clock_timestamp() AND ${grantCondition('g')}
      AND (g.thedoor_approved_at IS NULL OR (o.created_at>=g.thedoor_approved_at AND o.posted_at>=g.thedoor_approved_at
        AND g.coverage_hold IS NULL AND jsonb_array_length(o.comments)=0)) WHERE s.enabled AND ($1::uuid IS NULL OR EXISTS(SELECT 1 FROM intelligence_runs r JOIN intelligence_run_sources x ON x.run_id=r.id WHERE r.id=$1 AND r.workspace_id=o.workspace_id AND x.source_id=o.source_id AND r.status='completed'
          AND g.last_dispatch_at=r.created_at AND o.evidence_discovered_at BETWEEN r.created_at AND r.updated_at)) AND o.canonical_post_id IS NOT NULL AND o.qualification_status='pending' AND o.status<>'dismissed'`;
    const workspace = (await db.query(
      `SELECT o.workspace_id ${eligible} ORDER BY ${reviewOrder} LIMIT 1 FOR UPDATE OF s`, [receipt??null],
    )).rows[0];
    if (!workspace) return null;
    const o = (await db.query(
      `SELECT o.*,s.focus,${refusalProjection} ${eligible} AND o.workspace_id=$2
       ORDER BY ${reviewOrder} LIMIT 1 FOR UPDATE OF o SKIP LOCKED`, [receipt??null,workspace.workspace_id],
    )).rows[0];
    if (!o) return null;
    const spend = await reserve(db, o.workspace_id, 'ai', 10000);
    if (!spend) return null;
    const token = randomUUID();
    await db.query(
      "UPDATE intelligence_opportunities SET qualification_status='working',error_code=NULL,lease_token=$2,lease_until=now()+interval '2 minutes' WHERE id=$1",
      [o.id, token],
    );
    return { ...o, token, spend };
  });
  if (!job) return false;
  if(!await withinObservation(pool,job.spend)){
    await transaction(async db=>{
      await lockSettings(db,job.workspace_id);
      await db.query('UPDATE intelligence_spend SET reserved_micros=0,actual_micros=0 WHERE id=$1',[job.spend]);
      await db.query(`UPDATE intelligence_opportunities SET qualification_status='pending',lease_until=NULL,lease_token=NULL
        WHERE id=$1 AND lease_token=$2`,[job.id,job.token]);
    });
    return false;
  }
  const p: Post = {
    key: job.source_key,
    url: job.post_url,
    text: job.original_text,
    authorName: job.author_name,
    authorId: job.author_id,
    postedAt: job.posted_at?.toISOString() ?? null,
    timeVerified: job.time_verified,
    comments: job.comments,
    postContactDeclined: job.requester_declined,
    declinedCommentIds: job.declined_comments,
    candidateCommentIds: job.candidate_comment_ids || [],
  };
  try {
    const result = await qualifyPost(p, job.focus),
      q = result.qualification;
    await transaction(async (db) => {
      const settings=await lockSettings(db, job.workspace_id);
      if (result.costMicros !== null) {
        await db.query('UPDATE intelligence_spend SET reserved_micros=$2,actual_micros=$2 WHERE id=$1', [
          job.spend,
          result.costMicros,
        ]);
        if (result.costMicros > 10000)
          await db.query('UPDATE intelligence_settings SET enabled=false WHERE workspace_id=$1', [
            job.workspace_id,
          ]);
      }
      if (await finishReview(db, job, q) && settings.adaptive && settings.pilot_reviewed_at && q.score>=settings.minimum_score)
        await promoteNextSlot(db,job.workspace_id,{post:job.id});
    });
  } catch (error) {
    const code=error instanceof ReviewFailure ? error.code : 'qualification_failed';
    const cost=error instanceof ReviewFailure ? error.costMicros : null;
    // A malformed structured result may still include valid billed usage.
    // Unknown amounts remain reserved. This path never creates a second review.
    await transaction(async db=>{
      await lockSettings(db,job.workspace_id);
      if (cost!==null) {
        await db.query(`UPDATE intelligence_spend SET reserved_micros=$2,actual_micros=$2
          WHERE id=$1 AND workspace_id=$3 AND kind='ai' AND actual_micros IS NULL`,[job.spend,cost,job.workspace_id]);
        if (cost>10000) await db.query('UPDATE intelligence_settings SET enabled=false WHERE workspace_id=$1',[job.workspace_id]);
      }
      await db.query(
      `UPDATE intelligence_opportunities SET
        qualification_status=CASE WHEN evidence_version>$3 THEN 'pending' ELSE 'failed' END,
        error_code=CASE WHEN evidence_version>$3 THEN NULL ELSE $4 END,
        lease_until=NULL,lease_token=NULL,updated_at=now()
        WHERE id=$1 AND lease_token=$2 AND qualification_status='working'`,
      [job.id, job.token, job.evidence_version,code],
      );
    });
    console.warn('intelligence_review_failed',{code,spendId:job.spend,usageKnown:cost!==null});
  }
  return true;
}
/** Bounded parallel qualification; the existing cron can drain another batch only after progress. */
export async function runIntelligenceWorker(receipt?:string, after?:string) {
  if (after!==undefined && (receipt!==undefined || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(after))) throw Error('invalid additional slot');
  if(process.env.LEAD_INTELLIGENCE_ENABLED!=='true')return {checked:0,more:false,receipt:undefined,failed:0};
  await transaction(sweepObservations);
  try { return await workerPass(receipt,after); }
  finally { await transaction(sweepObservations); }
}

async function workerPass(receipt?:string,after?:string) {
  if (receipt!==undefined && !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(receipt)) throw Error('invalid receipt');
  let waiting:string|undefined;
  // This continuation cannot lease a new start, run alerts or invoke other integrations.
  if(receipt) {
    const touched=await collect(receipt,id=>{waiting=id});
    if(waiting||!touched) return {checked:Number(touched),failed:0,more:false,receipt:waiting};
    const results=await Promise.allSettled([qualify(receipt),qualify(receipt),qualify(receipt)]);
    const reviewed=results.filter(r=>r.status==='fulfilled'&&r.value).length;
    if (reviewed) await prepareGrokHandoffs(getDatabasePool(),receipt);
    return {checked:reviewed,failed:results.filter(r=>r.status==='rejected').length,more:false,
      receipt:reviewed===3?receipt:undefined};
  }
  let firstBatch:string|undefined;
  if (after) {
    // This is a new, separately reserved batch. A stale hint does nothing.
    let started:string|undefined;
    await collect(undefined,id=>{waiting=id},{after,started:job=>{started=job.id}});
    if (!started || waiting) return {checked:Number(!!started),more:false,failed:0,receipt:waiting};
    const id=started;
    const results=await Promise.allSettled([qualify(id),qualify(id),qualify(id)]);
    await prepareGrokHandoffs(getDatabasePool(),id);
    const reviewed=results.filter(r=>r.status==='fulfilled' && r.value).length;
    return {checked:1+reviewed, receipt:reviewed===3?id:undefined,
      failed:results.filter(r=>r.status==='rejected').length,more:false};
  }
  await getDatabasePool().query('UPDATE intelligence_settings SET last_worker_at=now() WHERE enabled');
  await openSummaryWindow(getDatabasePool());
  // Settle existing charges even when the workspace has paused collection/sending.
  await reconcileSmsCosts().catch(() => 0);
  const scans = await Promise.allSettled([collect(undefined,id=>{waiting=id},{
    started:job=>{if(twoSlots(job.workspace_id) && job.requested_since) firstBatch=job.id},
    resumed:job=>{if(twoSlots(job.workspace_id) && job.requested_since) firstBatch=job.id},
  })]);
  const results = [...scans, ...(await Promise.allSettled([qualify(), qualify(), qualify()]))];
  // Independent local bookkeeping must not block the SMS lane or undo
  // a completed review or provider charge. A later pass can repair staging.
  const [alert, grok] = await Promise.all([
    runAlert().catch(() => false),
    prepareGrokHandoffs(getDatabasePool())
      .then(async staged => ({ staged, sent: await runGrokDelivery() }))
      .catch(() => null),
  ]);
  // A busy worker often returns a pending receipt on every normal tick.
  // Inspect one older *settled* run even then, after qualification and alerts.
  await reviewEmptyReceipt().catch(()=>console.warn('Empty receipt review unavailable. Source hold preserved.'));
  return {
    receipt: waiting,
    ...(firstBatch ? {firstBatch} : {}),
    checked: (grok?.staged ?? 0) + Number(!!grok?.sent) + results.filter((r) => r.status === 'fulfilled' && r.value).length + Number(alert),
    failed: Number(grok === null) + results.filter((r) => r.status === 'rejected').length,
    more: alert || !!grok?.sent || results.slice(1).every((r) => r.status === 'fulfilled' && r.value === true),
  };
}
