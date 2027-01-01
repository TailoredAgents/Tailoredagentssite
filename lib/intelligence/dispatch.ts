import { recoverable, rejectedAppointment } from './recovery';
import { doorScope } from './contract';
import { doorHold, grantCondition, selectedScope, type Target } from './thedoor';
import { confirmedBurst } from './promote';
import { twoSlots } from './serial-slots';
import { requesterDeclined } from './refusal';
import type { PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';
import { reserve } from './service';
import { collectionHours, collectionWindowOpen, nextCollectionAt } from './collection-policy';
import { adaptiveDecision, regularWatch, slotBatch, collectionHold, coveredPace, priorityWatches, staffed } from './adaptive';
import { budgetWorkspace } from './allowance';
import { comparisonWindow,matchingControl } from './trailing-pages';

export type Source = Target & { id: string; trailingPages?:10; controlRun?:string };
export type Job = {
  id: string;
  workspace_id: string;
  spend_id: string;
  source_snapshot: Source[];
  status: string;
  token: string;
  provider_id: string;
  dataset_id: string;
  build_ref: string | null;
  item_offset: number;
  dataset_total: number | null;
  created_at: Date;
  requested_since: Date | null;
  lookback_hours: number;
  depth: number;
  hold_micros: number;
  error_code: string | null;
  read_failures: number;
  price_probe: { signature?: string | null; reads: number; datasetItems?: number | null } | null;
};
export function windowFor(job: Job) {
  return job.requested_since
    ? {
        since: job.requested_since.toISOString(),
        hours: job.lookback_hours,
        depth: job.depth,
        holdMicros: job.hold_micros,
        ...(job.source_snapshot.length===1 && job.source_snapshot[0].trailingPages===10
          ?{trailingPages:10 as const}:{}),
      }
    : undefined;
}
const cleanWatch = `g.coverage_hold IS NULL AND g.archived_at IS NULL
    AND g.last_dispatch_at=g.checkpoint_at AND g.last_dispatch_at>=g.watch_opened_at
    AND EXISTS (SELECT 1 FROM intelligence_run_sources x JOIN intelligence_runs r ON r.id=x.run_id
      JOIN intelligence_spend cost ON cost.id=r.spend_id AND cost.workspace_id=r.workspace_id
      WHERE x.source_id=g.id AND r.workspace_id=g.workspace_id AND r.created_at=g.last_dispatch_at
        AND r.source_snapshot @> jsonb_build_array(jsonb_build_object('id',g.id,'url',g.url))
        AND r.status='completed' AND r.start_receipt='accepted' AND r.provider_status='SUCCEEDED'
        AND r.item_offset=r.dataset_total AND r.requested_since IS NOT NULL
        AND x.coverage='covered' AND x.returned>0 AND NOT x.access_issue AND x.rejected=0 AND x.skipped=0
        AND cost.observation_id IS NULL AND cost.actual_micros>0 AND cost.actual_micros=cost.reserved_micros
        AND cost.actual_micros<=r.hold_micros)`;

// A slower appointment can already exist at rollout or on the first clean
// read after recovery. Shorten only an ordinary appointment in this watch.
// Never move a due check later, issue a lease, or touch a receipt here.
async function alignPriority(db:PoolClient) {
  await db.query(`WITH active AS (
    SELECT s.workspace_id,s.expanded_budget FROM intelligence_settings s JOIN workspaces w ON w.id=s.workspace_id
    WHERE s.workspace_id=$1 AND w.status='active' AND s.enabled AND s.adaptive AND NOT s.alerts_enabled
      AND s.provider_block IS NULL AND s.pilot_reviewed_at IS NOT NULL
      AND (s.expanded_budget OR extract(hour FROM now() AT TIME ZONE 'America/New_York') BETWEEN 9 AND 21)
      AND NOT EXISTS (SELECT 1 FROM intelligence_observations WHERE workspace_id=$1 AND closed_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM intelligence_runs WHERE workspace_id=$1 AND status IN ('starting','running','importing','unknown'))
    FOR UPDATE OF s SKIP LOCKED
  ) UPDATE intelligence_sources g SET next_due_at=g.last_dispatch_at+make_interval(mins=>p.minutes)
    FROM active a, jsonb_to_recordset(CASE WHEN a.expanded_budget THEN '[{"minutes":25}]'::jsonb ELSE $2::jsonb END) p(url text,tier text,minutes int)
    WHERE g.workspace_id=a.workspace_id AND g.enabled AND g.approval_ref IS NOT NULL
      AND (a.expanded_budget OR (g.url=p.url AND g.tier=p.tier)) AND g.approved_until>now()
      AND g.last_dispatch_at BETWEEN now()-interval '6 hours' AND now()
      AND (g.restart_since IS NULL OR g.restart_since<=g.last_dispatch_at)
      AND (g.cadence_minutes IN (60,180) OR (a.expanded_budget AND g.cadence_minutes IN (30,360))) AND g.next_due_at>now()
      AND g.next_due_at>g.last_dispatch_at+make_interval(mins=>p.minutes)
      AND g.next_due_at BETWEEN g.last_dispatch_at+make_interval(mins=>g.cadence_minutes)-interval '5 minutes'
        AND g.last_dispatch_at+make_interval(mins=>g.cadence_minutes)+interval '2 minutes'
      AND ${cleanWatch}`,[budgetWorkspace,JSON.stringify(priorityWatches)]);
}
export async function lease(db: PoolClient, resume?: string, after?: string): Promise<Job | undefined> {
  if (after && (resume || process.env.LEAD_INTELLIGENCE_SECOND_BATCH !== 'true')) return;
  const token = randomUUID();
  // Terminal billing must still be read after pause. Imports require active processing.
  const active = after ? undefined : (
    await db.query(
      `SELECT r.* FROM intelligence_runs r JOIN intelligence_settings s ON s.workspace_id=r.workspace_id
 JOIN workspaces w ON w.id=r.workspace_id WHERE (r.status='running' OR (r.status='importing' AND s.enabled AND w.status='active'))
 AND (r.lease_until IS NULL OR r.lease_until<now()) AND ($1::uuid IS NULL OR r.id=$1)
 ORDER BY r.updated_at LIMIT 1 FOR UPDATE OF r SKIP LOCKED`,
      [resume ?? null],
    )
  ).rows[0];
  if (active) {
    await db.query(
      "UPDATE intelligence_runs SET lease_token=$2,lease_until=now()+interval '2 minutes' WHERE id=$1",
      [active.id, token],
    );
    return { ...active, token };
  }
  // A continuation must never initiate a second paid POST.
  if (resume || !process.env.APIFY_API_TOKEN?.trim()) return;
  const scope=selectedScope(),door=scope===doorScope;
  if (!door && !after && twoSlots(budgetWorkspace)) await alignPriority(db);
  const s = (
    await db.query(`SELECT s.* FROM intelligence_settings s JOIN workspaces w ON w.id=s.workspace_id AND w.status='active'
 WHERE s.enabled AND s.provider_block IS NULL AND (s.adaptive OR s.next_run_at<=now())
 AND ($1::uuid IS NULL OR EXISTS (SELECT 1 FROM intelligence_runs prev WHERE prev.workspace_id=s.workspace_id AND prev.id=$1))
 AND EXISTS(SELECT 1 FROM intelligence_sources g WHERE g.workspace_id=s.workspace_id AND g.enabled AND g.archived_at IS NULL AND ${grantCondition('g')} AND (g.coverage_hold IS NULL OR (s.adaptive AND s.pilot_reviewed_at IS NOT NULL AND ${recoverable('g')}))
   AND g.approval_ref IS NOT NULL AND g.approved_until>now() AND (NOT s.adaptive OR g.next_due_at<=now()))
 AND NOT EXISTS(SELECT 1 FROM intelligence_runs r WHERE r.workspace_id=s.workspace_id AND r.status IN ('starting','running','importing','unknown'))
 ORDER BY s.collection_checked_at NULLS FIRST LIMIT 1 FOR UPDATE OF s SKIP LOCKED`,[after ?? null])
  ).rows[0];
  if (!s) return;
  const now = new Date(),
    ws = s.workspace_id;
  // Recheck under the workspace lock. A replay of either request must not
  // spend again. Never use a receipt continuation as a new start.
  const paired = twoSlots(ws) && s.adaptive && s.pilot_reviewed_at && !s.alerts_enabled &&
    !(await db.query('SELECT 1 FROM intelligence_observations WHERE workspace_id=$1 AND closed_at IS NULL',[ws])).rowCount;
  if (after && !paired) return;
  if(door&&(!paired||!s.expanded_budget))return;
  if (paired) {
    // A normal tick may finish the preceding tick's accepted run. Count that
    // exact completion as the first slot only for a signed follow-up. A new
    // start in this tick defeats any replay of that follow-up under the lock.
    const recent=await db.query(`SELECT r.id, r.status='completed' AND r.provider_status='SUCCEEDED'
      AND r.requested_since IS NOT NULL AND sp.observation_id IS NULL
      AND sp.actual_micros>0 AND sp.actual_micros<=r.hold_micros
      AND sp.reserved_micros=sp.actual_micros AND (r.error_code IS NULL OR
        r.error_code IN ('some_rows_rejected','collection_coverage_uncertain')) AS settled
      FROM intelligence_runs r JOIN intelligence_spend sp ON sp.id=r.spend_id
      CROSS JOIN (SELECT date_bin(interval '5 minutes',now(),timestamptz 'epoch') AS opening) slot
      WHERE r.workspace_id=$1 AND (r.created_at>=slot.opening OR (
        $2::boolean AND r.created_at>=slot.opening-interval '5 minutes' AND r.updated_at BETWEEN slot.opening AND now()
        AND r.start_receipt='accepted' AND r.provider_id IS NOT NULL AND r.status='completed'
        AND r.dataset_total=r.item_offset AND r.error_code IS NULL
        AND EXISTS (SELECT 1 FROM intelligence_run_sources x JOIN intelligence_sources g ON g.id=x.source_id
          WHERE x.run_id=r.id AND g.workspace_id=r.workspace_id AND g.last_dispatch_at=r.created_at
            AND x.coverage='covered' AND NOT x.access_issue)
      )) LIMIT 2`,[ws,!!after]);
    if (after ? recent.rows.length!==1 || recent.rows[0].id!==after || !recent.rows[0].settled
              : recent.rows.length>0) return;
  }
  await db.query(
    `UPDATE intelligence_settings SET next_run_at=$2,collection_checked_at=now(),collection_block_reason=NULL WHERE workspace_id=$1`,
    [ws, s.adaptive ? now : nextCollectionAt(now, s.interval_minutes)],
  );
  async function block(reason: string) {
    await db.query('UPDATE intelligence_settings SET collection_block_reason=$2 WHERE workspace_id=$1', [
      ws,
      reason,
    ]);
  }
  if (!s.adaptive && !collectionWindowOpen(now, s.interval_minutes)) {
    await block('outside_schedule');
    return;
  }
  const pilot = !s.pilot_reviewed_at;
  const pair: string[] | null = pilot ? s.batch_sources : null;
  const cohort=pair?.length===6;
  if(cohort && (!staffed(now)||now>=s.batch_until||!s.previous_pair||pair.filter(id=>s.cohort_controls?.[id]).length<2)){
    await block('batch_pair_not_ready');
    return;
  }
  const independent=cohort && s.independent_sources;
  if(cohort && !independent && Object.values(s.cohort_controls).some(control=>Date.parse((control as {minute:string}).minute)<now.getTime()-59*60000)) {
    await block('batch_receipt_review');
    return;
  }
  if (pilot) {
    const counts = (
      await db.query(
        `SELECT count(*) starts,
   (SELECT count(DISTINCT id) FROM (
     SELECT x.source_id id FROM intelligence_run_sources x JOIN intelligence_runs r ON r.id=x.run_id WHERE r.workspace_id=$1 AND x.since_at IS NOT NULL
     UNION ALL SELECT id FROM intelligence_sources WHERE workspace_id=$1 AND enabled AND approved_until>now()
   ) u) groups FROM intelligence_runs r WHERE workspace_id=$1 AND EXISTS(SELECT 1 FROM intelligence_run_sources a WHERE a.run_id=r.id AND a.since_at IS NOT NULL)`,
        [ws],
      )
    ).rows[0];
    if (Number(counts.starts) >= (cohort ? 12 : pair ? 9 : 6) || (!pair && Number(counts.groups) > 3 && Number(counts.starts) > 0)) {
      await db.query("UPDATE intelligence_settings SET provider_block='pilot_review' WHERE workspace_id=$1", [ws]);
      return;
    }
    if (!pair && Number(counts.groups) > 3) {
      await block('pilot_group_limit');
      return;
    }
    if (pair) {
      // A partial batch is allowed only after the complete initial dispatch.
      // Settlement and unattributable failures remain group-wide gates.
      const unsafe = await db.query(`SELECT 1 WHERE EXISTS (
        SELECT 1 FROM intelligence_spend WHERE workspace_id=$1 AND created_at >= $2
          AND actual_micros IS NULL AND reserved_micros>0
      ) OR EXISTS (
        SELECT 1 FROM intelligence_runs r WHERE r.workspace_id=$1 AND r.created_at >= $2
          AND (r.status<>'completed' OR
            CASE WHEN $4 THEN
              coalesce(r.error_code,'') NOT IN ('','some_rows_rejected','collection_coverage_uncertain')
              OR (SELECT count(*) FROM intelligence_run_sources x WHERE x.run_id=r.id
                  AND x.source_id=ANY($3::uuid[]) AND x.coverage IS NOT NULL)<>jsonb_array_length(r.source_snapshot)
            ELSE r.error_code IS NOT NULL OR
              (SELECT count(*) FROM intelligence_run_sources x WHERE x.run_id=r.id
                AND x.source_id=ANY($3::uuid[]) AND x.coverage='covered')<>cardinality($3::uuid[]) END)
      )`,[ws,s.batch_started_at,pair,independent]);
      if (unsafe.rowCount) {
        await block('batch_receipt_review');
        return;
      }
    }
  }
  // The ongoing TA watch uses one policy. Pilots and observations retain
  // their approved plans. Only a clipped last read needs a deeper batch.
  const regular = paired && s.expanded_budget && (door||!comparisonWindow(now));
  const due = (
    await db.query(
      `WITH due AS MATERIALIZED (
   SELECT g.*,
   CASE WHEN g.coverage_hold IS NOT NULL AND g.thedoor_approved_at IS NOT NULL THEN (${rejectedAppointment('g')}) END rejected_start,
   ($6::boolean AND ${cleanWatch}) AS clean_watch,
   EXISTS (SELECT 1 FROM intelligence_run_sources x WHERE x.run_id=g.coverage_hold
     AND x.source_id=g.id AND x.empty_review='filtered') AS filtered_recovery
   FROM intelligence_sources g WHERE workspace_id=$1 AND enabled AND archived_at IS NULL AND approval_ref IS NOT NULL AND approved_until>now()
   AND ${grantCondition('g')} AND (coverage_hold IS NULL OR ($4 AND ${recoverable('g')}))
   AND ($5::uuid IS NULL OR NOT EXISTS(SELECT 1 FROM intelligence_run_sources prior WHERE prior.run_id=$5 AND prior.source_id=g.id))
   AND (NOT $2 OR next_due_at<=now()) ORDER BY CASE WHEN $2 THEN next_due_at END,last_dispatch_at NULLS FIRST,CASE tier WHEN 'fast' THEN 0 WHEN 'standard' THEN 1 ELSE 2 END,id
   LIMIT ${regular ? '$3::integer' : '100'} FOR UPDATE
 ) ${regular ? `SELECT g.*, coalesce((SELECT r.depth FROM intelligence_run_sources x
   JOIN intelligence_runs r ON r.id=x.run_id WHERE x.source_id=g.id AND r.workspace_id=g.workspace_id
   AND r.created_at=g.last_dispatch_at AND x.coverage='limited' AND r.status='completed'
   AND r.provider_status='SUCCEEDED' AND NOT x.access_issue LIMIT 1),0) AS clipped_depth
   FROM due g` : `SELECT g.*,m.*,q.* FROM due g
 LEFT JOIN LATERAL (
   SELECT count(*) FILTER(WHERE x.coverage='covered') verified,
   count(DISTINCT (r.created_at AT TIME ZONE 'America/New_York')::date) FILTER(WHERE x.coverage='covered') covered_days,
   extract(epoch FROM (max(r.created_at) FILTER(WHERE x.coverage='covered') -
     min(r.created_at) FILTER(WHERE x.coverage='covered')))/3600 span_hours,
   bool_or(${confirmedBurst}) surge,
   count(*) FILTER(WHERE x.coverage='empty') empty,
   sum(x.new_posts-x.before_open) FILTER(WHERE x.coverage='covered') fresh,
   max(x.returned) FILTER(WHERE r.created_at>=now()-interval '24 hours') peak,
   bool_or(x.coverage='limited' AND r.created_at>=now()-interval '6 hours') clipped
   FROM intelligence_run_sources x JOIN intelligence_runs r ON r.id=x.run_id
   WHERE x.source_id=g.id AND r.workspace_id=g.workspace_id
     AND r.created_at>=greatest(g.watch_opened_at,now()-interval '7 days')
 ) m ON true LEFT JOIN LATERAL (
   SELECT count(*) FILTER(WHERE qualified) useful,
   bool_or(qualified AND o.event_at>=now()-interval '60 minutes') recent_need,
   count(*) FILTER(WHERE EXISTS(SELECT 1 FROM intelligence_sales_events e WHERE e.workspace_id=o.workspace_id AND e.opportunity_id=o.id AND e.kind IN ('replied','booked','met','converted'))) conversations
   FROM intelligence_opportunities o CROSS JOIN LATERAL (SELECT
     o.score>=$3 AND o.qualification_status='completed' AND o.status NOT IN ('dismissed','converted')
     AND o.event_at BETWEEN greatest(g.watch_opened_at,now()-interval '7 days') AND now()
     AND NOT ${requesterDeclined} AND o.qualification->'assessment'->>'postPurpose' IN ('owner_need','referral_need','partnership_request') AS qualified) signal
   WHERE o.workspace_id=g.workspace_id AND o.source_id=g.id AND greatest(o.created_at,o.event_at)>=now()-interval '7 days'
 ) q ON true`} ORDER BY CASE WHEN $2 THEN g.next_due_at END,g.last_dispatch_at NULLS FIRST,CASE tier WHEN 'fast' THEN 0 WHEN 'standard' THEN 1 ELSE 2 END,g.id`,
      [ws, s.adaptive, regular ? 100 : s.minimum_score, !!s.adaptive && !pilot, after ?? null, !!paired && !regular],
    )
  ).rows;
  const boundary=new Date(now.getTime()-30*60000);
  const subsequent=independent && (await db.query(
    'SELECT 1 FROM intelligence_runs WHERE workspace_id=$1 AND created_at>=$2 LIMIT 1',
    [ws,s.batch_started_at])).rowCount===1;
  const plans = due.filter(g=>{
    const control=independent && s.cohort_controls[g.id];
    return !control || Date.parse(control.minute)>=now.getTime()-59*60000;
  }).map((g) => ({
    id: String(g.id),
    url: String(g.url),
    checkpoint: g.checkpoint_at as Date | null,
    recoveryOf: (g.rejected_start ?? g.coverage_hold) as string | null,
    // A mixed text window resumes after its recorded gap, with no credit
    // for that interval. Preserve it on the following receipt.
    resumeFrom: (g.restart_since && (!g.last_dispatch_at || (door && +g.restart_since===+g.last_dispatch_at))
      ? g.checkpoint_at ?? g.first_window_at : null) as Date | null,
    ...(regular ? regularWatch({
      checkpoint:g.checkpoint_at, first:g.first_window_at,
      restart:g.coverage_hold ? boundary : g.restart_since,
    },now,g.clipped_depth) : adaptiveDecision(
      {
        tier: g.tier,
        // Preserve requested windows, depth and source-specific cooldowns.
        alignSlot: !!g.clean_watch,
        coveredPace: g.clean_watch ? coveredPace(g.url,g.tier) : undefined,
        core: g.research_rank != null,
        verified: Number(g.verified),
        coveredDays: Number(g.covered_days),
        spanHours: Number(g.span_hours),
        surge: !!g.surge,
        recentNeed: !!g.recent_need,
        // Filtered receipts already enforce their cooldown. Plan the normal
        // cadence in case this prospective check finally returns activity.
        empty: g.filtered_recovery ? 0 : Number(g.empty),
        newPosts: Number(g.fresh),
        peak: Number(g.peak),
        clipped: !!g.clipped,
        useful: Number(g.useful),
        conversations: Number(g.conversations),
        checkpoint: g.checkpoint_at,
        first: g.first_window_at,
        restart: g.coverage_hold ? boundary : cohort && (!g.restart_since || g.restart_since<boundary) ? boundary : g.restart_since,
      },
      now,
    )),
  }));
  // Recovery opens a new window. The missed interval remains measurable even
  // if the earlier scan was the first one and had no covered checkpoint.
  for (const plan of plans) if (plan.recoveryOf) {
    const prior = due.find(row => row.id === plan.id)!;
    plan.gapFrom = prior.checkpoint_at ?? prior.first_window_at;
    plan.gap = true;
  }
  const invalid = plans.filter((p) => p.invalid);
  if (s.adaptive && invalid.length) {
    await db.query(
      "UPDATE intelligence_sources SET next_due_at=now()+interval '6 hours' WHERE id=ANY($1::uuid[])",
      [invalid.map((p) => p.id)],
    );
  }
  if(cohort){
    // A new authorization opens a fresh monitoring window. Mark any gap
    // explicitly and do not advance the original checkpoint until covered.
    for (const plan of plans) {
      if (plan.checkpoint && plan.checkpoint<boundary && plan.since===boundary) {
        plan.gapFrom=plan.checkpoint;
        plan.gap=true;
      }
      plan.depth=Math.max(32,plan.depth);
    }
  }
  const ready = plans.filter(p=>!p.invalid);
  if (after && !ready.length) return;
  const selected = s.adaptive ? slotBatch(ready,now,!pilot,paired ? (after ? 'oldest' : 'fast') : undefined) : plans.slice(0, 25);
  if (pair && (!s.adaptive || (subsequent ? !selected.length : selected.length!==pair.length) || !selected.every(g=>pair.includes(g.id)))) {
    await block('batch_pair_not_ready');
    return;
  }
  if (!selected.length) {
    await block('invalid_checkpoint_time');
    return;
  }
  const hours = s.adaptive
    ? selected[0].hours
    : collectionHours(
        selected.map((g) => g.checkpoint),
        now,
      );

  const depth = s.adaptive ? selected[0].depth : 20;
  const ceiling=door?doorHold:collectionHold;
  let hold = s.adaptive ? ceiling(selected.length, depth) : 500000;
  let spend = await reserve(db, ws, 'collection', hold);
  while (!spend && !pair && s.adaptive && selected.length > 1) {
    selected.pop();
    hold = ceiling(selected.length, depth);
    spend = await reserve(db, ws, 'collection', hold);
  }
  if (!spend) {
    await block('allowance');
    return;
  }
  const since = s.adaptive ? new Date(Math.min(...selected.map((g) => g.since.getTime()))) : null;
  const id = randomUUID(),
    // Record the requested data contract, not an assertion of third-party rights.
    sources = selected.map(({ id, url, reason }) => ({ id, url, scope, ...(s.adaptive?{reason}:{}) }));
  if(!door&&paired&&!pilot&&s.expanded_budget&&comparisonWindow(now)&&selected.length===1&&!selected[0].gap&&
     !selected[0].recoveryOf&&due.some(g=>g.id===selected[0].id&&g.clean_watch)){
    const controlRun=await matchingControl(db,ws,selected[0]);
    if(controlRun)Object.assign(sources[0],{trailingPages:10,controlRun});
  }
  const result = await db.query(
    `INSERT INTO intelligence_runs(id,workspace_id,spend_id,source_snapshot,lease_token,lease_until,lookback_hours,new_posts,duplicate_posts,requested_since,depth,hold_micros)
 VALUES($1,$2,$3,$4::jsonb,$5,now()+interval '2 minutes',$6,0,0,$7,$8,$9) RETURNING *`,
    [id, ws, spend, JSON.stringify(sources), token, hours, since, depth, hold],
  );
  for (const g of selected) {
    const cadence = s.adaptive ? g.cadence : s.interval_minutes === 30 ? null : s.interval_minutes;
    // A resumed individual grant clears its dispatch marker until the first
    // attempt. Observations keep it and use their own first-attempt check.
    if(s.adaptive && g.resumeFrom && g.since>g.resumeFrom && !g.gapFrom)
      g.gapFrom=g.resumeFrom;
    if(g.checkpoint && g.since>g.checkpoint && !g.gapFrom){
      const first=await db.query(`SELECT 1 FROM intelligence_spend current_spend
        WHERE id=$1 AND observation_id IS NOT NULL AND NOT EXISTS (
          SELECT 1 FROM intelligence_spend p JOIN intelligence_runs r ON r.spend_id=p.id
          JOIN intelligence_run_sources x ON x.run_id=r.id
          WHERE p.observation_id=current_spend.observation_id AND x.source_id=$2)`,[spend,g.id]);
      if(first.rowCount)g.gapFrom=g.checkpoint;
    }
    await db.query(
      'INSERT INTO intelligence_run_sources(run_id,source_id,since_at,cadence_minutes,gap_from,recovery_of) VALUES($1,$2,$3,$4,$5,$6)',
      [
        id,
        g.id,
        s.adaptive ? g.since : new Date(now.getTime() - hours * 3600000),
        cadence,
        s.adaptive ? g.gapFrom : null,
        g.recoveryOf,
      ],
    );
    await db.query(
      `UPDATE intelligence_sources SET last_dispatch_at=now(),cadence_minutes=$2,scan_depth=$3,
    first_window_at=coalesce(first_window_at,$4),next_due_at=$5,
    restart_since=CASE WHEN $6 THEN $4 ELSE restart_since END,
    coverage_hold=coalesce($7::uuid,coverage_hold) WHERE id=$1`,
      [
        g.id,
        cadence,
        depth,
        s.adaptive ? g.since : null,
        s.adaptive ? g.nextDue : nextCollectionAt(now, s.interval_minutes),
        s.adaptive && g.gap,
        g.recoveryOf,
      ],
    );
  }
  return { ...result.rows[0], token };
}
