'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import css from './assistant-style.module.css';
type Person = { id: string; name: string; email: string };
type Options = {
  members: Person[];
  projects: { id: string; name: string }[];
  files: { id: string; hash: string; revision: number; name: string }[];
};
type Summary = {
  id: string;
  name: string;
  sponsor: string;
  sponsorName: string;
  mine: boolean;
  expires: string;
  revision: number;
};
type Space = Summary & {
  members: Person[];
  entries: {
    id: string;
    name: string;
    decision: string;
    file?: string;
    version: number;
    mine: boolean;
    created: string;
  }[];
};
const path = '/api/assistant/spaces';
async function request(q: string, payload?: object) {
  const r = await fetch(
    path + q,
    payload
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }
      : { cache: 'no-store' },
  );
  const data = await r.json();
  if (!r.ok) throw Error(data.error_description || 'Check your project permissions.');
  return data;
}
export function ProjectSpaces() {
  const [spaces, setSpaces] = useState<Summary[]>([]),
    [space, setSpace] = useState<Space>(),
    [options, setOptions] = useState<Options>();
  const [project, setProject] = useState(''),
    [members, setMembers] = useState<string[]>([]),
    [days, setDays] = useState(30),
    [decision, setDecision] = useState(''),
    [file, setFile] = useState('');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [create, setCreate] = useState(false);
  const seq = useRef(0);
  const load = useCallback(async (id?: string, creating = false) => {
    const n = ++seq.current;
    try {
      const [list, detail, opts] = await Promise.all([
        request(''),
        id ? request('?id=' + id) : undefined,
        id || creating ? request('?options') : undefined,
      ]);
      if (seq.current !== n) return;
      setSpaces(list);
      setSpace(detail);
      setOptions(opts);
      setCreate(creating);
      setError('');
      setDecision('');
      setFile('');
      setProject('');
      setMembers([]);
    } catch (e) {
      if (n === seq.current) {
        setSpace(undefined);
        setCreate(false);
        setSpaces([]);
        setError((e as Error).message);
      }
    }
  }, []);
  useEffect(() => {
    void load();
    return () => {
      seq.current++;
    };
  }, [load]);
  useEffect(() => {
    if (!space) return;
    let cancelled = false;
    const check = async () => {
      try {
        const list: Summary[] = await request('');
        if (!cancelled && !list.some((s) => s.id === space.id && s.revision === space.revision)) {
          setSpace(undefined);
          setSpaces(list);
          setError('Membership or decisions changed. Reopen the space before sharing.');
        }
      } catch {
        if (!cancelled) {
          setSpace(undefined);
          setError('I couldn’t verify access. Refresh your spaces.');
        }
      }
    };
    const timer = setInterval(check, 30000);
    window.addEventListener('focus', check);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener('focus', check);
    };
  }, [space]);
  async function change(operation: string, values: object = {}) {
    const id = space?.id ?? crypto.randomUUID();
    setBusy(true);
    try {
      await request('', { operation, id, revision: space?.revision, ...values });
      await load(operation === 'close' ? undefined : id);
    } catch (e) {
      setSpace(undefined);
      setCreate(false);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const selected = options?.files.find((f) => f.id === file);
  return (
    <section className={css.panel} aria-label="Project spaces">
      <h3>Project spaces</h3>
      <p>Share a decision or a file with named project members. Your chat stays private.</p>
      <div className={css.actions}>
        <button
          type="button"
          className="dashboard-secondary-button"
          disabled={busy}
          onClick={() => void load()}
        >
          Refresh spaces
        </button>
        <button
          type="button"
          className="dashboard-secondary-button"
          disabled={busy}
          onClick={() => void load(undefined, true)}
        >
          New project space
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!space &&
        !create &&
        spaces.map((s) => (
          <article key={s.id}>
            <button type="button" className="dashboard-secondary-button" onClick={() => void load(s.id)}>
              {s.name} · {s.sponsorName}
            </button>
            <small>Expires {new Date(s.expires).toLocaleDateString()}</small>
          </article>
        ))}
      {create && options && (
        <>
          <label>
            Project to sponsor
            <select value={project} onChange={(e) => setProject(e.target.value)}>
              <option value="">Choose a project</option>
              {options.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {p.id.slice(-6)}
                </option>
              ))}
            </select>
          </label>
          {!options.projects.length && (
            <p>Project owners and workspace administrators can sponsor a space for an open project.</p>
          )}
          <label>
            Expires after
            <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {[7, 30, 90].map((n) => (
                <option value={n} key={n}>
                  {n} days
                </option>
              ))}
            </select>
          </label>
          <strong>Who can read all decisions and shared files?</strong>
          {options.members.map((m) => (
            <label key={m.id}>
              <input
                style={{ width: 'auto' }}
                type="checkbox"
                checked={members.includes(m.id)}
                onChange={(e) =>
                  setMembers(e.target.checked ? [...members, m.id] : members.filter((x) => x !== m.id))
                }
              />{' '}
              {m.name} · {m.email}
            </label>
          ))}
          <p>
            Choose up to 12 people. You can remove members later. Expanding the group requires a new space.
          </p>
          <button
            className="dashboard-primary-button"
            type="button"
            disabled={busy || !project || !members.length || members.length > 12}
            onClick={() => void change('create', { project, members, days })}
          >
            Create for selected members
          </button>
        </>
      )}
      {space && options && (
        <>
          <article>
            <strong>{space.name}</strong>
            <small>
              Sponsored by {space.sponsorName} · Expires {new Date(space.expires).toLocaleString()}
            </small>
            {space.members.map((m) => (
              <div key={m.id} className={css.actions}>
                <span>
                  {m.name} · {m.email}
                </span>
                {space.mine && m.id !== space.sponsor && (
                  <button
                    disabled={busy}
                    className="dashboard-secondary-button"
                    type="button"
                    onClick={() => void change('remove', { user: m.id })}
                  >
                    Remove {m.name}
                  </button>
                )}
              </div>
            ))}
          </article>
          <label>
            Decision for these members
            <textarea
              rows={3}
              maxLength={1800}
              value={decision}
              onChange={(e) => setDecision(e.target.value)}
            />
          </label>
          <label>
            Optional file version
            <select value={file} onChange={(e) => setFile(e.target.value)}>
              <option value="">No file</option>
              {options.files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} · v{f.revision} · {f.hash.slice(0, 10)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="dashboard-primary-button"
            disabled={busy || !decision.trim()}
            onClick={() =>
              void change('decision', {
                entry: crypto.randomUUID(),
                decision,
                file: selected && { id: selected.id, revision: selected.revision, hash: selected.hash },
              })
            }
          >
            Share with these members
          </button>
          {space.entries.map((e) => (
            <article key={e.id}>
              <small>
                {e.name} · {new Date(e.created).toLocaleString()}
              </small>
              <p>{e.decision}</p>
              {e.file && (
                <a href={path + '?id=' + space.id + '&file=' + e.id}>
                  Download {e.file} · v{e.version}
                </a>
              )}
              {(e.mine || space.mine) && (
                <button
                  className="dashboard-secondary-button"
                  type="button"
                  disabled={busy}
                  onClick={() => void change('withdraw', { entry: e.id })}
                >
                  Withdraw decision
                </button>
              )}
            </article>
          ))}
          {space.mine && (
            <details>
              <summary>Close this space</summary>
              <p>Everyone loses access. Already downloaded copies remain with recipients.</p>
              <button
                disabled={busy}
                type="button"
                className="dashboard-secondary-button"
                onClick={() => void change('close')}
              >
                Close for everyone
              </button>
            </details>
          )}
        </>
      )}
    </section>
  );
}
