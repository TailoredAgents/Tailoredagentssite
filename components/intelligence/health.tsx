'use client';
import { useState } from 'react';
import { maxReturnedComments } from '@/lib/intelligence/contract';
import { runReceipt } from '@/lib/intelligence/run-receipt';
import type { Workspace } from '@/lib/intelligence/service';

const date = (v: string | null) =>
  v
    ? new Date(v).toLocaleString('en-US', {
        timeZone: 'America/New_York',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }) + ' Eastern'
    : 'Not recorded yet';

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 });
const amount = (micros: number) => usd.format(micros / 1e6);

function CollectionCapacity({ data, dailyLimit }: { data: Workspace['health']['capacity']; dailyLimit: number }) {
  const { approved, hypothetical, observed, roomMicros } = data;
  const sweeps = data.regular ? 22 : 54;
  return (
    <section className="intel-panel">
      <h2>{data.regular ? 'Group checks · 25-minute target, day and night' : 'Adaptive collection capacity'}</h2>
      <p>
        <strong>{amount(roomMicros)} available for collection</strong> within the remaining monthly allowance and
        today’s ${dailyLimit.toFixed(2)} limit after AI and SMS protection. The worker reserves one batch at a time. When the final
        price arrives, unused room becomes available again.
      </p>
      <div className="intel-health-grid">
        <article>
          <h3>Scheduled groups · initial sweep</h3>
          {approved.groups > 0 ? (
            <>
              <strong>
                {approved.groups} {approved.groups === 1 ? 'group' : 'groups'} · {approved.batches}{' '}
                {approved.batches === 1 ? 'batch' : 'batches'}
              </strong>
              <p>
                {amount(approved.totalMicros)} in combined maximum holds · {amount(approved.largestMicros)} largest
                batch.
              </p>
              {approved.totalMicros > roomMicros && (
                <p className="intel-error">
                  {approved.largestMicros > roomMicros
                    ? 'A full batch exceeds available room. The worker may shrink or defer it.'
                    : 'Completing this sweep depends on earlier charges settling below their holds.'}
                </p>
              )}
            </>
          ) : (
            <strong>No approved groups to model</strong>
          )}
        </article>
        <article>
          <h3>Example · {hypothetical.groups} new {data.regular ? '' : 'fast '}{hypothetical.groups===1?'group':'groups'}</h3>
          <strong>
            {hypothetical.batches} {hypothetical.batches===1?'batch':'batches'} · {amount(hypothetical.totalMicros)} in maximum holds
          </strong>
          <p>
            The worker checks every five minutes. With one start per check, allow at least{' '}
            {(hypothetical.batches-1)*5} minutes from first to last start, plus processing time.{' '}
            {data.extraConfigured && 'Ongoing monitoring can fit one additional batch after settlement if time and budget allow. '}
            At this depth, {sweeps} sweeps from 9 AM to 6 PM Eastern would require {sweeps*hypothetical.batches} starts.
            At the <a style={{textDecoration:"underline"}} href="https://apify.com/memo23/facebook-public-group-posts-scraper/pricing" target="_blank" rel="noopener noreferrer">listed $0.008 per start</a>,
            that’s {amount(sweeps*hypothetical.batches*8000)} before results, extra events and off-hours checks.
            Actual depth and batching change over time.
          </p>
          <details>
            <summary>Four-hour examples for 50 and 100 groups</summary>
            {data.regular ? <p>Every 25 minutes with up to ten groups per batch and 16 posts per group.</p> :
              <p>Three groups every ten minutes, ten hourly and the rest every three hours.
              Assumes compatible groups at depths of 32, 16 and 32 respectively.</p>}
            {data.examples.map(plan=><p key={plan.count}>
              {plan.count} groups need {plan.starts} starts across {plan.slots} scheduled checks.
              {plan.spare<0 ? (data.extraConfigured ? ` Requires ${-plan.spare} additional batches after settlement.` : ` Short by ${-plan.spare} slots.`) : ` ${plan.spare} spare slots.`}
              {' '}Largest single reservation {amount(plan.largestHold)}. Longer runs, mixed windows and spending limits can reduce coverage.
            </p>)}
          </details>
        </article>
        <article>
          <h3>Adaptive scans in the last 12 attempts</h3>
          {observed.runs ? (
            <>
              <strong>
                {observed.runs} {observed.runs === 1 ? 'run' : 'runs'} · {observed.covered} of {observed.attempted}{' '}
                group {observed.attempted === 1 ? 'check' : 'checks'} covered
              </strong>
              <p>
                {amount(observed.costMicros)} recorded · {amount(observed.pendingMicros)} pending
              </p>
              <p>
                {observed.timed
                  ? `Dispatch to import · ${observed.timed} timed · ${observed.medianSeconds?.toFixed(1)}s median · ${observed.worstSeconds?.toFixed(1)}s slowest`
                  : 'No completed import timings yet.'}
              </p>
            </>
          ) : (
            <strong>No adaptive results in this sample</strong>
          )}
        </article>
      </div>
      <p className="intel-help">
        Both estimates assume all groups start together at their initial depths. The example adds no groups or
        spending. Actual costs, coverage and reply speed require a measured pilot. Compare the timings below before
        expanding. The daily SMS limit remains five attempts.
      </p>
    </section>
  );
}

