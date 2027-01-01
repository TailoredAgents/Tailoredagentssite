"use client";

import { DraftAssistant } from "@/components/conversations/draft-assistant";
import type { ConversationRecipient } from "@/lib/conversations/types";
import { normalizePhone } from "@/lib/sales/import";
import { useId, useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FilePenLine, LoaderCircle, LockKeyhole, Send, ShieldAlert } from "lucide-react";
import { checkSmsSendAction, saveSmsDraftAction, sendSmsMessageAction } from "@/lib/sms/actions";
import type { SmsActionState, SmsDraft, SmsNumber } from "@/lib/sms/types";
import { smsHref } from "./shared";

const initial: SmsActionState = { status: "idle", message: "" };
type Intent = { requestId: string; to: string; text: string; state: "pending" | "unknown" };

export function SmsComposer({ outreachDraft, number, conversationId, phone, blocked = false, draft, userId, readOnly, conversationHref, recipient, crmConversationId, compact = false, lockRecipient = false, outreachId }: { outreachDraft?: import("@/lib/outreach/draft").OutreachDraft; number: SmsNumber; conversationId?: string; phone?: string; blocked?: boolean; draft?: SmsDraft | null; userId: string; readOnly: boolean; conversationHref?: string; recipient?: ConversationRecipient | null; crmConversationId?: string; compact?: boolean; lockRecipient?: boolean; outreachId?: string }) {
  const elementId = useId();
  const router = useRouter();
  const [to, setTo] = useState(phone || draft?.to || "");
  const [version,setVersion]=useState("");
  const [text, setText] = useState(draft?.text || "");
  const [requestId, setRequestId] = useState("");
  const [unresolved, setUnresolved] = useState(false);
  const [feedback, setFeedback] = useState<SmsActionState>(initial);
  const unresolvedRef = useRef(false);
  const recoveredRecipientIntent = useRef(false);
  const intentRef = useRef<Intent | null>(null);
  const composeKey = recipient ? `${recipient.kind}:${recipient.id}${phone && normalizePhone(phone) !== normalizePhone(recipient.phone || "") ? `:${normalizePhone(phone)}` : ""}` : undefined;
  const newRecipientKey = composeKey ? `tailored-sms-send:${userId}:${number.id}:${composeKey}` : undefined;
  const storageKey = `tailored-sms-send:${userId}:${number.id}:${conversationId || composeKey || (outreachId ? outreachId + ":" + phone : "compose")}`;

  function applyReceipt(receipt: SmsActionState) {
    setFeedback(receipt);
    if (receipt.sendState === "accepted") {
      try { sessionStorage.removeItem(storageKey); if (newRecipientKey && recoveredRecipientIntent.current) sessionStorage.removeItem(newRecipientKey); } catch { /* In-memory state is sufficient for this tab. */ }
      unresolvedRef.current = false; intentRef.current = null; setUnresolved(false); setVersion("");setText(""); setRequestId(crypto.randomUUID());
      if (receipt.crmConversationId && !outreachId) router.replace(`/dashboard/inbox?conversation=${receipt.crmConversationId}`);
      else if (receipt.conversationId && !conversationHref) router.replace(smsHref({ number: number.id, thread: receipt.conversationId }));
      router.refresh();
    } else if (receipt.sendState === "unknown" || receipt.sendState === "pending") {
      const intent = intentRef.current;
      if (intent) {
        const next: Intent = { ...intent, requestId: receipt.requestId || intent.requestId, state: receipt.sendState };
        intentRef.current = next; unresolvedRef.current = true; setUnresolved(true); setRequestId(next.requestId);
        try { sessionStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Retain the original intent in memory. */ }
      }
    } else if (receipt.sendState === "rejected") {
      try { sessionStorage.removeItem(storageKey); if (newRecipientKey && recoveredRecipientIntent.current) sessionStorage.removeItem(newRecipientKey); } catch { /* Storage is optional. */ }
      unresolvedRef.current = false; intentRef.current = null; setUnresolved(false); setRequestId(crypto.randomUUID());
    } else if (!unresolvedRef.current) {
      try { sessionStorage.removeItem(storageKey); if (newRecipientKey && recoveredRecipientIntent.current) sessionStorage.removeItem(newRecipientKey); } catch { /* Storage is optional. */ }
    }
  }

  const [, sendAction, sending] = useActionState(async (state: SmsActionState, form: FormData) => {
    const receipt = await sendSmsMessageAction(state, form); applyReceipt(receipt); return receipt;
  }, initial);
  const [, checkAction, checking] = useActionState(async (state: SmsActionState, form: FormData) => {
    const receipt = await checkSmsSendAction(state, form); applyReceipt(receipt); return receipt;
  }, initial);
  const [draftState, draftAction, saving] = useActionState(saveSmsDraftAction, initial);
  const busy = sending || checking || saving;
  const disabled = readOnly || !number.canSend || number.status !== "active" || blocked || busy || !requestId;

  useEffect(() => {
    try {
      const primary = sessionStorage.getItem(storageKey);
      const raw = primary || (newRecipientKey ? sessionStorage.getItem(newRecipientKey) : null);
      recoveredRecipientIntent.current = !primary && !!raw;
      const stored = raw ? JSON.parse(raw) as Partial<Intent> : null;
      if (stored && typeof stored.requestId === "string" && typeof stored.to === "string" && typeof stored.text === "string" && ["pending", "unknown"].includes(stored.state || "")) {
        intentRef.current = stored as Intent; unresolvedRef.current = true; setUnresolved(true); setRequestId(stored.requestId); setTo(stored.to); setText(stored.text); return;
      }
    } catch { /* Browser storage may be unavailable. */ }
    setRequestId(crypto.randomUUID());
  }, [storageKey, newRecipientKey]);

  const envelopeFields = <><div className="inbox-from"><span>From</span><strong>{number.phone}</strong></div><label className="inbox-field"><span>Recipient phone *</span><input type="tel" name="to" aria-label="Recipient phone *" aria-describedby={`${elementId}-recipient-note`} required maxLength={50} value={to} readOnly={lockRecipient || Boolean(conversationId) || unresolved} onChange={(event) => setTo(event.target.value)} placeholder="(678) 555-0123" autoComplete="tel-national" /><small id={`${elementId}-recipient-note`}>Enter a 10-digit US number. We add +1 automatically.</small></label></>;
  return <section className="inbox-composer sms-composer" aria-labelledby={`${elementId}-title`}><div className="inbox-composer-heading"><h2 id={`${elementId}-title`}>{conversationId ? "Send a text" : "New text message"}</h2><span><LockKeyhole size={13} aria-hidden="true" />Private draft</span></div><form action={unresolved ? checkAction : sendAction} aria-label={conversationId ? "Send SMS reply" : "Compose SMS"} aria-busy={busy} onSubmit={(event) => {
    if ((event.nativeEvent as SubmitEvent).submitter?.getAttribute("data-intent") !== "send" || unresolved) return;
    const intent: Intent = { requestId, to, text, state: "pending" };
    intentRef.current = intent;
    try { sessionStorage.setItem(storageKey, JSON.stringify(intent)); } catch { /* Keep the same intent in memory. */ }
  }}>{recipient ? <><input type="hidden" name="recipientId" value={recipient.id} /><input type="hidden" name="recipientKind" value={recipient.kind} /><input type="hidden" name="composeKey" value={composeKey} /><input type="hidden" name="crmConversationId" value={crmConversationId || ""} /></> : null}{outreachId && <input type="hidden" name="outreachId" value={outreachId}/>}<input type="hidden" name="numberId" value={number.id} /><input type="hidden" name="conversationId" value={conversationId || ""} /><input type="hidden" name="requestId" value={requestId} />
    <fieldset className="inbox-composer-fields" disabled={readOnly || busy}>{compact && (conversationId || lockRecipient) ? <input type="hidden" name="to" value={to} /> : envelopeFields}{outreachDraft&&!text&&!unresolved&&<button type="button" className="inbox-button" onClick={()=>{setVersion(outreachDraft.version);setText(outreachDraft.text);}}>Use {outreachDraft.version.includes(":")?"confirmation":"follow-up"} draft</button>}
        {version&&text&&<><input type="hidden" name="outreachReview" value={version}/><small>Review before sending. Clear the message to switch to a saved draft.</small></>}
        <DraftAssistant key={`${storageKey}:${requestId}`} disabled={disabled || unresolved} request={{ channel: "sms", accountId: number.id, to, threadId: conversationId, conversationId: crmConversationId, recipient: recipient ? { kind: recipient.kind, id: recipient.id } : undefined, currentText: text }} onApply={draft => setText(draft.text)} /><label className="inbox-field inbox-message-field"><span>Text message *</span><textarea name="text" required maxLength={1600} value={text} readOnly={unresolved} onChange={(event) => {setText(event.target.value);if(!event.target.value)setVersion("");}} placeholder="Write a personal text message…" /></label><div className="sms-character-count"><span>Long messages may use multiple billable SMS segments.</span><strong>{text.length.toLocaleString()} / 1,600</strong></div>
    </fieldset>
    {blocked ? <p className="sms-recipient-optout"><ShieldAlert size={16} aria-hidden="true" />Sending is blocked because this recipient has opted out.</p> : null}
    {readOnly ? <p className="inbox-form-help">Your dashboard access is read-only.</p> : number.status === "paused" ? <p className="inbox-form-help">This number is paused. An administrator can resume it in Settings.</p> : !number.canSend ? <p className="inbox-form-help">{number.sendUnavailableReason || "SMS sending is unavailable. Check Business SMS in Settings."}</p> : null}
    {unresolved ? <p className="inbox-send-pending" role="status">The previous send has not been confirmed. Check its status before starting another message. A status check does not send the message again.</p> : null}
    <p className={`inbox-action-message is-${draftState.status}`} role={draftState.status === "error" ? "alert" : "status"}>{draftState.message}</p><p className={`inbox-action-message is-${feedback.status}`} role={feedback.status === "error" ? "alert" : "status"}>{feedback.message}</p>
    <div className="inbox-composer-actions">{(!outreachId || conversationId) && <button type="submit" className="inbox-button" formAction={draftAction} formNoValidate disabled={readOnly || busy || !!version} data-intent="draft">{saving ? <LoaderCircle className="signin-spinner" size={15} aria-hidden="true" /> : <FilePenLine size={15} aria-hidden="true" />}Save private draft</button>}<button type="submit" className="inbox-button inbox-button-primary" disabled={unresolved ? readOnly || busy || !requestId : disabled} formNoValidate={unresolved} data-intent={unresolved ? "check" : "send"}>{sending || checking ? <LoaderCircle className="signin-spinner" size={15} aria-hidden="true" /> : <Send size={15} aria-hidden="true" />}{checking ? "Checking…" : sending ? "Sending…" : unresolved ? "Check SMS status" : "Send text"}</button></div><p className="inbox-delivery-help">Twilio acceptance, carrier delivery, and delivery failures appear separately in the conversation.</p>
  </form></section>;
}
