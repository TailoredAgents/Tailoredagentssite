"use client";

import { useEffect, useState } from "react";
import { InboxComposer } from "@/components/inbox/composer";
import { outreachMail } from "@/lib/outreach/email";

export function OutreachEmail({ memberId, userId, email, active, outreachDraft }: {
  memberId: string; userId: string; email: string; active: boolean; outreachDraft?:import("@/lib/outreach/draft").OutreachDraft;
}) {
  const [data, setData] = useState<Awaited<ReturnType<typeof outreachMail>>>();
  const [failed, setFailed] = useState(false);
  const [from, setFrom] = useState("");
  const [visited, setVisited] = useState<string[]>([]);
  useEffect(() => {
    if (!active || data || failed) return;
    let cancelled = false;
    outreachMail(memberId).then(result => {
      if (cancelled) return;
      setData(result);
      setFrom(result.accounts[0]?.mailbox.id || "");
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [active, data, failed, memberId]);

  if (failed) return <p className="out-hint">Mail is unavailable. <button type="button" className="conversation-button" onClick={() => setFailed(false)}>Try again</button></p>;
  if (!data) return <p className="out-hint" role="status">Loading Mail…</p>;
  if (data.email !== email) return <p className="out-hint">The contact changed. Refresh before writing.</p>;
  if (!from) return <p className="out-hint">No sending mailbox is available for your account.</p>;
  return <div className="out-email">
    <label className="out-from">From
      {data.accounts.length === 1 ? <strong>{data.accounts[0].mailbox.email}</strong> :
        <select value={from} onChange={e => {
          if (!visited.includes(from)) setVisited([...visited, from]);
          setFrom(e.target.value);
        }}>
          {data.accounts.map(({mailbox}) => <option key={mailbox.id} value={mailbox.id}>{mailbox.email}</option>)}
        </select>}
    </label>
    {data.accounts.filter(({mailbox}) => from === mailbox.id || visited.includes(mailbox.id)).map(({mailbox, draft}) =>
      <div key={mailbox.id} hidden={mailbox.id !== from}>
        <InboxComposer outreachDraft={outreachDraft} outreach={{id: memberId, email}} mailbox={mailbox} draft={draft} userId={userId}
          readOnly={false} conversationHref="/dashboard/outreach" compact />
      </div>)}
  </div>;
}
