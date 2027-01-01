import type { ConversationSummary, ConversationWorkspace } from "@/lib/conversations/types";

function summary(row: ConversationSummary) {
  const { id, title, status, preview, lastActivityAt, ownerName, leadId, unread, channels } = row;
  return { id, title, status, preview, lastActivityAt, ownerName, leadId, unread, channels };
}

export function projectInbox(data: ConversationWorkspace, requested?: string) {
  const record = requested && data.selected?.conversation.id === requested ? data.selected : null;
  const drafts = [];
  for (const source of record?.sources ?? []) {
    const mail = source.mailRecord?.draft;
    const sms = source.smsRecord?.draft;
    if (mail) drafts.push({ channel: "email", id: mail.id, to: mail.to, subject: mail.subject, text: mail.text });
    if (sms) drafts.push({ channel: "sms", id: sms.id, to: sms.to, text: sms.text });
  }
  return {
    items: requested ? [] : data.items.map(summary),
    selected: record ? summary(record.conversation) : null,
    drafts,
    timeline: (record?.timeline ?? []).map(m => ({
      id: m.id, channel: m.voiceCall?.voicemail ? "voicemail" : m.channel, text: m.text,
      subject: m.subject, createdAt: m.createdAt, direction: m.direction, status: m.status,
      attachments: m.emailMessage?.attachments?.length ?? m.mediaCount ?? 0,
    })),
    unavailable: data.sync.filter(s => s.state !== "ready").map(s => s.channel + " · " + s.state.replaceAll("_", " ")),
    pages: data.pages, total: data.total,
  };
}
