'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import css from './assistant-style.module.css';
type Item = {
  id: string;
  leadId: string;
  name: string;
  organization: string;
  due: string;
  timezone: string;
  nextCheck?: string;
  checked?: string;
  revision: number;
  state: string;
  overdue: boolean;
};
type List = { items: Item[]; enabled: boolean; timezone: string; start: string; finish: string };
const labels: Record<string, string> = {
  watching: 'Waiting for the scheduled check',
  paused: 'Paused',
  access: 'Access ended. Reconnect before resuming.',
  transferred: 'The lead changed owners. Resume only if you still want to sponsor this check.',
  uncertain: 'I couldn’t verify the calendar. I’ll retry if your access is available.',
  reminded: 'A date was still missing at the last check. Follow up when ready.',
  booked: 'Booking confirmed at the check. No reminder needed.',
  done: 'Marked done',
  cancelled: 'Cancelled',
};
const when = (t: string, zone: string) =>
  new Date(t).toLocaleString(undefined, { timeZone: zone, timeZoneName: 'short' });
export function BookingWatches({ briefId }: { briefId?: string }) {
  const [data, setData] = useState<List>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [open, setOpen] = useState(!briefId),
    [local, setLocal] = useState(''),
    [notice, setNotice] = useState('');
  const generation = useRef(0),
    saving = useRef(false);
  const load = useCallback(
    async (payload?: object) => {
      if (saving.current) return;
      const request = ++generation.current;
      if (payload) saving.current = true;
      if (payload) {
        setBusy(true);
        setNotice('');
      }
      try {
        const res = await fetch(
          '/api/assistant/watches',
          payload
            ? {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(payload),
              }
            : { cache: 'no-store' },
        );
        const v = await res.json();
        if (request !== generation.current) return;
        if (!res.ok) throw Error(v.error_description || 'Check your access to recurring work in Settings.');
        setData(v);
        setError('');
        if (payload) setNotice(briefId ? 'Watch saved. Find it in My work.' : 'Watch updated.');
      } catch (e) {
        if (request === generation.current) setError((e as Error).message);
      } finally {
        if (payload) {
          saving.current = false;
          setBusy(false);
        }
      }
    },
    [briefId],
  );
  useEffect(() => {
    if (open) {
      void load();
      const timer = setInterval(() => {
        if (!document.hidden) void load();
      }, 60000);
      return () => clearInterval(timer);
    }
  }, [load, open]);
  return (
    <>
      {briefId && (
        <button className="dashboard-secondary-button" type="button" onClick={() => setOpen(!open)}>
          {open ? 'Close booking check' : 'Check for a booking'}
        </button>
      )}
      {open && (
        <section className={css.panel} aria-label="Appointment watches">
          <h3>{briefId ? 'Remind me if we still need a date' : 'Appointment watches'}</h3>
          {data && (
            <>
              {!data.enabled ? (
                <p>New checks are paused. Existing watches can still be cancelled.</p>
              ) : (
                <p>
                  One reminder in My work if TA has no confirmed booking. Quiet hours {data.start.slice(0, 5)}{' '}
                  – {data.finish.slice(0, 5)} · {data.timezone}.
                </p>
              )}
              {briefId && data.enabled && (
                <>
                  <p>
                    Enable recurring work in Settings. Background access keeps checking after sign-out until
                    your grant expires.
                  </p>
                  <div className={css.row}>
                    <label>
                      Check on ({data.timezone})
                      <input
                        type="datetime-local"
                        value={local}
                        onChange={(e) => {
                          setLocal(e.target.value);
                          setNotice('');
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="dashboard-primary-button"
                      disabled={busy || !local || !!notice}
                      onClick={() =>
                        void load({
                          operation: 'watch',
                          id: crypto.randomUUID(),
                          briefId,
                          timezone: data.timezone,
                          local,
                        })
                      }
                    >
                      Set private reminder
                    </button>
                  </div>
                </>
              )}
              {!briefId &&
                (!data.items.length ? (
                  <p>Choose “Check for a booking” on a completed lead brief to get started.</p>
                ) : (
                  data.items.map((w) => {
                    const active = !['done', 'booked', 'cancelled'].includes(w.state);
                    const action = (operation: string, label: string) => (
                      <button
                        type="button"
                        className="dashboard-secondary-button"
                        disabled={busy}
                        onClick={() => void load({ id: w.id, revision: w.revision, operation })}
                      >
                        {label}
                      </button>
                    );
                    return (
                      <article key={w.id}>
                        <a href={'/dashboard/leads/' + w.leadId}>{w.organization || w.name}</a>
                        <strong>
                          {w.overdue ? 'Check delayed. Booking status is unknown.' : labels[w.state]}
                        </strong>
                        <small>
                          Due {when(w.due, w.timezone)}
                          {w.nextCheck ? ' · Next check ' + when(w.nextCheck, w.timezone) : ''}
                          {w.checked ? ' · Checked ' + when(w.checked, w.timezone) : ''}
                        </small>
                        {active && (
                          <div className={css.actions}>
                            {w.state === 'watching'
                              ? action('pause', 'Pause watch')
                              : w.state !== 'reminded' &&
                                data.enabled &&
                                action('resume', 'Resume with my access')}
                            {action('done', 'Mark done')}
                            {action('cancel', 'Cancel watch')}
                          </div>
                        )}
                      </article>
                    );
                  })
                ))}
            </>
          )}
          {busy && <p role="status">Saving watch…</p>}
          {notice && <p role="status">{notice}</p>}
          {error && <p role="alert">{error}</p>}
        </section>
      )}
    </>
  );
}
