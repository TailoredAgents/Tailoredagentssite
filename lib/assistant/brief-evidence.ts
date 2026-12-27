import 'server-only';
import { createHash } from 'node:crypto';
import { getDatabasePool } from '@/lib/dashboard/db';
import { getLead, listLeads } from '@/lib/operations/data';
import { permitted, scopes, sourceSelect, type SourceRow } from '@/lib/conversations/access';
import { getVoiceCall } from '@/lib/voice/data';
import { getMailThreadHistory } from '@/lib/inbox/mail-provider';
import type { Principal } from './oauth';
import { asAssistant } from './access';
import { AssistantError } from './config';
import type { BriefCitation, LeadChoice } from './chat-contract';

const label = (lead: { organization: string; name: string; id: string }) =>
  [lead.organization, lead.name, lead.id.slice(-8)].filter(Boolean).join(' · ');

export async function chooseLead(p: Principal, id: string): Promise<LeadChoice> {
  return asAssistant(p, ['operations:read'], false, async ({ context }) => {
    const row = (
      await getDatabasePool().query(
        `SELECT id,name,organization FROM leads
   WHERE workspace_id=$1 AND id=$2 AND anonymized_at IS NULL`,
        [context.workspace.id, id],
      )
    ).rows[0];
    if (!row) throw new AssistantError('not_found', 'Choose a current lead you can open.', 404);
    return { id: row.id, label: label(row) };
  });
}

export async function findBriefLeads(p: Principal, q: string) {
  return asAssistant(p, ['operations:read'], false, async ({ context }) =>
    (await listLeads(context, { q, status: 'active' })).items
      .slice(0, 10)
      .map((row) => ({ id: row.id, label: label(row) })),
  );
}

export const briefScopes = (sources: boolean) =>
  sources ? ['operations:read' as const, 'conversations:read' as const] : ['operations:read' as const];

export async function briefEvidence(p: Principal, id: string, sources: boolean) {
  return asAssistant(p, briefScopes(sources), false, async (fresh) => {
    const { context } = fresh;
    const choice = await chooseLead(fresh, id);
    const lead = await getLead(context, id);
    if (!lead) throw new Error('Missing lead');
    const records: BriefCitation[] = [];
    const sourceIds: string[] = [];
    const add = (kind: BriefCitation['kind'], date: string, url: string, value?: string | null) => {
      const quote = value?.trim().slice(0, 2400);
      if (quote) records.push({ kind, date, url, quote });
    };
    const url = '/dashboard/leads/' + id;
    add(
      'Lead',
      lead.updatedAt,
      url,
      [lead.description, lead.interest, lead.nextAction, lead.outcomeSummary].filter(Boolean).join('\n') ||
        lead.status,
    );
    for (const n of lead.notes.slice(0, 3)) add('Lead', n.createdAt, url, n.body);
    if (sources) {
      const { rows } = await getDatabasePool().query<SourceRow>(
        `${sourceSelect}
    WHERE s.workspace_id=$1 AND relationship.lead_id=$2 AND s.channel IN ('email','call')
    AND relationship.deleted_at IS NULL AND relationship.merged_into_id IS NULL AND s.deleted_at IS NULL
    ORDER BY s.last_activity_at DESC,s.id LIMIT 30`,
        [context.workspace.id, id],
      );
      if (rows.length) {
        const scope = await scopes(context);
        const allowed = rows.filter((row) => permitted(row, scope));
        const inbox = (row: SourceRow) => '/dashboard/inbox?conversation=' + row.conversation_id;
        const phone = allowed.find((row) => row.channel === 'call' && row.voice_conversation_id);
        if (phone) {
          const callId = (
            await getDatabasePool().query(
              `SELECT id FROM voice_calls
      WHERE workspace_id=$1 AND voice_conversation_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1`,
              [context.workspace.id, phone.voice_conversation_id],
            )
          ).rows[0]?.id;
          if (callId) {
            const call = await getVoiceCall(context, callId);
            if (call.sourceId === phone.id && call.conversationId === phone.conversation_id && call.recording?.transcript?.trim()) {
              sourceIds.push(phone.id);
              add('Call', call.createdAt, inbox(phone), call.recording.transcript);
            }
          }
        }
        const email = allowed.find((row) => row.channel === 'email' && row.mailbox_id && row.thread_id);
        if (email) {
          const page = await getMailThreadHistory(context, email.mailbox_id!, email.thread_id!, { limit: 10 });
          const prior = records.length;
          for (const m of page.messages.filter((m) => m.direction === 'inbound').slice(-2))
            add('Email', m.createdAt, inbox(email), m.text);
          if (records.length > prior) sourceIds.push(email.id);
        }
      }
    }
    const evidence = { lead: choice.label, status: lead.status, records };
    return { evidence, sourceIds, hash: createHash('sha256').update(JSON.stringify(evidence)).digest('hex') };
  });
}

// Render only verbatim excerpts and internal links assembled by TA.
export function excerpts(records: BriefCitation[], message: string) {
  const terms = new Set(message.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []);
  const score = (line: string) => [...terms].filter((t) => line.toLowerCase().includes(t)).length;
  return records.map((r) => {
    const lines = r.quote.split(/\n+|(?<=[.!?])\s+/).filter(Boolean);
    const line = lines.sort((a, b) => score(b) - score(a))[0] ?? r.quote;
    return { ...r, quote: line.slice(0, 280) + (line.length > 280 ? '…' : '') };
  });
}
