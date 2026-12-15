"use client";

import { useLayoutEffect, type ReactNode, type RefObject } from "react";
import { InboxTime } from "@/components/inbox/time";
import { smsStatusLabel } from "@/components/sms/shared";
import { VoiceCallCard } from "@/components/voice/call-card";
import type { VoiceCall } from "@/lib/voice/types";

// Resizing the editor should keep the latest message in view unless reading older history.
export function usePinnedTimeline(ref: RefObject<HTMLDivElement | null>, pinned: RefObject<boolean>) {
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new ResizeObserver(() => {
      if (pinned.current && node.clientHeight) node.scrollTop = node.scrollHeight;
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref, pinned]);
}

export function TextEvent({
  author,
  outgoing,
  at,
  status,
  source,
  children,
}: {
  author: string;
  outgoing: boolean;
  at: string;
  status?: string | null;
  source: ReactNode;
  children: ReactNode;
}) {
  return (
    <article
      className={"conversation-event is-" + (outgoing ? "outbound" : "inbound")}
      data-channel="sms"
      aria-label={"SMS from " + author}
    >
      <header>
        <strong>{author}</strong>
        <InboxTime value={at} />
      </header>
      {children}
      <footer>
        <span>{source}</span>
        {status && <span className={"conversation-delivery is-" + status}>{smsStatusLabel(status)}</span>}
      </footer>
    </article>
  );
}

export function CallEvent({ call, readOnly, source }: { call: VoiceCall; readOnly: boolean; source: ReactNode }) {
  return (
    <article
      className="conversation-event thread-call"
      data-channel="call"
      aria-label={call.direction === "inbound" ? "Incoming call" : "Outgoing call"}
    >
      <header>
        <span>{source}</span>
        <InboxTime value={call.createdAt} />
      </header>
      <VoiceCallCard call={call} readOnly={readOnly} />
    </article>
  );
}
