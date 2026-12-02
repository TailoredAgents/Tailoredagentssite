"use client";

import { Booking } from "./booking";
import { FollowUp } from "./follow-up";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Building2, ChevronRight, MessagesSquare, NotebookPen, Search, Upload, UsersRound } from "lucide-react";
import { parseProspectCsv } from "@/lib/sales/import";
import { formatEasternTime } from "@/lib/time";
import { saveOutreachDetails } from "@/lib/outreach/actions";
import type { Details, Workspace } from "@/lib/outreach/workspace";

const fields = {contactName:"Contact name",role:"Role",phone:"Main phone",alternatePhone:"Alternate phone",email:"Email",address:"Address",ownerName:"Owner name",ownerPhone:"Owner direct phone",notes:"Notes"} as const;
const keys = Object.keys(fields) as (keyof typeof fields)[];
const title = (d:Details) => d.businessName || d.contactName || d.ownerName || d.email || d.phone || d.websiteUrl || "Contact";
const href = (list:string,page=1,member="",q="") => "/dashboard/outreach?" + new URLSearchParams({list,page:String(page),...(member ? {member} : {}),...(q ? {q} : {})});
type Member = NonNullable<Workspace["selected"]>;

function Contact({member,editable}:{member:Member;editable:boolean}) {
  const router = useRouter();
  const [editing,setEditing] = useState(false), [message,setMessage] = useState(""), [busy,setBusy] = useState(false);
  const editRevision = useRef(member.revision);
  const d=member.details;
  return <article className="out-detail"><div className="out-head"><div><Building2 size={24}/><h2>Contact details</h2><p>{d.city}{d.city && d.state ? ", " : ""}{d.state}</p></div>
    {editable && !editing && <button onClick={()=>{editRevision.current=member.revision;setEditing(true);setMessage("");}}>Edit details</button>}</div>
    <p role="status">{message}</p>
    {editing ? <form onSubmit={async event=>{
      event.preventDefault();
      const form=new FormData(event.currentTarget);
      setBusy(true);
      try {
        const result=await saveOutreachDetails(form);
        if(result.error) setMessage(result.error);
        else {setEditing(false);setMessage("Details saved.");router.refresh();}
      } catch {setMessage("Could not save the contact. Try again.");}
      finally {setBusy(false);}
    }}>
      <input type="hidden" name="id" value={member.id}/><input type="hidden" name="revision" value={editRevision.current}/>
      <div className="out-fields">{keys.map(k=><label key={k}>{fields[k]}{k==="notes" ? <textarea name={k} defaultValue={d[k]} rows={3}/> : <input name={k} defaultValue={d[k]} type={k==="email"?"email":k.toLowerCase().includes("phone")?"tel":"text"}/>}</label>)}</div>
      <div className="out-actions"><button className="out-primary" disabled={busy}>Save details</button><button type="button" disabled={busy} onClick={()=>setEditing(false)}>Cancel</button></div>
    </form> : <><dl className="out-fields">{keys.filter(k=>k!=="notes" && (d[k] || ["phone","email","contactName"].includes(k))).map(k=><div key={k}><dt>{fields[k]}</dt><dd>{d[k] || "Not provided"}</dd></div>)}{d.websiteUrl && <div><dt>Website</dt><dd><a href={d.websiteUrl} target="_blank" rel="noreferrer">{d.websiteUrl}</a></dd></div>}</dl>
      <section><h3>Outreach progress</h3><p>{member.outcome || "No outcome recorded"} · {member.callback ? "Callback " + formatEasternTime(member.callback) : "No callback scheduled"}</p></section></>}
  </article>;
}

function ImportPanel({active,onDone}:{active?:string;onDone:(id:string,message:string)=>void}) {
  const [csv,setCsv]=useState(""),[name,setName]=useState(active || "Outreach contacts"),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  const [preview,setPreview]=useState<ReturnType<typeof parseProspectCsv>>();
  const generation=useRef(0);
  return <form className="out-import" onSubmit={async e=>{
    e.preventDefault();setBusy(true);setError("");
    try {
      const response=await fetch("/api/dashboard/outreach/import",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({listName:name,csv})});
      const r=await response.json();
      if(!response.ok) throw new Error(r.error || "Import failed.");
      onDone(r.listId,`${r.added} added · ${r.matched} already on list · ${r.skipped} skipped. ${r.issues.slice(0,10).map((i:{row:number;message:string})=>"Row "+i.row+": "+i.message).join(" ")}`);
    } catch(e){setError(e instanceof Error?e.message:"Import failed.");} finally{setBusy(false);}
  }}>
    <h2>Import contacts</h2><div className="out-fields"><label>List name<input required maxLength={160} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label>CSV file<input required type="file" accept=".csv,text/csv" onChange={async e=>{
      const n=++generation.current,file=e.target.files?.[0];setPreview(undefined);setCsv("");setError("");
      if(!file)return;
      if(file.size>2*1024*1024){setError("Choose a CSV up to 2 MB.");return;}
      try {const text=await file.text();if(n!==generation.current)return;setCsv(text);setPreview(parseProspectCsv(text,{mode:"outreach"}));if(!name)setName(file.name.replace(/\.csv$/i,""));}
      catch {if(n===generation.current)setError("Could not read the file.");}
    }}/></label></div>
    {preview && <div aria-live="polite"><p>{preview.rows.length} valid rows · {preview.errors.length} issues</p>
      {preview.rows.length>0 && <ul>{preview.rows.slice(0,3).map(r=><li key={r.rowNumber}>{title(r)} {r.phone || r.email}</li>)}</ul>}
      {preview.errors.slice(0,10).map((i,n)=><p key={n}>Row {i.row}: {i.message}</p>)}</div>}
    {error && <p role="alert">{error}</p>}<button className="out-primary" disabled={busy || !preview?.rows.length || !name.trim()}>{busy?"Importing…":"Import contacts"}</button>
  </form>;
}

