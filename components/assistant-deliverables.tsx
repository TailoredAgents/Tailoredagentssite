'use client';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { FileText, LockKeyhole, RefreshCw, X } from 'lucide-react';
import type { QuestionList, WorkView, WorkVersion } from '@/lib/assistant/work-contract';
import type { Teammate } from '@/lib/assistant/team-contract';
import styles from './assistant-deliverables.module.css';

const path = '/api/assistant/deliverables';
async function request<T>(query: string, payload?: unknown): Promise<T> {
  const r = await fetch(
    path + query,
    payload
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) }
      : { cache: 'no-store' },
  );
  const data = await r.json();
  if (!r.ok) throw Error(data.error_description || 'I couldn’t verify your access. Please reopen this view.');
  return data;
}
function useRetryId() {
  const prior = useRef({ key: '', id: '' });
  return (value: unknown) => {
    const key = JSON.stringify(value);
    if (prior.current.key !== key) prior.current = { key, id: crypto.randomUUID() };
    return prior.current.id;
  };
}
const states = {
  writing: 'Preparing both outputs…',
  prepared: 'Ready for your review',
  partial: 'PDF saved · draft still missing',
  saved: 'PDF and unsent draft saved',
  stopped: 'Preparation stopped',
  failed: 'I couldn’t verify both outputs. Nothing was saved to Files or Inbox.',
};
const reviewLabels: Record<string, string> = {
  clear: 'No issues found in this version. You still decide what to send.',
  checking: 'Checking both outputs against the evidence…',
  issues: 'Please resolve these points before using the draft.',
  stale: 'This check no longer applies to the current work.',
  stopped: 'Check stopped. Your work is still saved.',
  incomplete: 'The check did not finish. Your work is saved and remains unverified.',
};

function Version({ v }: { v: WorkVersion }) {
  const item = v.proposal;
  return (
    <section className={styles.paper} aria-label={'Version ' + v.version}>
      <strong>
        Version {v.version} · {states[v.state]}
      </strong>
      <small>{v.instruction}</small>
      {item && (
        <>
          <h4>{item.title}</h4>
          <p>{item.brief}</p>
          <details>
            <summary>Check sources ({item.references.length})</summary>
            {item.references.map((r, i) => (
              <p key={i}>
                <a target="_blank" rel="noreferrer" href={item.links[i]}>
                  {r.index === 0 ? 'Incoming email' : 'Record ' + r.index}
                </a>{' '}
                · “{r.quote}”
              </p>
            ))}
          </details>
          <hr />
          <strong>Private Inbox reply · {item.to}</strong>
          <small>{item.subject}</small>
          <p>{item.reply}</p>
        </>
      )}
      {v.hash && !item && <p>The source has changed. Prepare a new brief with the latest evidence.</p>}
      <div className={styles.actions}>
        {v.fileId && v.fileOK !== false && (
          <a href={'/dashboard/assistant/documents/' + v.fileId}>Open saved PDF</a>
        )}
        {item && v.state === 'saved' && (
          <a target="_blank" rel="noreferrer" href={item.links[0]}>
            Open current Inbox thread
          </a>
        )}
      </div>
      {v.fileOK === false && <p role="alert">I can’t verify this file. Its contents or access changed.</p>}
      {v.draftOK === false && (
        <p role="alert">The Inbox draft changed. Your copy takes priority. I won’t replace it.</p>
      )}
      {v.review && (
        <div className={styles.check}>
          <b>Independent check</b>
          <p>{reviewLabels[v.review]}</p>
          {v.issues?.map((issue) => (
            <p key={issue}>{issue}</p>
          ))}
          {v.reviewCost !== undefined && (
            <small>
              {v.reserved ? 'Reserved pending confirmation' : 'Estimated cost'} · &#36;{v.reviewCost.toFixed(5)}
            </small>
          )}
        </div>
      )}
    </section>
  );
}

