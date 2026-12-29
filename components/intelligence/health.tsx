'use client';
import { useState } from 'react';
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
export function IntelligenceHealth({ data, review }: { data: Workspace; review: (filter: string) => void }) {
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
                `${h.groups.filter((g) => g.authorized && g.covered > 0).length} of ${h.authorizedGroups} approved groups covered in 7 days`}
            </strong>
            <p>
              Next due {date(h.nextRunAt)}
              {h.adaptive && (
                <>
                  <br />
                  {
                    h.groups.filter(
                      (g) => g.authorized && g.due && Date.parse(g.due) < Date.parse(h.asOf) - 300000,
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
        <p className={stale ? 'intel-error' : 'intel-help'}>
          Last worker check: {date(h.lastWorkerAt)}.
          {stale
            ? ' No check recorded in the last 15 minutes; verify the worker before treating silence as no opportunities.'
            : ' This confirms a worker invocation, not successful completion of every provider request.'}
        </p>
      </section>
      <section className="intel-panel">
        <h2>Speed to conversation</h2>
        <p>
          Last 7 days · 15 minute target. Each stage uses its own recorded timestamps. {m.untimed} reviewed items
          lack a verified publication time and are excluded from publication delays. Fast group samples use the
          current tier. Acceptance means the SMS provider took the message. Delivery requires a receipt.
        </p>
        <div className="intel-health-grid">
          {m.stages.map((row, i) => (
            <article key={row.label}>
              <h3>{row.label}</h3>
              <strong>{row.count ? minutes(row.median) + ' median' : 'No timed events'}</strong>
              {row.count > 0 && (
                <p>
                  Slowest {minutes(row.worst)} · {row.count} timed
                  {i >= 3 ? ' · ' + row.within + ' within 15 min' : ''}
                </p>
              )}
            </article>
          ))}
        </div>
        <p>
          Urgent texts expire after 30 minutes from verified publication of the post or qualifying comment. Older
          evidence stays available for review.
        </p>
        {h.pilot && (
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
          Today: <strong>${data.dailyUsed.toFixed(2)} / $1.50</strong>. This month:{' '}
          <strong>
            ${data.used.toFixed(2)} / ${(data.settings.monthly_limit_micros / 1e6).toFixed(2)}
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
          {Math.max(0, 1.5 - data.dailyUsed).toFixed(2)} remains today before protection. AI also preserves the SMS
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
                <span>
                  {g.authorized ? g.tier : g.enabled ? 'Approval required' : 'Paused'} · {g.measured_scans}{' '}
                  measured scan attempts
                </span>
                <p>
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
                    {g.cadence ? g.cadence + ' min cadence' : g.depth ? 'Daytime schedule' : 'Awaiting dispatch'} ·{' '}
                    {g.depth ? g.depth + ' posts per scan' : 'Depth pending'}
                    <br />
                    Next due {date(h.adaptive ? g.due : h.nextRunAt)}
                  </p>
                )}
                {g.authorized && g.gap && h.adaptive && (
                  <p className="intel-error">
                    Over 48 hours of missing coverage. Review the gap, pause the group and reauthorize for a new
                    window.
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
          Latest 12 attempts. Costs apply to the entire shared run; exact costs per group are not available.
          Coverage warnings mean some posts may not have been collected.
        </p>
        {h.runs.length ? (
          h.runs.map((r) => (
            <details className="intel-health-run" key={r.id}>
              <summary>
                {date(r.createdAt)} · {r.status} · {r.newPosts ?? '?'} new / {r.duplicates ?? '?'} repeated
              </summary>
              <p>
                {r.cost === null
                  ? `$${r.held.toFixed(2)} pending reservation`
                  : `$${r.cost.toFixed(4)} provider-reported cost`}
                {r.error ? ` · ${r.error.replaceAll('_', ' ')}` : ''}
              </p>
              <p>
                {r.receipt || 'Start unverified'} · {r.provider || r.status} · depth {r.depth} · $
                {r.cap.toFixed(3)} cap{r.build ? ' · build ' + r.build : ''}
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
                      {g.skipped ? ` · ${g.skipped} skipped` : ''}
                      {g.returned >= r.depth
                        ? ' · reached the group result cap; coverage may be incomplete'
                        : g.returned === 0
                          ? ' · no returned rows; coverage unknown'
                          : ''}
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