export function Outreach({data,cookie,detailOpen}:{data:Workspace;cookie:string;detailOpen:boolean}) {
  const router=useRouter();
  const [importing,setImporting]=useState(false),[receipt,setReceipt]=useState("");
  const {active,selected,page}=data;
  useEffect(()=>{
    if(active) {
      const resultKey=cookie+":import:"+active.id;
      const message=sessionStorage.getItem(resultKey);
      if(message){setReceipt(message);sessionStorage.removeItem(resultKey);}
    }
    if(active) document.cookie=`${cookie}=${active.id}.${page}.${selected?.id || ""}; Path=/dashboard/outreach; SameSite=Lax; Max-Age=2592000`;
  },[active,selected,page,cookie,router]);
  useEffect(()=>{
    const timer=window.setInterval(()=>{
      if(document.visibilityState==="visible" && !importing && !document.activeElement?.closest("form") && !Array.from(document.querySelectorAll("audio")).some(a=>!a.paused)) router.refresh();
    },30000);
    return ()=>window.clearInterval(timer);
  },[router,importing]);
  return <><div className="out-head"><h1>Outreach</h1>{data.editable && <button className="out-primary" aria-expanded={importing} onClick={()=>setImporting(!importing)}><Upload size={16}/>{importing?"Close import":"Import CSV"}</button>}</div>
    {importing && <ImportPanel active={active?.name} onDone={(id,msg)=>{sessionStorage.setItem(cookie+":import:"+id,msg);window.location.assign(href(id));}}/>}
    {receipt && <p role="status">{receipt}</p>}
      {data.report && <dl className="out-stats" aria-label="List activity">{Object.entries({ "Businesses attempted":data.report.totals.attempted,"Owners reached":data.report.totals.owners,"Callbacks due":data.report.totals.due,"Meetings booked":data.report.totals.booked }).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      <div className={"out-grid "+(detailOpen?"out-open":"")+(!active?" out-first":"")}><aside aria-label="Contacts"><h2 className="out-panel-title"><UsersRound size={17} aria-hidden="true"/>Contacts <small>{data.total}</small></h2>
        {active && <><label className="out-picker">Contact list<select value={active.id} onChange={e=>router.push(href(e.target.value))}>{data.lists.map(l=><option key={l.id} value={l.id}>{l.name} ({l.count})</option>)}</select></label>
      <form className="out-search" action="/dashboard/outreach"><input type="hidden" name="list" value={active.id}/><input key={data.q} type="search" name="q" aria-label="Search contact list" placeholder="Search contacts" defaultValue={data.q} maxLength={120}/><button aria-label="Search"><Search size={16} aria-hidden="true"/></button>{data.q && <Link href={href(active.id)}>Clear</Link>}</form></>}
        {!data.members.length && <p className="out-placeholder">{data.q?"No matching contacts.":data.editable?"Import a CSV to add your first contacts.":"No outreach contacts yet."}</p>}
        {active && data.members.map(m=><Link id={"entry-"+m.id} key={m.id} scroll={false} prefetch={false} aria-current={selected?.id===m.id?"true":undefined} href={href(active.id,page,m.id,data.q)}><span className="out-avatar" aria-hidden="true">{title(m.details).slice(0,1).toUpperCase()}</span><span className="out-row-copy"><strong>{title(m.details)}</strong><small>{m.details.contactName || m.details.phone || m.details.email || "Contact details"} · {m.reply ? "New reply" : m.callback ? "Callback "+formatEasternTime(m.callback) : m.outcome || "Uncontacted"}</small></span><ChevronRight size={16}/></Link>)}
        {active && data.pages>1 && <nav aria-label="List pages">{page>1 && <Link href={href(active.id,page-1,"",data.q)}>Previous</Link>} {page} / {data.pages} {page<data.pages && <Link href={href(active.id,page+1,"",data.q)}>Next</Link>}</nav>}</aside>
        {active && detailOpen && <Link className="out-back" href={selected ? href(active.id,page,selected.id,data.q)+"&view=list#entry-"+selected.id : href(active.id,page)}><ArrowLeft size={16}/> Back to list</Link>}
        {active && selected && data.channels ? <FollowUp key={selected.id} member={selected} channels={data.channels} editable={data.editable} onNext={()=>{
          setReceipt("Outcome saved.");
          router.push(href(active.id,1)+"&next=1");
        }}>
          <Contact member={selected} editable={data.editable}/>
          {data.report && <Booking entry={selected} editable={data.editable} appointment={data.report.appointment}/>}
        </FollowUp> : <><section className="out-detail out-thread" aria-label="Conversation"><div className="out-empty-thread"><MessagesSquare size={32} aria-hidden="true"/><h2>Conversation history</h2><p className="out-placeholder">{active && data.total?"No calls are due. Select a contact to see their history.":"Calls, texts, and replies appear here when you work a contact."}</p></div></section>
          <section className="out-detail out-context" aria-label="Contact notes and details"><h2 className="out-panel-title"><NotebookPen size={17} aria-hidden="true"/>Notes</h2><p className="out-placeholder">Select a contact to see their notes and details.</p></section></>}
      </div>
  </>;
}
