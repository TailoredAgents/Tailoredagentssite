import 'server-only';
import { getDatabasePool, insertAuditLog } from '@/lib/dashboard/db';
import { transaction, lockSettings } from './service';
import { MEMO_ACTOR_ID, inspectUnknownStart } from './collection-recovery';
import {charlestonId,doorBuild,doorId,doorReceipt,mixedTextIncident,privateLinkIncident,selectedScope} from './thedoor';
import {doorScope} from './contract';
import { collectionPrice } from './collection-price';
import { withinObservation } from './observation';
import {inspectAccessLog} from './access-log';
import {applyEmptyEvidence,reviewEmptyReceipt} from './empty-review';
import { apify, readRunLog, startCollection } from './provider';
import { ApifyError } from './apify-error';
import { normalizePost, facebookUrl, canonicalPostId, postIdentity, publicationTime, watchScope } from './contract';
import { accessIssue } from './recovery';
import { importPost, importReplies } from './ingest';
import { lease, windowFor, type Job, type Source } from './dispatch';
import {promoteNextSlot} from './promote';

const providerId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9]{5,40}$/.test(v);


const isDoor=(job:Job)=>job.source_snapshot[0]?.scope===doorScope;
const actorFor=(job:Job)=>isDoor(job)?doorId:MEMO_ACTOR_ID;

async function reconcile() {
  const pool = getDatabasePool();
  await pool.query(`UPDATE intelligence_runs SET status='unknown',error_code='collection_start_unknown',start_receipt='lease_expired',updated_at=now()
 WHERE status='starting' AND lease_until<now()`);
  if (!process.env.APIFY_API_TOKEN?.trim()) return;
  const held = (
    await pool.query<Job>(`UPDATE intelligence_runs SET history_checked_at=now() WHERE id=(
 SELECT id FROM intelligence_runs WHERE status='unknown' AND provider_id IS NULL AND created_at<now()-interval '1 hour'
 AND (history_checked_at IS NULL OR history_checked_at<now()-interval '30 minutes') ORDER BY history_checked_at NULLS FIRST,created_at
 LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING *`)
  ).rows[0];
  if (!held) return;
  const result = await inspectUnknownStart(
    held.created_at,
    held.source_snapshot.map(g=>g.url),
    (path) => apify(path),
    new Date(),
    windowFor(held),isDoor(held),
  ).catch(() => null);
  if (!result) return;
  await transaction(async (db) => {
    await lockSettings(db, held.workspace_id);
    if (
      !(
        await db.query(
          "SELECT id FROM intelligence_runs WHERE id=$1 AND status='unknown' AND provider_id IS NULL FOR UPDATE",
          [held.id],
        )
      ).rowCount
    )
      return;
    if (result.kind === 'found') {
      if (
        (await db.query('SELECT 1 FROM intelligence_runs WHERE provider_id=$1', [result.providerId])).rowCount
      )
        return;
      await db.query(
        `UPDATE intelligence_runs SET provider_id=$2,dataset_id=$3,status='running',start_receipt='matched_history',
   error_code=NULL,lease_until=NULL,updated_at=now() WHERE id=$1`,
        [held.id, result.providerId, result.datasetId],
      );
    } else {
      await db.query('UPDATE intelligence_spend SET reserved_micros=0,actual_micros=0 WHERE id=$1', [
        held.spend_id,
      ]);
      await db.query(
        `UPDATE intelligence_runs SET status='failed',error_code='collection_start_not_created',start_receipt='absent_in_history',
    lease_until=NULL,updated_at=now() WHERE id=$1`,
        [held.id],
      );
    }
  });
}

// An exhausted read or failed actor with no trustworthy final source evidence
// must not become a fresh paid start just because the next slot is due.
async function holdFailedWatch(db: import('pg').PoolClient, id: string) {
  await db.query(`WITH failed AS (
    UPDATE intelligence_run_sources SET coverage='failed'
    WHERE run_id=$1 AND cadence_minutes=25 RETURNING run_id,source_id
  ) UPDATE intelligence_sources g SET coverage_hold=f.run_id FROM failed f
    JOIN intelligence_runs r ON r.id=f.run_id
    WHERE g.id=f.source_id AND g.workspace_id=r.workspace_id AND g.last_dispatch_at=r.created_at`,[id]);
}

async function failure(job: Job, error: unknown) {
  const start = job.status === 'starting';
  const rejection = start && error instanceof ApifyError && error.definitive;
  // Reads after creation can never establish that a request was free. Preserve
  // the paid identity and retry transient GETs with backoff, never repeat a POST.
  const retry =
    !start && (job.status === 'running' || (error instanceof ApifyError && job.read_failures < 3));
  const code =
    error instanceof ApifyError ? error.code : start ? 'collection_start_unknown' : 'collection_read_failed';
  await transaction(async (db) => {
    await lockSettings(db, job.workspace_id);
    const row = await db.query(
      `UPDATE intelligence_runs SET status=$3,error_code=CASE WHEN error_code IN ('collection_coverage_uncertain','unattributed_rows') THEN error_code ELSE $4 END,
   start_receipt=coalesce(start_receipt,$5),read_failures=read_failures+1,
   lease_until=CASE WHEN $6 THEN now()+make_interval(mins=>least(60,5*(read_failures+1))) END,updated_at=now()
   WHERE id=$1 AND lease_token=$2 AND status=$7 RETURNING id`,
      [
        job.id,
        job.token,
        start && !rejection ? 'unknown' : retry ? job.status : 'failed',
        code,
        start ? (error instanceof ApifyError && error.status ? 'http_' + error.status : 'no_identity') : null,
        retry,
        job.status,
      ],
    );
    if (!row.rowCount) return;
    if (!start && !retry) await holdFailedWatch(db,job.id);
    if (rejection) {
      await db.query('UPDATE intelligence_spend SET reserved_micros=0,actual_micros=0 WHERE id=$1', [
        job.spend_id,
      ]);
      await db.query('UPDATE intelligence_settings SET provider_block=$2 WHERE workspace_id=$1', [
        job.workspace_id,
        code,
      ]);
    }
  });
}

