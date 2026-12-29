import type { z } from 'zod';
import type { registerQuery, agreementRegister } from '@/lib/revenue-share/register';

export const agreementNames = {
  external_referral: 'Partner referral agreement',
  internal_commission: 'Internal recruiter agreement',
  customer_service: 'Customer agent-service agreement',
};
const stages = {
  draft: 'Needs company signature',
  released: 'Signed · ready to send',
  sent: 'Awaiting recipient',
  attention: 'Needs attention',
  completed: 'Completed',
  void: 'Void',
};
const delivery: Record<string, string> = {
  pending: 'Email queued',
  sending: 'Sending email',
  sent: 'Provider accepted',
  failed: 'Email failed',
  uncertain: 'Check email outcome',
};
const base = '/dashboard/finance/agreements';
type Filters = z.infer<typeof registerQuery>;
type Register = Awaited<ReturnType<typeof agreementRegister>>;
export function AgreementRecords({ register, filters }: { register: Register; filters: Filters }) {
  const link = (page: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...filters, page })) if (value) params.set(key, String(value));
    return base + '?' + params.toString() + '#agreements';
  };
  return (
    <>
      <form key={link(register.page)} method="get" action={base + '#agreements'} className="agent-form">
        <fieldset>
          {filters.party && (
            <>
              <input type="hidden" name="party" value={filters.party} />
              <p>Showing one linked CRM record. Clear filters to see everyone.</p>
            </>
          )}
          {filters.representative && (
            <>
              <input type="hidden" name="representative" value={filters.representative} />
              <p>Showing one company representative. Clear filters to see everyone.</p>
            </>
          )}
          <label>
            Search agreements
            <input
              type="search"
              name="q"
              defaultValue={filters.q}
              maxLength={120}
              placeholder="Client, partner, signer, representative, email or document ID"
            />
          </label>
          <div className="agent-filters">
            <label>
              Record type
              <select name="kind" defaultValue={filters.kind}>
                <option value="">All types</option>
                {Object.entries(agreementNames).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Signing status
              <select name="stage" defaultValue={filters.stage}>
                <option value="">All statuses</option>
                {Object.entries(stages).map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Environment
              <select name="mode" defaultValue={filters.mode}>
                <option value="">Both</option>
                <option value="live">Live</option>
                <option value="test">Sandbox</option>
              </select>
            </label>
          </div>
          <div className="agent-filters-actions">
            <button type="submit">Apply filters</button>
            <a href={base + '#agreements'}>Clear filters</a>
          </div>
        </fieldset>
      </form>
      <p role="status">
        {register.total
          ? `${register.total} matching ${register.total === 1 ? 'record' : 'records'} · Page ${register.page}`
          : 'No matching agreements on this page.'}
      </p>
      {register.items.map((a) => (
        <article className="agent-row" key={a.id}>
          <div>
            <span className="agent-eyebrow">
              {a.mode === 'live' ? 'Live' : 'Sandbox'} · Version {a.version}
            </span>
            <h3>{a.legal_name}</h3>
            <p>{agreementNames[a.kind as keyof typeof agreementNames]}</p>
            <p>
              {a.signer_name} · {a.email}
              <br />
              Company representative · {a.representative_name}
            </p>
            <strong>{stages[a.stage as keyof typeof stages]}</strong>
            {a.stage === 'attention' && (
              <span> · {a.status === 'sent' ? (delivery[a.delivery] ?? 'Check invitation') : a.status}</span>
            )}
            {a.stage === 'sent' && <span> · {delivery[a.delivery]}</span>}
            <p>
              {a.completed_at ? 'Completed' : 'Created'} {String(a.completed_at ?? a.created_at).slice(0, 10)}
            </p>
          </div>
          <div className="agent-record-links">
            <a href={base + '/' + a.id}>Review agreement</a>
            {a.client_id && <a href={'/dashboard/clients/' + a.client_id}>Client record</a>}
            {a.partner_id && <a href={'/dashboard/partners/' + a.partner_id}>Partner record</a>}
          </div>
        </article>
      ))}
      {(register.page > 1 || register.hasMore) && (
        <nav className="agent-tabs" aria-label="Agreement pages">
          {register.page > 1 && <a href={link(register.page - 1)}>Previous page</a>}
          {register.hasMore && <a href={link(register.page + 1)}>Next page</a>}
        </nav>
      )}
    </>
  );
}

export function ReviewList({
  checks,
}: {
  checks: Awaited<ReturnType<typeof import('@/lib/revenue-share/review').paperworkReview>>;
}) {
  return (
    <section id="checks" className="agent-card">
      <h2>Record checks</h2>
      <p>
        Review active clients, referral partners, shared portal addresses and live agreement evidence. A demo, an
        outside contract or a shared inbox can explain a flag. Confirm the facts before changing records.
      </p>
      <p>
        <a href="?stage=attention#agreements">Check declined, expired and failed invitations</a>
      </p>
      <p>
        <a href="/api/revenue-share/paperwork" download>Download private paperwork summary</a>
        {' · '}All pages, including live and test totals. Excludes names, emails and agreement text.
      </p>
      <details open={checks.page > 1}>
        <summary>{checks.total} items to check</summary>
        {checks.items.map((i) => (
          <div className="agent-row" key={i.record + i.id + i.reason}>
            <div>
              <strong>{i.name}</strong>
              <p>{i.reason}</p>
            </div>
            <a
              href={
                i.record === 'client'
                  ? '/dashboard/clients/' + i.id
                  : i.record === 'partner'
                    ? '/dashboard/partners/' + i.id
                    : i.record === 'agreement'
                      ? base + '/' + i.id
                      : '?party=' + encodeURIComponent(i.id) + '#agreements'
              }
            >
              Review record
            </a>
          </div>
        ))}
        <nav className="agent-tabs" aria-label="Record checks">
          {checks.page > 1 && <a href={'?check=' + (checks.page - 1) + '#checks'}>Previous checks</a>}
          {checks.hasMore && <a href={'?check=' + (checks.page + 1) + '#checks'}>More checks</a>}
        </nav>
      </details>
    </section>
  );
}
