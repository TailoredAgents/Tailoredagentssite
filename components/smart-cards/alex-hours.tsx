'use client';
import { useActionState } from 'react';
import type { alexSettings } from '@/lib/booking/alex';
type Settings = NonNullable<Awaited<ReturnType<typeof alexSettings>>>;
const format = (m: number | null) =>
  m == null ? '' : String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
export function AlexHours({
  settings: s,
  save,
}: {
  settings: Settings;
  save: (previous: string, form: FormData) => Promise<string>;
}) {
  const [message, action, pending] = useActionState(save, '');
  return (
    <section className="dashboard-panel cards-panel">
      <h2>Alex Stanton · Sales</h2>
      <p>
        {s.published ? 'Published' : 'Hidden'} · alex@tailoredagents.com · <code>/c/alex</code> ·{' '}
        <code>/book/alex</code>
      </p>
      <details>
        <summary>Manage discovery hours</summary>
        <form action={action} key={s.version} style={{ display: 'grid', gap: 14, marginTop: 16 }}>
          <input type="hidden" name="version" value={s.version} />
          <p>
            30-minute phone calls, at least two hours ahead. Choose US Eastern hours in half-hour steps
            starting at 3 AM or later.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, i) => (
              <label key={day}>
                <input
                  type="checkbox"
                  name="days"
                  value={i + 1}
                  defaultChecked={s.sales_days?.includes(i + 1)}
                />{' '}
                {day}
              </label>
            ))}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
            <label>
              Start{' '}
              <input
                type="time"
                name="opens"
                min="03:00"
                step="1800"
                required
                defaultValue={format(s.opens_minute)}
              />
            </label>
            <label>
              End{' '}
              <input
                type="time"
                name="closes"
                min="03:30"
                step="1800"
                required
                defaultValue={format(s.closes_minute)}
              />
            </label>
            <label>
              Daily limit{' '}
              <input type="number" name="cap" min="1" max="24" required defaultValue={s.daily_cap ?? ''} />
            </label>
          </div>
          <label>
            <input type="checkbox" required name="confirmed" /> I confirmed Alex’s work email, days and hours
            with Alex.
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <button disabled={pending} className="dashboard-primary-button" name="operation" value="save">
              Save and keep hidden
            </button>
            <button disabled={pending} className="dashboard-primary-button" name="operation" value="publish">
              Publish card and booking page
            </button>
            {s.published && (
              <button disabled={pending} name="operation" value="hide" formNoValidate>
                Unpublish
              </button>
            )}
          </div>
        </form>
        <p role="status">{message}</p>
      </details>
    </section>
  );
}