async function poll(job: Job, settleBy = 0, recheckRunning = false, pending?: (id:string)=>void): Promise<boolean> {
  const r = (await apify('actor-runs/' + job.provider_id)).data;
  if (r?.actId !== actorFor(job) || r.id !== job.provider_id || r?.defaultDatasetId !== job.dataset_id)
    throw Error('invalid_provider_identity');
  const active = ['READY', 'RUNNING', 'ABORTING', 'TIMING-OUT'].includes(r.status);
  if (!active && !['SUCCEEDED', 'FAILED', 'TIMED-OUT', 'ABORTED'].includes(r.status))
    throw Error('unknown_provider_status');
  const finished = Date.parse(r.finishedAt);
  const started = Date.parse(r.startedAt);
  // Acknowledged adaptive starts can still be running at the first read.
  // Keep the same lease for one extra GET, leaving time for final billing.
  // Returning through lease() here could select a different batch.
  if (recheckRunning && r.status === 'RUNNING' && Date.now() + 12000 + 10100 < settleBy) {
    await new Promise((resolve) => setTimeout(resolve, 12000));
    return poll(job, settleBy, false, pending);
  }
  const receiptAge = Date.now() - finished;
  const recent = !Number.isFinite(finished) || receiptAge < 10000;
  // A terminal response can still have preliminary charges. Re-read only
  // this leased run once, within the existing adaptive time budget.
  const settleDelay = finished + 10100 - Date.now();
  if (!active && recent && settleDelay > 0 && settleDelay <= 10100 && Date.now() + settleDelay < settleBy) {
    await new Promise((resolve) => setTimeout(resolve, settleDelay));
    return poll(job, 0, false, pending);
  }
  if (active || recent) {
    await getDatabasePool().query(
      `UPDATE intelligence_runs SET provider_status=$3,lease_until=NULL,updated_at=now(),error_code=$4
    WHERE id=$1 AND lease_token=$2`,
      [job.id, job.token, r.status, active ? null : 'awaiting_final_receipt'],
    );
    if(job.requested_since && (r.status==='RUNNING'||r.status==='READY'||(!active&&recent&&Number.isFinite(finished)))) pending?.(job.id);
    return false;
  }
  const door=isDoor(job);
  const price = collectionPrice(r, job.price_probe);
  const { cost, events } = price;
  const ok = r.status === 'SUCCEEDED';
  // Memo's totals and accounted events can agree while both omit a late
  // item. Cross-check the accepted run's unfiltered dataset, never price it.
  let datasetItems: number | null = null;
  let waiting: string | null = null;
  if (ok && cost !== null && cost <= job.hold_micros &&
      (door || Object.hasOwn(events, 'apify-actor-start') || Object.hasOwn(events, 'apify-default-dataset-item'))) {
    const meta = (await apify('datasets/' + job.dataset_id)).data;
    if (meta?.id === job.dataset_id && meta.actRunId === job.provider_id &&
        Number.isSafeInteger(meta.itemCount) && meta.itemCount >= 0) datasetItems = meta.itemCount;
    if (datasetItems === null || events['apify-actor-start'] !== 1 ||
        (events[door?'result':'apify-default-dataset-item'] ?? 0) !== datasetItems ||
        (door && Object.keys(events).some(k=>!['apify-actor-start','result'].includes(k)&&events[k]>0))) {
      waiting = 'unconfirmed_dataset_count';
    } else if (receiptAge < 30000 &&
        (job.price_probe?.signature !== price.signature || job.price_probe?.datasetItems !== datasetItems)) {
      // A second matching observation after the probe lease also suffices.
      waiting = 'early_price';
    }
  }
  if (cost === null || waiting) {
    // Keep the original hold. Only the existing accepted identity may be read.
    // Allow up to three rapid follow-ups, then use the ordinary backoff.
    const reads = (job.price_probe?.reads ?? 0) + 1;
    const fast = reads <= 3 && !!job.requested_since && price.total !== null;
    const probe = { reads, signature: price.signature, total: price.total, itemized: price.itemized,
      datasetItems, waiting };
    const held = await getDatabasePool().query(
      `UPDATE intelligence_runs SET provider_status=$3,error_code='provider_cost_unknown',
        price_probe=$4::jsonb || jsonb_build_object('first',coalesce(price_probe->'first',$4::jsonb)),
        lease_until=clock_timestamp()+CASE WHEN $5 THEN interval '15 seconds' ELSE interval '5 minutes' END,
        updated_at=now() WHERE id=$1 AND lease_token=$2 AND status='running'`,
      [job.id, job.token, r.status, JSON.stringify(probe), fast],
    );
    if (held.rowCount && fast) pending?.(job.id);
    return false;
  }
  const over = cost > job.hold_micros;
  const slipped =
    job.requested_since &&
    (!Number.isFinite(started) || started - job.lookback_hours * 3600000 > job.requested_since.getTime());
  const partial =
    (door && (r.buildId!==doorBuild || !Number.isFinite(started) || started>finished)) ||
    typeof r.statusMessage === 'string' &&
    /partial|truncat|timed? out|time limit|charge limit|budget (?:reached|exceeded)|stopped early/i.test(
      r.statusMessage,
    );
  const warning = !ok
    ? 'provider_run_failed'
    : over
      ? 'provider_over_cap'
      : partial || slipped || cost >= job.hold_micros * 0.98
        ? 'collection_coverage_uncertain'
        : null;
  return transaction(async (db) => {
    await lockSettings(db, job.workspace_id);
    const ended = ok && !over && !await withinObservation(db,job.spend_id);
    const updated = await db.query(
      `UPDATE intelligence_runs SET status=$3,error_code=$4,lease_until=NULL,updated_at=now(),
   provider_status=$5,build_ref=$6,billed_events=$7::jsonb,read_failures=0,
   price_probe=CASE WHEN price_probe IS NOT NULL THEN price_probe || $8::jsonb END,
   dataset_total=coalesce($9::integer,dataset_total)
   WHERE id=$1 AND lease_token=$2 AND status='running'`,
      [
        job.id,
        job.token,
        ok && !over && !ended ? 'importing' : 'failed',
        ended ? 'observation_closed' : warning,
        r.status,
        providerId(r.buildId) ? r.buildId : null,
        JSON.stringify(events),
        JSON.stringify({finalTotal:price.total,finalItems:price.itemized,conservative:price.total!==price.itemized}),
        datasetItems,
      ],
    );
    if (!updated.rowCount) return false;
    if (accessIssue(r.statusMessage)) {
      // No reliable source attribution in a run-wide access warning.
      await db.query('UPDATE intelligence_run_sources SET access_issue=true WHERE run_id=$1',[job.id]);
    }
    await db.query('UPDATE intelligence_spend SET reserved_micros=$2,actual_micros=$2 WHERE id=$1', [
      job.spend_id,
      cost,
    ]);
    if (!ok || over) await holdFailedWatch(db,job.id);
    if (over) {
      await db.query(
        "UPDATE intelligence_settings SET provider_block='provider_over_cap',enabled=false WHERE workspace_id=$1",
        [job.workspace_id],
      );
    }
    return ok && !over && !ended;
  });
}

