'use client';
import { useEffect, useState } from 'react';
import type { ContactReceipt } from '@/lib/assistant/contact-receipts';
import css from './assistant-style.module.css';
export function ContactReceipts() {
  const [items, setItems] = useState<ContactReceipt[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  async function refresh(id?: string) {
    setBusy(true);
    setError('');
    try {
      if (id) {
        const checked = await fetch('/api/assistant/reviews', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ operation: 'status', id }),
        });
        if (!checked.ok)
          throw Error(
            'I couldn’t confirm the latest status. Check the original message before doing anything else.',
          );
      }
      const res = await fetch('/api/assistant/receipts', { cache: 'no-store' });
      if (!res.ok) {
        setItems([]);
        throw Error('Connect Vision to see your communication receipts.');
      }
      setItems(await res.json());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <section className={css.panel} aria-label="Communication receipts">
      <details>
        <summary>Communication receipts · {items.length}</summary>
        <p>
          Latest 12 recorded attempts for your current connection. Checking a receipt never repeats the
          action.
        </p>
        <button
          type="button"
          className="dashboard-secondary-button"
          disabled={busy}
          onClick={() => void refresh()}
        >
          Refresh receipts
        </button>
        {error && <p role="alert">{error}</p>}
        {items.map((r) => (
          <article key={r.id}>
            <strong>
              {r.channel} · {r.outcome}
            </strong>
            <small>
              Recorded {new Date(r.checked).toLocaleString()} · {r.id.slice(-8)}
            </small>
            {r.canCheck && (
              <button
                type="button"
                disabled={busy}
                className="dashboard-secondary-button"
                onClick={() => void refresh(r.id)}
              >
                Check email status
              </button>
            )}
          </article>
        ))}
      </details>
    </section>
  );
}
