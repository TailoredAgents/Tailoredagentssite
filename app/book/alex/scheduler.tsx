'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, CalendarCheck, ChevronRight } from 'lucide-react';
import type { PublicSlot as CalendarSlot } from '@/lib/booking/calendar';
import type { DiscoveryHost } from '@/lib/booking/discovery';
import styles from './schedule.module.css';

type PublicSlot = CalendarSlot & { discoveryHost?: DiscoveryHost };
const hostName = (host?: string) => (host === 'jeffrey' ? 'Jeffrey' : host === 'austin' ? 'Austin' : 'Alex');
const storage = 'ta.alex.pending';
type Result = {
  status: string;
  day?: string;
  slots?: PublicSlot[];
  alternatives?: PublicSlot[];
  message?: string;
  startsAt?: string;
  timezone?: string;
  host?: string;
  shadow?: 'alex';
};
async function send(payload: object): Promise<Result> {
  const response = await fetch('/api/smart-cards/booking', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(12000),
  });
  if (response.status >= 500) throw Error();
  return await response.json();
}
const dateKey = (d: Date, timeZone: string) => new Intl.DateTimeFormat('sv-SE', { timeZone }).format(d);
function stamp(start: string, zone: string, long = false) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    ...(long
      ? ({ weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZoneName: 'short' } as const)
      : {}),
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(start));
}
export function Scheduler() {
  const [zone, setZone] = useState('');
  const [day, setDay] = useState('');
  const [slots, setSlots] = useState<PublicSlot[]>([]);
  const [selected, select] = useState<PublicSlot>();
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<Result>();
  const [pending, setPending] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef(0),
    lock = useRef(false),
    invitation = useRef('');
  const heading = useRef<HTMLHeadingElement>(null);

  async function list(date: string, timeZone: string) {
    const id = ++request.current;
    setLoading(true);
    setSlots([]);
    setMessage('');
    setDay(date);
    setZone(timeZone);
    try {
      const r = await send({ operation: 'slots', host: 'alex', day: date || undefined, timezone: timeZone });
      if (request.current !== id) return;
      setSlots(r.slots ?? []);
      setDay(r.day || date || dateKey(new Date(), timeZone));
      if (!r.slots?.length)
        setMessage(r.message || 'No times are open for this date. Try another day or email Alex.');
    } catch {
      if (request.current === id) setMessage('We couldn’t check the calendar. Please try again.');
    } finally {
      if (request.current === id) setLoading(false);
    }
  }
  function remember(key: string) {
    setPending(key);
    try {
      if (key) sessionStorage.setItem(storage, key);
      else sessionStorage.removeItem(storage);
    } catch {
      /* Keep the key in memory when storage is unavailable. */
    }
  }
  async function reconcile(key: string) {
    setBusy(true);
    setPending(key);
    try {
      const r = await send({ operation: 'status', idempotencyKey: key });
      if (r.status === 'confirmed' || r.status === 'cancelled') {
        setResult(r);
        remember('');
        return;
      }
    } catch {
      /* Preserve the recovery key until a definite outcome. */
    } finally {
      setBusy(false);
    }
    setMessage('We can’t confirm this booking yet. Check again or contact Alex before booking another time.');
  }
  useEffect(() => {
    let key = '';
    try {
      key = sessionStorage.getItem(storage) ?? '';
    } catch {
      /* Storage may be unavailable. */
    }
    const fragment = new URLSearchParams(location.hash.slice(1));
    if (fragment.has('invite')) {
      invitation.current = fragment.get('invite') || 'invalid';
      history.replaceState(history.state, '', location.pathname);
    }
    if (key) void reconcile(key);
    else void list('', Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  }, []);
  function step(slot?: PublicSlot) {
    select(slot);
    setMessage('');
    requestAnimationFrame(() => heading.current?.focus());
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (lock.current || !selected) return;
    const fields = new FormData(e.currentTarget);
    lock.current = true;
    const idempotencyKey = crypto.randomUUID();
    remember(idempotencyKey);
    setBusy(true);
    setMessage('');
    try {
      const r = await send({
        operation: 'book',
        idempotencyKey,
        slotId: selected.id,
        discoveryHost: selected.discoveryHost,
        startsAt: selected.startsAt,
        host: 'alex',
        timezone: zone,
        name: fields.get('name'),
        phone: fields.get('phone'),
        consent: fields.get('consent') === 'on',
        invite: invitation.current || undefined,
      });
      if (['pending', 'unknown', 'key_conflict'].includes(r.status)) {
        await reconcile(idempotencyKey);
        return;
      }
      remember('');
      if (r.status === 'confirmed' || r.status === 'cancelled') setResult(r);
      else if (r.status === 'conflict') {
        setSlots(r.alternatives ?? []);
        step();
        setMessage('Availability changed. Check the time and host before confirming.');
      } else
        setMessage(
          r.message || 'We couldn’t reserve this time online. Please email Alex to arrange the call.',
        );
    } catch {
      await reconcile(idempotencyKey);
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }
  const now = new Date();
  const zones = zone ? [...new Set([zone, 'UTC', ...Intl.supportedValuesOf('timeZone')])] : [];
  return (
    <section className={styles.picker} aria-live="polite">
      {result ? (
        <div className={styles.success}>
          <CalendarCheck size={36} />
          <h2>{result.status === 'confirmed' ? 'Your call is booked.' : 'This call was cancelled.'}</h2>
          {result.status === 'confirmed' && result.startsAt && (
            <>
              <strong>{stamp(result.startsAt, result.timezone || zone, true)}</strong>
              <p>
                {hostName(result.host)} will call the number you provided.{' '}
                {result.shadow ? 'Alex is invited to join as an observer. ' : ''}Save this time on your
                calendar. No external invitation or reminder was sent.
              </p>
            </>
          )}
        </div>
      ) : pending && !busy ? (
        <>
          <h2>Check your booking</h2>
          <button className={styles.primary} onClick={() => void reconcile(pending)}>
            Check status
          </button>
        </>
      ) : selected ? (
        <form onSubmit={submit}>
          <button className={styles.back} type="button" onClick={() => step()} disabled={busy}>
            <ArrowLeft size={16} />
            Change time
          </button>
          <h2 tabIndex={-1} ref={heading}>
            Your details
          </h2>
          <div className={styles.when}>
            {stamp(selected.startsAt, zone, true)} · {zone}
          </div>
          <label>
            Your name
            <input name="name" autoComplete="name" required minLength={2} maxLength={100} />
          </label>
          <label>
            Phone number
            <input
              name="phone"
              type="tel"
              autoComplete="tel"
              maxLength={40}
              required
              placeholder="Include country code outside the US"
            />
          </label>
          <label className={styles.consent}>
            <input type="checkbox" name="consent" required />I agree to a call from{' '}
            {hostName(selected.discoveryHost)} at this time about my project
            {selected.discoveryHost ? ', with Alex joining as an observer' : ''}.
          </label>
          <button className={styles.primary} disabled={busy}>
            {busy ? 'Checking your reservation…' : 'Confirm call'} <ChevronRight size={18} />
          </button>
        </form>
      ) : (
        <>
          <h2 ref={heading} tabIndex={-1}>
            Choose a time
          </h2>
          <div className={styles.options}>
            <label>
              Date
              <input
                type="date"
                value={day}
                min={zone ? dateKey(now, zone) : undefined}
                max={zone ? dateKey(new Date(+now + 90 * 86400000), zone) : undefined}
                onChange={(e) => void list(e.target.value, zone)}
              />
            </label>
            <label>
              Time zone
              <select value={zone} onChange={(e) => void list(day, e.target.value)}>
                {zones.map((z) => (
                  <option key={z} value={z}>
                    {z.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {loading ? (
            <p>Checking availability…</p>
          ) : (
            <div className={styles.times}>
              {slots.map((slot) => (
                <button key={slot.id} onClick={() => step(slot)}>
                  {stamp(slot.startsAt, zone)}
                  {slot.discoveryHost && (
                    <small style={{ display: 'block' }}>{hostName(slot.discoveryHost)}</small>
                  )}
                </button>
              ))}
            </div>
          )}
          {!loading && (
            <button type="button" className={styles.back} onClick={() => void list('', zone || 'UTC')}>
              Next available date <ChevronRight size={16} />
            </button>
          )}
        </>
      )}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