// One metadata-only claim of an unimported paid receipt. Never issue a
// start, repeat a charge, or re-read data under changed permissions.
async function reviewRestrictedNotice(incident=false){
  if(selectedScope()!==doorScope||!process.env.APIFY_API_TOKEN?.trim())return;
  const ref=privateLinkIncident();
  if(incident&&Date.now()>=ref.until)return;
  const expectedMicros=5000+1500*ref.items;
  const action=incident?'intelligence.private_link_check':'intelligence.formatted_notice_check';
  // Keep the first timestamp. A review by the old plain-text parser does
  // not consume the single format-aware review. Claim before any I/O.
  const job=await transaction(async db=>{
    const claimed=await db.query<Job>(`SELECT r.*,r.lease_token AS token FROM intelligence_runs r
      JOIN intelligence_spend sp ON sp.id=r.spend_id AND sp.workspace_id=r.workspace_id
      JOIN intelligence_settings s ON s.workspace_id=r.workspace_id
      JOIN workspaces w ON w.id=r.workspace_id AND w.status='active'
      WHERE r.created_at>now()-interval '1 hour' AND r.status='completed' AND r.start_receipt='accepted'
        AND r.provider_status='SUCCEEDED' AND r.build_ref=$1 AND r.error_code='provider_log_unverified'
        AND r.requested_since IS NOT NULL
        AND NOT EXISTS(SELECT 1 FROM audit_logs a WHERE a.workspace_id=r.workspace_id
          AND a.target_id=r.id::text AND a.action=$3)
        AND ($4::text IS NULL OR (encode(sha256(convert_to(r.provider_id,'UTF8')),'hex')=$4
          AND r.dataset_total=$5 AND r.depth=16 AND r.lookback_hours=1 AND sp.actual_micros=$6
          AND jsonb_array_length(r.source_snapshot)=$7 AND s.adaptive AND s.pilot_reviewed_at IS NOT NULL))
        AND NOT EXISTS(SELECT 1 FROM intelligence_runs pending WHERE pending.workspace_id=r.workspace_id
          AND pending.status IN ('starting','running','importing','unknown'))
        AND r.item_offset=0 AND r.imported=0 AND r.dataset_total BETWEEN 0 AND 320
        AND sp.observation_id IS NULL AND sp.actual_micros>0 AND sp.actual_micros=sp.reserved_micros
        AND sp.actual_micros<r.hold_micros*0.98 AND s.enabled AND s.provider_block IS NULL
        AND jsonb_array_length(r.source_snapshot)=(SELECT count(*) FROM intelligence_run_sources x
          JOIN intelligence_sources g ON g.id=x.source_id AND g.workspace_id=r.workspace_id
          WHERE x.run_id=r.id AND x.returned=0 AND (
            (x.coverage='uncertain' AND NOT x.access_issue) OR
            ($4::text IS NOT NULL AND x.coverage='invalid' AND x.access_issue AND g.url=$8))
            AND g.enabled AND g.archived_at IS NULL AND g.approval_ref IS NOT NULL
            AND g.thedoor_approved_at<=r.created_at AND g.approved_until>now()
            AND g.coverage_hold=r.id AND g.last_dispatch_at=r.created_at
            AND r.source_snapshot @> jsonb_build_array(jsonb_build_object('id',g.id,'url',g.url,'scope',$2::text)))
      ORDER BY r.created_at DESC LIMIT 1 FOR UPDATE OF r SKIP LOCKED`,[doorBuild,doorScope,action,incident?ref.hash:null,
        ref.items,expectedMicros,ref.older.length+(ref.blank?3:2),'https://www.facebook.com/groups/'+ref.denied+'/']);
    const run=claimed.rows[0];
    if(!run)return;
    // Recheck after taking the row lock in case a concurrent claimant
    // committed between this query's snapshot and acquisition of the lock.
    const first=await db.query(`UPDATE intelligence_runs SET history_checked_at=coalesce(history_checked_at,now())
      WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM audit_logs WHERE workspace_id=$2
        AND target_id=$1::uuid::text AND action=$3)`,[run.id,run.workspace_id,action]);
    if(!first.rowCount)return;
    await insertAuditLog(db,{workspaceId:run.workspace_id,action,
      targetType:'intelligence_run',targetId:run.id,metadata:{build:run.build_ref}});
    return run;
  });
  if(!job||!providerId(job.provider_id)||!providerId(job.dataset_id))return;
  if(incident)await reviewPrivateSiblings(job,ref,expectedMicros);
  else await page(job,true);
}

// One previously paid, unimported mixed receipt. Restore only future
// appointments. Do not feed historical rows back into import, AI or alerts.
async function reviewPrivateSiblings(job:Job,ref:ReturnType<typeof privateLinkIncident>,expectedMicros:number){
  const {items,until}=ref;
  const log=await readRunLog(job.provider_id!);
  const data=await apify('datasets/'+job.dataset_id+'/items?format=json&clean=false&offset=0&limit=320',undefined,true);
  if(data.offset!==0||data.total!==items||data.count!==items||!Array.isArray(data.rows)||data.rows.length!==items)return;
  const check=doorReceipt(log,job.source_snapshot,data.rows,job.depth);
  if(!check.complete||check.blocked.size!==1||check.invalid.size||check.quiet.size!==ref.older.length)return;
  const [held]=check.blocked;
  const byGroup=new Map(job.source_snapshot.map(s=>[s.url.split('/')[4],s]));
  if(byGroup.get(ref.denied)?.id!==held||ref.older.some(n=>!check.quiet.has(byGroup.get(n)?.id??'')))return;
  const readable=byGroup.get(ref.readable);
  if(!readable)return;
  if(ref.blank){
    const blank=byGroup.get(ref.blank);
    if(!blank||check.rows.filter(r=>'legacyId' in r&&r.inputUrl===blank.url&&
        (r.text==null||typeof r.text==='string'&&!r.text.trim())).length!==1)return;
  }
  const distinct=new Set(check.rows.map(r=>'legacyId' in r?r.legacyId:null));
  const posts=check.rows.filter(r=>r.inputUrl===readable.url);
  if(posts.length!==items-(ref.blank?1:0))return;
  const ready=job.source_snapshot.filter(s=>check.quiet.has(s.id));
  if(distinct.size===items&&posts.every(r=>'legacyId' in r&&r.legacyId&&r.time&&Date.parse(r.time)<=+job.created_at&&
        Date.parse(r.time)>=+job.created_at-3600000&&typeof r.text==='string'&&r.text.trim()))ready.push(readable);
  if(!ready.length||Date.now()>=until)return;
  await transaction(async db=>{
    const s=await lockSettings(db,job.workspace_id);
    if(!s.enabled||!s.adaptive||!s.pilot_reviewed_at||s.provider_block)return;
    const updated=await db.query(`UPDATE intelligence_sources g SET coverage_hold=NULL,restart_since=r.created_at
      FROM intelligence_runs r JOIN intelligence_run_sources x ON x.run_id=r.id
      JOIN intelligence_spend sp ON sp.id=r.spend_id AND sp.workspace_id=r.workspace_id
      WHERE r.id=$1 AND r.workspace_id=$2 AND r.provider_id=$3 AND r.dataset_id=$4 AND r.build_ref=$5
        AND r.status='completed' AND r.provider_status='SUCCEEDED' AND r.start_receipt='accepted'
        AND r.error_code='provider_log_unverified' AND r.imported=0 AND r.item_offset=0 AND r.dataset_total=$11
        AND r.created_at>clock_timestamp()-interval '1 hour' AND clock_timestamp()<$6
        AND sp.actual_micros=$12 AND sp.reserved_micros=sp.actual_micros AND sp.observation_id IS NULL
        AND g.workspace_id=r.workspace_id AND g.id=x.source_id AND g.id=ANY($7::uuid[]) AND g.id<>$8
        AND g.enabled AND g.approval_ref IS NOT NULL AND g.archived_at IS NULL
        AND g.thedoor_approved_at<=r.created_at AND g.watch_opened_at<=r.created_at
        AND g.approved_until>greatest(clock_timestamp(),g.next_due_at) AND g.next_due_at>r.created_at
        AND g.coverage_hold=r.id AND g.last_dispatch_at=r.created_at AND x.recovery_of IS NULL
        AND x.coverage='uncertain' AND NOT x.access_issue AND x.returned=0 AND x.skipped=0
        AND x.cadence_minutes=25 AND x.control_matched IS NULL AND x.since_at IS NOT NULL
        AND r.source_snapshot=$9::jsonb AND r.source_snapshot @> jsonb_build_array(jsonb_build_object('id',g.id,'url',g.url,'scope',$10::text))
      RETURNING g.id`,[job.id,job.workspace_id,job.provider_id,job.dataset_id,doorBuild,new Date(until),
        ready.map(g=>g.id),held,JSON.stringify(job.source_snapshot),doorScope,items,expectedMicros]);
    await insertAuditLog(db,{workspaceId:job.workspace_id,action:'intelligence.private_link_continued',
      targetType:'intelligence_run',targetId:job.id,metadata:{held,continued:updated.rows.map(x=>x.id),coverage:'uncertain'}});
  });
}

