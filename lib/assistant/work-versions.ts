import 'server-only';
import { PDFDocument } from 'pdf-lib';
import type { PoolClient } from 'pg';
import { getDatabasePool } from '@/lib/dashboard/db';
import { prepareDraftSave } from '@/lib/inbox/service';
import { privateDraft } from '@/lib/inbox/private-draft';
import type { Principal } from './oauth';
import { principal } from './oauth';
import { requireScopes, asAssistant } from './access';
import { AssistantError } from './config';
import { renderPrivateDocument } from './managed/private-work';
import { documentDownload, storeDocument } from './documents';
import {
  checkContent,
  digest,
  ensure,
  fileDigest,
  reportBody,
  reviewerEnabled,
  workEnabled,
  workEvidence,
  workScopes,
  workSources,
  workTransaction,
  type Evidence,
} from './work-evidence';
import { modelRequest, reserveWork, runWorkModel, reviewSchema, localFindings } from './work-model';
import { workCommand, type WorkCommand, type WorkView, type WorkProposal } from './work-contract';

type Receipt = { id: string; updatedAt: string; hash: string };
type Row = {
  id: string;
  brief_id: string;
  source_id: string;
  version: number;
  grant_id: string;
  state: WorkView['versions'][number]['state'];
  proposal: WorkProposal | null;
  proposal_hash: string;
  evidence_hash: string;
  expected_draft: Receipt | null;
  file_hash: string;
  file_id: string;
  instruction: string;
  draft_receipt: Receipt | null;
  review_result: { issues: string[] } | null;
  review_state: string | null;
  review_started: Date | null;
  created_at: Date;
  cost: string | null;
  reserved: boolean;
};
const receipt = (d: Awaited<ReturnType<typeof privateDraft>>): Receipt | null =>
  d ? { id: d.id, updatedAt: d.updatedAt, hash: digest(d) } : null;
const draftConflict = 'Your Inbox draft changed. I kept your edits. Check the draft in Inbox before continuing.';
const stale = 'This version is no longer current. Reopen the saved work.';
async function history(brief: string, db: PoolClient | ReturnType<typeof getDatabasePool> = getDatabasePool()) {
  return (
    await db.query<Row>(
      `SELECT w.*,r.amount_micros cost,r.status='reserved' reserved FROM assistant_work_versions w
 LEFT JOIN assistant_chat_requests r ON r.work_id=w.id AND r.step=1 WHERE w.brief_id=$1 ORDER BY version DESC LIMIT 30`,
      [brief],
    )
  ).rows;
}
async function lock(db: PoolClient, p: Principal, briefId: string, grant = true) {
  const c = p.context;
  ensure(
    (
      await db.query(
        `SELECT 1 FROM assistant_lead_briefs b JOIN assistant_chat_threads t ON t.id=b.thread_id
  WHERE b.id=$1 AND t.workspace_id=$2 AND t.user_id=$3 AND b.status='completed' AND t.runtime_route='responses' FOR UPDATE OF b`,
        [briefId, c.workspace.id, c.user.id],
      )
    ).rowCount,
  );
  if (grant) {
    const fresh = await principal(
      (await db.query('SELECT * FROM assistant_grants WHERE id=$1 FOR SHARE', [p.grantId])).rows[0],
      db,
    );
    requireScopes(fresh, [...workScopes], true);
    ensure(workEnabled() && fresh.context.user.id === c.user.id && fresh.context.workspace.id === c.workspace.id);
  }
  return (await history(briefId, db))[0] as Row | undefined;
}
async function lockSource(db: PoolClient, p: Principal, e: Evidence, source: string) {
  ensure(
    (
      await db.query(
        `SELECT 1 FROM crm_conversation_sources s JOIN crm_conversations c
  ON c.workspace_id=s.workspace_id AND s.conversation_id=c.id JOIN leads l ON l.id=c.lead_id AND l.workspace_id=c.workspace_id
  WHERE s.id=$1 AND s.workspace_id=$2 AND s.visible AND s.deleted_at IS NULL AND c.deleted_at IS NULL
  AND c.merged_into_id IS NULL AND l.id=$3 AND l.anonymized_at IS NULL AND lower(l.email)=lower($4)
  AND s.mailbox_id=$5 AND s.thread_id=$6 FOR SHARE OF s,c,l`,
        [source, p.context.workspace.id, e.leadId, e.target.to, e.target.mailboxId, e.target.threadId],
      )
    ).rowCount,
  );
  const ids = e.origins.map((o) => o.id);
  const locked = await db.query(
    `SELECT s.id FROM crm_conversation_sources s JOIN crm_conversations c
     ON s.workspace_id=c.workspace_id AND s.conversation_id=c.id
     WHERE s.id=ANY($1::uuid[]) AND s.workspace_id=$2 AND c.lead_id=$3
     AND s.visible AND s.deleted_at IS NULL AND c.deleted_at IS NULL AND c.merged_into_id IS NULL
     FOR SHARE OF s,c`, [ids, p.context.workspace.id, e.leadId],
  );
  ensure(locked.rowCount === ids.length);
}
async function draft(p: Principal, e: Evidence) {
  return privateDraft(p.context, e.target.mailboxId, e.target.threadId);
}
async function verifiedFile(p: Principal, r: Row) {
  if (!r.file_id) return false;
  try {
    const file = await documentDownload(p.context, r.file_id);
    return (
      file.document.owned &&
      file.document.audience === 'private' &&
      file.document.hash === r.file_hash &&
      fileDigest(file.bytes) === r.file_hash
    );
  } catch {
    return false;
  }
}
function sameProposal(row: Row, e: Evidence) {
  ensure(row.proposal && row.evidence_hash === e.hash && digest(row.proposal) === row.proposal_hash, stale);
  const { title, brief, reply, references } = row.proposal;
  ensure(digest(checkContent({ title, brief, reply, references }, e)) === row.proposal_hash, stale);
  return row.proposal;
}
const agreement = (r: Row) => (r.state === 'saved' ? r.draft_receipt : r.expected_draft);
async function checkSaved(p: Principal, r: Row, e: Evidence) {
  ensure(
    r.state === 'saved' && r.draft_receipt && (await verifiedFile(p, r)),
    'The saved file could not be verified. Review the original before proceeding.',
  );
  ensure(digest(receipt(await draft(p, e))) === digest(r.draft_receipt), draftConflict);
  return sameProposal(r, e);
}

