'use client';
import { useActionState } from 'react';
import type { discoverySettings } from '@/lib/booking/discovery';
type Settings = NonNullable<Awaited<ReturnType<typeof discoverySettings>>>;
export function DiscoveryHosts({
  settings: s,
  save,
}: {
  settings: Settings;
  save: (previous: string, form: FormData) => Promise<string>;
}) {
  const [message, action, pending] = useActionState(save, '');
  const version = <input type="hidden" name="revision" value={s.revision} />;
  return (
    <section className="dashboard-panel cards-panel">
      <h2>Discovery hosts</h2>
      <p>
        {s.training
          ? 'Austin and Jeffrey share discovery calls. Alex keeps the lead and joins as an observer.'
          : 'Alex leads discovery calls.'}
      </p>
      <details>
        <summary>Calendar checks and host assignment</summary>
        <p>
          New calls follow Alex’s booking hours. When both hosts are free, the teammate with fewer assignments
          goes next. Existing bookings stay with the agreed host.
        </p>
        <p>
          Austin ·{' '}
          {s.austin
            ? 'Calendar bridge configured. Each opening still needs a fresh check.'
            : 'Waiting for a verified calendar connection.'}
        </p>
        <p>
          Jeffrey ·{' '}
          {s.through
            ? 'Team calendar verified through ' + s.through + ' Eastern'
            : 'Waiting for Jeffrey to confirm his team calendar.'}
        </p>
        {s.jeffrey && (
          <form key={s.revision} action={action} style={{ display: 'grid', gap: 12, marginBlock: 16 }}>
            {version}
            <label>
              Verified through (Eastern){' '}
              <input
                type="date"
                name="through"
                min={s.today}
                max={s.latest}
                defaultValue={s.through ?? ''}
                required
              />
            </label>
            <label>
              <input type="checkbox" name="confirmed" required /> I’ve checked my Tailored Agents calendar and
              blocked all conflicts through this date. Use my open times for discovery calls. I’ll keep it
              current or withdraw this confirmation.
            </label>
            <div>
              <button disabled={pending} className="dashboard-primary-button" name="routing" value="verify">
                Confirm my calendar
              </button>{' '}
              {s.through && (
                <button disabled={pending} name="routing" value="withdraw" formNoValidate>
                  Withdraw confirmation
                </button>
              )}
            </div>
          </form>
        )}
        {s.owner && (
          <form action={action} style={{ marginTop: 16 }}>
            {version}
            <button
              className="dashboard-primary-button"
              disabled={pending || (!s.training && (!s.austin || !s.through))}
              name="routing"
              value={s.training ? 'alex' : 'training'}
            >
              {s.training ? 'Make Alex primary' : 'Split new calls between Austin and Jeffrey'}
            </button>
          </form>
        )}
        <p role="status">{message}</p>
      </details>
    </section>
  );
}