// Keep an appointment, never mark this window covered. Only validated
// TheDoor rows reach here. Refuse missing captions on known posts (edits),
// conflicting copies, disputed timestamps and any other reason for rejection.
async function retainMixedText(db:Parameters<typeof lockSettings>[0],job:Job,source:Source,
  rows:ReturnType<typeof doorReceipt>['rows'],incident=false){
  const items=rows.filter(row=>row.inputUrl===source.url);
  if(items.length<2||items.length>=job.depth)return;
  const evidence=[];
  for(const row of items){
    if(!('legacyId' in row)||!row.legacyId||!row.time||!row.url||Date.parse(row.time)>+job.created_at||
       Date.parse(row.time)<+job.created_at-3600000||(row.text!=null&&typeof row.text!=='string'))return;
    const body=row.text?.trim()?normalizePost(row,source.url).text:null;
    evidence.push({post:row.legacyId,published:row.time,body});
  }
  const blanks=evidence.filter(e=>e.body===null).length;
  if(!blanks||blanks===items.length||new Set(evidence.map(e=>e.post)).size!==items.length)return;
  const result=await db.query(`UPDATE intelligence_sources g SET coverage_hold=NULL,restart_since=r.created_at
    FROM intelligence_runs r JOIN intelligence_run_sources x ON x.run_id=r.id
    JOIN intelligence_spend sp ON sp.id=r.spend_id AND sp.workspace_id=r.workspace_id
    WHERE r.id=$1 AND r.workspace_id=$2 AND x.source_id=$3 AND x.source_id=g.id AND g.workspace_id=r.workspace_id
      AND g.url=$4 AND g.enabled AND g.approval_ref IS NOT NULL AND g.archived_at IS NULL
      AND g.thedoor_approved_at<=r.created_at AND g.watch_opened_at<=r.created_at AND g.last_dispatch_at=r.created_at
      AND g.approved_until>greatest(clock_timestamp(),g.next_due_at) AND g.next_due_at>r.created_at
      AND g.coverage_hold=r.id AND x.recovery_of IS NULL AND x.cadence_minutes=25 AND x.since_at IS NOT NULL
      AND x.coverage='invalid' AND NOT x.access_issue AND x.control_matched IS NULL AND x.skipped=0
      AND x.returned=$5 AND x.rejected=$6 AND x.missing_text=$6 AND x.outside_textless=0
      AND x.new_posts+x.duplicate_posts=$5-$6 AND x.returned<r.depth
      AND r.status='completed' AND r.error_code='some_rows_rejected' AND r.provider_status='SUCCEEDED'
      AND r.start_receipt='accepted' AND r.provider_id=$7 AND r.dataset_id=$8 AND r.build_ref=$9
      AND r.item_offset=r.dataset_total AND r.requested_since IS NOT NULL AND r.lookback_hours=1
      AND r.source_snapshot @> jsonb_build_array(jsonb_build_object('id',g.id,'url',g.url,'scope',$10::text))
      AND sp.observation_id IS NULL AND sp.actual_micros>0 AND sp.actual_micros=sp.reserved_micros
      AND sp.actual_micros<r.hold_micros*0.98
      AND NOT EXISTS(SELECT 1 FROM jsonb_to_recordset($11::jsonb) AS e(post text,published timestamptz,body text)
        LEFT JOIN intelligence_opportunities o ON o.workspace_id=r.workspace_id AND o.canonical_post_id=e.post
        WHERE CASE WHEN e.body IS NULL THEN o.id IS NOT NULL OR e.published<x.since_at
          ELSE o.id IS NULL OR o.source_id<>g.id OR NOT o.time_verified OR o.posted_at IS DISTINCT FROM e.published
            OR o.original_text IS DISTINCT FROM e.body END)`,
    [job.id,job.workspace_id,source.id,source.url,items.length,blanks,job.provider_id,job.dataset_id,doorBuild,doorScope,JSON.stringify(evidence)]);
  if(result.rowCount)await insertAuditLog(db,{workspaceId:job.workspace_id,action:'intelligence.mixed_text_continued',
    targetType:'intelligence_run',targetId:job.id,metadata:{source:source.id,blanks,incident,coverage:'invalid'}});
}

// One existing, already imported receipt only. Reconcile metadata without
// calling the importer or starting an actor. Retain the hold on any mismatch.
async function reviewMixedText(){
  const ref=mixedTextIncident();
  if(selectedScope()!==doorScope||!process.env.APIFY_API_TOKEN?.trim()||Date.now()>=ref.until)return;
  const job=await transaction(async db=>{
    const found=await db.query<Job>(`SELECT r.* FROM intelligence_runs r JOIN intelligence_sources g ON g.coverage_hold=r.id
      JOIN intelligence_settings s ON s.workspace_id=r.workspace_id JOIN workspaces w ON w.id=s.workspace_id
      JOIN intelligence_run_sources x ON x.run_id=r.id AND x.source_id=g.id
      JOIN intelligence_spend sp ON sp.id=r.spend_id AND sp.workspace_id=r.workspace_id
      WHERE r.created_at>now()-interval '1 hour' AND encode(sha256(convert_to(r.provider_id,'UTF8')),'hex')=$1
        AND s.enabled AND s.adaptive AND s.pilot_reviewed_at IS NOT NULL AND s.provider_block IS NULL AND w.status='active'
        AND g.workspace_id=r.workspace_id AND g.last_dispatch_at=r.created_at AND g.enabled AND g.archived_at IS NULL
        AND g.thedoor_approved_at<=r.created_at AND g.approval_ref IS NOT NULL AND g.approved_until>now()
        AND r.status='completed' AND r.error_code='some_rows_rejected' AND r.build_ref=$2 AND r.provider_status='SUCCEEDED'
        AND r.start_receipt='accepted' AND r.depth=16 AND r.dataset_total=8 AND r.item_offset=8 AND r.imported=6
        AND x.coverage='invalid' AND NOT x.access_issue AND x.skipped=0 AND x.missing_text=2 AND x.rejected=2
        AND x.new_posts=5 AND x.duplicate_posts=1 AND x.recovery_of IS NULL AND x.returned=8
        AND sp.observation_id IS NULL AND sp.actual_micros=17000 AND sp.reserved_micros=sp.actual_micros
        AND jsonb_array_length(r.source_snapshot)=1 AND r.source_snapshot @> jsonb_build_array(jsonb_build_object('id',g.id,'url',g.url,'scope',$3::text))
        AND NOT EXISTS(SELECT 1 FROM audit_logs WHERE workspace_id=r.workspace_id AND action='intelligence.mixed_text_check' AND target_id=r.id::text)
        FOR UPDATE OF r SKIP LOCKED`,[ref.hash,doorBuild,doorScope]);
    const r=found.rows[0];
    if(!r||found.rowCount!==1||!providerId(r.dataset_id)||!providerId(r.provider_id))return;
    if((await db.query("SELECT 1 FROM audit_logs WHERE workspace_id=$1 AND action='intelligence.mixed_text_check' AND target_id=$2",[r.workspace_id,r.id])).rowCount)return;
    await insertAuditLog(db,{workspaceId:r.workspace_id,action:'intelligence.mixed_text_check',targetType:'intelligence_run',targetId:r.id,metadata:{build:doorBuild}});
    return r;
  });
  if(!job)return;
  const log=await readRunLog(job.provider_id);
  const data=await apify('datasets/'+job.dataset_id+'/items?format=json&clean=false&offset=0&limit=320',undefined,true);
  if(data.offset!==0||data.total!==8||data.count!==8||!Array.isArray(data.rows)||data.rows.length!==8)return;
  const check=doorReceipt(log,job.source_snapshot,data.rows,job.depth);
  if(!check.complete||check.invalid.size||check.blocked.size)return;
  await transaction(async db=>{
    const s=await lockSettings(db,job.workspace_id);
    if(!s.enabled||!s.adaptive||!s.pilot_reviewed_at||s.provider_block||!await withinObservation(db,job.spend_id))return;
    await retainMixedText(db,job,job.source_snapshot[0],check.rows,true);
  });
}

