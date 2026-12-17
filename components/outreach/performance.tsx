"use client";

import {useEffect,useRef,useState} from "react";
import {ChartNoAxesCombined,X} from "lucide-react";
import {businessDateKey,formatEasternTime} from "@/lib/time";
import {myPerformance,correctRespondent} from "@/lib/outreach/actions";
import {performanceMetrics} from "@/lib/outreach/metrics";

function days(period:string){
  const end=businessDateKey();
  const start=new Date(end+"T12:00:00Z");
  if(period==="week") start.setUTCDate(start.getUTCDate()-(start.getUTCDay()+6)%7);
  return {start:start.toISOString().slice(0,10),end};
}

export function Performance({lists}:{lists:{id:string;name:string}[]}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false);
  const [period,setPeriod]=useState("today");
  const [range,setRange]=useState(()=>days("today"));
  const [list,setList]=useState("");
  const [report,setReport]=useState<Awaited<ReturnType<typeof myPerformance>>>();
  const [error,setError]=useState("");
  const [selected,select]=useState(0);
  const [saving,setSaving]=useState(false);
  const [limit,setLimit]=useState(30);
  const [refresh,reload]=useState(0);
  useEffect(()=>{
    if(!open)return;
    let ignore=false;
    setReport(undefined);
    setLimit(30);
    if(!range.start||!range.end||range.start>range.end||Date.parse(range.end)-Date.parse(range.start)>365*86400000){
      setError("Choose a valid range of up to 366 days.");
      return;
    }
    setError("");
    myPerformance({...range,list:list||undefined}).then(data=>{
      if(!ignore)setReport(data);
    }).catch(()=>{if(!ignore)setError("Could not load calls. Try a shorter date range or refresh.");});
    return ()=>{ignore=true;};
  },[range,list,open,refresh]);
  const records=useRef<HTMLHeadingElement>(null);
  const cards=performanceMetrics(report?.rows||[],report?Date.parse(report.asOf):0);
  const current=cards[selected];
  return <>
    <button type="button" className="conversation-button out-performance" aria-label="Performance" title="My performance" onClick={()=>{
      if(period!=="custom")setRange(days(period));
      setOpen(true);
      dialog.current?.showModal();
    }}><ChartNoAxesCombined size={17}/><span>Performance</span></button>
    <dialog className="perf" aria-label="My performance" ref={dialog} onClose={()=>{setOpen(false);setReport(undefined);}}>
      <header><h2>My performance</h2>
        <button className="conversation-icon-button" aria-label="Close performance" onClick={()=>dialog.current?.close()}><X size={18}/></button>
      </header>
      <div className="perf-filters">
        <select aria-label="Period" value={period} onChange={e=>{
          setPeriod(e.target.value);
          if(e.target.value!=="custom")setRange(days(e.target.value));
        }}>
          <option value="today">Today</option><option value="week">This week</option><option value="custom">Date range</option>
        </select>
        {period==="custom" && (["start","end"] as const).map(k=><input key={k} type="date" aria-label={k==="start"?"Start date":"End date"} value={range[k]} onChange={e=>setRange({...range,[k]:e.target.value})}/>)}
        <select aria-label="Performance list" value={list} onChange={e=>setList(e.target.value)}>
          <option value="">All lists</option>
          {lists.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <button className="conversation-button" onClick={()=>{if(period!=="custom")setRange(days(period));reload(r=>r+1);}}>Refresh</button>
      </div>
      {error?<p role="alert">{error}</p>:!report?<p role="status">Loading performance…</p>:<>
        <p>{range.start}{range.end!==range.start?" – "+range.end:""} · Eastern · Updated {formatEasternTime(report.asOf,{year:false})}</p>
        <div className="perf-grid">{cards.map((c,i)=>
          <button type="button" key={c.name} aria-pressed={i===selected} onClick={()=>{select(i);setLimit(30);requestAnimationFrame(()=>records.current?.scrollIntoView({block:"nearest"}));}}>
            <span>{c.name}</span><strong>{c.value}</strong>{c.detail&&<small>{c.detail}</small>}
          </button>)}</div>
        <h3 ref={records}>{current.name} · {current.rows.length} {current.name==="Callbacks on time"?"commitment":"record"}{current.rows.length===1?"":"s"}</h3>
        {current.rows.length===0?<p>No matching activity in this period.</p>:null}
        <ul>{current.rows.slice(0,limit).map((r,i)=><li key={i}>
          <div><strong>{r.name}</strong><small>{r.list} · {formatEasternTime(r.at,{year:false})}</small></div>
          <div>{r.result||r.outcome||"No outcome"}
            {r.resultId && r.role && !r.internal && <select aria-label={"Spoke with at "+r.name} value={r.role} disabled={saving}
              onChange={async e=>{
                setSaving(true);
                try{
                  if(await correctRespondent({id:r.resultId,previous:r.role,role:e.target.value}))reload(n=>n+1);
                  else setError("This result changed. Refresh to review it.");
                }catch{setError("Could not confirm the change. Refresh to review it.");}
                finally{setSaving(false);}
              }}>
              {["Owner","Staff","Decision-maker","Unknown"].map(role=><option key={role}>{role}</option>)}
            </select>}
            <small>{[r.status|| (r.kind==="call"?"Unverified":""),r.seconds!=null?r.seconds+"s":"",r.booked?"Booked":r.cancelled?"Cancelled":""].filter(Boolean).join(" · ")}</small></div>
        </li>)}</ul>
        {limit<current.rows.length&&<button className="conversation-button" onClick={()=>setLimit(limit+30)}>Show more</button>}
        <p>Tracking starts December 17, 2026. Only verified prospect dials count. Save an outcome to identify a conversation. Conversion counts meetings booked with the call outcome. Standalone bookings count separately.</p>
      </>}
    </dialog>
  </>;
}
