import {grantCondition} from './thedoor';
import type { PoolClient } from 'pg';
import { recoverable } from './recovery';
import { holidayActive, holidayPeriod } from './holiday';
import { getTwilioConfiguration } from '@/lib/twilio/config';
import { freshnessBlock, opportunityAlertText } from './freshness';
import { metrics } from './metrics';
import { collectionHold, monitoringWindow } from './adaptive';
import { collectionCapacity } from './capacity';
import { twoSlots } from './serial-slots';
import { requesterDeclined } from './refusal';
import { grokStatus } from './grok-handoff';
import { allowanceDecision, REVIEW_PROTECTION, ALERT_PROTECTION, type Allowance } from './allowance';

type Settings = { enabled: boolean; alerts_enabled: boolean; minimum_score: number };
type Gate = {
  block: string | null;
  today: number;
  budget: string | null;
  enabledSources: string[];
  baseUrl: string;
};
type AlertOpportunity = {
  id: string;
  source_id: string;
  qualification_status: string;
  watch_opened_at?: Date | string | null;
  source_held?: boolean;
  error_code?: string|null;
  event_at?: Date | string | null;
  handled_at?: Date | string | null;
  comments?: { id: string; url: string }[];
  qualification: {
    category: string;
    title: string;
    assessment?: {
      postPurpose?: string;
      sourceCommentId?: string | null;
      problem?: string;
      buyingIntent?: number;
    };
  } | null;
  score: number | null;
  status: string;
  created_at: string | Date;
  draft: string;
  post_url: string;
  alert_status: string | null;
};
export function explainAlert(o: AlertOpportunity, gate: Gate, s: Settings, now = Date.now()) {
  if (o.alert_status)
    return `SMS ${o.alert_status}${o.alert_status === 'unknown' ? ' — delivery is uncertain; no automatic resend' : ''}`;
  if (o.qualification_status === 'failed') {
    const labels: Record<string,string> = {
      review_timeout:'request timed out', review_http:'provider unavailable', review_transport:'response unavailable',
      review_incomplete:'incomplete response', review_output_invalid:'invalid assessment',
      qualification_unknown:'outcome unknown',
    };
    return 'AI review failed · '+(labels[o.error_code??'']??'reason unavailable')+' · no automatic retry';
  }
  if (o.source_held) return 'Coverage is on hold for this group';
  if (o.watch_opened_at && o.event_at && new Date(o.event_at)<new Date(o.watch_opened_at))
    return 'This event predates the current watch';
  if (o.qualification_status !== 'completed') return 'Waiting for AI review';
  if (o.qualification?.category === 'irrelevant') return 'AI marked this post irrelevant';
  if (o.score === null || o.score < s.minimum_score)
    return `Below the saved ${s.minimum_score} priority threshold`;
  if (o.handled_at || !['new', 'reviewing'].includes(o.status)) return 'Already handled or dismissed';
  const ageBlock = freshnessBlock(o, now);
  if (ageBlock) return ageBlock;
  if (!gate.enabledSources.includes(o.source_id))
    return 'This group is paused or lacks current public collection approval';
  if (gate.block) return gate.block;
  if (gate.today >= 5) return 'Five-alert daily limit reached (Eastern time)';
  if (opportunityAlertText(o, gate.baseUrl, now).length > 600)
    return 'Alert text exceeds the supported message length';
  if (gate.budget) return gate.budget;
  return 'Eligible now; waiting for the next worker pass (not yet sent)';
}
const iso = (value: unknown) => (value ? new Date(value as string).toISOString() : null);
const numberFields = <K extends string>(row: Record<string, unknown>, keys: K[]) =>
  Object.fromEntries(keys.map((k) => [k, Number(row[k] ?? 0)])) as Record<K, number>;

