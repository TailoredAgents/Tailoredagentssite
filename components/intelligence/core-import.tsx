'use client';
import { useRef, useState } from 'react';
import type { GroupSource } from '@/lib/intelligence/service';
import { directoryPreview, readCoreList, type CoreList } from '@/lib/intelligence/core-list';

type Props = {
  sources: GroupSource[];
  busy: boolean;
  action: (value: Record<string, unknown>) => Promise<Record<string, unknown> | null>;
};

export function CoreImport({ sources, busy, action }: Props) {
  const [preview, setPreview] = useState<{
    list: CoreList;
    plan: ReturnType<typeof directoryPreview>;
  } | null>(null);
  const [error, setError] = useState('');
  const sequence = useRef(0);
  return (
    <details className="intel-post">
      <summary>Replace watchlist from core research</summary>
      <p>
        Choose the complete public A · Core JSON for a newer research pass. Previewing is local. Applying the
        list pauses processing and selects adaptive scheduling. Every group still needs separate approval.
      </p>
      <label>
        Core research file
        <input
          type="file"
          accept=".json,application/json"
          disabled={busy}
          onChange={async (e) => {
            const ticket = ++sequence.current;
            setError('');
            setPreview(null);
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              if (file.size > 1400000) throw Error();
              const list = readCoreList(JSON.parse((await file.text()).replace(/^\uFEFF/, '')));
              if (ticket !== sequence.current) return;
              const plan = directoryPreview(sources, list);
              if (list.pass <= plan.pass) {
                setError('Choose a newer research pass.');
                return;
              }
              setPreview({ list, plan });
            } catch {
              if (ticket === sequence.current)
                setError('Choose a complete ranked public core list with unique group links.');
            }
          }}
        />
      </label>
      {error && (
        <p role="alert" className="intel-error">
          {error}
        </p>
      )}
      {preview && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const result = await action({
              operation: 'replaceCore',
              list: preview.list,
              current: preview.plan.current,
              confirmPaused: true,
            });
            if (result) setPreview(null);
          }}
        >
          <strong>
            Pass {preview.list.pass} · {preview.list.groups.length} core groups
          </strong>
          <p>
            Keep {preview.plan.kept} · Add or restore {preview.plan.added} · Archive{' '}
            {preview.plan.removed.length}. Historical opportunities and receipts stay available.
          </p>
          {preview.plan.removed.length > 0 && (
            <p>To archive · {preview.plan.removed.map((s) => s.name).join(' • ')}</p>
          )}
          <details>
            <summary>Review ranked groups</summary>
            <ol>
              {preview.list.groups.map((g) => (
                <li key={g.key}>
                  {g.key} · {g.name} · {g.url}
                </li>
              ))}
            </ol>
          </details>
          <label className="intel-check">
            <input type="checkbox" required />I reviewed the replacement. Pause collection and cancel queued
            texts. Send nothing.
          </label>
          <button type="submit" disabled={busy}>
            Apply paused core list
          </button>
        </form>
      )}
    </details>
  );
}
