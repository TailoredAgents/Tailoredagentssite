'use client';
import { useRef, useState } from 'react';
import type { Workspace } from '@/lib/intelligence/service';

type Props = {
  connection: NonNullable<Workspace['grokAdmin']>;
  busy: boolean;
  action: (value: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
};

const stamp = (v: string) =>
  new Date(v).toLocaleString('en-US', {
    timeZone: 'America/New_York',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });

export function GrokConnection({ connection: c, busy, action }: Props) {
  const url = useRef<HTMLInputElement>(null),
    key = useRef<HTMLInputElement>(null);
  const [replace, setReplace] = useState(false);
  const [testing, setTesting] = useState(false);
  const last = c.attempts[0];
  const saved = !!c.revision;
  const active = !!c.activeSince;
  const pending = last?.status === 'sending';
  const request = (kind: string, fields: Record<string, unknown> = {}) =>
    action({ operation: 'grok', connection: { kind, revision: c.revision, ...fields } });
  return (
    <section className="intel-panel intel-settings" aria-labelledby="grok-title">
      <h2 id="grok-title">Grok Bot connection</h2>
      <p>
        <strong>{active ? 'Live delivery on' : saved ? 'Saved · live delivery off' : 'Disconnected'}</strong>
        {active && (
          <>
            {' '}
            · {c.used} of {c.limit} live attempts today, Eastern time.{' '}
            {c.summary ? 'CRM link and review summary' : 'CRM link and timing only'}.
          </>
        )}
      </p>
      {active && c.summary && (
        <p>New verified needs get priority for 30 minutes. During ongoing monitoring, eligible open needs can
          reach Alex for private review up to two hours after the post or qualifying comment. No backlog.</p>
      )}
      {active && c.limit && c.used >= c.limit && (
        <p className="intel-error">
          Daily Grok limit reached. Only fresh opportunities can qualify tomorrow.
        </p>
      )}
      {saved && last && (
        <div role="status" className="intel-post">
          <strong>
            {last.test ? 'Connection test' : 'Live request'} · {last.status}
            {last.http ? ' · HTTP ' + last.http : ''}
          </strong>
          <small>{stamp(last.started)} Eastern</small>
          <p>
            {last.test ? 'Test' : 'Handoff'} ID <code>{last.handoff ?? last.id}</code>
          </p>
          {last.status === 'accepted' && (
            <p>
              Grok accepted the request.{' '}
              {last.test
                ? 'Ask Alex to match the test ID in his routine history.'
                : 'This does not confirm that Alex saw it.'}
            </p>
          )}
          {last.status === 'unknown' && (
            <p>Outcome uncertain. Check Grok’s run history before another test. No automatic retry.</p>
          )}
          {last.status === 'rejected' && (
            <p>Check the routine URL, key, pause setting and usage limits. No automatic retry.</p>
          )}
          {pending && <p>Request recorded. Refresh in a minute before taking another action.</p>}
        </div>
      )}
      {saved && c.attempts.length > 1 && (
        <details>
          <summary>Earlier requests on this connection</summary>
          {c.attempts.slice(1).map((t) => (
            <p className="intel-post" key={t.id}>
              {stamp(t.started)} ET · {t.test ? 'Test' : 'Live'} · {t.status} {t.http}
              <br />
              <code>{t.handoff ?? t.id}</code>
            </p>
          ))}
        </details>
      )}
      {active ? (
        <>
          <p>
            Only new, qualified opportunities can be sent while collection is enabled. Pausing stops new
            requests. A request already in progress may still arrive.
          </p>
          <button type="button" disabled={busy} onClick={() => request('pause')}>
            Pause Grok delivery
          </button>
        </>
      ) : !saved || replace ? (
        <>
          <p>
            Copy the URL from Webhook in Alex’s private Grok Bot routine. Grok may use api2.cursor.sh. Both
            fields are encrypted when saved. Saving sends nothing.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!url.current || !key.current) return;
              const fields = { url: url.current.value, key: key.current.value };
              url.current.value = '';
              key.current.value = '';
              await request('save', fields);
            }}
            autoComplete="off"
          >
            <div className="intel-form-grid">
              <label>
                Routine webhook URL
                <input
                  ref={url}
                  required
                  type="password"
                  autoComplete="new-password"
                  spellCheck={false}
                  maxLength={2048}
                />
              </label>
              <label>
                Routine bearer key
                <input
                  ref={key}
                  required
                  type="password"
                  autoComplete="new-password"
                  spellCheck={false}
                  maxLength={2100}
                />
              </label>
            </div>
            <p className="intel-help">
              In Routine bearer key, paste either the Webhook key or the full Authorization header. Use one,
              never both.
            </p>
            <button className="primary" disabled={busy}>
              {saved ? 'Replace connection' : 'Save connection'}
            </button>
            {saved && (
              <button type="button" disabled={busy} onClick={() => setReplace(false)}>
                Cancel
              </button>
            )}
          </form>
        </>
      ) : (
        <>
          <p>
            A test sends one fictional event with a unique ID. No lead or CRM data is included. Each run can
            consume Alex’s Grok usage.
          </p>
          <label className="intel-check">
            <input type="checkbox" checked={testing} onChange={(e) => setTesting(e.target.checked)} />I
            approve one test to Alex’s private routine.
          </label>
          <button
            type="button"
            className="primary"
            disabled={!testing || busy || pending}
            onClick={() => {
              setTesting(false);
              void request('test', { approveUsage: true });
            }}
          >
            Send fictional test
          </button>
          {last?.test && last.status === 'accepted' && (
            <details>
              <summary>Set up live delivery</summary>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  void request('activate', {
                    confirmed: true,
                    testId: last.id,
                    dailyLimit: Number(form.get('limit')),
                    summary: form.has('summary'),
                  });
                }}
              >
                <p>
                  Only opportunities published after activation are eligible. Each request shares a private
                  CRM link, signal type, publication time and reference IDs.
                </p>
                <label>
                  Daily live attempt limit (Eastern time)
                  <input name="limit" type="number" min={1} max={1000} required />
                </label>
                <label className="intel-check">
                  <input type="checkbox" name="summary" />
                  Also share the Facebook link, score, opportunity type, problem and AI suggestion.
                </label>
                <label className="intel-check">
                  <input type="checkbox" required />
                  Alex confirmed this test ID in his private routine. I approve the selected data and Grok
                  usage.
                </label>
                <button disabled={busy}>Enable live Grok delivery</button>
              </form>
            </details>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
            <button type="button" disabled={busy || pending} onClick={() => setReplace(true)}>
              Replace URL and key
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm('Remove the saved URL and key? Any in-flight request may still arrive.'))
                  void request('disconnect');
              }}
            >
              Disconnect Grok Bot
            </button>
          </div>
        </>
      )}
    </section>
  );
}