export async function readHealth(
  db: PoolClient,
  ws: string,
  saved: Record<string, unknown> | undefined,
  s: Settings,
  allowance: Allowance,
) {
  const config = getTwilioConfiguration();
  const recipient = (
    await db.query(
      `SELECT
 EXISTS(SELECT 1 FROM workspace_memberships WHERE workspace_id=$1 AND user_id=$2 AND status='active') member,
 EXISTS(SELECT 1 FROM sms_numbers WHERE workspace_id=$1 AND account_sid=$3 AND phone=$4 AND status='active') line,
 EXISTS(SELECT 1 FROM crm_channel_preferences WHERE workspace_id=$1 AND channel='sms' AND normalized_address=$5 AND status='blocked') blocked,
 (SELECT count(*) FROM intelligence_alerts WHERE workspace_id=$1 AND created_at>=date_trunc('day',now(),'America/New_York')) today`,
      [
        ws,
        saved?.recipient_user_id ?? null,
        config.accountSid ?? '',
        config.phoneNumber ?? '',
        saved?.recipient_phone ?? '',
      ],
    )
  ).rows[0];
  const enabledSources = (
    await db.query(
      `SELECT id FROM intelligence_sources g WHERE workspace_id=$1 AND enabled AND approval_ref IS NOT NULL AND approved_until>now() AND ${grantCondition('g')}`,
      [ws],
    )
  ).rows.map((r) => r.id as string);
  const workerOn = process.env.LEAD_INTELLIGENCE_ENABLED === 'true';
  const alertGate: Gate = {
    today: Number(recipient.today),
    budget: allowanceDecision(allowance, 'sms', 500000),
    enabledSources,
    baseUrl: config.baseUrl,
    block: !workerOn
      ? 'Server worker switch is off'
      : !s.enabled
        ? 'Collection and processing are paused'
        : !s.alerts_enabled
          ? 'SMS alerts are switched off'
          : !config.enabled || !config.ready
            ? 'Twilio sending is not ready'
            : !saved?.recipient_phone || saved.recipient_phone === config.phoneNumber
              ? 'Receiving mobile number needs configuration'
              : !recipient.member
                ? 'Receiving teammate is not active'
                : !recipient.line
                  ? 'Business sending number is not active in this workspace'
                  : recipient.blocked
                    ? 'SMS to the receiving number is blocked'
                    : null,
  };
  const totals = (
    await db.query(
      `SELECT count(*) total,
 count(*) FILTER(WHERE qualification_status='pending') pending,
 count(*) FILTER(WHERE qualification_status='working') working,
 count(*) FILTER(WHERE qualification_status='failed') failed,
 count(*) FILTER(WHERE qualification_status='completed' AND qualification->>'category'='irrelevant') rejected,
 count(*) FILTER(WHERE qualification_status='completed' AND qualification->>'category'<>'irrelevant' AND NOT ${requesterDeclined}) relevant,
 count(*) FILTER(WHERE qualification_status='completed' AND qualification->>'category'<>'irrelevant' AND score>=$2 AND NOT ${requesterDeclined}) matches,
 count(*) FILTER(WHERE status='replied') replied,count(*) FILTER(WHERE status='converted') converted
 FROM intelligence_opportunities o WHERE workspace_id=$1`,
      [ws, s.minimum_score],
    )
  ).rows[0];
  const groups = (
    await db.query(
      `SELECT g.id,g.name,g.enabled,g.coverage_hold,g.approved_until,
 (SELECT item->>'reason' FROM intelligence_runs r CROSS JOIN LATERAL jsonb_array_elements(r.source_snapshot) item
   WHERE r.workspace_id=g.workspace_id AND r.created_at=g.last_dispatch_at AND item->>'id'=g.id::text LIMIT 1) cadence_reason,
 (SELECT e.empty_review FROM intelligence_run_sources e WHERE e.source_id=g.id AND e.run_id=g.coverage_hold) empty_review,
 EXISTS(SELECT 1 FROM intelligence_runs r JOIN intelligence_run_sources x ON x.run_id=r.id
   WHERE r.id=g.coverage_hold AND x.source_id=g.id AND x.empty_review='filtered' AND ${holidayActive('r')}) holiday,
 (SELECT CASE WHEN e.access_issue THEN 'access' WHEN r.error_code='provider_log_unverified' THEN 'unverified' END
    FROM intelligence_run_sources e JOIN intelligence_runs r ON r.id=e.run_id
    WHERE e.source_id=g.id AND e.run_id=g.coverage_hold) log_hold,
 CASE WHEN g.thedoor_approved_at IS NULL AND g.enabled AND g.approved_until>now() AND g.coverage_hold IS NOT NULL AND ${recoverable('g',true)}
   THEN (SELECT x.recovery_after FROM intelligence_run_sources x JOIN intelligence_runs r ON r.id=x.run_id
         WHERE x.source_id=g.id AND x.run_id=g.coverage_hold AND r.created_at=g.last_dispatch_at
           AND x.recovery_after<g.approved_until) END recovery_at,g.tier,g.research_rank,g.next_due_at,g.scan_depth,g.cadence_minutes,g.checkpoint_at,
 g.first_window_at,g.restart_since,latest.gaps,latest.last_gap_at,latest.gap_from,latest.gap_to,
 latest.last_attempt,latest.last_completed,latest.coverage,latest.covered_at,sc.covered,
 COALESCE(sc.scans,0) measured_scans,COALESCE(sc.returned,0) returned,COALESCE(sc.new_posts,0) new_posts,COALESCE(sc.duplicates,0) duplicates,
 COALESCE(sc.rejected_rows,0) rejected_rows,COALESCE(sc.skipped,0) skipped,
 COALESCE(q.total,0) total,COALESCE(q.relevant,0) relevant,COALESCE(q.matches,0) matches,COALESCE(q.rejected,0) rejected,COALESCE(q.failed,0) failed,COALESCE(q.pending,0) pending,
 COALESCE(q.replied,0) replied,COALESCE(q.converted,0) converted
 FROM intelligence_sources g
 LEFT JOIN LATERAL (SELECT max(r.created_at) last_attempt,max(r.updated_at) FILTER(WHERE r.status='completed') last_completed,
 count(x.gap_from) gaps,max(r.created_at) FILTER(WHERE x.gap_from IS NOT NULL) last_gap_at,
 (array_agg(x.gap_from ORDER BY r.created_at DESC) FILTER(WHERE x.gap_from IS NOT NULL))[1] gap_from,
 (array_agg(x.since_at ORDER BY r.created_at DESC) FILTER(WHERE x.gap_from IS NOT NULL))[1] gap_to,
 max(x.covered_at) FILTER(WHERE g.thedoor_approved_at IS NULL OR r.created_at>=g.thedoor_approved_at) covered_at,
 (array_agg(coalesce(x.coverage,r.error_code,r.status) ORDER BY r.created_at DESC)
    FILTER(WHERE g.thedoor_approved_at IS NULL OR r.created_at>=g.thedoor_approved_at))[1] coverage
 FROM intelligence_run_sources x JOIN intelligence_runs r ON r.id=x.run_id AND r.workspace_id=g.workspace_id WHERE x.source_id=g.id) latest ON true
 LEFT JOIN LATERAL(SELECT count(*) FILTER(WHERE x.coverage='covered') covered,count(*) scans,sum(x.returned) returned,sum(x.new_posts) new_posts,sum(x.duplicate_posts) duplicates,sum(x.rejected) rejected_rows,sum(x.skipped) skipped
 FROM intelligence_run_sources x JOIN intelligence_runs r ON r.id=x.run_id AND r.workspace_id=g.workspace_id WHERE x.source_id=g.id AND r.created_at>=now()-interval '7 days') sc ON true
 LEFT JOIN LATERAL(SELECT count(*) total,
 count(*) FILTER(WHERE qualification_status='completed' AND qualification->>'category'<>'irrelevant' AND NOT ${requesterDeclined}) relevant,
 count(*) FILTER(WHERE qualification_status='completed' AND qualification->>'category'<>'irrelevant' AND score>=$2 AND NOT ${requesterDeclined}) matches,
 count(*) FILTER(WHERE qualification_status='completed' AND qualification->>'category'='irrelevant') rejected,
 count(*) FILTER(WHERE qualification_status='failed') failed,count(*) FILTER(WHERE qualification_status IN ('pending','working')) pending,
 count(*) FILTER(WHERE status='replied') replied,count(*) FILTER(WHERE status='converted') converted
 FROM intelligence_opportunities o WHERE o.workspace_id=g.workspace_id AND o.source_id=g.id AND o.created_at>=now()-interval '7 days') q ON true
 WHERE g.workspace_id=$1 AND g.archived_at IS NULL ORDER BY g.research_rank NULLS LAST,g.name,g.id`,
      [ws, s.minimum_score],
    )
  ).rows.map((r) => ({
    id: r.id as string,
    name: r.name as string,
    core: r.research_rank != null,
    researchRank: r.research_rank as number|null,
    enabled: r.enabled as boolean,
    authorized: enabledSources.includes(r.id),
    tier: r.tier as string,
    due: iso(r.next_due_at),
    expiresBeforeCheck: !!(saved?.adaptive && r.approved_until && r.next_due_at>=r.approved_until),
    depth: r.scan_depth as number | null,
    cadence: r.cadence_minutes as number | null,
    cadenceReason: r.cadence_reason as string|null,
    held: !!r.coverage_hold,
    emptyReview: r.empty_review as string|null,
    logHold: r.log_hold as string|null,
    recoveryAt: iso(r.recovery_at),
    holidayReview: r.cadence_minutes!==25 && r.holiday && r.recovery_at ? holidayPeriod().review : null,
    coverage: r.coverage as string | null,
    covered: Number(r.covered),
    lastCovered: iso(r.covered_at),
    gap: monitoringWindow(
      { first: r.first_window_at, checkpoint: r.checkpoint_at, restart: r.restart_since },
      new Date(),
    ).gap,
    gaps: Number(r.gaps),
    lastGapAt: iso(r.last_gap_at),
    gapFrom: iso(r.gap_from),
    gapTo: iso(r.gap_to),
    checkpoint: iso(r.checkpoint_at),
    lastAttempt: iso(r.last_attempt),
    lastCompleted: iso(r.last_completed),
    ...numberFields(r, [
      'measured_scans',
      'returned',
      'new_posts',
      'duplicates',
      'rejected_rows',
      'skipped',
      'total',
      'relevant',
      'matches',
      'rejected',
      'failed',
      'pending',
      'replied',
      'converted',
    ]),
  }));
  const runs = (
    await db.query(
      `SELECT r.id,r.status,r.created_at,r.updated_at,r.error_code,r.imported,r.new_posts,r.duplicate_posts,
 sp.actual_micros+coalesce(delta.actual_micros,0) actual_micros,
 coalesce(delta.actual_micros,0) adjustment_micros,r.price_probe->>'conservative' conservative,
 sp.reserved_micros+coalesce(delta.reserved_micros,0) reserved_micros,
 r.depth,r.start_receipt,r.provider_status,r.build_ref,r.billed_events,r.requested_since,r.history_checked_at,r.hold_micros,
 (SELECT jsonb_agg(jsonb_build_object('name',g.name,'sourceId',g.id,'held',coalesce(g.coverage_hold=x.run_id AND g.enabled AND g.approved_until>now(),false),'quiet',x.quiet_verified_at IS NOT NULL,
    'accessIssue',x.access_issue,'emptyReview',x.empty_review,'photos',cardinality(x.photo_ids),'beforeOpen',x.before_open,
    'recoveryAfter',CASE WHEN g.enabled AND g.approved_until>x.recovery_after AND g.last_dispatch_at=r.created_at AND (g.watch_opened_at<=r.created_at OR g.watch_opened_at=x.recovery_after) THEN x.recovery_after END,
    'recovery',x.recovery_of IS NOT NULL,'outside',x.outside_textless,'coverage',x.coverage,'returned',x.returned,'new',x.new_posts,'duplicates',x.duplicate_posts,'rejected',x.rejected,'missingText',x.missing_text,'controlMatched',x.control_matched,'skipped',x.skipped) ORDER BY g.name) FROM intelligence_run_sources x JOIN intelligence_sources g ON g.id=x.source_id AND g.workspace_id=r.workspace_id WHERE x.run_id=r.id) groups
 FROM intelligence_runs r JOIN intelligence_spend sp ON sp.id=r.spend_id AND sp.workspace_id=r.workspace_id
 LEFT JOIN intelligence_spend delta ON delta.adjusts_spend_id=sp.id
 WHERE r.workspace_id=$1 ORDER BY r.created_at DESC,r.id LIMIT 12`,
      [ws],
    )
  ).rows.map((r) => ({
    id: r.id as string,
    status: r.status as string,
    createdAt: iso(r.created_at)!,
    finishedAt: iso(r.updated_at),
    depth: Number(r.depth),
    receipt: r.start_receipt as string | null,
    provider: r.provider_status as string | null,
    build: r.build_ref as string | null,
    events: r.billed_events as Record<string, number> | null,
    recoveryAt: iso(r.history_checked_at),
    since: iso(r.requested_since),
    cap: Number(r.hold_micros) / 1e6,
    error: r.error_code as string | null,
    imported: Number(r.imported),
    newPosts: r.new_posts as number | null,
    duplicates: r.duplicate_posts as number | null,
    cost: r.actual_micros === null ? null : Number(r.actual_micros) / 1e6,
    adjustment: Number(r.adjustment_micros) / 1e6,
    conservative: r.conservative === 'true',
    held: Number(r.reserved_micros) / 1e6,
    groups: (r.groups ?? []) as {
      name: string;
      coverage: string | null;
      returned: number;
      new: number;
      duplicates: number;
      sourceId: string;
      held: boolean;
      quiet: boolean;
      accessIssue: boolean;
      emptyReview: string|null;
      photos: number;
      beforeOpen: number;
      recoveryAfter: string|null;
      recovery: boolean;
      outside: number;
      controlMatched: boolean|null;
      missingText: number;
      rejected: number;
      skipped: number;
    }[],
  }));
  const active = runs.find((r) => ['starting', 'running', 'importing', 'unknown'].includes(r.status));
  const alerts = (
    await db.query(
      `SELECT a.status,count(*) count FROM intelligence_alerts a WHERE a.workspace_id=$1 AND a.created_at>=now()-interval '7 days' GROUP BY a.status`,
      [ws],
    )
  ).rows.map((r) => ({ status: r.status as string, count: Number(r.count) }));
  const outcomes = await metrics(db, ws, s.minimum_score);
  const pairUntil = !saved?.pilot_reviewed_at ? iso(saved?.batch_until) : null;
  const pairCommitted = pairUntil ? Number((await db.query(
    `SELECT coalesce(sum(reserved_micros),0) AS total FROM intelligence_spend
     WHERE workspace_id=$1 AND created_at>=$2 AND created_at<$3`,
    [ws,saved?.batch_started_at,saved?.batch_until]
  )).rows[0].total)/1e6 : 0;
  const adaptive = !!saved?.adaptive;
  const authorized = groups.filter((g) => g.authorized);
  const lastCoveredAt =
    authorized
      .flatMap((g) => (g.lastCovered ? [g.lastCovered] : []))
      .sort()
      .at(-1) ?? null;
  const schedulable = authorized.filter(g=>!g.expiresBeforeCheck && (!g.held || (adaptive && g.recoveryAt)));
  const regular = twoSlots(ws) && !!saved?.expanded_budget &&
    !(await db.query('SELECT 1 FROM intelligence_observations WHERE workspace_id=$1 AND closed_at IS NULL',[ws])).rowCount;
  const nextDue = schedulable.flatMap((g) => (g.due ? [g.due] : [])).sort()[0] ?? null;
  return {
    alertGate,
    public: {
      outcomes,
      grok: await grokStatus(db, ws),
      capacity: {
        ...collectionCapacity(schedulable, allowance, runs, new Date(), groups.filter(g=>g.core).length || undefined,regular),
        extraConfigured: twoSlots(ws) && adaptive && !!saved?.pilot_reviewed_at && !s.alerts_enabled,
      },
      adaptive,
      authorizedGroups: authorized.length,
      schedulableGroups: schedulable.length,
      latestCovered: authorized.filter(g=>!g.held && g.coverage==='covered').length,
      lastCoveredAt,
      pilot: !saved?.pilot_reviewed_at,
      pairUntil,
      pairCommitted,
      cohort: !!saved?.previous_pair,
      asOf: new Date().toISOString(),
      lastWorkerAt: iso(saved?.last_worker_at),
      lastCollectionCheck: iso(saved?.collection_checked_at),
      lastCollectionBlock: (saved?.collection_block_reason ?? null) as string | null,
      nextRunAt: adaptive ? nextDue : iso(saved?.next_run_at),
      collectionBlock: !workerOn
        ? 'Server worker switch is off'
        : !s.enabled
          ? 'Collection is paused'
          : !process.env.APIFY_API_TOKEN?.trim()
            ? 'Apify key is missing'
            : active
              ? active.status === 'unknown'
                ? 'Previous scan start is uncertain; another paid scan is held'
                : `Current scan · ${active.status}${active.error ? ' · ' + active.error.replaceAll('_', ' ') : ''}`
              : saved?.provider_block
                ? 'Provider hold · ' + String(saved.provider_block).replaceAll('_', ' ')
                : !enabledSources.length
                  ? 'No groups have current public collection approval'
                  : !schedulable.length
                  ? authorized.some(g=>g.expiresBeforeCheck && !g.held)
                    ? 'No checks due before approval expires'
                    : 'All approved sources are held for coverage review'
                  : !pairUntil && !saved?.pilot_reviewed_at && enabledSources.length > 3
                    ? 'Pilot limited to three authorized groups'
                    : pairUntil && saved?.collection_block_reason === 'batch_receipt_review'
                      ? 'Check the previous batch for missing coverage or unsettled costs'
                    : pairUntil && saved?.collection_block_reason === 'allowance'
                      ? 'Check the $0.75 test ceiling and remaining daily and monthly allowance'
                    : pairUntil && saved?.collection_block_reason === 'batch_pair_not_ready'
                      ? 'Waiting for the complete approved batch with compatible depth and lookback'
                    : saved?.collection_block_reason === 'pilot_group_limit'
                      ? 'Pilot limited to three groups across all attempts'
                      : adaptive && saved?.collection_block_reason === 'invalid_checkpoint_time'
                        ? 'Check the invalid source timestamp'
                        : allowanceDecision(allowance, 'collection', adaptive ? collectionHold(1, regular ? 16 : 8) : 500000),
      reviewBlock: !workerOn
        ? 'Server worker switch is off'
        : !s.enabled
          ? 'Processing is paused'
          : !process.env.OPENAI_API_KEY?.trim()
            ? 'OpenAI key is missing'
            : allowanceDecision(allowance, 'ai', 10000),
      alertBlock:
        alertGate.block ||
        (alertGate.today >= 5 ? 'Five-alert daily limit reached (Eastern time)' : alertGate.budget),
      alertsToday: alertGate.today,
      protectedReview: Math.max(0, REVIEW_PROTECTION - allowance.ai) / 1e6,
      protectedAlerts: s.alerts_enabled ? Math.max(0, ALERT_PROTECTION - allowance.sms) / 1e6 : 0,
      totals: numberFields(totals, [
        'total',
        'pending',
        'working',
        'failed',
        'relevant',
        'rejected',
        'matches',
        'replied',
        'converted',
      ]),
      groups,
      runs,
      alerts,
    },
  };
}
