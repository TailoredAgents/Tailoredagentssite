"use client";

import {useSearchParams} from "next/navigation";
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

export function FollowUp({member,channels,editable,onNext}:{member:NonNullable<Workspace["selected"]>;channels:NonNullable<Workspace["channels"]>;editable:boolean;onNext:()=>void}) {
  const router=useRouter();
  const d=member.details;
  const phones=[...new Set([d.phone,d.ownerPhone,d.alternatePhone].filter((v):v is string=>!!v))];
  const [choice,choose]=useState(phones.find(n=>!member.wrong.includes(n)) || "");
  const phone=phones.includes(choice)?choice:phones[0] || "";
  const params=useSearchParams();
  const [tab,setTab]=useState<"Call"|"Text"|"History">(params.get("history")==="1"?"History":"Call");
  const [busy,setBusy]=useState(false),[feedback,setFeedback]=useState("");
  const [result,setResult]=useState("");
  const key=useRef("");
  const revision=useRef(member.revision);
  const wrong=member.wrong.includes(phone);
  const blocked=(channel:string)=>wrong || channels.blocks.some(b=>b.phone===phone && b.channel===channel);
  const thread=channels.messages.find(m=>m.phone===phone)?.thread;
  return <section id="outreach-conversation" className="out-detail out-follow">
    <h2>Conversation</h2>
    {phones.length>0 && <label>Contact number<select value={phone} onChange={e=>choose(e.target.value)}>{phones.map(n=><option key={n} value={n}>{n===d.ownerPhone?"Owner":n===d.phone?"Main":"Alternate"} · {displayPhone(n)}{member.wrong.includes(n)?" · Wrong number":""}</option>)}</select></label>}
    <div className="out-actions">{(["Call","Text","History"] as const).map(t=><button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}<button onClick={()=>router.refresh()}>Refresh</button></div>
    {tab==="History" ? <div className="out-history">
      {channels.messages.map(m=><div key={m.id}><strong>{m.direction==="inbound"?"Incoming text":"Outgoing text"}</strong><p>{displayPhone(m.phone)} · {formatEasternTime(m.at)} · {m.status}</p><p className="out-note">{m.text}</p><Link href={"/dashboard/inbox?channel=sms&number="+channels.number!.id+"&thread="+m.thread}>Open text thread</Link></div>)}
      {channels.calls.slice().reverse().map(call=><div key={call.id}><VoiceCallCard call={call} readOnly={!editable}/><Link href={"/dashboard/inbox?conversation="+call.conversationId}>Open conversation</Link></div>)}
      {channels.notes.map((n,i)=><div key={i}><strong>{n.outcome}</strong><p>{n.actor} · {formatEasternTime(n.at)} · {displayPhone(n.phone || "")}</p><p className="out-note">{n.note}</p></div>)}
      {!channels.messages.length && !channels.calls.length && !channels.notes.length && <p>No visible history yet.</p>}
    </div> : !phone ? <p>Add a phone number in Edit details.</p> : blocked(tab==="Call"?"call":"sms") ? <p>{wrong?"This number was marked wrong for this entry.":"Contact is blocked for this number and channel."}</p> : tab==="Call" ?
      <VoiceCallComposer key={phone} outreach={{id:member.id,phone,name:d.businessName || d.contactName || phone}}/> :
      channels.number ? <SmsComposer key={phone} number={channels.number} userId={channels.user} phone={phone} conversationId={thread} draft={thread ? channels.drafts[thread] : null} readOnly={!editable} conversationHref="/dashboard/outreach" compact lockRecipient outreachId={member.id}/> : <p>SMS is unavailable for your account or business line.</p>}
    {editable && <form onSubmit={async e=>{
      e.preventDefault();if(busy)return;
      const form=new FormData(e.currentTarget);if(!key.current)key.current=crypto.randomUUID();
      form.set("requestId",key.current);form.set("id",member.id);form.set("revision",revision.current);form.set("phone",phone);
      setBusy(true);
      try {const receipt=await saveOutreachOutcome(form);if(receipt.error)setFeedback(receipt.error);else {key.current="";setFeedback("Outcome saved.");onNext();}}
      catch {setFeedback("Could not confirm the save. Retry to check the same result.");}
      finally {setBusy(false);}
    }}><h3>Log outcome</h3>
      {member.owner && <p>Last handled by {member.owner}</p>}
      <div className="out-fields"><label>Call outcome<select name="outcome" required value={result} onChange={e=>{if(!result)revision.current=member.revision;setResult(e.target.value);}}><option value="">Choose outcome</option>{outcomes.map(o=><option key={o}>{o}</option>)}</select></label>
      {!["Wrong number","Do not contact","Not interested"].includes(result) && <label>Callback (Eastern)<input name="callback" type="datetime-local"/></label>}
      <label>Call note<textarea name="note" maxLength={4000} rows={2}/></label></div>
      {result==="Do not contact" && <p>This blocks calls and texts to {displayPhone(phone)} across the workspace.</p>}
      <button className="out-primary" disabled={busy}>Save &amp; next</button><p role="status">{feedback}</p>
    </form>}
  </section>;
}