export function Deliverables({ briefId, canWrite }: { briefId: string; canWrite: boolean }) {
  const modal = useRef<HTMLDialogElement>(null),
    [open, setOpen] = useState(false),
    [value, setValue] = useState<WorkView>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [instruction, setInstruction] = useState(''),
    [source, setSource] = useState('');
  const retryId = useRetryId(),
    sequence = useRef(0);
  const load = useCallback(async () => {
    const ticket = ++sequence.current;
    try {
      const data = await request<WorkView>('?briefId=' + briefId);
      if (ticket === sequence.current) {
        setValue(data);
        setSource(
          (current) =>
            data.versions[0]?.sourceId ?? (current || (data.sources.length === 1 ? data.sources[0].id : '')),
        );
      }
    } catch (e) {
      if (ticket === sequence.current) {
        setValue(undefined);
        setError((e as Error).message);
      }
    }
  }, [briefId]);
  const latest = value?.versions[0],
    working = latest?.state === 'writing' || latest?.review === 'checking';
  useEffect(() => {
    if (!open) return;
    const timer = working ? setInterval(() => void load(), 4000) : undefined;
    const refresh = () => void load();
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [working, load, open]);
  async function act(operation: 'save' | 'stop' | 'prepare' | 'review') {
    setBusy(true);
    setError('');
    const details = {
      operation,
      briefId,
      sourceId: source,
      instruction:
        instruction.trim() || 'Prepare a concise one-page brief and a friendly reply. Flag anything unresolved.',
      previous: latest?.id ?? null,
    };
    try {
      await request(
        '',
        operation === 'prepare'
          ? { ...details, id: retryId(details) }
          : { briefId, operation, id: latest?.id, ...(operation === 'save' ? { hash: latest?.hash } : {}) },
      );
      if (operation === 'prepare') setInstruction('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      await load();
      setBusy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError('');
          setOpen(true);
          setValue(undefined);
          modal.current?.showModal();
          void load();
        }}
      >
        <FileText size={14} />
        Brief &amp; reply
      </button>
      <dialog
        className={styles.dialog}
        ref={modal}
        aria-label="Brief and reply"
        onClose={() => {
          setOpen(false);
          sequence.current++;
          setValue(undefined);
        }}
      >
        <div className={styles.heading}>
          <h3>Brief &amp; reply</h3>
          <button type="button" aria-label="Refresh work" onClick={() => void load()}>
            <RefreshCw size={15} />
          </button>
          <button type="button" aria-label="Close work" onClick={() => modal.current?.close()}>
            <X size={18} />
          </button>
        </div>
        <p>One private PDF and an unsent Inbox reply. Nothing goes to the customer.</p>
        {error && <p role="alert">{error}</p>}
        {!value && !error && <p role="status">Checking the linked email…</p>}
        {value && (
          <>
            {latest && <Version v={latest} />}
            {value.versions.length > 1 && (
              <details>
                <summary>Earlier versions ({value.versions.length - 1})</summary>
                {value.versions.slice(1).map((v) => (
                  <Version v={{ ...v, draftOK: undefined }} key={v.id} />
                ))}
              </details>
            )}
            {!value.sources.length && (
              <p>
                Link an incoming email from this lead in <a href="/dashboard/inbox">Inbox</a> to prepare a reply.
              </p>
            )}
            {working && (
              <button type="button" disabled={busy} onClick={() => void act('stop')}>
                {latest?.state === 'writing' ? 'Stop preparation' : 'Stop check'}
              </button>
            )}
            {value.enabled && canWrite && latest?.current && ['prepared', 'partial'].includes(latest.state) && (
              <button type="button" className={styles.primary} disabled={busy} onClick={() => void act('save')}>
                {latest.state === 'partial' ? 'Finish missing draft' : 'Save PDF and unsent draft'}
              </button>
            )}
            {value.reviewEnabled && canWrite && latest?.state === 'saved' && latest.current && !latest.review && (
              <button type="button" disabled={busy} onClick={() => void act('review')}>
                Run independent check
              </button>
            )}
            {value.enabled &&
              canWrite &&
              !!value.sources.length &&
              latest?.state !== 'partial' &&
              latest?.draftOK !== false && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void act('prepare');
                  }}
                >
                  {!latest && (
                    <label>
                      Email conversation
                      <select required value={source} onChange={(e) => setSource(e.target.value)}>
                        <option value="">Choose a thread</option>
                        {value.sources.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    {latest ? 'What should change in both?' : 'What should I focus on?'}
                    <textarea
                      value={instruction}
                      maxLength={2000}
                      required={!!latest}
                      minLength={2}
                      rows={3}
                      placeholder={
                        latest
                          ? 'Actually, Dayton only. Update both.'
                          : 'Keep the reply short and flag open questions.'
                      }
                      onChange={(e) => setInstruction(e.target.value)}
                    />
                  </label>
                  <small>
                    Preparation and optional checks use the company AI allowance. A correction stops any active
                    check.
                  </small>
                  <button type="submit" className={latest ? undefined : styles.primary} disabled={busy || !source}>
                    {latest ? 'Revise both' : 'Prepare preview'}
                  </button>
                </form>
              )}
            {!canWrite && <p>Enable reviewed changes in Settings to prepare or save a version.</p>}
            {!value.enabled && <p>New work is paused.</p>}
          </>
        )}
        {busy && <p role="status">Checking your work…</p>}
      </dialog>
    </>
  );
}

type Options = { members: Teammate[]; files: { name: string; revision: number; id: string; hash: string }[] };
export function PrivateQuestions() {
  const [list, setList] = useState<QuestionList>(),
    [options, setOptions] = useState<Options>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false),
    [search, setSearch] = useState('');
  const modal = useRef<HTMLDialogElement>(null),
    sequence = useRef(0),
    retryId = useRetryId();
  const load = useCallback(async () => {
    const ticket = ++sequence.current;
    try {
      const result = search
        ? await request<QuestionList>('', { operation: 'searchQuestions', search })
        : await request<QuestionList>('?questions=1');
      if (sequence.current === ticket) setList(result);
    } catch (e) {
      if (sequence.current === ticket) {
        setList(undefined);
        setError((e as Error).message);
      }
    }
  }, [search]);
  useEffect(() => {
    const delay = setTimeout(() => void load(), search ? 300 : 0);
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 15000);
    const refresh = () => void load();
    window.addEventListener('focus', refresh);
    return () => {
      clearTimeout(delay);
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      sequence.current++;
    };
  }, [load, search]);
  async function send(data: Record<string, unknown>, form?: HTMLFormElement) {
    setBusy(true);
    setError('');
    try {
      await request('', data);
      form?.reset();
      modal.current?.close();
      setOptions(undefined);
      if (data.operation === 'ask') setSearch('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      await load();
      setBusy(false);
    }
  }
  function ask(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      d = new FormData(form),
      picked = options?.files.find((f) => f.id === d.get('file'));
    const payload = {
      operation: 'ask',
      question: d.get('question'),
      recipient: d.get('recipient'),
      file: picked ? { id: picked.id, revision: picked.revision, hash: picked.hash } : undefined,
    };
    void send({ ...payload, id: retryId(payload) }, form);
  }
  async function show() {
    setError('');
    setOptions(undefined);
    modal.current?.showModal();
    try {
      setOptions(await request<Options>('?options=1'));
    } catch (e) {
      setError((e as Error).message);
    }
  }
  if (list && !list.enabled) return null;
  return (
    <section className={styles.questions} aria-label="Private questions">
      <div className={styles.heading}>
        <LockKeyhole size={16} />
        <h3>Private questions</h3>
        <button type="button" onClick={() => void show()}>
          Ask privately
        </button>
      </div>
      <p>Just you and one teammate. These messages stay out of the team CRM.</p>
      <input
        type="search"
        aria-label="Search private questions"
        maxLength={160}
        placeholder="Search private questions"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      {error && <p role="alert">{error}</p>}
      {list && !list.items.length && (
        <small>{search ? 'No matching questions.' : 'No private questions yet.'}</small>
      )}
      {list?.items.map((item) => (
        <details key={item.id} className={styles.paper}>
          <summary>
            {item.incoming ? 'Your turn · ' : ''}
            {item.author ? 'To' : 'From'} {item.person} · {item.question.slice(0, 70)}
          </summary>
          <p>{item.question}</p>
          {item.file && (
            <p>
              {item.file.name} · v{item.file.revision} ·{' '}
              {item.file.preview && (
                <>
                  <a target="_blank" rel="noreferrer" href={path + '?preview=1&file=' + item.id}>
                    Preview
                  </a>{' '}
                  ·{' '}
                </>
              )}
              <a href={path + '?file=' + item.id}>Download</a>
            </p>
          )}
          {item.answers.map((r) => (
            <p key={r.id}>
              <b>{r.mine ? 'You' : item.person}</b> · {r.text}
            </p>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget,
                payload = { operation: 'reply', questionId: item.id, answer: new FormData(form).get('answer') };
              void send({ ...payload, id: retryId(payload) }, form);
            }}
          >
            <label>
              Private reply
              <textarea name="answer" rows={2} maxLength={2000} required />
            </label>
            <div className={styles.actions}>
              <button disabled={busy}>Reply privately</button>
              {item.author && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Withdraw this exchange for both people? Downloaded copies will remain.'))
                      void send({ operation: 'revoke', id: item.id });
                  }}
                >
                  Withdraw access
                </button>
              )}
            </div>
          </form>
        </details>
      ))}
      <dialog ref={modal} className={styles.dialog} aria-label="Ask privately">
        <form onSubmit={ask}>
          <h3>Ask one teammate</h3>
          <label>
            Teammate
            <select required defaultValue="" name="recipient">
              <option disabled value="">
                {options ? 'Choose a teammate' : 'Loading teammates…'}
              </option>
              {options?.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {m.email}
                </option>
              ))}
            </select>
          </label>
          <label>
            Question
            <textarea required rows={4} maxLength={2000} name="question" />
          </label>
          <label>
            Private file version (optional)
            <select defaultValue="" name="file">
              <option value="">No file</option>
              {options?.files.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} · v{f.revision} · {f.hash.slice(0, 8)}
                </option>
              ))}
            </select>
          </label>
          <small>
            Select a standalone private file. Source-linked files stay in their original workflow. Only you and
            this teammate can see this exchange for up to 90 days. They can download the selected version. You can
            withdraw future access.
          </small>
          {error && <p role="alert">{error}</p>}
          <div className={styles.actions}>
            <button className={styles.primary} disabled={!options || busy}>
              Share privately
            </button>
            <button type="button" disabled={busy} onClick={() => modal.current?.close()}>
              Cancel
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