type QuietAction=(value:Record<string,unknown>)=>Promise<unknown>;

function QuietReview({runId,sourceId,action}:{runId:string;sourceId:string;action:QuietAction}) {
  return <details>
    <summary>Verify a quiet feed</summary>
    <form onSubmit={event=>{
      event.preventDefault();
      const f=new FormData(event.currentTarget);
      void action({operation:'confirmQuiet',runId,sourceId,providerId:f.get('provider'),
        newest:new Date(String(f.get('latest'))).toISOString(),inspected:Number(f.get('count')),verified:f.has('verified')});
    }}>
      <label>Provider run ID<input name="provider" required pattern="[a-zA-Z0-9]{5,40}"/></label>
      <label>Posts inspected before filtering<input name="count" required type="number" min="1" max="100000"/></label>
      <label>Newest inspected post (local time)<input name="latest" required type="datetime-local" step="1"/></label>
      <label><input type="checkbox" name="verified" required/>I matched this group and run to the provider log and public feed. Pagination completed and only older posts were filtered out. No login wall, access warning or missing evidence. Resume within the existing approval and spend limits.</label>
      <button>Verify quiet and reschedule without moving the checkpoint</button>
    </form>
  </details>;
}

export function IntelligenceHealth({ data, review, action }: { data: Workspace; action:QuietAction; review: (filter: string) => void }) {
  const h = data.health,
    [group, setGroup] = useState('');
  const m = h.outcomes;
  const minutes = (v: number | null) => (v === null ? '—' : v.toFixed(1) + ' min');
  const stale =
    data.settings.enabled &&
    (!h.lastWorkerAt || new Date(h.asOf).getTime() - new Date(h.lastWorkerAt).getTime() > 15 * 60000);
  return (
    <div className="intel-health">
      <section className="intel-panel">
        <h2>Is everything moving?</h2>
        <p>
          Snapshot: {date(h.asOf)}. Refresh to check again. A completed import is not proof that Facebook returned
          every post.
        </p>
        <div className="intel-health-grid">
          <article>
            <h3>Collection</h3>
            <strong>
              {h.collectionBlock ||
                `${h.latestCovered} covered on last check · ${h.schedulableGroups} scheduled · ${h.authorizedGroups} authorized`}
            </strong>
            <p>
              Next due {date(h.nextRunAt)}
              {h.adaptive && (
                <>
                  <br />
                  {
                    h.groups.filter(
                      (g) => g.authorized && (!g.held || g.recoveryAt) && g.due && Date.parse(g.due) < Date.parse(h.asOf) - 300000,
                    ).length
                  }{' '}
                  groups overdue by over 5 minutes
                </>
              )}
              <br />
              Last scheduling check {date(h.lastCollectionCheck)}
            </p>
            {h.lastCollectionBlock && <p>Last deferral · {h.lastCollectionBlock.replaceAll('_', ' ')}.</p>}
          </article>
          <article>
            <h3>AI review</h3>
            <strong>{h.reviewBlock || 'Ready to review new posts'}</strong>
            <p>
              {h.totals.pending} waiting · {h.totals.working} processing · {h.totals.failed} failed
            </p>
            <button onClick={() => review('failed')}>Review failures</button>
          </article>
          <article>
            <h3>SMS alerts</h3>
            <strong>{h.alertBlock || 'Enabled for eligible opportunities'}</strong>
            <p>
              {h.alertsToday} / 5 alerts today. {m.waiting} fresh matches awaiting an alert.{' '}
              {h.alertsToday >= 5
                ? 'Texts capped. Check the review queue now.'
                : 'Open a post for its alert status.'}
            </p>
            <p>
              {h.alerts.length
                ? h.alerts.map((a) => `${a.count} ${a.status}`).join(' · ')
                : 'No alert attempts in the last 7 days.'}
            </p>
          </article>
        </div>
        <p>
          {data.grokLive?'Grok live delivery enabled.':data.grokConnected?'Grok Bot saved. Live delivery off.':'Grok is disconnected.'}{' '}
          {h.grok.ready} current {h.grok.ready === 1 ? 'handoff' : 'handoffs'} ready locally
          · {data.grokAccepted} live requests accepted · {h.grok.delivered} confirmed {h.grok.delivered === 1 ? 'delivery' : 'deliveries'} in 7 days.{' '}
          {!data.grokLive&&!data.grokConnected?'No messages are sent to Grok.':'Acceptance does not confirm delivery.'}
        </p>
        <p className={stale ? 'intel-error' : 'intel-help'}>
          Last worker check: {date(h.lastWorkerAt)}.
          {stale
            ? ' No check recorded in the last 15 minutes; verify the worker before treating silence as no opportunities.'
            : ' This confirms a worker invocation, not successful completion of every provider request.'}
        </p>
      </section>
      <CollectionCapacity data={h.capacity} dailyLimit={data.dailyLimit} />
      <section className="intel-panel">
        <h2>Speed to conversation</h2>
        <p>
          Last 7 days · 15 minute target. Each stage uses its own recorded timestamps. {m.untimed} reviewed items
          lack a verified publication time and are excluded from publication delays. Fast group samples use the
          current tier. Provider acceptance does not confirm arrival on Alex’s phone. Grok delivery
          requires a separate receipt matching the handoff version. Confirm an actionable alert with Alex.
        </p>
        <div className="intel-health-grid">
          {m.stages.map((row, i) => (
            <article key={row.label}>
              <h3>{row.label}</h3>
              <strong>{row.count ? minutes(row.median) + ' median' : 'No timed events'}</strong>
              {row.count > 0 && (
                <p>
                  Slowest {minutes(row.worst)} · {row.count} timed
                  {i >= 3 ? ' · ' + row.withinTen + ' within 10 min · ' + row.within + ' within 15 min' : ''}
                </p>
              )}
            </article>
          ))}
        </div>
        <p>
          First import measures each timed post or returned comment once, including older items in the initial scan.
          A faster scan still depends on the provider returning the parent post and its replies.
          Urgent texts expire after 30 minutes from verified publication of the post or qualifying comment. Older
          evidence stays available for review. Each scan can inspect up to {maxReturnedComments} comments returned
          per post. The provider may omit replies or skip older posts outside the collection window.
        </p>
        {h.pairUntil ? (
          <p>Reviewed batch · {m.adaptiveRuns - (h.cohort ? 9 : 6)} / 3 additional attempts · {m.adaptiveRuns} lifetime starts.
            {h.cohort ? "Six groups" : "Two groups"} only. ${h.pairCommitted.toFixed(4)} committed of $0.75 including AI. Ends by {new Date(h.pairUntil).toLocaleString()} local time.
            Pausing ends this test and revokes both grants.</p>
        ) : h.pilot && (
          <p>
            Initial pilot · {m.adaptiveRuns} / 6 attempts · up to 3 approved groups. Review the coverage, prices
            and timings before authorizing continuation.
          </p>
        )}
      </section>
      <section className="intel-panel">
        <h2>Sales outcomes</h2>
        <p>
          Last 7 days · ${m.paid.toFixed(4)} recorded across all lanes · ${m.pending.toFixed(4)} pending. Ratios
          use recorded spend and distinct threads with each human-recorded milestone during this period.
        </p>
        <p>
          {m.meetings} meetings held · {m.linked} threads linked to prospects · {m.won} distinct CRM prospects won
          after linking. A link alone does not count as a win.
        </p>
        <div className="intel-health-grid">
          {[
            ['Genuine conversations', m.conversations],
            ['Booked meetings', m.booked],
          ].map(([label, n]) => (
            <article key={label}>
              <h3>
                {label} · {n}
              </h3>
              <strong>
                {Number(n) ? '$' + (m.paid / Number(n)).toFixed(2) + ' each' : 'No recorded outcomes'}
              </strong>
            </article>
          ))}
        </div>
      </section>
      <section className="intel-panel">
        <h2>Where the allowance goes</h2>
        <p>
          Today: <strong>${data.dailyUsed.toFixed(2)} / ${data.dailyLimit.toFixed(2)}</strong>. This month:{' '}
          <strong>
            ${data.used.toFixed(2)} / ${data.monthlyLimit.toFixed(2)}
          </strong>
          .
        </p>
        <p>
          ${data.confirmed.toFixed(4)} confirmed/usage-based this month · ${data.pending.toFixed(2)} awaiting final
          costs.
        </p>
        <p>
          Collection currently leaves ${h.protectedReview.toFixed(2)} for AI review and $
          {h.protectedAlerts.toFixed(2)} for SMS within today’s limit. This room is not a charge or reservation.
          Each adaptive batch reserves up to $0.50 above this protection. Fixed scans reserve $0.50. $
          {Math.max(0, data.dailyLimit - data.dailyUsed).toFixed(2)} remains today before protection. AI also preserves the SMS
          room.
        </p>
        <p className="intel-help">
          An SMS initially holds up to $0.50 until Twilio supplies its actual price. Unknown costs keep their
          holds. Daily room resets at Eastern midnight; monthly limits still apply. Protection does not guarantee
          delivery when other limits or provider errors apply.
        </p>
      </section>
      <section className="intel-panel">
        <h2>Review the decisions</h2>
        <p>
          All retained posts: {h.totals.total}. {h.totals.relevant} relevant · {h.totals.matches} at or above the
          saved {data.settings.minimum_score} priority · {h.totals.rejected} AI rejected. Scores measure fit, not
          buying intent.
        </p>
        <div className="intel-health-actions">
          <button onClick={() => review('active')}>Review opportunities</button>
          <button onClick={() => review('irrelevant')}>Review AI rejected</button>
          <button onClick={() => review('all')}>Review all posts</button>
        </div>
      </section>
      <section className="intel-panel">
        <h2>Which groups are useful?</h2>
        <p>
          Last 7 days. Coverage requires an authorized, successful bounded import with usable rows and no
          incomplete window warning. Empty returns cannot confirm coverage. Checkpoints use the scan start. All
          times are Eastern.
        </p>
        <label>
          Show group
          <select aria-label="Show group" value={group} onChange={(e) => setGroup(e.target.value)}>
            <option value="">All groups</option>
            {h.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <div className="intel-health-groups">
          {h.groups
            .filter((g) => !group || g.id === group)
            .map((g) => (
              <article key={g.id}>
                <h3>{g.name}</h3>
                {g.researchRank!=null && <p>Research rank #{g.researchRank}</p>}
                <span>
                  {g.authorized ? g.tier : g.enabled ? 'Approval required' : 'Paused'} · {g.measured_scans}{' '}
                  measured scan attempts
                </span>
                <p>
                  {g.held && <strong>{g.recoveryAt ? `Coverage gap · one fresh check eligible ${date(g.recoveryAt)} · ` : 'Held for source review · '}</strong>}
                  {g.held && g.emptyReview==='filtered' && 'Only older posts sampled. Coverage remains unknown. '}
                  {g.holidayReview && <>Slower holiday checks · review {date(g.holidayReview)}. </>}
                  {g.held && (g.logHold==='access' || g.emptyReview==='access') && 'Access warning. Verify normal access before resuming. '}
                  {g.held && g.logHold==='unverified' && 'Provider log incomplete or unavailable. No posts imported. '}
                  {g.held && g.emptyReview==='unproven' && 'Check the provider receipt and group identity. '}
                  {g.held && g.coverage==='empty' && !g.emptyReview && !g.logHold &&
                    'No matching review yet. Empty results do not verify coverage. '}
                  {g.held && g.emptyReview==='missing' && 'A known post was missing. Check the source. '}
                  {g.held && g.emptyReview==='exhausted' && 'Fresh checks exhausted. Verify the feed before resuming. '}
                  {g.covered} covered · latest {g.coverage?.replaceAll('_', ' ') || 'unmeasured'}
                  <br />
                  Last covered {date(g.lastCovered)}
                  <br />
                  Last attempted {date(g.lastAttempt)}
                  <br />
                  Checkpoint {date(g.checkpoint)}
                </p>
                {g.authorized && (
                  <p>
                    {g.cadence ? g.cadence + (g.recoveryAt ? ' min normal cadence' : ' min cadence') : g.depth ? 'Daytime schedule' : 'Awaiting dispatch'} ·{' '}
                    {g.depth ? g.depth + ' posts per scan' : 'Depth pending'}
                    {g.cadenceReason && <> · {g.cadenceReason}</>}
                    <br />
                    {g.held && !g.recoveryAt ? 'No check scheduled' : g.expiresBeforeCheck
                      ? 'Approval expires before the next check' : <>Next due {date(h.adaptive ? g.due : h.nextRunAt)}</>}
                  </p>
                )}
                {g.authorized && g.gap && h.adaptive && (
                  <p className="intel-error">
                    The missing interval exceeds the provider’s lookback. With current approval the next eligible
                    scan can start a fresh window. Earlier coverage remains unverified.
                  </p>
                )}
                {g.gaps > 0 && (
                  <p>
                    {g.gaps} historical coverage {g.gaps === 1 ? 'gap' : 'gaps'} · last restart {date(g.lastGapAt)}
                    {g.gapFrom && g.gapTo && (
                      <>
                        <br />
                        Unverified from {date(g.gapFrom)} through {date(g.gapTo)}
                      </>
                    )}
                  </p>
                )}
                <dl>
                  <div>
                    <dt>New / repeated</dt>
                    <dd>{g.measured_scans ? `${g.new_posts} / ${g.duplicates}` : 'Not measured yet'}</dd>
                  </div>
                  <div>
                    <dt>Returned rows</dt>
                    <dd>
                      {g.returned}
                      {g.returned > 0 ? ` · ${Math.round((g.duplicates / g.returned) * 100)}% repeated` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt>Relevant / {data.settings.minimum_score}+ priority</dt>
                    <dd>
                      {g.relevant} / {g.matches}
                    </dd>
                  </div>
                  <div>
                    <dt>AI rejected / failed / waiting</dt>
                    <dd>
                      {g.rejected} / {g.failed} / {g.pending}
                    </dd>
                  </div>
                  <div>
                    <dt>Replied / converted status</dt>
                    <dd>
                      {g.replied} / {g.converted}
                    </dd>
                  </div>
                </dl>
                {g.rejected_rows + g.skipped > 0 && (
                  <p>
                    {g.rejected_rows} invalid rows · {g.skipped} skipped while paused.
                  </p>
                )}
                {g.measured_scans > 0 && g.returned === 0 && (
                  <p>No rows returned. This does not prove the group was checked completely or was quiet.</p>
                )}
              </article>
            ))}
        </div>
      </section>
      <section className="intel-panel">
        <h2>What each scan returned</h2>
        <p>
          Latest 12 attempts. Costs apply to the entire shared run. Individual group prices are unavailable.
          Coverage warnings mean some posts may not have been collected.
        </p>
        {h.runs.length ? (
          h.runs.map((r) => (
            <details className="intel-health-run" key={r.id}>
              <summary>
                {date(r.createdAt)} · {r.status} · {r.newPosts ?? '?'} new / {r.duplicates ?? '?'} repeated
              </summary>
              <p>
                {runReceipt(r).amount}
                {r.error ? ` · ${r.error.replaceAll('_', ' ')}` : ''}
              </p>
              <p>
                {runReceipt(r).start} · {r.provider || r.status} · depth {r.depth} · ${r.cap.toFixed(3)} cap
                {r.build ? ' · build ' + r.build : ''}
                {r.since ? ' · requested since ' + date(r.since) : ''}
                {r.recoveryAt ? ' · history checked ' + date(r.recoveryAt) : ''}
              </p>
              {r.events && (
                <p>
                  {Object.entries(r.events)
                    .map(([k, n]) => k + ' × ' + n)
                    .join(' · ')}
                </p>
              )}
              {r.groups.length ? (
                <ul>
                  {r.groups.map((g, i) => (
                    <li key={i}>
                      <strong>{g.name}</strong> · {g.coverage || 'unverified'} · {g.returned} returned · {g.new}{' '}
                      new · {g.duplicates} repeated{g.rejected ? ` · ${g.rejected} invalid` : ''}
                      {g.controlMatched===true?' · control verified':g.controlMatched===false?' · control missing or time mismatch':''}
                      {g.outside ? ` · ${g.outside} older textless rows outside this window, excluded from AI` : ''}
                      {g.missingText ? ` · ${g.missingText} missing post text, checkpoint held` : ''}
                      {g.photos>0 && ` · ${g.photos} photo posts without text, images not reviewed`}
                      {g.beforeOpen>0 && ` · ${g.beforeOpen} imported from posts published before opening`}
                      {g.accessIssue && ' · access problem, no automatic retry'}
                      {g.recoveryAfter && g.held && ' · one new window eligible after backoff, subject to budget and permission'}
                      {g.recovery && ' · fresh window after a gap, earlier coverage unresolved'}
                      {g.skipped ? ` · ${g.skipped} skipped` : ''}
                      {g.returned >= r.depth
                        ? ' · reached the group result cap; coverage may be incomplete'
                        : g.returned === 0
                          ? g.quiet ? ' · quiet verified by administrator, checkpoint unchanged' : ' · no returned rows, coverage unknown'
                          : ''}
                      {data.admin && data.settings.enabled && g.held && !g.accessIssue && g.emptyReview!=='missing' && g.coverage==='empty' && !g.quiet &&
                        <QuietReview runId={r.id} sourceId={g.sourceId} action={action}/>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>Per-group counters were not recorded for this historical run.</p>
              )}
            </details>
          ))
        ) : (
          <p>No collection attempts yet.</p>
        )}
      </section>
    </div>
  );
}
