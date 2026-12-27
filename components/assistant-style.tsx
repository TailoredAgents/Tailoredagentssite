'use client';
import { useCallback, useEffect, useState } from 'react';
import {
  choices,
  defaults,
  methodText,
  styleIntent,
  type StyleState,
  type Style,
} from '@/lib/assistant/style-contract';
import css from './assistant-style.module.css';
async function request(payload?: unknown) {
  const r = await fetch(
    '/api/assistant/style',
    payload
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }
      : { cache: 'no-store' },
  );
  const data = await r.json();
  if (!r.ok) throw Error(data.error_description || 'I couldn’t load your preferences.');
  return data;
}
export function ReplyPreferences({ message = '' }: { message?: string }) {
  const [saved, setSaved] = useState<StyleState>(),
    [style, setStyle] = useState<Style>(defaults);
  const [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(''),
    [error, setError] = useState(''),
    [link, setLink] = useState('');
  const load = useCallback(async () => {
    try {
      const result: StyleState = await request();
      const proposal = styleIntent(message);
      setStyle({ ...(result.style ?? defaults), ...(typeof proposal === 'object' ? proposal : {}) });
      setSaved(result);
      setError('');
      setNotice('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, [message]);
  useEffect(() => {
    void load();
  }, [load]);
  async function change(action: 'save' | 'forget' | 'method') {
    if (!saved) return;
    setBusy(true);
    setNotice('');
    setError('');
    try {
      if (action === 'method') {
        const result = await request({ operation: 'method', id: crypto.randomUUID(), style });
        setLink(result.url);
      } else {
        const result: StyleState = await request({
          revision: saved.revision,
          style: action === 'save' ? style : null,
        });
        setSaved(result);
        setStyle(result.style ?? defaults);
        setNotice(result.style ? 'Saved for future replies.' : 'Reply preferences cleared.');
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={css.panel} aria-label="Reply preferences">
      <h3>Reply preferences</h3>
      {saved && (
        <>
          <p>
            {saved.style
              ? 'Saved for you · ' + Object.values(saved.style).join(' · ')
              : 'No saved style. Ask for a different tone anytime by saying “just this time.”'}
          </p>
          <div className={css.row}>
            {(Object.keys(choices) as (keyof Style)[]).map((k) => (
              <label key={k}>
                {k[0].toUpperCase() + k.slice(1)}
                <select
                  disabled={busy}
                  value={style[k]}
                  onChange={(e) => {
                    setStyle({ ...style, [k]: e.target.value });
                    setLink('');
                    setNotice('');
                  }}
                >
                  {choices[k].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className={css.actions}>
            <button
              type="button"
              className="dashboard-primary-button"
              disabled={busy}
              onClick={() => void change('save')}
            >
              Save for me
            </button>
            {saved.style && (
              <button
                type="button"
                className="dashboard-secondary-button"
                disabled={busy}
                onClick={() => void change('forget')}
              >
                Forget reply preferences
              </button>
            )}
          </div>
          <details open={styleIntent(message) === 'method'}>
            <summary>Prepare a team writing method</summary>
            <p>{methodText(style)}</p>
            <p>Only the format above goes in the private draft. Review the audience before publishing.</p>
            {link ? (
              <a href={link}>Review draft and choose audience</a>
            ) : (
              <button
                type="button"
                disabled={busy}
                className="dashboard-secondary-button"
                onClick={() => void change('method')}
              >
                Create private method draft
              </button>
            )}
          </details>
        </>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert">
          {error}{' '}
          <button type="button" onClick={() => void load()}>
            Refresh preferences
          </button>
        </p>
      )}
    </section>
  );
}
