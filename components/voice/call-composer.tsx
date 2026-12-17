"use client";

import { recipientPhones, displayPhone } from "@/lib/conversations/phone-options";
import Link from "next/link";
import { useState } from "react";
import { LoaderCircle, Phone } from "lucide-react";
import type { ConversationRecord, ConversationRecipient } from "@/lib/conversations/types";
import { useBrowserPhone } from "./phone-provider";

export function VoiceCallComposer({ record, recipient, outreach }: { outreach?: { id:string; phone:string; name:string; mode: "phone" | "browser" | null; setMode: (value: "phone" | "browser") => void }; record?: ConversationRecord; recipient?: ConversationRecipient | null }) {
  const phone = useBrowserPhone();
  const savedPhones = recipientPhones(recipient);
  const targets = [...new Set([...savedPhones.map(item => item.phone), ...(record?.sources || []).flatMap((source) => source.externalAddresses)].filter((value) => /^\+?[\d\s().-]{7,}$/.test(value)))];
  const [to, setTo] = useState(displayPhone(outreach?.phone || targets[0] || ""));
  const line = phone.workspace.lines.find((item) => item.id === phone.lineId);
  const [selectedMode, setSelectedMode] = useState<"browser" | "phone" | null>(null);
  const mode = line?.callbackPhone ? (outreach?.mode || selectedMode || "phone") : "browser";
  const ready = (mode === "phone" ? Boolean(line?.callbackPhone) : phone.connection === "ready") && Boolean(line?.canCall) && line?.status === "active" && phone.workspace.state === "ready";
  const busy = phone.phase !== "idle";
  const canConnect = phone.workspace.state === "ready" && Boolean(line && (line.canCall || line.canReceive)) && !phone.readOnly && phone.supported !== false;
  const name = outreach?.name || recipient?.name || record?.conversation.personName || "Customer";
  const title = /^\+?[\d\s().-]+$/.test(name) ? "Make a call" : `Call ${name}`;

  return <section className="voice-call-composer" aria-label={outreach ? title : undefined} aria-labelledby={outreach ? undefined : "voice-call-title"}>
    <div className="voice-call-content">
      {!outreach && <header className="voice-composer-heading">
        <h3 id="voice-call-title"><span className="voice-composer-icon"><Phone size={17} aria-hidden="true" /></span>{title}</h3>
        <span className={`voice-call-connection is-${phone.connection}`}><i aria-hidden="true" />{mode === "phone" ? "Personal phone" : phone.connection === "ready" ? "Connected" : phone.connection === "connecting" ? "Connecting…" : "Not connected"}</span>
      </header>}

      {phone.workspace.state !== "ready" ? <div className="voice-setup-notice"><p>{phone.workspace.message}</p><Link href="/dashboard/settings#calling">Review calling setup</Link></div> : <form aria-label={mode === "phone" ? "Start phone call" : "Start browser call"} onSubmit={(event) => {
        event.preventDefault();
        if (ready && !phone.readOnly && !busy && to.trim()) void phone.startCall({ mode, outreachId: outreach?.id, lineId: phone.lineId, to: outreach?.phone || to.trim(), conversationId: record?.conversation.id, recipient: (recipient || record?.recipient) ? { kind: (recipient || record!.recipient)!.kind, id: (recipient || record!.recipient)!.id } : undefined, name });
      }}>
        {phone.workspace.lines.length > 1 ? <label className="voice-call-origin voice-call-line-picker"><span>Calling line</span><select aria-label="Calling line" value={phone.lineId} disabled={phone.readOnly || busy || phone.connection === "connecting"} onChange={(event) => phone.setLineId(event.target.value)}>{phone.workspace.lines.map((item) => <option key={item.id} value={item.id}>{displayPhone(item.phone)}{item.status === "paused" ? " · Paused" : ""}{!item.canCall ? " · Outbound access required" : ""}</option>)}</select></label> : <p className="voice-call-origin"><span>Calling from</span><strong>{line ? displayPhone(line.phone) : "No calling line"}</strong></p>}

        {line?.callbackPhone && outreach ? (
          <label className="out-route">
            <span>Using</span>
            <select aria-label="Call using" value={mode} disabled={busy || phone.readOnly || phone.connection === "connecting"}
              onChange={e => outreach.setMode(e.target.value === "browser" ? "browser" : "phone")}>
              <option value="phone">My phone</option>
              <option value="browser">Browser audio</option>
            </select>
          </label>
        ) : line?.callbackPhone ? <div className="voice-call-method" role="group" aria-label="Call using">
          <button type="button" aria-pressed={mode === "phone"} disabled={busy} onClick={() => setSelectedMode("phone")}>My phone</button>
          <button type="button" aria-pressed={mode === "browser"} disabled={busy} onClick={() => setSelectedMode("browser")}>Browser audio</button>
        </div> : null}
        {outreach && mode === "phone" ? <p className="voice-phone-help">Answer {displayPhone(line?.callbackPhone || "")} and press 1 to connect.</p> : mode === "phone" ? <p className="voice-phone-help">We’ll ring {displayPhone(line?.callbackPhone || "")}. Answer and press 1 to connect. Your customer sees {displayPhone(line?.phone || "")}.</p> : null}
        <fieldset className="voice-call-controls" disabled={phone.readOnly || phone.connection === "connecting"}>
          {!outreach && <label className="voice-field voice-call-destination"><span>Customer phone</span>{savedPhones.length > 1 ? <select aria-label="Customer phone" value={to} disabled={busy} onChange={event => setTo(event.target.value)}>{savedPhones.map(item => <option key={item.phone} value={displayPhone(item.phone)}>{item.label} · {displayPhone(item.phone)}</option>)}</select> : <input type="tel" aria-label="Customer phone *" required readOnly={Boolean(outreach)} disabled={busy} value={to} onChange={(event) => setTo(event.target.value)} list="voice-customer-phones" maxLength={50} autoComplete="tel-national" placeholder="(678) 555-0123" />}<datalist id="voice-customer-phones">{targets.map((target) => <option key={target} value={displayPhone(target)} />)}</datalist></label>}
          <div className="voice-call-actions">
            {busy ? <button type="button" className="voice-button" onClick={() => phone.setExpanded(true)}><Phone size={16} aria-hidden="true" />Open active call</button> : mode === "browser" && phone.connection !== "ready" && canConnect ? <button type="button" className="voice-button is-primary" disabled={phone.connection === "connecting" || line?.status !== "active"} onClick={() => void phone.connectPhone(undefined, false)}>{phone.connection === "connecting" ? <LoaderCircle size={16} className="signin-spinner" aria-hidden="true" /> : <Phone size={16} aria-hidden="true" />}{phone.connection === "connecting" ? "Connecting…" : "Connect phone"}</button> : ready && !phone.readOnly ? <button type="submit" className="voice-button is-primary" disabled={!to.trim()}><Phone size={16} aria-hidden="true" />{mode === "phone" && !outreach ? "Call using my phone" : "Call now"}</button> : null}
          </div>
        </fieldset>

        {outreach && line?.status === "paused" && <p className="voice-phone-help">Calling is paused on this line.</p>}
        {phone.readOnly ? <p className="voice-phone-help">Your dashboard access is read-only.</p> : !line?.canCall ? <p className="voice-phone-help">Calling isn't enabled for your account on this line.</p> : null}
        {mode === "browser" && phone.supported === false ? <p className="voice-phone-help">Calling is unavailable in this browser. Use a supported desktop browser.</p> : null}
        {phone.error && !phone.expanded ? <p className="voice-feedback is-error" role="alert">{phone.error}</p> : null}
      </form>}
    </div>
  </section>;
}
