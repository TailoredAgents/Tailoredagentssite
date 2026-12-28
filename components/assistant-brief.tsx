'use client';

import { useEffect, useRef, useState } from 'react';
import { Building2, ChevronDown, CornerDownRight, X } from 'lucide-react';
import { briefActive, type LeadBrief, type LeadChoice } from '@/lib/assistant/chat-contract';
import { targetFor, type Selection } from '@/lib/assistant/brief-target';
import { BookingWatches } from './assistant-watches';
import { Deliverables } from './assistant-deliverables';
import { TeamComposer } from './assistant-team';
import styles from './assistant-brief.module.css';

async function lookup<T>(query: string, signal: AbortSignal): Promise<T> {
  const result = await fetch('/api/assistant/chat?' + query, { cache: 'no-store', signal });
  if (!result.ok) throw Error('Couldn’t open that lead. Choose another lead or clear the selection.');
  return result.json();
}

export function useBriefSelection(lead: string | null, connected: boolean) {
  const [selection, select] = useState<Selection>();
  const [problem, setProblem] = useState('');
  const [pending, setPending] = useState(!!lead);
  useEffect(() => {
    if (!lead || !connected) {
      setPending(false);
      setProblem('');
      return;
    }
    const controller = new AbortController();
    setPending(true);
    lookup<LeadChoice>('lead=' + encodeURIComponent(lead), controller.signal)
      .then((choice) => {
        if (!controller.signal.aborted) {
          select({ ...choice, sources: false });
          setProblem('');
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted) setProblem(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setPending(false);
      });
    return () => controller.abort();
  }, [lead, connected]);
  return {
    selection,
    select,
    pending,
    problem,
    clear: () => {
      select(undefined);
      setProblem('');
    },
  };
}

export function BriefPicker({
  value,
  onChange,
  canRead,
  busy,
}: {
  value?: Selection;
  onChange: (next?: Selection) => void;
  canRead: boolean;
  busy: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false),
    [query, setQuery] = useState(''),
    [items, setItems] = useState<LeadChoice[]>([]);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setNotice('Looking up leads…');
    setItems([]);
    const timer = setTimeout(
      () =>
        lookup<LeadChoice[]>('leads=' + encodeURIComponent(query), controller.signal)
          .then((list) => {
            if (!controller.signal.aborted) {
              setItems(list);
              setNotice(list.length ? '' : 'No matching active leads.');
            }
          })
          .catch(() => {
            if (!controller.signal.aborted) setNotice('Couldn’t load leads. Try again.');
          }),
      180,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, query]);
  return (
    <div className={styles.toolbar}>
      <button
        type="button"
        className={styles.chip}
        disabled={busy || !!value?.replaces}
        onClick={() => {
          setQuery('');
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        <Building2 size={15} />
        <span>{value ? (value.replaces ? 'Revise · ' : 'Ask about · ') + value.label : 'Ask about a lead'}</span>
        {!value?.replaces && <ChevronDown size={14} />}
      </button>
      {value && (
        <>
          <button
            className={styles.remove}
            type="button"
            disabled={busy}
            onClick={() => onChange()}
            aria-label="Clear lead"
          >
            <X size={15} />
          </button>
          {canRead && !value.replaces && (
            <label>
              <input
                type="checkbox"
                checked={value.sources}
                disabled={busy}
                onChange={(e) => onChange({ ...value, sources: e.target.checked })}
              />{' '}
              Include linked call & email
            </label>
          )}
          <span>Read only</span>
        </>
      )}
      <dialog aria-label="Choose a lead" className={styles.dialog} ref={dialog} onClose={() => setOpen(false)}>
        <header>
          <strong>Which lead?</strong>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close lead picker">
            <X size={18} />
          </button>
        </header>
        <input
          aria-label="Find an active lead"
          placeholder="Company or person"
          maxLength={100}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.preventDefault();
          }}
        />
        {notice && <p role="status">{notice}</p>}
        {items.map((item) => (
          <button
            type="button"
            key={item.id}
            onClick={() => {
              dialog.current?.close();
              onChange({ ...item, sources: false });
            }}
          >
            {item.label}
          </button>
        ))}
      </dialog>
    </div>
  );
}

const progress = {
  queued: 'Queued',
  reading: 'Checking sources…',
  writing: 'Writing…',
  completed: 'Ready',
  stopped: 'Stopped',
  failed: 'Couldn’t finish',
  unknown: 'Unconfirmed',
};

export function BriefCard({
  brief: b,
  handoff,
  work,
  choose,
  stop,
  busy,
}: {
  brief: LeadBrief;
  work?: {canWrite:boolean};
  handoff?: { threadId: string; onSaved: () => void };
  choose: (s: Selection) => void;
  stop: () => void;
  busy: boolean;
}) {
  const active = briefActive(b);
  return (
    <article className="assistant-chat-turn">
      <div className="assistant-chat-message assistant-chat-user">
        <p>{b.message}</p>
      </div>
      <section className={styles.card} aria-label={'Brief for ' + b.label}>
        <header>
          <strong>
            {b.revised ? 'Updated · ' : ''}
            {b.label}
          </strong>
          <span role="status">{progress[b.status]}</span>
        </header>
        {b.original && (
          <details>
            <summary>Original request</summary>
            <p>{b.original}</p>
          </details>
        )}
        {b.status === 'unknown' ? (
          <p>I couldn’t confirm the model response. I kept the reservation and didn’t retry.</p>
        ) : (
          b.answer && <p>{b.answer}</p>
        )}
        {b.citations.some(c => c.kind === 'Lead') && (
          <a href={b.citations.find(c => c.kind === 'Lead')?.url} target="_blank" rel="noopener noreferrer">
            Open source record
          </a>
        )}
        {b.citations.length > 0 && (
          <details>
            <summary>Sources · {b.citations.length}</summary>
            {b.citations.map((c, i) => (
              <blockquote key={i}>
                <a href={c.url} target="_blank" rel="noopener noreferrer">
                  {c.kind} · {new Date(c.date).toLocaleDateString()}
                </a>
                <p>{c.quote}</p>
              </blockquote>
            ))}
            {b.sources &&
              ['Call', 'Email']
                .filter((k) => !b.citations.some((c) => c.kind === k))
                .map((k) => <p key={k}>{k} · No accessible excerpt for this lead.</p>)}
          </details>
        )}
        <footer>
          <button type="button" disabled={busy} onClick={() => choose(targetFor(b))}>
            <CornerDownRight size={14} />
            {active ? 'Revise brief' : 'Ask more'}
          </button>
          {active && (
            <button type="button" disabled={busy} onClick={stop}>
              Stop brief
            </button>
          )}
          {b.status === 'completed' && <BookingWatches briefId={b.id}/>}
          {work && b.status === 'completed' && <Deliverables briefId={b.id} canWrite={work.canWrite}/>}
          {handoff && b.status === 'completed' && b.citations.length > 0 && (
            <TeamComposer {...handoff} briefId={b.id} label={b.label} />
          )}
        </footer>
      </section>
    </article>
  );
}