async function page(job: Job,review=false) {
  // A page can contain data from every group. Keep the settled charge, but
  // stop before the dataset GET if even one request scope is unsupported.
  const door=isDoor(job);
  if(!job.source_snapshot.length || job.source_snapshot.some(s=>s.scope!==(door?doorScope:watchScope)) ||
     (door && (job.build_ref!==doorBuild || !job.requested_since || job.error_code==='collection_coverage_uncertain'))){
    return transaction(async db=>{
      await lockSettings(db,job.workspace_id);
      const held=await db.query(`UPDATE intelligence_runs SET status='completed',error_code='unsupported_collection_scope',
        lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_token=$2 AND status='importing'`,[job.id,job.token]);
      if(held.rowCount){
        await db.query("UPDATE intelligence_run_sources SET coverage='uncertain' WHERE run_id=$1",[job.id]);
        await db.query(`UPDATE intelligence_sources g SET coverage_hold=x.run_id
          FROM intelligence_run_sources x JOIN intelligence_runs r ON r.id=x.run_id
          WHERE x.run_id=$1 AND x.source_id=g.id AND g.workspace_id=r.workspace_id AND g.last_dispatch_at=r.created_at`,[job.id]);
      }
      return false;
    });
  }
  const offset = Number(job.item_offset),
    limit = Math.min(door?320:100, 500 - offset);
  const result = await apify(
    `datasets/${job.dataset_id}/items?format=json&clean=false&offset=${offset}&limit=${limit}`,
    undefined,
    true,
  );
  const { total } = result;
  let rows=result.rows;
  if(door&&(offset!==0||total>320))throw Error('invalid_dataset');
  // Unfiltered rows and the provider pagination receipt must agree across
  // every page. A short, repeated or changing page cannot close a window.
  if (
    !Array.isArray(rows) ||
    !Number.isSafeInteger(total) ||
    total < offset ||
    offset !== result.offset ||
    result.count !== rows.length ||
    rows.length !== Math.min(limit, total - offset) ||
    (job.dataset_total !== null && job.dataset_total !== total)
  )
    throw Error('invalid_dataset');
  // Check the settled actor once, before the first page can create work.
  // Source access flags commit with the offset and persist across page leases.
  let log:string|undefined;
  const blocked=new Set<string>();
  const invalid=new Set<string>(),quiet=new Set<string>();
  let verified=!door&&(offset>0 || total===0);
  for(let read=0;!verified && read<2;read++) {
    if(read) await new Promise(resolve=>setTimeout(resolve,500));
    log=await readRunLog(job.provider_id).catch(()=>undefined);
    if(door){
      const check=doorReceipt(log??'',job.source_snapshot,rows,job.depth);
      if(review&&(!check.restrictedToken||!check.complete||check.blocked.size||check.invalid.size))return false;
      for(const id of check.blocked)blocked.add(id);
      if(check.complete){
        verified=true;
        rows=check.rows;
        for(const id of check.invalid)invalid.add(id);
        for(const id of check.quiet)quiet.add(id);
      }
      continue;
    }
    const check=inspectAccessLog(log??'',job,total);
    for(const id of check.blocked) blocked.add(id);
    verified=check.complete;
  }
  const done = offset + rows.length >= Math.min(total, 500);
  const more = await transaction(async (db) => {
    const settings = await lockSettings(db, job.workspace_id);
    if (!settings.enabled || !await withinObservation(db,job.spend_id)) return false;
    if(review){
      if(!verified||!door||settings.provider_block)return false;
      const receipt=await db.query(`UPDATE intelligence_runs SET status='importing',error_code=NULL
        WHERE id=$1 AND lease_token=$2 AND status='completed' AND error_code='provider_log_unverified'
          AND item_offset=0 AND imported=0 AND NOT EXISTS(SELECT 1 FROM intelligence_runs
            WHERE workspace_id=$3 AND status IN ('starting','running','importing','unknown')) RETURNING id`,
        [job.id,job.token,job.workspace_id]);
      if(!receipt.rowCount)return false;
      // Restore the pre-import pointers only inside this transaction. Normal
      // validation below must finish or the complete hold rolls back.
      const restored=await db.query(`UPDATE intelligence_sources g SET coverage_hold=x.recovery_of
        FROM intelligence_run_sources x JOIN intelligence_runs r ON r.id=x.run_id
        WHERE r.id=$1 AND x.source_id=g.id AND g.workspace_id=r.workspace_id AND g.coverage_hold=r.id
          AND g.last_dispatch_at=r.created_at AND g.enabled AND g.approval_ref IS NOT NULL
          AND g.approved_until>clock_timestamp() AND g.thedoor_approved_at<=r.created_at AND g.archived_at IS NULL
          AND NOT x.access_issue AND x.coverage='uncertain' AND x.returned=0
          AND r.source_snapshot @> jsonb_build_array(jsonb_build_object('id',g.id,'url',g.url,'scope',$2::text))`,
        [job.id,doorScope]);
      if(restored.rowCount!==job.source_snapshot.length)throw Error('receipt_scope_changed');
      await db.query('UPDATE intelligence_run_sources SET coverage=NULL WHERE run_id=$1',[job.id]);
      await insertAuditLog(db,{workspaceId:job.workspace_id,action:'intelligence.credential_notice_review',
        targetType:'intelligence_run',targetId:job.id,metadata:{previous:'provider_log_unverified',coverage:'uncertain',
          reason:'restricted_token_notice',build:job.build_ref,priorOffset:0}});
      job.error_code=null;
    }
    const current = (
      await db.query(
        "SELECT id FROM intelligence_runs WHERE id=$1 AND lease_token=$2 AND item_offset=$3 AND status='importing' FOR UPDATE",
        [job.id, job.token, offset],
      )
    ).rows[0];
    if (!current) return false;
    if (!verified) {
      // Neither a quiet feed nor proof of denial. Keep the settled spend and
      // hold the affected batch without importing, checkpointing or restarting.
      await db.query(`UPDATE intelligence_run_sources SET
        access_issue=access_issue OR source_id=ANY($2::uuid[]),
        coverage=CASE WHEN access_issue OR source_id=ANY($2::uuid[]) THEN 'invalid' ELSE 'uncertain' END
        WHERE run_id=$1`,[job.id,[...blocked]]);
      await db.query(`UPDATE intelligence_sources g SET coverage_hold=x.run_id
        FROM intelligence_run_sources x JOIN intelligence_runs r ON r.id=x.run_id
        WHERE x.run_id=$1 AND x.source_id=g.id AND g.workspace_id=r.workspace_id
        AND g.last_dispatch_at=r.created_at`,[job.id]);
      await db.query(`UPDATE intelligence_runs SET status='completed',error_code='provider_log_unverified',
        dataset_total=$2,lease_until=NULL,updated_at=now() WHERE id=$1`,[job.id,total]);
      return false;
    }
    const authorized = new Set(
      (
        await db.query(
          `SELECT id,url FROM intelligence_sources WHERE workspace_id=$1 AND enabled AND approval_ref IS NOT NULL
    AND (thedoor_approved_at IS NOT NULL)=$3 AND approved_until>now() AND last_dispatch_at=(SELECT created_at FROM intelligence_runs WHERE id=$2) FOR SHARE`,
          [job.workspace_id, job.id,door],
        )
      ).rows
        .filter((g) => job.source_snapshot.some((s) => s.id === g.id && s.url === g.url))
        .map((g) => g.id),
    );
    const sources = job.source_snapshot;
    const independent=!!job.requested_since && (settings.pilot_reviewed_at || settings.independent_sources);
    const boundaries = new Map((await db.query(
      'SELECT x.source_id,x.since_at,g.watch_opened_at,x.access_issue FROM intelligence_run_sources x JOIN intelligence_sources g ON g.id=x.source_id WHERE x.run_id=$1',[job.id]
    )).rows.map(r=>[r.source_id,r]));
    const counters = sources.map((source) => ({
      source,
      returned: 0,
      added: 0,
      duplicates: 0,
      invalid: 0,
      missingPrivacy: 0,
      missingText: 0,
      access: blocked.has(source.id) || !!boundaries.get(source.id)?.access_issue,
      photos: [] as string[],
      beforeOpen: 0,
      excludedBeforeOpen: 0,
      outside: 0,
      control: settings.previous_pair && !settings.pilot_reviewed_at ? settings.cohort_controls?.[source.id] : null,
      matched: false,
      skipped: 0,
      uncertain: invalid.has(source.id),
    }));
    let imported = 0,
      newPosts = 0,
      orphan = false;
    for (const raw of rows) {
      let source: Source | undefined;
      try {
        const input = facebookUrl(raw.inputUrl || raw.facebookUrl, true);
        source = sources.find((s) => s.url === input);
      } catch {}
      const c = counters.find((x) => x.source === source);
      if (!source || !c) {
        orphan = true;
        continue;
      }
      c.returned++;
      if (accessIssue(raw.error,raw.errorMessage,raw.statusMessage) ||
          (raw.groupPrivacy && raw.groupPrivacy !== 'Public group')) c.access=true;
      if (!authorized.has(source.id)) {
        c.skipped++;
        continue;
      }
      if (
        c.access || invalid.has(source.id) || (!door && raw.groupPrivacy !== 'Public group') ||
        raw.error ||
        raw.errorMessage ||
        raw.ok === false ||
        raw._sample === true ||
        raw._uncharged === true
      ) {
        // Missing visibility always quarantines this item. Only a fully
        // matched numeric identity can isolate it from an older-only peer.
        if (!c.access && raw.groupPrivacy===null && !raw.error && !raw.errorMessage &&
            !raw.statusMessage && raw.ok!==false && !raw._sample && !raw._uncharged &&
            raw.inputUrl===source.url && raw.facebookUrl===source.url &&
            raw.facebookId===source.url.split('/')[4] && typeof raw.legacyId==='string') {
          try {
            if(canonicalPostId(postIdentity(raw,source.url).key)===raw.legacyId)c.missingPrivacy++;
          } catch { /* A conflicting link cannot isolate the rejection. */ }
        }
        if (raw.groupPrivacy && raw.groupPrivacy !== 'Public group') {
          authorized.delete(source.id);
          await db.query(
            'UPDATE intelligence_sources SET enabled=false,approval_ref=NULL,approved_until=NULL WHERE workspace_id=$1 AND id=$2',
            [job.workspace_id, source.id],
          );
        }
        c.invalid++;
        continue;
      }
      if (typeof raw.text !== 'string' || !raw.text.trim()) {
        // A missing caption can hide an edit. Only exclude a verified older
        // preview outside this source's own interval, with no known parent
        // or returned replies. Never classify the link title.
        let id: string | undefined;
        try {
          const key=canonicalPostId(postIdentity(raw,source.url).key);
          if (!raw.legacyId || String(raw.legacyId)===key) id=key;
        } catch { /* unresolved identity stays invalid */ }
        const since=boundaries.get(source.id)?.since_at as Date|null;
        const time=typeof raw.time==='string' && raw.timeSource==='story' && publicationTime(raw.time);
        if (id && Array.isArray(raw.topComments) && raw.topComments.length) {
          await importReplies(db,job.workspace_id,source,id,raw,job.created_at);
        } else if (job.requested_since && since && time && Date.parse(time)<since.getTime()
            && Date.parse(time)>=job.created_at.getTime()-job.lookback_hours*3600000
            && (raw.text==null || typeof raw.text==='string')
            && (raw.topComments==null || Array.isArray(raw.topComments))
            && id && id!==c.control?.id && !(await db.query(
              'SELECT 1 FROM intelligence_opportunities WHERE workspace_id=$1 AND canonical_post_id=$2 LIMIT 1',
              [job.workspace_id,id])).rowCount) {
          c.outside++;
          continue;
        }
        c.invalid++;
        c.missingText++;
        // Only a previously unseen, precisely timed public photo can support
        // a later independent window. Never fetch a URL or infer a caption.
        if (id && time && since && Date.parse(time)>=since.getTime() &&
            Date.parse(time)>=job.created_at.getTime()-job.lookback_hours*3600000 &&
            Date.parse(time)<=job.created_at.getTime() && id!==c.control?.id &&
            (raw.text==null || typeof raw.text==='string') &&
            Number.isSafeInteger(raw.photoCount) && raw.photoCount>0 &&
            Array.isArray(raw.topComments) && !raw.topComments.length &&
            !(await db.query('SELECT 1 FROM intelligence_opportunities WHERE workspace_id=$1 AND canonical_post_id=$2',
              [job.workspace_id,id])).rowCount) c.photos.push(id);
        continue;
      }
      let p;
      try { p=normalizePost(raw,source.url) } catch {
        c.invalid++;
        continue;
      }
      if (c.control && canonicalPostId(p.url)===c.control.id && p.timeVerified && p.postedAt &&
          Math.floor(Date.parse(p.postedAt)/60000)===Math.floor(Date.parse(c.control.minute)/60000))
        c.matched=true;
      if (!p.timeVerified || !p.postedAt || Date.parse(p.postedAt)>Date.now() ||
          Date.parse(p.postedAt)<job.created_at.getTime()-job.lookback_hours*3600000) {
        c.uncertain=true;
        // Preserve updates and refusals for known threads. Unknown-time first
        // sightings cannot become new leads during independent monitoring.
        if (independent && !(await db.query(
          'SELECT 1 FROM intelligence_opportunities WHERE workspace_id=$1 AND source_id=$2 AND canonical_post_id=$3',
          [job.workspace_id,source.id,canonicalPostId(p.url)])).rowCount) { c.invalid++; continue; }
      }
      // Charleston's approved scope excludes unseen pre-opening history.
      // Preserve edits and refusals on known posts and other groups' policies.
      const opening=boundaries.get(source.id)?.watch_opened_at;
      if (door && raw.facebookId===charlestonId && independent && settings.pilot_reviewed_at &&
          opening && p.timeVerified && p.postedAt &&
          Date.parse(p.postedAt)<opening.getTime() && !(await db.query(
            'SELECT 1 FROM intelligence_opportunities WHERE workspace_id=$1 AND canonical_post_id=$2',
            [job.workspace_id,canonicalPostId(p.url)])).rowCount) {
        c.excludedBeforeOpen++;
        continue;
      }
      if (await importPost(job.workspace_id, source, raw, db, job.created_at)) {
        c.added++;
        const opened=boundaries.get(source.id)?.watch_opened_at;
        if (opened && p.timeVerified && p.postedAt && Date.parse(p.postedAt)<opened.getTime()) c.beforeOpen++;
        newPosts++;
      } else c.duplicates++;
      imported++;
    }
    for (const c of counters) {
      await db.query(
        `UPDATE intelligence_run_sources SET returned=returned+$3,new_posts=new_posts+$4,duplicate_posts=duplicate_posts+$5,
   access_issue=access_issue OR $12,
   photo_ids=CASE WHEN $8 OR coverage='uncertain' THEN '{}'::text[] ELSE photo_ids || $13::text[] END,
   before_open=before_open+$14,
   rejected=rejected+$6,outside_textless=outside_textless+$11,missing_text=missing_text+$9,control_matched=CASE WHEN $10::boolean IS NULL THEN NULL ELSE coalesce(control_matched,false) OR $10 END,skipped=skipped+$7,coverage=CASE WHEN $8 THEN 'uncertain' ELSE coverage END
   WHERE run_id=$1 AND source_id=$2`,
        [job.id, c.source.id, c.returned, c.added, c.duplicates, c.invalid, c.skipped, c.uncertain, c.missingText, c.control ? c.matched : null, c.outside,c.access,c.photos,c.beforeOpen],
      );
    }
    // Unattributable failures compromise the whole batch, even on earlier pages.
    const partial =
      orphan ||
      offset + rows.length >= 500 ||
      job.error_code === 'collection_coverage_uncertain' ||
      job.error_code === 'unattributed_rows';
    let warning = orphan ? 'unattributed_rows' : partial ? 'collection_coverage_uncertain' : null;
    let settled: Parameters<typeof applyEmptyEvidence>[3];
    if (done) {
      // TheDoor verifies the entire dataset in one page. A fully attributed
      // pre-opening sample keeps the normal appointment without coverage.
      const olderOnly=counters.filter(c=>c.excludedBeforeOpen>0 && c.excludedBeforeOpen===c.returned &&
        !c.access && !c.uncertain && !c.control && c.returned<job.depth).map(c=>c.source.id);
      for(const id of olderOnly)quiet.add(id);
      const receipts = await db.query(
        `UPDATE intelligence_run_sources SET coverage=CASE
     WHEN skipped>0 OR NOT(source_id=ANY($2::uuid[])) THEN 'paused'
     WHEN access_issue OR rejected>0 THEN 'invalid' WHEN returned>=$3 THEN 'limited'
     WHEN $4 OR control_matched IS FALSE OR coverage='uncertain' OR source_id=ANY($5::uuid[]) THEN 'uncertain'
     WHEN returned=0 THEN 'empty' WHEN returned=outside_textless THEN 'uncertain' ELSE 'covered' END
     WHERE run_id=$1 RETURNING source_id,coverage,returned`,
        [job.id, [...authorized], job.depth, partial,olderOnly],
      );
      const covered = receipts.rows.filter((r) => r.coverage === 'covered').map((r) => r.source_id);
      if(independent && !partial && (covered.length===sources.length-1 ||
        (offset===0 && covered.length>0 && receipts.rows.every(r=>r.coverage==='covered'||r.coverage==='empty'))))
        settled=receipts.rows;
      if(independent && !partial && offset===0 && authorized.size===sources.length &&
         counters.every(c=>!c.access && !c.skipped && !c.uncertain && c.returned<job.depth &&
           c.invalid===c.missingPrivacy && !c.outside) &&
         counters.filter(c=>c.invalid>0).length===1) {
        const isolated=counters.find(c=>c.invalid===1);
        if(isolated?.returned===1)settled=receipts.rows.map(r=>({...r,quarantined:r.source_id===isolated.source.id}));
      }
      if (receipts.rows.some((r) => r.coverage === 'invalid')) warning = 'some_rows_rejected';
      else if (!warning && covered.length !== sources.length) warning = 'collection_coverage_uncertain';
      await db.query(
        `UPDATE intelligence_run_sources SET covered_at=now() WHERE run_id=$1 AND coverage='covered'`,
        [job.id],
      );
      // Grant one deferred fresh watch after a narrowly identified photo gap.
      // Missing text, access errors, lost pages or an old known thread alone
      // cannot qualify. Do not carry this right into observations or pilots.
      if (!door && settings.pilot_reviewed_at && settings.adaptive && job.requested_since && !partial) {
        await db.query(`UPDATE intelligence_run_sources x SET recovery_after=
          now()+greatest(35,x.cadence_minutes)*interval '1 minute'
          FROM intelligence_sources g,intelligence_spend sp
          WHERE x.run_id=$1 AND x.source_id=g.id AND sp.id=$2
            AND g.workspace_id=$3 AND g.watch_opened_at<=g.last_dispatch_at AND g.last_dispatch_at=(SELECT created_at FROM intelligence_runs WHERE id=$1)
            AND g.coverage_hold IS NULL AND x.recovery_of IS NULL
            AND g.approved_until>now()+greatest(35,x.cadence_minutes)*interval '1 minute'
            AND sp.observation_id IS NULL AND sp.actual_micros>0
            AND x.coverage='invalid' AND NOT x.access_issue AND x.control_matched IS NULL
            AND x.returned<$4 AND x.rejected=cardinality(x.photo_ids) AND x.rejected>0
            AND x.rejected=x.missing_text AND NOT EXISTS (
              SELECT 1 FROM intelligence_opportunities o WHERE o.workspace_id=$3 AND o.canonical_post_id=ANY(x.photo_ids)
            )`,[job.id,job.spend_id,job.workspace_id,job.depth]);
      }
      // Only an attributed, completed older sample keeps its regular next
      // slot. Never close the empty window or issue a legacy recovery token.
      const continuing:string[]=[];
      if(door && !partial && !job.error_code && quiet.size){
        const ok=await db.query(`SELECT x.source_id FROM intelligence_run_sources x
          JOIN intelligence_sources g ON g.id=x.source_id
          WHERE x.run_id=$1 AND x.source_id=ANY($2::uuid[]) AND (x.coverage='empty'
            OR (x.coverage='uncertain' AND x.source_id=ANY($4::uuid[])))
          AND x.cadence_minutes=25 AND ((g.coverage_hold IS NULL AND x.recovery_of IS NULL)
            OR (x.recovery_of=g.coverage_hold AND g.thedoor_approved_at IS NOT NULL))
          AND NOT EXISTS(SELECT 1 FROM intelligence_opportunities o WHERE o.source_id=g.id
            AND o.workspace_id=g.workspace_id AND o.time_verified AND o.posted_at BETWEEN x.since_at AND $3)`,
            [job.id,[...quiet],job.created_at,olderOnly]);
        continuing.push(...ok.rows.map(r=>r.source_id));
      }
      // Isolate bad receipts without changing grants or erasing prior watermarks.
      // Unknown attribution or batch truncation affects every member.
      if (independent) {
        await db.query(`UPDATE intelligence_sources g SET coverage_hold=CASE WHEN x.recovery_of=g.coverage_hold AND (x.coverage='covered' OR g.id=ANY($3::uuid[]))
            THEN NULL ELSE x.run_id END,
            next_due_at=greatest(g.next_due_at,x.recovery_after)
          FROM intelligence_run_sources x JOIN intelligence_runs r ON r.id=x.run_id
          WHERE x.run_id=$1 AND g.workspace_id=r.workspace_id AND g.id=x.source_id
            AND g.last_dispatch_at=r.created_at
            AND (x.recovery_of IS NOT NULL OR (NOT (g.id=ANY($3::uuid[])) AND
              ($2 OR x.coverage NOT IN ('covered','limited') OR (x.coverage='limited' AND r.depth>=100))))`,
          [job.id,partial,continuing]);
      }
      // A successful but clipped result calls for one deeper window soon.
      // Never accelerate a provider failure, charge warning or max-depth run.
      if (job.requested_since && !partial && job.depth < 100) {
        await db.query(
          `UPDATE intelligence_sources g SET next_due_at=least(next_due_at,now()+interval '5 minutes')
          FROM intelligence_run_sources x WHERE x.run_id=$1 AND x.source_id=g.id AND x.coverage='limited' AND g.workspace_id=$2`,
          [job.id, job.workspace_id],
        );
      }
      // Watermark is the start, never completion. Persist it with the final page.
      await db.query(
        `UPDATE intelligence_sources g SET checkpoint_at=r.created_at FROM intelligence_runs r
    WHERE r.id=$1 AND g.id=ANY($2::uuid[]) AND g.workspace_id=r.workspace_id AND g.last_dispatch_at=r.created_at
    AND (g.checkpoint_at IS NULL OR g.checkpoint_at<r.created_at)`,
        [job.id, covered],
      );
      if (settings.adaptive && settings.pilot_reviewed_at && !partial && covered.length && total>=5)
        await promoteNextSlot(db,job.workspace_id,{run:job.id});
    }
    await db.query(
      `UPDATE intelligence_runs SET dataset_total=$9,item_offset=item_offset+$3,imported=imported+$4,status=$5,error_code=coalesce($6,error_code),
   new_posts=coalesce(new_posts,0)+$7,duplicate_posts=coalesce(duplicate_posts,0)+$8,lease_until=NULL,updated_at=now()
   WHERE id=$1 AND lease_token=$2`,
      [
        job.id,
        job.token,
        rows.length,
        imported,
        done ? 'completed' : 'importing',
        warning,
        newPosts,
        imported - newPosts,
        total,
      ],
    );
    if(door && done && independent && settings.pilot_reviewed_at && settings.adaptive && !partial &&
       !job.error_code && warning==='some_rows_rejected'){
      for(const c of counters)if(c.missingText && c.invalid===c.missingText && !c.access && !c.uncertain && !c.skipped)
        await retainMixedText(db,job,c.source,rows);
    }
    if (!door && done && log && warning && independent) await applyEmptyEvidence(db,job,log,settled);
    return !done;
  });
  // Zero-row runs have no import log. Close billing first, then check
  // just this settled run even on the receipt and second-batch paths.
  if (!door && !more && total===0 && job.requested_since)
    await reviewEmptyReceipt(job.id).catch(()=>console.warn('Empty receipt review unavailable. Source hold preserved.'));
  const sample=job.source_snapshot[0];
  if(!more&&sample?.trailingPages===10&&sample.controlRun){
    // Aggregate only. A batch cost is never attributed to just one member.
    // Report after commit so diagnostics cannot affect settlement or trigger retries.
    await getDatabasePool().query(`SELECT CASE WHEN r.id=$1 THEN 10 ELSE 5 END AS pages,
      r.created_at,r.lookback_hours,r.depth,jsonb_array_length(r.source_snapshot) AS groups,
      round(extract(epoch FROM r.updated_at-r.created_at)) AS elapsed,sp.actual_micros AS batch_micros,
      x.coverage,x.access_issue,x.returned,x.new_posts,x.duplicate_posts,x.before_open,
      (SELECT count(DISTINCT o.canonical_post_id) FROM intelligence_opportunities o
        WHERE o.workspace_id=r.workspace_id AND o.source_id=x.source_id AND o.time_verified
        AND o.created_at BETWEEN r.created_at AND r.updated_at
        AND o.posted_at BETWEEN greatest(x.since_at,o.created_at-interval '120 minutes') AND o.created_at) AS recent
      FROM intelligence_runs r JOIN intelligence_run_sources x ON x.run_id=r.id
      JOIN intelligence_spend sp ON sp.id=r.spend_id
      WHERE r.workspace_id=$2 AND x.source_id=$3 AND r.id IN ($1,$4) ORDER BY pages`,
      [job.id,job.workspace_id,sample.id,sample.controlRun])
      .then(result=>console.info('Trailing page sample',JSON.stringify(result.rows)))
      .catch(()=>console.warn('Trailing page summary unavailable'));
  }
  return more;
}

