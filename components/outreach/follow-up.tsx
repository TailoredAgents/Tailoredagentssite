"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, PanelRightOpen, PanelRightClose } from "lucide-react";
import { ConversationDock } from "@/components/conversations/conversation-dock";
import { CallEvent, TextEvent, usePinnedTimeline } from "@/components/conversations/thread-events";
import { SmsComposer } from "@/components/sms/composer";
import { VoiceCallComposer } from "@/components/voice/call-composer";
import { useBrowserPhone } from "@/components/voice/phone-provider";
import { displayPhone } from "@/lib/conversations/phone-options";
import { formatEasternTime, businessDateKey } from "@/lib/time";
import { saveOutreachOutcome, addOutreachNote } from "@/lib/outreach/actions";
import { outcomes,canBookOutcome,canScheduleCallback,isPartnerOutcome } from "@/lib/outreach/outcomes";
import type { Workspace } from "@/lib/outreach/workspace";
import { OutreachEmail } from "./email";
import {followUpDraft} from "@/lib/outreach/draft";
import { Booking, type WrapUp } from "./booking";

type Member = NonNullable<Workspace["selected"]>;
type Channels = NonNullable<Workspace["channels"]>;
type Tab = "email" | "call" | "sms" | "note" | "log";

function History({ channels, member, editable }: { channels: Channels; member: Member; editable: boolean }) {
  const ref = useRef<HTMLDivElement>(null),
    pinned = useRef(true);
  usePinnedTimeline(ref, pinned);
  const events = [
    ...channels.messages.map((m) => ({
      key: m.id,
      at: m.at,
      content: (
        <TextEvent
          author={
            m.direction === "inbound"
              ? m.phone === member.details.ownerPhone
                ? "Owner"
                : m.phone === member.details.phone
                  ? "Main line"
                  : "Alternate"
              : "Your team"
          }
          outgoing={m.direction === "outbound"}
          at={m.at}
          status={m.status}
          source={
            <Link
              href={"/dashboard/inbox?channel=sms&number=" + channels.number!.id + "&thread=" + m.thread}
              aria-label={"Open text thread for " + displayPhone(m.phone)}
            >
              SMS · {displayPhone(m.phone)}
            </Link>
          }
        >
          <div className="conversation-message-text">{m.text}</div>
        </TextEvent>
      ),
    })),
    ...channels.calls.map((call) => ({
      key: call.id,
      at: call.createdAt,
      content: (
        <CallEvent
          call={call}
          readOnly={!editable}
          source={<Link href={"/dashboard/inbox?conversation=" + call.conversationId}>Open call in Inbox</Link>}
        />
      ),
    })),
    ...channels.notes.map((n) => ({
      key: n.id,
      at: n.at,
      content: (
        <article className="conversation-event is-note" data-channel="note">
          <header>
            <strong>{n.outcome}</strong>
            <time>{formatEasternTime(n.at, { year: false })}</time>
          </header>
          {n.note && <div className="conversation-message-text">{n.note}</div>}
          <footer>
            {n.actor || "Teammate"} · Team only{n.phone && " · " + displayPhone(n.phone)}
          </footer>
        </article>
      ),
    })),
  ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const last = events.at(-1)?.key;
  useLayoutEffect(() => {
    if (pinned.current && ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [last]);
  return (
    <div className="conversation-history-region">
      <div
        className="conversation-timeline"
        role="region"
        aria-label="Conversation timeline"
        tabIndex={0}
        ref={ref}
        onScroll={(e) => {
          const node = e.currentTarget;
          if (node.clientHeight) pinned.current = node.scrollHeight - node.scrollTop - node.clientHeight < 100;
        }}
      >
        {events.map((event) => (
          <div key={event.key} className="out-event">{event.content}</div>
        ))}
      </div>
    </div>
  );
}

function TeamNote({ id }: { id: string }) {
  const router = useRouter(),
    request = useRef("");
  const [text, setText] = useState(""),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <form
      className="out-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        request.current ||= crypto.randomUUID();
        setBusy(true);
        try {
          const result = await addOutreachNote(id, request.current, text);
          if (result.error) setMessage(result.error);
          else {
            request.current = "";
            setText("");
            setMessage("Note saved.");
            router.refresh();
          }
        } catch {
          setMessage("Could not confirm the save. Retry to check the same note.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Internal note · Team only
        <textarea
          value={text}
          disabled={busy}
          maxLength={4000}
          rows={2}
          required
          onChange={(e) => {
            setText(e.target.value);
            request.current = "";
            setMessage("");
          }}
        />
      </label>
      <div className="out-actions">
        <span role="status">{message}</span>
        <button className="conversation-button is-primary" disabled={busy || !text.trim()}>
          Save note
        </button>
      </div>
    </form>
  );
}

export function FollowUp({
  member,
  channels,
  editable,
  onNext,
  callMode,
  setCallMode,
  navigation,
  details,
  detailsToggle,
  toggleDetails,
  appointment,
}: {
  member: Member;
  channels: Channels;
  editable: boolean;
  onNext: (message: string, destination?:string) => void;
  callMode: "phone" | "browser" | null;
  setCallMode: (mode: "phone" | "browser") => void;
  navigation: ReactNode;
  details: boolean;
  detailsToggle: RefObject<HTMLButtonElement | null>;
  toggleDetails: () => void;
  appointment?: NonNullable<Workspace["report"]>["appointment"];
}) {
  const router = useRouter(),
    voice = useBrowserPhone();
  const d = member.details;
  const draft=followUpDraft(member.revision,appointment);
  const optedOut=member.outcome==="Do not contact";
  const callback=useRef<HTMLInputElement>(null);
  const phones = [...new Set([d.phone, d.ownerPhone, d.alternatePhone].filter((v): v is string => !!v))];
  const latest = channels.messages[0];
  const [choice, choose] = useState(() =>
    member.reply && latest?.direction === "inbound"
      ? latest.phone
      : phones.find(
          (n) => !member.wrong.includes(n) && !channels.blocks.some((b) => b.phone === n && b.channel === "call"),
        ) ||
        phones[0] ||
        "",
  );
  const phone = phones.includes(choice) ? choice : phones[0] || "";
  const [tab, setTab] = useState<Tab>(member.reply ? "sms" : !phone && d.email ? "email" : "call");
  const [busy, setBusy] = useState(false),
    [feedback, setFeedback] = useState(""),
    [manualResult, setResult] = useState<string|null>(null);
  const [note, setNote] = useState(""),
    [booking, setBooking] = useState<WrapUp | "direct" | null>(null);
  const [reveal, setReveal] = useState(0);
  const key = useRef(""),
    revision = useRef(member.revision);
  const pendingCall = useRef<typeof voice.outreachCall>(null);
  const [ended,setEnded]=useState<{id:string;phone:string;at:string}>();
  const [source,setSource]=useState<string>();
  const [respondent,setRespondent]=useState("");
  const [internal,setInternal]=useState(false);
  const choices = [ ...(ended ? [ended] : []), ...channels.pending.filter(c=>c.id!==ended?.id) ].filter(c=>c.phone===phone);
  const callId = choices.find(c=>c.id===(source ?? (choices.length===1?choices[0].id:"")))?.id;
  const recording=channels.calls.find(c=>c.id===callId)?.recording;
  const suggestion = recording?.summary?.outcome;
  const unanswered=!suggestion&&channels.pending.some(c=>c.id===callId&&c.unanswered);
  const awaitingNotes=!unanswered&&tab==="log"&&!!callId&&manualResult===null&&!booking&&!busy&&!recording?.summary&&
    (!recording||["queued","running"].includes(recording.analysisStatus));
  useEffect(()=>{
    if(!awaitingNotes)return;
    let attempts=0;
    const timer=setInterval(()=>{
      if(++attempts>=12)clearInterval(timer);
      if(document.visibilityState==="visible"&&!Array.from(document.querySelectorAll("audio")).some(a=>!a.paused))
        router.refresh();
    },5000);
    return ()=>clearInterval(timer);
  },[awaitingNotes,callId,router]);
  const sensitive=suggestion&&["Wrong number","Do not contact"].includes(suggestion.value);
  const result = manualResult ?? (suggestion&&!sensitive?suggestion.value:unanswered?"No answer":"");
  const wrap = {outcome:result,note,phone,revision:revision.current,callId,answeredBy:respondent||undefined,internal};
  const [visited, setVisited] = useState<string[]>([]);
  const wrong = member.wrong.includes(phone);
  const blocked = (channel: string, num = phone) =>
    optedOut || member.wrong.includes(num) || channels.blocks.some((b) => b.phone === num && b.channel === channel);
  const canBookWithOutcome = canBookOutcome(result);
  const title =
    d.businessName || d.contactName || d.ownerName || d.email || displayPhone(phone) || d.websiteUrl || "Contact";
  function showLog() {
    setTab("log");
    setReveal((v) => v + 1);
  }
  useEffect(() => {
    if (voice.outreachCall?.memberId === member.id) pendingCall.current = voice.outreachCall;
    if (voice.phase !== "idle" || !pendingCall.current || !editable) return;
    const {phone:called,callId:id} = pendingCall.current;
    pendingCall.current = null;
    if (voice.error || ![d.phone, d.ownerPhone, d.alternatePhone].includes(called)) return;
    if (!booking && !manualResult && !note) {
      setResult(null);
      setRespondent("");
      choose(called);
      setEnded({id,phone:called,at:new Date().toISOString()});
      setSource(id);
      setInternal(false);
    }
    voice.setExpanded(false);
    setTab("log");
    setReveal((v) => v + 1);
  }, [voice.phase, voice.outreachCall, voice.error, voice.setExpanded, member.id, editable, d, booking, manualResult, note]);
  const picker = (label: string) => (
    <label className="out-number">
      <span>{label === "Outcome number" ? "Number" : "To"}</span>
      <select
        aria-label={label}
        value={phone}
        disabled={busy || !!voice.outreachCall}
        onChange={(e) => {
          setVisited((prev) => [...new Set([...prev, phone])]);
          choose(e.target.value);
          setSource("");
          setResult(null);
          setRespondent("");
        }}
      >
        {phones.map((n) => (
          <option key={n} value={n}>
            {n === d.ownerPhone ? "Owner" : n === d.phone ? "Main" : "Alternate"} · {displayPhone(n)}
            {member.wrong.includes(n) ? " · Wrong number" : ""}
          </option>
        ))}
      </select>
    </label>
  );
  const unavailable = (
    <p className="out-hint">
      {!phone
        ? "Add a phone number in Details."
        : wrong
          ? "Wrong number for this contact."
          : "Contact is blocked for this number and channel."}
    </p>
  );
  return (
    <section className="conversation-thread-pane" aria-label="Conversation">
      <header className="conversation-thread-heading">
        <div className="conversation-thread-identity">
          <span className="conversation-avatar" aria-hidden="true">
            {title[0]}
          </span>
          <div>
            <h2>{title}</h2>
            <p>{d.businessName && (d.ownerName || d.contactName)
              ? <>{d.ownerName || d.contactName}{phone && <span className="out-heading-phone"> · {displayPhone(phone)}</span>}</>
              : displayPhone(phone)}</p>
          </div>
        </div>
        {navigation}
        <button
          ref={detailsToggle}
          className="conversation-icon-button conversation-details-toggle"
          aria-label={details ? "Hide contact details" : "Show contact details"}
          aria-expanded={details}
          onClick={toggleDetails}
        >
          {details ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
        </button>
      </header>
      <div className="conversation-work-bar">
        <div>
          <span className={"conversation-state " + (member.reply ? "is-needs_reply" : "")}>
            {member.reply ? "New reply" : member.outcome || "New"}
          </span>
          {member.callback && (
            <span className="conversation-work-reminder">
              Callback {formatEasternTime(member.callback, { year: false })}
            </span>
          )}
          {member.owner && <span className="conversation-work-owner">{member.owner}</span>}
        </div>
        {appointment?.upcoming ? (
          <>
          {editable&&!optedOut&&<>
            <button className="conversation-button" onClick={()=>{setBooking("direct");showLog()}}>Reschedule</button>
            {((appointment.phone&&channels.number&&!blocked("sms",appointment.phone))||d.email)&&
              <button className="conversation-button" onClick={()=>{
                if(appointment.phone&&channels.number&&!blocked("sms",appointment.phone)){choose(appointment.phone);setTab("sms")}
                else setTab("email");
                setReveal(v=>v+1);
              }}>Review confirmation</button>}
          </>}
          <Link
            className="conversation-button"
            href={"/dashboard/calendar?view=day&date=" + businessDateKey(new Date(appointment.starts))}
          >
            View team calendar
          </Link></>
        ) : (
          editable && !optedOut && (
            <button
              className="conversation-button"
              aria-label="Book appointment"
              onClick={() => {
                if (!booking && canBookWithOutcome)
                  setBooking(wrap);
                else if (!booking && !result && !note) setBooking("direct");
                else if (!booking) setFeedback("Choose a reached contact or an interested referral partner to book with this note.");
                showLog();
              }}
            >
              <CalendarClock size={15} />
              <span>Book<span className="out-book-label"> appointment</span></span>
            </button>
          )
        )}
      </div>
      <History channels={channels} member={member} editable={editable} />
      {editable && (
        <ConversationDock<Tab>
          channel={tab}
          tabs={["call", "sms", "email", "note", "log"]}
          onSelect={setTab}
          shortViewport={false}
          reveal={reveal}
          inline
        >
          <div role="tabpanel" id="conversation-compose-email" className="conversation-composer-slot"
            aria-labelledby="conversation-tab-email" hidden={tab !== "email"}>
            {member.outcome === "Do not contact" ? <p className="out-hint">This contact requested no further outreach.</p> :
              d.email ? <OutreachEmail outreachDraft={draft} key={d.email} memberId={member.id} email={d.email} userId={channels.user} active={tab === "email"} />
              : <p className="out-hint">Add an email address in Details.</p>}
          </div>
          <div
            className="conversation-composer-slot"
            id="conversation-compose-sms"
            role="tabpanel"
            aria-labelledby="conversation-tab-sms"
            hidden={tab !== "sms"}
          >
            <div className="out-text-address">
              {phones.length > 0 && picker("Contact number")}
              {channels.number && <span>From {displayPhone(channels.number.phone)}</span>}
            </div>
            {!phone || blocked("sms") ? (
              unavailable
            ) : !channels.number ? (
              <p className="out-hint">SMS is unavailable for your account or business line.</p>
            ) : null}
            {channels.number &&
              phones
                .filter((n) => (n === phone || visited.includes(n)) && !blocked("sms", n))
                .map((n) => {
                  const thread = channels.messages.find((m) => m.phone === n)?.thread;
                  return (
                    <div key={n} hidden={n !== phone}>
                      <SmsComposer
                        number={channels.number!}
                        userId={channels.user}
                        phone={n}
                        conversationId={thread}
                        draft={thread ? channels.drafts[thread] : null}
                        readOnly={!editable}
                        conversationHref="/dashboard/outreach"
                        compact
                        lockRecipient
                        outreachId={member.id}
                        outreachDraft={!appointment?.upcoming||appointment.phone===n?draft:undefined}
                      />
                    </div>
                  );
                })}
          </div>
          <div
            className="conversation-composer-slot"
            id="conversation-compose-call"
            role="tabpanel"
            aria-labelledby="conversation-tab-call"
            hidden={tab !== "call"}
          >
            <div className="out-dial">
              {phones.length > 0 && picker("Contact number")}
              {!phone || blocked("call") ? unavailable : (
                <VoiceCallComposer key={phone} outreach={{ id: member.id, phone, name: title, mode: callMode, setMode: setCallMode }} />
              )}
            </div>
          </div>
          <div
            id="conversation-compose-note"
            role="tabpanel"
            aria-labelledby="conversation-tab-note"
            hidden={tab !== "note"}
          >
            <TeamNote id={member.id} />
          </div>
          <div
            id="conversation-compose-log"
            role="tabpanel"
            aria-labelledby="conversation-tab-log"
            hidden={tab !== "log"}
          >
            {booking && (
              <Booking
                entry={member}
                previous={appointment?.upcoming?appointment:undefined}
                wrap={booking === "direct" ? undefined : booking}
                onClose={() => setBooking(null)}
                onBooked={() => {
                  if (booking !== "direct") onNext("Appointment booked.");
                  else {
                    setBooking(null);
                    setResult(null);
                    setNote("");
                    setFeedback("Appointment booked.");
                    router.refresh();
                  }
                }}
              />
            )}
            <form
              hidden={!!booking}
              className="out-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (busy) return;
                const form = new FormData(e.currentTarget);
                key.current ||= crypto.randomUUID();
                form.set("requestId", key.current);
                form.set("id", member.id);
                form.set("revision", revision.current);
                form.set("phone", phone);
                if(callId) form.set("callId",callId);
                if(respondent) form.set("answeredBy",respondent);
                setBusy(true);
                try {
                  const receipt = await saveOutreachOutcome(form);
                  if (receipt.error) {
                    key.current = "";
                    setFeedback(receipt.error);
                  } else onNext(!internal&&result==="Client interested"?"Deal saved.":!internal&&["Partner interested","Partner next step agreed"].includes(result)?"Saved to Partners.":"Outcome saved.",receipt.href);
                } catch {
                  setFeedback("Could not confirm the save. Retry to check the same result.");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <section className="out-steps" aria-label="Next step">
                <div className="out-actions">
                  <strong>Next step</strong>
                  <Link target="_blank" rel="noopener" title="Open Vision in a new tab and keep this call note here" href={"/dashboard/assistant?outreach="+member.id+(callId?"&call="+callId:"")}>Ask Vision</Link>
                </div>
                <div className="out-choices">
                  {(["Client interested","Partner interested","Callback","Not interested","Do not contact"] as const).map(value=>(
                    <button type="button" key={value} className="conversation-button"
                      aria-pressed={value==="Callback"?undefined:result===value} disabled={busy||optedOut}
                      onClick={()=>{
                        revision.current=member.revision;setFeedback("");
                        if(value==="Callback"){
                          if(!canScheduleCallback(result)||!result)setResult("Callback requested");
                          requestAnimationFrame(()=>callback.current?.focus());
                        }else {setResult(value);setRespondent("")}
                      }}>{value==="Not interested"?"Decline":value}</button>
                  ))}
                  {member.deal&&<Link href={"/dashboard/sales/"+member.deal}>Open deal</Link>}
                  {member.referral&&<Link href={"/dashboard/partners?focus="+member.referral+"#prospect-"+member.referral}>Review agreement</Link>}
                </div>
                {result==="Client interested"&&!internal&&<p>Save to link this contact and note to your deal. A callback also creates a Sales task.</p>}
                {optedOut&&<p>This contact opted out. Further outreach is blocked.</p>}
              </section>
              <div className="out-fields">
                {phones.length > 0 && picker("Outcome number")}
                {choices.length>0 && <label>Link to call
                  <select value={callId||""} onChange={e=>{setSource(e.target.value);setResult(null);setRespondent("");}}>
                    <option value="">Manual outcome</option>
                    {choices.map((c,i)=><option key={c.id} value={c.id}>{ended?.id===c.id?"Just ended":formatEasternTime(c.at,{year:false})}{choices.length>1?" · #"+(choices.length-i):""}</option>)}
                  </select>
                </label>}
                <label>
                  Call outcome
                  <select
                    name="outcome"
                    required
                    value={result}
                    onChange={(e) => {
                      if (!result) revision.current = member.revision;
                      setResult(e.target.value);
                      setRespondent("");
                      setFeedback("");
                    }}
                  >
                    <option value="">Choose outcome</option>
                    {outcomes.map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                </label>
                {(isPartnerOutcome(result)||["Not interested","Do not contact","Reached staff"].includes(result)) && <label>Spoke with
                  <select value={respondent} onChange={e=>setRespondent(e.target.value)}>
                    <option value="">{result==="Reached staff"?"Staff":"Unknown"}</option>
                    {["Owner","Decision-maker","Staff","Unknown"].filter(r=>r!==(result==="Reached staff"?"Staff":"Unknown")).map(r=><option key={r}>{r}</option>)}
                  </select>
                </label>}
                {canScheduleCallback(result) && (
                  <label>
                    Callback (Eastern)
                    <input ref={callback} required={result==="Callback requested"} name="callback" type="datetime-local" onChange={()=>{if(!result)setResult("");}} />
                  </label>
                )}
              </div>
              {unanswered&&manualResult===null&&<p>Call status suggests No answer. Review before saving.</p>}
              {suggestion&&manualResult===null&&<p role="status">AI suggests <strong>{suggestion.value}</strong> · “{suggestion.quote}” {sensitive?"Select manually to confirm.":"Review before saving."}</p>}
              {["Partner interested","Partner next step agreed"].includes(result)&&!internal&&<p>Save to prefill Partners for agreement review. Finance prepares and releases the agreement. Nothing is sent.</p>}
              {isPartnerOutcome(result)&&<p>{result==="Partner next step agreed"?"Note the agreed referral action. Only schedule a callback if requested.":result==="Partner interested"?"Use Partner next step agreed if they requested a follow-up.":"Respect the decline. No further pitch."}</p>}
              {callId && <label className="out-test"><input type="checkbox" name="internal" checked={internal} onChange={e=>setInternal(e.target.checked)}/>Internal test · exclude from Performance</label>}
              <label>
                Call note
                <textarea
                  name="note"
                  maxLength={4000}
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              {result === "Do not contact" && (
                <p>This blocks calls and texts to {displayPhone(phone)} across the workspace.</p>
              )}
              {feedback && <p role="status">{feedback}</p>}
              <div className="out-actions">
                {!appointment?.upcoming && canBookWithOutcome && (
                  <button
                    type="button"
                    className="conversation-button"
                    disabled={busy}
                    onClick={() => {
                      setBooking(wrap);
                      showLog();
                    }}
                  >
                    Book meeting
                  </button>
                )}
                <button className="conversation-button is-primary" disabled={busy}>
                  Save &amp; next
                </button>
              </div>
            </form>
          </div>
        </ConversationDock>
      )}
    </section>
  );
}