export async function workView(p: Principal, briefId: string): Promise<WorkView> {
  return asAssistant(p, ['operations:read', 'conversations:read'], false, async (fresh) => {
    const { sources } = await workSources(fresh, briefId),
      rows = await history(briefId);
    const result: WorkView = {
      enabled: workEnabled(),
      reviewEnabled: reviewerEnabled(),
      sources: sources.map(({ id, label }) => ({ id, label })),
      versions: [],
    };
    if (!rows.length) return result;
    const newest = rows[0];
    const e = await workEvidence(fresh, briefId, newest.source_id);
    const actual = receipt(await draft(fresh, e));
    for (const r of rows) {
      if (r.source_id !== newest.source_id) continue;
      const proposal =
        r.proposal && r.evidence_hash === e.hash && digest(r.proposal) === r.proposal_hash
          ? r.proposal
          : undefined;
      const latest = r.id === newest.id;
      const fileOK = latest && !!r.file_hash ? await verifiedFile(fresh, r) : undefined;
      const draftOK = latest && digest(agreement(r)) === digest(actual);
      const current = !!proposal && latest && fileOK !== false && draftOK;
      const timeout = Date.now() - r.created_at.getTime() > 120000;
      const checkTimeout = r.review_started && Date.now() - r.review_started.getTime() > 120000;
      const review = !r.review_state
        ? undefined
        : !current
          ? 'stale'
          : r.review_state === 'checking' && checkTimeout
            ? 'incomplete'
            : r.review_state;
      result.versions.push({
        id: r.id,
        version: r.version,
        sourceId: r.source_id,
        state: r.state === 'writing' && timeout ? 'failed' : r.state,
        instruction: r.evidence_hash === e.hash ? r.instruction : '',
        proposal,
        hash: r.proposal_hash,
        fileId: proposal && fileOK !== false ? r.file_id ?? undefined : undefined,
        current,
        fileOK,
        draftOK,
        review,
        issues: current ? r.review_result?.issues : undefined,
        reviewCost: r.cost ? Number(r.cost) / 1e6 : undefined,
        reserved: r.reserved,
      });
    }
    return result;
  });
}

