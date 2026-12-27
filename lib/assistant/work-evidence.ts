import 'server-only';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { getDatabasePool } from '@/lib/dashboard/db';
import { getLead } from '@/lib/operations/data';
import { getMailThread } from '@/lib/inbox/mail-provider';
import { requireInboxMailbox } from '@/lib/inbox/data';
import { sourceSelect, permitted, scopes, type SourceRow } from '@/lib/conversations/access';
import { briefEvidence } from './brief-evidence';
import { canonical } from './actions';
import type { Principal } from './oauth';
import { AssistantError } from './config';
import { contentSchema, type WorkProposal } from './work-contract';

export function ensure(
  value: unknown,
  message = 'The source or version changed. Reopen your brief and check the latest details.',
): asserts value {
  if (!value) throw new AssistantError('work_changed', message, 409);
}
export const digest = (v: unknown) => createHash('sha256').update(canonical(v)).digest('hex');
export const fileDigest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
export const workEnabled = () =>
  process.env.ASSISTANT_WORK_ENABLED !== 'false' && process.env.ASSISTANT_CHAT_ENABLED !== 'false';
export const reviewerEnabled = () => workEnabled() && process.env.ASSISTANT_REVIEWER_ENABLED !== 'false';
export const workScopes = ['operations:read', 'conversations:read', 'operations:write'] as const;
export async function workTransaction<T>(fn: (db: PoolClient) => Promise<T>) {
  const db = await getDatabasePool().connect();
  try {
    await db.query('BEGIN');
    const result = await fn(db);
    await db.query('COMMIT');
    return result;
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
}
export async function workSources(p: Principal, briefId: string) {
  const c = p.context,
    db = getDatabasePool();
  const brief = (
    await db.query(
      `SELECT b.lead_id,b.sources,b.evidence_hash,b.answer,b.grant_id FROM assistant_lead_briefs b
 JOIN assistant_chat_threads t ON t.id=b.thread_id AND t.runtime_route='responses'
 WHERE b.id=$1 AND t.workspace_id=$2 AND t.user_id=$3 AND b.status='completed'`,
      [briefId, c.workspace.id, c.user.id],
    )
  ).rows[0];
  ensure(brief);
  const rows = (
    await db.query<SourceRow>(
      `${sourceSelect} WHERE s.workspace_id=$1 AND relationship.lead_id=$2 AND s.channel='email'
 AND relationship.deleted_at IS NULL AND relationship.merged_into_id IS NULL AND s.deleted_at IS NULL
 ORDER BY s.last_activity_at DESC,s.id LIMIT 30`,
      [c.workspace.id, brief.lead_id],
    )
  ).rows;
  const scope = rows.length ? await scopes(c) : null;
  const sources = rows
    .filter((r) => scope && permitted(r, scope) && r.mailbox_id && r.thread_id)
    .map((r) => ({
      id: r.id,
      mailboxId: r.mailbox_id!,
      threadId: r.thread_id!,
      conversation: r.conversation_id,
      label:
        (scope?.mailboxes.find((m) => m.id === r.mailbox_id)?.email ?? 'Inbox') +
        ' · ' +
        r.last_activity_at.toLocaleDateString('en-US', { timeZone: 'America/New_York' }) +
        ' · ' +
        r.thread_id!.slice(-10),
    }));
  return { brief, sources };
}
export async function workEvidence(p: Principal, briefId: string, sourceId: string) {
  const { brief, sources } = await workSources(p, briefId);
  const source = sources.find((s) => s.id === sourceId);
  ensure(source, 'Select a linked email conversation you can open.');
  const c = p.context;
  const lead = await getLead(c, brief.lead_id);
  const box = await requireInboxMailbox(c, source.mailboxId);
  const mail = await getMailThread(c, source.mailboxId, source.threadId);
  const message = mail.messages.at(-1);
  ensure(
    lead?.email &&
      z.email().safeParse(lead.email).success &&
      mail.threadId === source.threadId &&
      message?.direction === 'inbound' &&
      message.from.toLowerCase() === lead.email.toLowerCase() &&
      message.replyTargets.length === 1 &&
      message.replyTargets[0].toLowerCase() === lead.email.toLowerCase(),
    'Choose a thread ending with an incoming email from this lead with one matching reply address.',
  );
  const current = await briefEvidence(p, brief.lead_id, brief.sources);
  ensure(current.hash === brief.evidence_hash);
  const target = {
    mailboxId: box.id,
    threadId: source.threadId,
    replyToMessageId: message.id,
    to: message.from,
    subject: /^re:/i.test(message.subject) ? message.subject : 'Re: ' + message.subject,
  };
  ensure(target.subject.length <= 500 && !/[\r\n]/.test(target.subject));
  const records = [
    {
      kind: 'Email',
      url:
        '/dashboard/inbox?' + new URLSearchParams({ channel: 'email', mailbox: box.id, thread: source.threadId }),
      quote: message.text.trim().slice(0, 4500),
    },
    ...current.evidence.records,
  ];
  ensure(records[0].quote, 'The incoming email has no readable text.');
  const evidence = { label: current.evidence.lead, records };
  const origins = [...new Set([sourceId, ...current.sourceIds])].map((id) => ({
    kind: 'vision' as const, id, leadId: brief.lead_id as string,
  }));
  return {
    evidence,
    origins,
    original: brief.grant_id === p.grantId ? String(brief.answer ?? '').slice(0, 6000) : undefined,
    target,
    leadId: brief.lead_id,
    hash: digest({ origins, target, evidence, fullMessage: message.text, from: box.email, brief: current.hash }),
  };
}
export type Evidence = Awaited<ReturnType<typeof workEvidence>>;
export function checkContent(raw: unknown, e: Evidence): WorkProposal {
  const content = contentSchema.parse(raw);
  // The card opens the current Inbox thread from the first reference.
  content.references.sort((a, b) => a.index - b.index);
  const links = content.references.map((r) => {
    const source = e.evidence.records[r.index];
    ensure(
      source && source.quote.includes(r.quote),
      'A source quote could not be verified. Prepare a new version.',
    );
    return source.url;
  });
  ensure(
    content.references.some((r) => r.index === 0),
    'The reply needs evidence from the selected email.',
  );
  return { ...content, ...e.target, links };
}
export function reportBody(v: WorkProposal) {
  return [
    v.brief,
    'Sources',
    ...v.references.map(
      (r, i) => '[' + (i + 1) + '] ' + (r.index === 0 ? 'Incoming email' : 'Record ' + r.index) + ' — ' + r.quote,
    ),
  ].join('\n\n');
}
