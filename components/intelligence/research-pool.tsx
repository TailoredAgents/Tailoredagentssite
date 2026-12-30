'use client';
import { useRef, useState } from 'react';
import { numericAlias, readPool, researchPlan } from '@/lib/intelligence/research-pool';
import type { Workspace } from '@/lib/intelligence/service';

const usd=(n:number)=>'$'+n.toFixed(3);
type Props={data:Workspace};
type Pool=ReturnType<typeof readPool>;

export function ResearchPool({data}:Props){
  const [pool,setPool]=useState<Pool|null>(null);
  const [error,setError]=useState(false);
  const ticket=useRef(0);
  return <details className="intel-post intel-research">
    <summary>Compare monitoring groups</summary>
    <p>Open the disabled Pass 69 preview on this device. This comparison sends nothing and cannot change the watchlist or approve a group. Selections clear when you leave this tab.</p>
    <label>Research preview file
      <input type="file" accept=".json,application/json" onChange={async e=>{
        const current=++ticket.current;
        setError(false);
        setPool(null);
        const file=e.target.files?.[0];
        if(!file)return;
        try{
          if(file.size>1_400_000)throw Error();
          const next=readPool(JSON.parse(await file.text()),data.sources);
          if(current===ticket.current)setPool(next);
        }catch{
          if(current===ticket.current)setError(true);
        }
      }}/>
    </label>
    {error&&<p role="alert">Check the disabled preview file and all 42 saved core identities. No changes made.</p>}
    {pool&&<Comparison pool={pool} data={data}/>}
  </details>;
}

function Comparison({pool,data}:{pool:Pool;data:Workspace}){
  const [list,setList]=useState('Primary');
  const [filter,setFilter]=useState('');
  const [selected,setSelected]=useState<string[]>([]);
  const sources=new Map(data.sources.map(s=>[s.research_key,s]));
  const measured=new Map(data.health.groups.map(g=>[g.id,g]));
  const picked=pool.rows.filter(g=>selected.includes(g.sourceKey));
  const plan=researchPlan(picked);
  const [day,night]=plan.shifts;
  const room=data.health.capacity.roomMicros/1e6;
  const rows=(list==='Primary'?pool.primary:pool.secondary).filter(g=>
    [g.sourceKey,g.name,g.proposedTier??'manual'].join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
  return <section aria-label="Cohort comparison">
    <h3>42 primary · 156 secondary</h3>
    <p>Research from December 30, 2026. All proposals are disabled. Collection and response rights were unconfirmed. Each saved approval is shown separately.</p>
    <div className="intel-research-actions">
      <button type="button" onClick={()=>setSelected(pool.rows.filter(g=>g.proposedTier==='fast').map(g=>g.sourceKey))}>Compare fast groups</button>
      <button type="button" onClick={()=>setSelected(pool.primary.map(g=>g.sourceKey))}>Compare primary</button>
      <button type="button" onClick={()=>setSelected(pool.rows.filter(g=>g.proposedTier).map(g=>g.sourceKey))}>Compare all automated</button>
      <button type="button" onClick={()=>setSelected([])}>Clear comparison</button>
    </div>
    <div aria-live="polite">
      <p><strong>{plan.groups} selected · {usd(plan.daily)}/day modeled</strong> · {usd(plan.daily*30)} per 30 days · {usd(room)} remaining for collection today</p>
      {!!picked.length&&<>
        <p>{day.starts} staffed starts / {day.ticks} five-minute ticks · {night.starts} off-shift starts / {night.ticks} ticks. {day.checks+night.checks} group reads/day.</p>
        {plan.shifts.some(s=>s.starts>s.ticks)&&<p>Exceeds one start per scheduled tick. Extra worker passes depend on available time and finished runs.</p>}
        <p>Collection room accounts for daily and monthly commitments, pending holds, AI and {data.settings.alerts_enabled?'SMS protection':'SMS being off'}.</p>
        {plan.daily>room?<p>Modeled daily cost exceeds current collection room.</p>:
          plan.daily+Math.max(day.largestHold,night.largestHold)/1e6>room&&
          <p>A later batch may be blocked. Allow room for the next reservation as well as settled costs.</p>}
        <p>First sweep from scratch · {plan.initial.length} batches · largest hold {usd(Math.max(...plan.initial.map(b=>b.hold))/1e6)}. Holds are released as costs settle.</p>
        {data.health.pilot&&<p>Pilot limit · three distinct groups and six starts across schedules. {data.health.outcomes.adaptiveRuns} adaptive starts recorded. Check prior runs before authorizing.</p>}
        {plan.shifts.map(s=><p key={String(s.staffed)}>{s.staffed?'9 AM–6 PM Eastern':'Off shift'} · {s.packs.map(p=>
          p.tier+' every '+p.cadence+' min, '+p.batches+' batches of up to '+p.depth+' posts per group over '+p.hours+'h').join(' · ')}</p>)}
        <p>Average day at the proposed intervals, including repeated results. Excludes extra events, AI and messages. Empty reads, bursts and split batches can change timing and cost. A tick may be busy.</p>
      </>}
    </div>
    <div className="intel-research-actions">
      <label>Research list<select value={list} onChange={e=>{setList(e.target.value);setFilter('');}}>
        <option>Primary</option><option>Secondary</option>
      </select></label>
      <label>Filter by group, key or tier<input value={filter} onChange={e=>setFilter(e.target.value)}/></label>
    </div>
    <p>{rows.length} matching · {picked.length} selected across both lists</p>
    {rows.map(g=>{
      const saved=sources.get(g.sourceKey);
      const history=saved&&measured.get(saved.id);
      return <article className="intel-research-row" key={g.sourceKey}>
        <label><input type="checkbox" disabled={!g.proposedTier} checked={selected.includes(g.sourceKey)}
          onChange={e=>setSelected(e.target.checked?[...selected,g.sourceKey]:selected.filter(k=>k!==g.sourceKey))}/>
          #{g.rank68} · {g.name}</label>
        <p>{g.sourceKey} · Monitoring order {g.order} · {g.proposedTier??'manual only'} · {g.rounded?'≈':''}{g.monthlyPosts} posts last month · {g.sampleMix?g.sampleMix.P+' needs in '+g.observedCards+' samples':'No sample'}</p>
        {saved&&history?<p>{saved.authorized&&saved.enabled?'Approved':'No active approval'} · Saved tier {saved.tier} · Last 7 days · {history.covered}/{history.measured_scans} scans covered · {history.duplicates} duplicates · {history.matches} matches · {history.replied} replied</p>:<p>Research only · outside the directory</p>}
        <details><summary>Evidence and rules for {g.sourceKey}</summary>
          <p>{g.reason}</p><p>{g.currentRuleSummary} · {g.role}</p>
          <p>{g.priorCountedCases} earlier cases · Useful advice by 15 min on sampled needs · {g.visibleAdviceBy15OnNeeds??'Unknown'}</p>
          <p>{g.url}{g.sourceKey==='G0100'&&' · Alias '+numericAlias}</p>
          {saved?.approval_ref&&<p>Saved collection evidence · {saved.approval_ref} · expires {saved.approved_until}</p>}
        </details>
      </article>;
    })}
  </section>;
}
