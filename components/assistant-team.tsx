'use client';

import { useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { DateTimeField, LocalTime } from './sales/date-time-field';
import { AssistantInlineReview } from './assistant-inline-review';
import type { HandoffUpdate, Teammate, WorkHandoff } from '@/lib/assistant/team-contract';
import styles from './assistant-team.module.css';

async function request(payload?: unknown) {
  const response = await fetch(
    '/api/assistant/chat' + (payload ? '' : '?teammates=1'),
    payload
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
      : { cache: 'no-store' },
  );
  const data = await response.json();
  if (!response.ok) throw Error(data.error_description || 'Check the record and your permission to share it.');
  return data;
}

export function TeamComposer({
  threadId,
  briefId,
  label,
  onSaved,
}: {
  threadId: string;
  briefId: string;
  label: string;
  onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    attempt = useRef<{ body: string; requestId: string } | null>(null);
  const [members, setMembers] = useState<Teammate[]>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function open() {
    dialog.current?.showModal();
    setError('');
    setMembers(undefined);
    try {
      setMembers(await request());
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget,
      data = new FormData(form);
    const fields = {
      operation: 'teamHandoff',
      threadId,
      briefId,
      audience: 'crm_team',
      recipientUserId: data.get('recipient'),
      nextAction: data.get('summary'),
      context: data.get('context'),
      dueAt: data.get('dueAt'),
    };
    const body = JSON.stringify(fields);
    if (attempt.current?.body !== body) attempt.current = { body, requestId: crypto.randomUUID() };
    setBusy(true);
    setError('');
    try {
      await request({ ...fields, requestId: attempt.current.requestId });
      attempt.current = null;
      form.reset();
      dialog.current?.close();
      onSaved();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button type="button" onClick={() => void open()}>
        Hand off to a teammate
      </button>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-label="Prepare team handoff"
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <form onSubmit={submit}>
          <h3>Hand off · {label}</h3>
          <p>
            Everyone with access to this CRM record can read the handoff. Write only what the team needs. Your
            chat, brief and files stay private.
          </p>
          <label>
            Teammate
            <select required name="recipient" defaultValue="">
              <option disabled value="">
                {!members ? 'Loading teammates…' : members.length ? 'Choose a teammate' : 'No eligible teammates'}
              </option>
              {members?.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {m.email}
                </option>
              ))}
            </select>
          </label>
          <label>
            What should they do?
            <textarea name="summary" rows={2} required minLength={2} maxLength={220} />
          </label>
          <label>
            Shared context (optional)
            <textarea name="context" rows={3} maxLength={4000} />
          </label>
          <DateTimeField name="dueAt" label="Due" required />
          {error && <p role="alert">{error}</p>}
          <div className="assistant-controls">
            <button className="dashboard-button" disabled={!members?.length || busy}>
              {busy ? 'Preparing…' : 'Review handoff'}
            </button>
            <button
              type="button"
              disabled={busy}
              className="dashboard-secondary-button"
              onClick={() => dialog.current?.close()}
            >
              Cancel
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}

export function TeamReview({ id }: { id: string }) {
  const router = useRouter();
  return <AssistantInlineReview id={id} onChanged={() => router.refresh()} />;
}

const labels: Record<HandoffUpdate['status'], string> = {
  pending: 'Awaiting acceptance',
  accepted: 'Accepted',
  completed: 'Completed',
  cancelled: 'Cancelled',
  review: 'Needs review',
  unavailable: 'Unavailable',
  declined: 'Proposal cancelled',
  expired: 'Proposal expired',
};
export function TeamUpdate({ item, onChanged }: { item: HandoffUpdate; onChanged: () => void }) {
  if (item.status === 'review') return <AssistantInlineReview id={item.actionId} onChanged={onChanged} />;
  return (
    <article className={styles.card} aria-label="Team handoff update">
      <strong>
        {labels[item.status]} · {item.recipient}
      </strong>
      <p>{item.summary}</p>
      {item.outcome && <p className={styles.note}>{item.outcome}</p>}
      <small>
        Due <LocalTime value={item.dueAt} /> · <a href={item.url}>Open CRM record</a>
      </small>
    </article>
  );
}

export function TeamWork({ items }: { items?: WorkHandoff[] | null }) {
  if (!items)
    return (
      <p role="status">
        Handoffs couldn’t load. <a href="/dashboard">Check Home</a>
      </p>
    );
  return (
    <section className={styles.work} aria-label="Team handoffs">
      <h3>Team handoffs</h3>
      <div className={styles.columns}>
        {(['incoming', 'outgoing'] as const).map((direction) => {
          const list = items.filter((h) => h.direction === direction),
            incoming = direction === 'incoming';
          const open = list.filter((h) => ['pending', 'accepted'].includes(h.status)),
            closed = list.filter((h) => !open.includes(h));
          function row(h: WorkHandoff) {
            return (
              <article className={styles.card} key={h.id}>
                <small>
                  {labels[h.status as HandoffUpdate['status']]} · {incoming ? 'From' : 'To'} {h.person}
                </small>
                <strong>{h.summary}</strong>
                <p>
                  {h.relationship} · Due <LocalTime value={h.dueAt} />
                </p>
                {h.outcome && <p className={styles.note}>{h.outcome}</p>}
                <div className="assistant-controls">
                  <a href={h.url + '#handoff-' + h.id}>Open handoff</a>
                  {h.threadId && <a href={'/dashboard/assistant?thread=' + h.threadId}>Original chat</a>}
                </div>
              </article>
            );
          }
          return (
            <section key={direction}>
              <h4>
                {incoming ? 'Incoming' : 'Outgoing'} · {open.length}
              </h4>
              {open.length ? open.map(row) : <p>No open {direction} handoffs.</p>}
              {!!closed.length && (
                <details>
                  <summary>Closed ({closed.length})</summary>
                  {closed.map(row)}
                </details>
              )}
            </section>
          );
        })}
      </div>
      {items.length === 100 && <small>Showing up to 100 handoffs, open first.</small>}
    </section>
  );
}