export async function collect(resume?:string,pending?:(id:string)=>void,dispatch?:{
  after?:string; started:(job:Job)=>void; resumed?:(job:Job)=>void;
}) {
  if (!resume && !dispatch?.after) {
    await reconcile();
    await reviewMixedText().catch(()=>console.warn('Mixed receipt review unavailable. Original hold retained.'));
    await reviewRestrictedNotice(true).catch(()=>console.warn('Private link review unavailable. Original holds retained.'));
    await reviewRestrictedNotice().catch(()=>console.warn('Credential notice review unavailable. Original holds retained.'));
  }
  let until = Date.now() + 30000;
  let recheckRunning = false;
  for (let step = 0; step < 7; step++) {
    const job = await transaction((db) => lease(db, resume, resume ? undefined : dispatch?.after));
    if (!job) return !!resume;
    try {
      if (job.status === 'starting') {
        if (!await withinObservation(getDatabasePool(),job.spend_id)) {
          await transaction(async db=>{
            await lockSettings(db,job.workspace_id);
            const skipped=await db.query(`UPDATE intelligence_runs SET status='failed',error_code='observation_closed',
              lease_until=NULL WHERE id=$1 AND lease_token=$2 AND status='starting'`,[job.id,job.token]);
            if(skipped.rowCount)await db.query('UPDATE intelligence_spend SET reserved_micros=0,actual_micros=0 WHERE id=$1',[job.spend_id]);
          });
          return true;
        }
        dispatch?.started(job);
        const targets=job.source_snapshot.map(({url,scope})=>({url,scope}));
        const r = await startCollection(targets, windowFor(job) ?? job.lookback_hours);
        if (((isDoor(job)||r?.actId) && r.actId !== actorFor(job)) || !providerId(r?.id) || !providerId(r?.defaultDatasetId))
          throw Error('invalid_provider_identity');
        await getDatabasePool().query(
          `UPDATE intelligence_runs SET provider_id=$2,dataset_id=$3,status='running',
     start_receipt='accepted',lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_token=$4 AND status IN ('starting','unknown')`,
          [job.id, r.id, r.defaultDatasetId, job.token],
        );
        if (!['SUCCEEDED', 'FAILED', 'TIMED-OUT', 'ABORTED'].includes(r.status)) {
          if (!job.requested_since || !['READY', 'RUNNING'].includes(r.status) || Date.now() + 4000 >= until)
            return true;
          // Continue only the acknowledged run. lease(db, resume) cannot start a POST.
          resume = job.id;
          // A 22s actor plus the 10s billing delay exceeds the normal 30s pass.
          // Only this accepted adaptive run gets eight additional seconds.
          until += 8000;
          recheckRunning = true;
          await new Promise((resolve) => setTimeout(resolve, 4000));
          continue;
        }
        // A fast finish may still carry preliminary billing. Give it a chance
        // to settle within this cron call, then read the authenticated run.
        const delay = Date.parse(r.finishedAt) + 10100 - Date.now();
        if (job.requested_since && delay > 0 && delay <= 10100 && Date.now() + delay < until) {
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      } else {
        if (!providerId(job.provider_id) || !providerId(job.dataset_id))
          throw Error('invalid_provider_identity');
        // Give the normal scheduler a candidate only. No receipt request can
        // open another batch. The separate after request must prove settlement.
        if (!resume && !dispatch?.after && step===0) dispatch?.resumed?.(job);
        if (
          !(job.status === 'running'
            ? await poll(job, resume && job.requested_since ? until : 0, recheckRunning, pending)
            : await page(job))
        )
          return true;
      }
      if (!job.requested_since || Date.now() > until) return true;
      resume = job.id;
    } catch (error) {
      await failure(job, error);
      return true;
    }
  }
  return true;
}