async function prepare(p: Principal, v: Extract<WorkCommand, { operation: 'prepare' }>) {
  const e = await workEvidence(p, v.briefId, v.sourceId);
  const expected = receipt(await draft(p, e));
  const request = await workTransaction(async (db) => {
    const latest = await lock(db, p, v.briefId);
    if (latest?.id === v.id) {
      ensure(latest.source_id === v.sourceId && latest.instruction === v.instruction);
      return;
    }
    ensure((latest?.id ?? null) === v.previous && (!latest || latest.source_id === v.sourceId), stale);
    ensure(latest?.state !== 'partial', 'Finish the saved file’s missing draft before starting a correction.');
    const saved = (await history(v.briefId, db)).find((r) => r.state === 'saved');
    ensure(digest(expected) === digest(saved?.draft_receipt ?? null), draftConflict);
    await lockSource(db, p, e, v.sourceId);
    if (latest)
      await db.query(
        `UPDATE assistant_work_versions SET state=CASE WHEN state='writing' THEN 'stopped' ELSE state END,
   review_state=CASE WHEN review_state='checking' THEN 'stopped' ELSE review_state END WHERE id=$1`,
        [latest.id],
      );
    await db.query(
      `INSERT INTO assistant_work_versions(id,brief_id,version,grant_id,instruction,source_id,evidence_hash,expected_draft,state)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,'writing')`,
      [v.id, v.briefId, (latest?.version ?? 0) + 1, p.grantId, v.instruction, v.sourceId, e.hash, expected],
    );
    const previous = latest?.proposal ? latest : saved;
    const prior = previous?.evidence_hash === e.hash ? sameProposal(previous, e) : null;
    const body = modelRequest(false, {
      employeeRequest: v.instruction,
      evidence: {
        label: e.evidence.label,
        records: e.evidence.records.map(({ kind, quote }) => ({ kind, quote })),
      },
      originalBrief: e.original,
      previous: prior ? { brief: prior.brief, reply: prior.reply } : undefined,
    });
    await reserveWork(db, p, v.id, 0, body);
    return body;
  });
  if (!request) return;
  return async () => {
    try {
      const proposal = checkContent(await runWorkModel(p, v.id, 0, request), e);
      ensure((await workEvidence(p, v.briefId, v.sourceId)).hash === e.hash);
      await workTransaction(async (db) => {
        const row = await lock(db, p, v.briefId);
        ensure(row?.id === v.id && row.state === 'writing');
        await db.query(
          "UPDATE assistant_work_versions SET proposal=$2,proposal_hash=$3,state='prepared' WHERE id=$1",
          [v.id, proposal, digest(proposal)],
        );
      });
    } catch {
      await getDatabasePool().query(
        "UPDATE assistant_work_versions SET state='failed' WHERE id=$1 AND state='writing'",
        [v.id],
      );
    }
  };
}

