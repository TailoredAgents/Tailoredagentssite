"use client";

import type {ReactNode} from "react";
import {History, MessageSquare, MessagesSquare, NotebookPen, Phone, RefreshCw} from "lucide-react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useRef,useState} from "react";
import {SmsComposer} from "@/components/sms/composer";
import {VoiceCallComposer} from "@/components/voice/call-composer";
import {VoiceCallCard} from "@/components/voice/call-card";
import {displayPhone} from "@/lib/conversations/phone-options";
import {formatEasternTime} from "@/lib/time";
import {saveOutreachOutcome} from "@/lib/outreach/actions";
import {outcomes} from "@/lib/outreach/outcomes";
import type {Workspace} from "@/lib/outreach/workspace";

export function FollowUp({member,channels,editable,onNext,children}:{children:ReactNode;member:NonNullable<Workspace["selected"]>;channels:NonNullable<Workspace["channels"]>;editable:boolean;onNext:()=>void}) {
  const router=useRouter();
  const d=member.details;
  const phones=[...new Set([d.phone,d.ownerPhone,d.alternatePhone].filter((v):v is string=>!!v))];
  const [choice,choose]=useState(phones.find(n=>!member.wrong.includes(n)) || "");
  const phone=phones.includes(choice)?choice:phones[0] || "";
  const [tab,setTab]=useState<"Call"|"Text"|"History">("History");
  const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState("");
  const [result,setResult]=useState("");
  const key=useRef("");
  const revision=useRef(member.revision);
  const wrong=member.wrong.includes(phone);
  const blocked=(channel:string)=>wrong || channels.blocks.some(b=>b.phone===phone && b.channel===channel);
  const thread=channels.messages.find(m=>m.phone===phone)?.thread;
  const timeline=[
    ...channels.messages.map(m=>({key:m.id,kind:m.direction,at:m.at,content:<><strong>{m.direction==="inbound"?"Incoming text":"Outgoing text"}</strong><p>{displayPhone(m.phone)} · {m.status}</p><p className="out-note">{m.text}</p><Link href={"/dashboard/inbox?channel=sms&number="+channels.number!.id+"&thread="+m.thread}>Open text thread</Link></>})),
    ...channels.calls.map(call=>({key:call.id,kind:"call",at:call.createdAt,content:<><VoiceCallCard call={call} readOnly={!editable}/><Link href={"/dashboard/inbox?conversation="+call.conversationId}>Open conversation</Link></>})),
    ...channels.notes.map((n,i)=>({key:"outcome-"+i,kind:"outcome",at:n.at,content:<><strong>{n.outcome}</strong><p>{n.actor} · {displayPhone(n.phone || "")}</p></>}))
  ].sort((a,b)=>Date.parse(b.at)-Date.parse(a.at));
  return <><section id="outreach-conversation" aria-label="Conversation" className="out-detail out-thread">
    <h2>{d.businessName || d.contactName || d.ownerName || d.email || phone || "Contact"}</h2>
    <h3>Conversation history</h3>
    <div className="out-history">{timeline.map(item=><div key={item.key} data-kind={item.kind}><small>{formatEasternTime(item.at)}</small>{item.content}</div>)}
    {!timeline.length && <div className="out-empty-thread"><MessagesSquare size={30} aria-hidden="true"/><p>No calls or texts yet.</p></div>}</div>
    <div className="out-actions">{(["History","Call","Text"] as const).map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t==="Call"?<Phone size={15}/>:t==="Text"?<MessageSquare size={15}/>:<History size={15}/>}{t}</button>)}<button className="out-refresh" aria-label="Refresh" title="Refresh history" onClick={()=>router.refresh()}><RefreshCw size={16}/></button></div>
    {tab!=="History" && phones.length>0 && <label>Contact number<select value={phone} onChange={e=>choose(e.target.value)}>{phones.map(n=><option key={n} value={n}>{n===d.ownerPhone?"Owner":n===d.phone?"Main":"Alternate"} · {displayPhone(n)}{member.wrong.includes(n)?" · Wrong number":""}</option>)}</select></label>}
    {tab==="History" ? null : !phone ? <p>Add a phone number in Edit details.</p> : blocked(tab==="Call"?"call":"sms") ? <p>{wrong?"This number was marked wrong for this entry.":"Contact is blocked for this number and channel."}</p> : tab==="Call" ?
      <VoiceCallComposer key={phone} outreach={{id:member.id,phone,name:d.businessName || d.contactName || phone}}/> :
      channels.number ? <SmsComposer key={phone} number={channels.number} userId={channels.user} phone={phone} conversationId={thread} draft={thread ? channels.drafts[thread] : null} readOnly={!editable} conversationHref="/dashboard/outreach" compact lockRecipient outreachId={member.id}/> : <p>SMS is unavailable for your account or business line.</p>}
    </section><section className="out-context" aria-label="Contact notes and details">
    <div className="out-detail"><h2 className="out-panel-title"><NotebookPen size={17} aria-hidden="true"/>Notes</h2>
      {d.notes && <p className="out-note">{d.notes}</p>}
      {channels.notes.filter(n=>n.note).map((n,i)=><div key={i} className="out-note-entry"><small>{n.actor} · {formatEasternTime(n.at)}</small><p className="out-note">{n.note}</p></div>)}
      {!d.notes && !channels.notes.some(n=>n.note) && <p>No notes yet.</p>}
    </div>{children}
    {editable && <form className="out-detail" onSubmit={async e=>{
      e.preventDefault();if(busy)return;
      const form=new FormData(e.currentTarget);if(!key.current)key.current=crypto.randomUUID();
      form.set("requestId",key.current);form.set("id",member.id);form.set("revision",revision.current);form.set("phone",phone);
      setBusy(true);
      try {const receipt=await saveOutreachOutcome(form);if(receipt.error)setFeedback(receipt.error);else {key.current="";setFeedback("Outcome saved.");onNext();}}
      catch {setFeedback("Could not confirm the save. Retry to check the same result.");}
      finally {setBusy(false);}
    }}><h3>Log outcome</h3>
      {phones.length>0 && <label>Outcome number<select value={phone} onChange={e=>choose(e.target.value)}>{phones.map(n=><option key={n} value={n}>{displayPhone(n)}</option>)}</select></label>}
      {member.owner && <p>Last handled by {member.owner}</p>}
      <div className="out-fields"><label>Call outcome<select name="outcome" required value={result} onChange={e=>{if(!result)revision.current=member.revision;setResult(e.target.value);}}><option value="">Choose outcome</option>{outcomes.map(o=><option key={o}>{o}</option>)}</select></label>
      {!["Wrong number","Do not contact","Not interested"].includes(result) && <label>Callback (Eastern)<input name="callback" type="datetime-local"/></label>}
      <label>Call note<textarea name="note" maxLength={4000} rows={2}/></label></div>
      {result==="Do not contact" && <p>This blocks calls and texts to {displayPhone(phone)} across the workspace.</p>}
      <button className="out-primary" disabled={busy}>Save &amp; next</button><p role="status">{feedback}</p>
    </form>}
  </section></>;
}
