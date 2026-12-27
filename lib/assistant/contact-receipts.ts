import 'server-only';
import { getDatabasePool } from '@/lib/dashboard/db';
import type { Principal } from './oauth';
import { asAssistant } from './access';
import { emailOutcome } from './email-contract';

export type ContactReceipt = {
  id: string;
  channel: string;
  outcome: string;
  checked: string;
  canCheck: boolean;
};
export function contactOutcome(tool: string, status: string, result: unknown) {
  if (tool === 'send_email') return emailOutcome(status, result);
  if (status === 'awaiting_approval') return 'Needs your review';
  if (status === 'cancelled') return 'Cancelled';
  if (status === 'failed') return 'Attempt failed';
  if (status !== 'succeeded') return 'Outcome unconfirmed · Do not repeat';
  if (tool === 'call_customer') return 'Call requested · Connection unconfirmed';
  const delivery = result as { delivery?: string; deliveryStatus?: string } | null;
  const state = delivery?.deliveryStatus ?? delivery?.delivery;
  if (state === 'delivered') return 'Delivered';
  if (state === 'failed' || state === 'undelivered') return 'Delivery failed';
  return 'Text accepted · Delivery unconfirmed';
}
// A read never replays the action. Use the saved grant and turn linkage, including replaced reviews.
export async function contactReceipts(p: Principal, thread?: string): Promise<ContactReceipt[]> {
  if (!p.scopes.includes('conversations:read')) return [];
  return asAssistant(p, ['conversations:read'], false, async (fresh) => {
    const tools: string[] = [];
    if (fresh.scopes.includes('mail:send')) tools.push('send_email');
    if (fresh.scopes.includes('conversations:send')) tools.push('send_sms');
    if (fresh.scopes.includes('voice:send')) tools.push('call_customer');
    if (!tools.length) return [];
    const rows = (
      await getDatabasePool().query(
        `SELECT a.id,a.tool,a.status,a.result,a.updated_at,m.status AS sms_status FROM assistant_actions a
   LEFT JOIN sms_outbound_intents i ON a.tool='send_sms' AND i.workspace_id=a.workspace_id AND i.actor_user_id=a.user_id
    AND i.request_id::text=a.input->>'requestId' AND i.number_id::text=a.input->>'numberId' AND i.state='accepted'
   LEFT JOIN sms_number_grants g ON g.workspace_id=i.workspace_id AND g.user_id=a.user_id AND g.number_id=i.number_id AND g.can_send
   LEFT JOIN sms_messages m ON m.id=i.message_id AND m.workspace_id=g.workspace_id
   WHERE a.workspace_id=$1 AND a.user_id=$2 AND a.grant_id=$3 AND a.tool=ANY($4::text[])
   AND a.error_code IS DISTINCT FROM 'edited_proposal'
   AND ($5::uuid IS NULL OR EXISTS (
    SELECT 1 FROM assistant_responses_turns t JOIN assistant_chat_threads c ON t.thread_id=c.id
    WHERE t.thread_id=$5 AND t.grant_id=a.grant_id AND c.user_id=a.user_id AND c.workspace_id=a.workspace_id
     AND (t.waiting_action_id=a.id OR starts_with(a.idempotency_key,'chat_'||t.id::text||'_')
      OR EXISTS(SELECT 1 FROM jsonb_array_elements(t.activity) item WHERE right(item->>'reviewUrl',36)=a.id::text))))
   ORDER BY a.created_at DESC,a.id LIMIT 12`,
        [fresh.context.workspace.id, fresh.context.user.id, fresh.grantId, tools, thread ?? null],
      )
    ).rows;
    return rows.map((row) => ({
      id: row.id,
      channel: row.tool === 'send_email' ? 'Email' : row.tool === 'send_sms' ? 'Text' : 'Phone',
      outcome: contactOutcome(
        row.tool,
        row.status,
        row.tool === 'send_sms' ? { delivery: row.sms_status } : row.result,
      ),
      checked: row.updated_at.toISOString(),
      canCheck: row.tool === 'send_email' && ['succeeded', 'running', 'outcome_unknown'].includes(row.status),
    }));
  });
}
export async function receiptAnswer(p: Principal, thread: string) {
  const items = await contactReceipts(p, thread);
  if (!items.length)
    return 'I can’t verify a communication receipt in this chat with your current access. Which action do you mean?';
  if (items.length > 1)
    return 'There are several communication receipts here. Which do you mean? You can check the times in [My work](/dashboard/assistant?view=work).';
  const item = items[0];
  return (
    'The saved ' +
    item.channel.toLowerCase() +
    ' receipt says “' +
    item.outcome +
    '”. ' +
    (item.canCheck
      ? 'You can refresh the email status in [My work](/dashboard/assistant?view=work).'
      : 'See [My work](/dashboard/assistant?view=work) for the recorded time.') +
    ' I didn’t repeat the action.'
  );
}