async function savePair(p: Principal, v: Extract<WorkCommand, { operation: 'save' }>) {
  const first = await workTransaction((db) => lock(db, p, v.briefId));
  ensure(first?.id === v.id && first.proposal_hash === v.hash && first.grant_id === p.grantId, stale);
  if (first.state === 'saved') return;
  ensure(first.state === 'prepared' || first.state === 'partial', stale);
  const e = await workEvidence(p, v.briefId, first.source_id);
  const proposal = sameProposal(first, e);
  ensure(digest(receipt(await draft(p, e))) === digest(first.expected_draft), draftConflict);
  if (first.state === 'prepared') {
    const rendered = await renderPrivateDocument({
      title: proposal.title,
      body: reportBody(proposal),
      format: 'pdf',
    });
    ensure(
      (await PDFDocument.load(rendered.bytes)).getPageCount() === 1,
      'The brief is longer than one page. Ask for a shorter version.',
    );
    await workTransaction(async (db) => {
      const row = await lock(db, p, v.briefId);
      ensure(row?.id === v.id && row.proposal_hash === v.hash, stale);
      if (row.state !== 'prepared') return;
      await lockSource(db, p, e, row.source_id);
      const file = await storeDocument(
        p.context,
        {
          idempotency: 'vision:' + v.id,
          name: proposal.title + '.pdf',
          bytes: rendered.bytes,
          generated: true,
          extracted: rendered.extracted,
        },
        db,
      );
      ensure(
        file.owned &&
          file.status === 'ready' &&
          file.audience === 'private' &&
          file.hash === fileDigest(rendered.bytes),
      );
      await db.query('UPDATE assistant_documents SET routine_sources=$2::jsonb WHERE id=$1', [
        file.id,
        JSON.stringify(e.origins),
      ]);
      await db.query("UPDATE assistant_work_versions SET state='partial',file_id=$2,file_hash=$3 WHERE id=$1", [
        v.id,
        file.id,
        file.hash,
      ]);
    });
  }
  // Two independent commits. Retrying after a disconnect only finishes the draft.
  const partial = await workTransaction((db) => lock(db, p, v.briefId));
  ensure(partial?.id === v.id, stale);
  if (partial.state === 'saved') return;
  ensure(partial.state === 'partial' && (await verifiedFile(p, partial)));
  const latest = await workEvidence(p, v.briefId, partial.source_id);
  sameProposal(partial, latest);
  const previous = partial.expected_draft;
  const persist = await prepareDraftSave(p.context, {
    ...latest.target,
    text: proposal.reply,
    expectedDraft: previous ? { id: previous.id, updatedAt: previous.updatedAt } : null,
  });
  await workTransaction(async (db) => {
    const row = await lock(db, p, v.briefId);
    ensure(row?.id === v.id && row.proposal_hash === v.hash, stale);
    if (row.state === 'saved') return;
    ensure(row.state === 'partial');
    await lockSource(db, p, latest, row.source_id);
    ensure(
      (
        await db.query(
          "SELECT 1 FROM assistant_documents WHERE id=$1 AND content_hash=$2 AND deleted_at IS NULL AND audience='private' AND expires_at>now() FOR SHARE",
          [row.file_id, row.file_hash],
        )
      ).rowCount,
    );
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      'agency-inbox:' + p.context.workspace.id,
    ]);
    ensure(digest(receipt(await draft(p, latest))) === digest(previous), draftConflict);
    const saved = await persist(db);
    const d = (
      await db.query(
        `UPDATE inbox_drafts SET vision_sources=$2::jsonb WHERE id=$1 AND workspace_id=$3 AND author_user_id=$4
    AND mailbox_id=$5 AND thread_key=$6 RETURNING id,recipient AS "to",subject,body AS text,reply_to_message_id AS "replyToMessageId",updated_at`,
        [
          saved.id,
          JSON.stringify(latest.origins),
          p.context.workspace.id,
          p.context.user.id,
          proposal.mailboxId,
          proposal.threadId,
        ],
      )
    ).rows[0];
    ensure(
      d &&
        d.to === proposal.to &&
        d.subject === proposal.subject &&
        d.text === proposal.reply &&
        d.replyToMessageId === proposal.replyToMessageId &&
        d.updated_at.toISOString() === saved.updatedAt,
    );
    const { updated_at, ...content } = d;
    await db.query("UPDATE assistant_work_versions SET state='saved',draft_receipt=$2 WHERE id=$1", [
      v.id,
      receipt({ ...content, updatedAt: updated_at.toISOString() }),
    ]);
  });
}

