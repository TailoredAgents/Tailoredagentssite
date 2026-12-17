"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Mail,
  Maximize2,
  MessageSquareText,
  Minimize2,
  Phone,
  StickyNote,
} from "lucide-react";

const actions = {
  email: [Mail, "Email"],
  sms: [MessageSquareText, "SMS"],
  call: [Phone, "Call"],
  note: [StickyNote, "Note"],
  log: [ClipboardCheck, "Log outcome"],
} as const;
export type Channel = keyof typeof actions;

export function ConversationDock<T extends Channel>({
  channel,
  tabs,
  onSelect,
  shortViewport,
  children,
  reveal = 0,
  collapsed = false,
  inline = false,
}: {
  channel: T;
  tabs: readonly T[];
  onSelect: (value: T) => void;
  shortViewport: boolean;
  children: ReactNode;
  reveal?: number;
  collapsed?: boolean;
  inline?: boolean;
}) {
  const [mode, setMode] = useState<"compact" | "expanded" | "hidden" | "auto-hidden">(collapsed ? "hidden" : "compact");
  const hidden = mode === "hidden" || mode === "auto-hidden";
  const shell = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    setMode((current) => {
      if (!shortViewport) return current === "auto-hidden" ? "compact" : current;
      if (current !== "compact") return current;
      return shell.current?.querySelector(".conversation-composer-body")?.contains(document.activeElement)
        ? "expanded"
        : "auto-hidden";
    });
  }, [shortViewport]);
  const openChannel = () => setMode(shortViewport ? "expanded" : hidden ? "compact" : mode);
  const lastReveal = useRef(reveal);
  useLayoutEffect(() => {
    if (lastReveal.current === reveal) return;
    lastReveal.current = reveal;
    setMode(inline ? "compact" : "expanded");
    shell.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus();
  }, [reveal, inline]);
  useLayoutEffect(() => {
    const body = shell.current?.querySelector(".conversation-composer-body");
    if (body) body.scrollTop = 0;
  }, [channel]);

  return (
    <div ref={shell} className="conversation-composer-shell" data-mode={hidden ? "hidden" : mode}>
      <div className="conversation-composer-toolbar">
        <div className="conversation-composer-tabs" role="tablist" aria-label="Communication channel">
          {tabs.map((value, index) => {
            const [Icon, label] = actions[value];
            return (
              <button
                key={value}
                type="button"
                role="tab"
                id={"conversation-tab-" + value}
                aria-selected={channel === value}
                aria-controls={"conversation-compose-" + value}
                tabIndex={channel === value ? 0 : -1}
                onClick={() => {
                  onSelect(value);
                  if (inline) setMode("compact");
                  else if (value === "log") setMode("expanded");
                  else openChannel();
                }}
                onKeyDown={(event) => {
                  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                  event.preventDefault();
                  const next =
                    event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? tabs.length - 1
                        : (index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
                  onSelect(tabs[next]);
                  if (inline) setMode("compact");
                  else openChannel();
                  document.getElementById("conversation-tab-" + tabs[next])?.focus();
                }}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </button>
            );
          })}
        </div>
        <div className="conversation-composer-size">
          <button
            type="button"
            className="conversation-icon-button"
            hidden={hidden}
            aria-label={mode === "expanded" ? "Shrink reply" : "Expand reply"}
            title={mode === "expanded" ? "Shrink reply" : "Expand reply"}
            aria-controls="conversation-composer-body"
            onClick={() => setMode(mode === "expanded" ? (shortViewport ? "hidden" : "compact") : "expanded")}
          >
            {mode === "expanded" ? (
              <Minimize2 size={17} aria-hidden="true" />
            ) : (
              <Maximize2 size={17} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="conversation-icon-button"
            aria-label={hidden ? "Expand reply" : "Hide reply"}
            title={hidden ? "Expand reply" : "Hide reply"}
            aria-expanded={!hidden}
            aria-controls="conversation-composer-body"
            onClick={() => setMode(hidden ? "expanded" : "hidden")}
          >
            {hidden ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
          </button>
        </div>
      </div>
      <div className="conversation-composer-body" id="conversation-composer-body" hidden={hidden}>
        {children}
      </div>
    </div>
  );
}
