import 'server-only';
import { z } from 'zod';
import { AssistantError } from '@/lib/assistant/config';
import { insertAuditLog } from '@/lib/dashboard/db';
import type { DashboardContext } from '@/lib/dashboard/data';
import { access, lockSettings, transaction } from './service';
import { directoryPreview, readCoreList } from './core-list';

const request = z
  .object({
    operation: z.literal('replaceCore'),
    confirmPaused: z.literal(true),
    current: z.array(z.uuid()).max(1000),
    list: z.unknown(),
  })
  .strict();

function conflict(message: string): never {
  throw new AssistantError('core_conflict', message, 409);
}

// This operation cannot grant permission, release a reservation or trigger a run.
export async function replaceCore(c: DashboardContext, input: unknown) {
  const v = request.parse(input);
  const ws = c.workspace.id;
  return transaction(async (db) => {
    await access(db, c, 'admin');
    await lockSettings(db, ws);
    const list = (() => {
      try {
        return readCoreList(v.list);
      } catch {
        throw new AssistantError('invalid_core', 'Check the complete ranked public core list.');
      }
    })();
    const rows = (
      await db.query<{
        id: string;
        url: string;
        archived_at: Date | null;
        research_key: string | null;
        research_pass: number | null;
        approved: boolean;
      }>(
        `SELECT id,url,archived_at,research_key,research_pass,
    approval_ref IS NOT NULL AND approved_until>now() AS approved
    FROM intelligence_sources WHERE workspace_id=$1 FOR UPDATE`,
        [ws],
      )
    ).rows;
    const visible = rows.filter((r) => !r.archived_at);
    const plan = directoryPreview(visible, list);
    if (
      plan.current.join() !== v.current.slice().sort().join() ||
      rows.some((r) => (r.research_pass ?? 0) >= list.pass)
    )
      conflict('The list changed or the pass is not newer. Refresh and compare the latest research.');
    if (rows.some((r) => r.approved))
      conflict('Review and pause authorized groups before replacing the directory.');
    if (
      (
        await db.query(
          `SELECT 1 FROM intelligence_runs WHERE workspace_id=$1
    AND status IN ('starting','running','importing','unknown') LIMIT 1`,
          [ws],
        )
      ).rowCount
    )
      conflict('Reconcile outstanding collection runs before replacing the directory.');
    const byUrl = new Map(rows.map((r) => [r.url.toLowerCase(), r]));
    const keys = new Map(rows.filter((r) => r.research_key).map((r) => [r.research_key, r]));
    if (byUrl.size !== rows.length) conflict('Resolve duplicate saved links before importing.');
    for (const g of list.groups) {
      const match = byUrl.get(g.url.toLowerCase());
      if (
        (match?.research_key && match.research_key !== g.key) ||
        (keys.has(g.key) && keys.get(g.key)?.id !== match?.id)
      )
        conflict('A research key and saved group disagree. Reconcile the links first.');
    }
    await db.query(
      'UPDATE intelligence_settings SET enabled=false,adaptive=true,updated_at=now() WHERE workspace_id=$1',
      [ws],
    );
    await db.query(
      "UPDATE intelligence_alerts SET status='cancelled',updated_at=now() WHERE workspace_id=$1 AND status='queued'",
      [ws],
    );
    await db.query(
      `UPDATE intelligence_sources SET enabled=false,approval_ref=NULL,approved_until=NULL,archived_at=now()
   WHERE workspace_id=$1 AND archived_at IS NULL`,
      [ws],
    );
    const incoming = list.groups.map((g) => ({ ...g, url: byUrl.get(g.url.toLowerCase())?.url ?? g.url }));
    await db.query(
      `INSERT INTO intelligence_sources
   (workspace_id,id,url,name,enabled,research_pass,research_rank,research_key,research_cases,research_weeks,research_rules)
   SELECT $1,gen_random_uuid(),x.url,x.name,false,$2,x.rank,x.key,x.cases,x.weeks,x.rules
   FROM jsonb_to_recordset($3::jsonb) AS x(url text,name text,rank int,key text,cases int,weeks int,rules text)
   ON CONFLICT(workspace_id,url) DO UPDATE SET name=excluded.name,archived_at=NULL,
    research_pass=excluded.research_pass,research_key=excluded.research_key,research_rank=excluded.research_rank,
    research_cases=excluded.research_cases,research_weeks=excluded.research_weeks,research_rules=excluded.research_rules`,
      [ws, list.pass, JSON.stringify(incoming)],
    );
    await insertAuditLog(db, {
      workspaceId: ws,
      actorUserId: c.user.id,
      action: 'intelligence.core_replaced',
      targetType: 'integration',
      metadata: {
        pass: list.pass,
        kept: plan.kept,
        added: plan.added,
        archived: plan.removed.map((s) => s.id),
        enabled: false,
      },
    });
  });
}