async function startReview(p: Principal, v: Extract<WorkCommand, { operation: 'review' }>) {
  ensure(reviewerEnabled(), 'Independent review is paused.');
  const first = await workTransaction((db) => lock(db, p, v.briefId));
  ensure(first?.id === v.id && first.grant_id === p.grantId, stale);
  if (first.review_state) return;
  const e = await workEvidence(p, v.briefId, first.source_id);
  const proposal = await checkSaved(p, first, e);
  const request = modelRequest(true, {
    employeeRequest: first.instruction,
    evidence: { label: e.evidence.label, records: e.evidence.records.map(({ kind, quote }) => ({ kind, quote })) },
    brief: proposal.brief,
    reply: proposal.reply,
    references: proposal.references,
  });
  await workTransaction(async (db) => {
    const row = await lock(db, p, v.briefId);
    ensure(row?.id === first.id && !row.review_state, stale);
    await db.query("UPDATE assistant_work_versions SET review_state='checking',review_started=now() WHERE id=$1", [
      v.id,
    ]);
    await reserveWork(db, p, v.id, 1, request);
  });
  return async () => {
    try {
      const independent = reviewSchema.parse(await runWorkModel(p, v.id, 1, request));
      const current = await workEvidence(p, v.briefId, first.source_id);
      await checkSaved(p, first, current);
      const issues = [...new Set([...localFindings(proposal, current, true), ...independent.issues])];
      await workTransaction(async (db) => {
        const row = await lock(db, p, v.briefId);
        ensure(
          reviewerEnabled() &&
            row?.id === v.id &&
            row.review_state === 'checking' &&
            row.proposal_hash === first.proposal_hash,
        );
        await lockSource(db, p, current, first.source_id);
        await db.query('UPDATE assistant_work_versions SET review_state=$2,review_result=$3 WHERE id=$1', [
          v.id,
          issues.length ? 'issues' : 'clear',
          { issues },
        ]);
      });
    } catch {
      await getDatabasePool().query(
        "UPDATE assistant_work_versions SET review_state='incomplete' WHERE id=$1 AND review_state='checking'",
        [v.id],
      );
    }
  };
}

export async function workAction(p: Principal, raw: unknown): Promise<undefined | (() => Promise<void>)> {
  const v = workCommand.parse(raw);
  if (v.operation === 'stop') {
    await workTransaction(async (db) => {
      const row = await lock(db, p, v.briefId, false);
      ensure(row?.id === v.id);
      await db.query(
        `UPDATE assistant_work_versions SET state=CASE WHEN state='writing' THEN 'stopped' ELSE state END,
    review_state=CASE WHEN review_state='checking' THEN 'stopped' ELSE review_state END WHERE id=$1`,
        [v.id],
      );
    });
    return;
  }
  try {
    return await asAssistant(p, [...workScopes], true, async (fresh) => {
      ensure(workEnabled(), 'Work preparation is paused.');
      if (v.operation === 'prepare' || v.operation === 'review') {
        const run = await (v.operation === 'prepare' ? prepare(fresh, v) : startReview(fresh, v));
        // Next runs after() outside the original request's delegated Mail context.
        if (run) return () => asAssistant(fresh, [...workScopes], true, run);
        return undefined;
      }
      await savePair(fresh, v);
      return undefined;
    });
  } catch (error) {
    if (error instanceof AssistantError) throw error;
    throw new AssistantError(
      'work_unavailable',
      'Check your saved file, Inbox draft and current access before trying again.',
      409,
    );
  }
}

// A status question in the originating chat never grants file or send authority.
// Skip ambiguous selections rather than guessing which customer the employee meant.
export async function workStatus(p: Principal, turnId: string) {
  const rows = (
    await getDatabasePool().query(
      `SELECT DISTINCT b.id FROM assistant_responses_turns r
 JOIN assistant_chat_threads t ON r.thread_id=t.id JOIN assistant_lead_briefs b ON b.thread_id=t.id
 JOIN assistant_work_versions v ON v.brief_id=b.id
 WHERE r.id=$1 AND t.user_id=$2 AND t.workspace_id=$3 AND r.grant_id=$4 AND r.routine_id IS NULL LIMIT 2`,
      [turnId, p.context.user.id, p.context.workspace.id, p.grantId],
    )
  ).rows;
  if (!rows.length) return { status: 'No saved brief and reply in this chat.' };
  if (rows.length > 1)
    return { status: 'There are multiple briefs. Ask which one the employee means before taking any action.' };
  const view = await workView(p, rows[0].id);
  const latest = view.versions[0];
  if (!latest) return { status: 'No current work available.' };
  return {
    version: latest.version,
    status: latest.state,
    verified: latest.current,
    review: latest.review ?? 'not requested',
    issues: latest.issues,
    changedDraft: latest.draftOK === false,
    changedFile: latest.fileOK === false,
    note: 'Open Brief & reply to inspect the exact outputs. No send or approval is part of this workflow.',
  };
}
