'use client';

import {useState} from 'react';
import Link from 'next/link';
import {ArrowUpRight} from 'lucide-react';
import type {GroupSource, Opportunity, Workspace} from '@/lib/intelligence/service';
import {linkedInUrl,milestoneLabel,type Milestone} from '@/lib/intelligence/sales';
import styles from './sales.module.css';

type Controls = {busy:boolean; action:(value:Record<string, unknown>)=>Promise<Record<string,unknown>|null>};
const localISO = (value: FormDataEntryValue | null) => new Date(String(value)).toISOString();
const date = (v:string) => new Date(v).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'})+' ET';

export function SalesHistory({item,busy,action,canEdit,dirty}:Controls & {item:Opportunity;canEdit:boolean;dirty:boolean}) {
  const [duplicate,setDuplicate]=useState('');
  const done=(kind:Milestone)=>item.receipts.some(r=>r.kind===kind);
  const log=(kind:string,values:Record<string,unknown>={})=>action({operation:'salesEvent',id:item.id,revision:item.revision,kind,...values});
  const disabled=busy||dirty;
  const reviewable=['new','reviewing'].includes(item.status);
  return <section className={styles.handoff} aria-label="Sales handoff">
    <h3>Sales handoff</h3>
    {!item.receipts.length && <p>No milestones recorded yet.</p>}
    <ol>{item.receipts.map(r=><li key={r.kind}>
      <strong>{milestoneLabel[r.kind]}{r.scheduled && ' for '+date(r.scheduled)}</strong>
      <span>{r.actor||'Former teammate'} · {date(r.recorded)}</span>
    </li>)}</ol>
    {canEdit && <>
      {dirty && <p role="status">Save your edits before logging another action.</p>}
      <div className={styles.controls}>
        {reviewable && !item.handled_at && <button type="button" className="primary" disabled={disabled} onClick={()=>log('acknowledged')}>Acknowledge</button>}
        {!done('contacted') && <button type="button" disabled={disabled} onClick={()=>log('contacted')}>Log contact</button>}
        {!done('replied') && <button type="button" disabled={disabled} onClick={()=>log('replied')}>Log reply received</button>}
      </div>
      <p className="intel-help">Acknowledge to let the team know you’re handling the thread. Count a reply only after a real exchange about a business need. Logging activity sends no messages or invitations.</p>
      {(!done('booked')||!done('met'))&&<details>
        <summary>Calls and meetings</summary>
        {!done('booked') && <form onSubmit={event=>{
          event.preventDefault();
          const data=new FormData(event.currentTarget);
          void log('booked',{scheduled:localISO(data.get('scheduled'))});
        }}>
          <label>Scheduled call time (your local time)<input type="datetime-local" name="scheduled" required/></label>
          <button disabled={disabled}>Record booked call</button>
        </form>}
        {!done('met') && <p><button type="button" disabled={disabled} onClick={()=>log('met')}>Log meeting held</button></p>}
      </details>}
    </>}
    {item.linkedin_ids.map(id=><p key={id}><a href={linkedInUrl(id)} target="_blank" rel="noopener noreferrer">LinkedIn thread {id} ↗</a></p>)}
    {canEdit && <details>
      <summary>Link a matching LinkedIn discussion</summary>
      <form onSubmit={async event=>{
        event.preventDefault();
        const data=new FormData(event.currentTarget);
        const result=await log('linkedin',{url:data.get('url'),confirmed:data.has('confirmed')});
        setDuplicate(typeof result?.existingOpportunity==='string'?result.existingOpportunity:'');
      }}>
        <label>LinkedIn post URL<input type="url" name="url" required maxLength={2048} onChange={()=>setDuplicate('')}/></label>
        <label className={styles.assertion}><input type="checkbox" required name="confirmed"/>I verified that this is the same conversation. Count it once.</label>
        <button disabled={disabled}>Link thread</button>
        {duplicate && <p role="alert">This thread belongs to another opportunity. <Link href={'/dashboard/intelligence?opportunity='+duplicate}>Review that conversation</Link> before reaching out.</p>}
      </form>
    </details>}
  </section>;
}

export function ReviewedHandoff({item,data,busy,action}:Controls & {item:Opportunity;data:Workspace}) {
  const connection=data.grokAdmin, test=connection?.attempts[0], a=item.qualification?.assessment;
  const age=item.event_at?Date.now()-Date.parse(item.event_at):Infinity;
  if(!data.admin||!data.settings.enabled||!data.health.pairUntil||Date.parse(data.health.pairUntil)<=Date.now()
    ||!connection?.revision||connection.activeSince||!test?.test||test.status!=='accepted'||test.id!==data.settings.batch_test_id
    ||!data.settings.batch_sources?.includes(item.source_id)||!item.reviewed_at||item.contact_blocked||item.acknowledged_at
    ||!['new','reviewing'].includes(item.status)||!item.event_at||age<0||age>900000
    ||Date.parse(item.event_at)<new Date(data.settings.batch_started_at!).getTime()
    ||(item.score??0)<Math.max(85,data.settings.minimum_score)||a?.confidence!=='high'||!a.problem?.trim()
    ||item.qualification?.suggestedComment!==item.draft||!item.draft.trim())return null;
  return <form className={styles.group} onSubmit={event=>{
    event.preventDefault();
    const approved=new FormData(event.currentTarget).has('approve');
    if(approved)void action({operation:'grok',connection:{kind:'reviewedPair',revision:connection.revision,
      testId:test.id,opportunityId:item.id,opportunityRevision:item.revision,reviewedAt:item.reviewed_at,approved}});
  }}>
    <h3>One private review for Alex</h3>
    <p>The routine receives the score, publication time, source and CRM links, problem and suggested reply. Verify the source, author and group rules first.</p>
    <p>{a.problem}</p><blockquote>{item.draft}</blockquote>
    <label className={styles.assertion}><input name="approve" type="checkbox" required/>I checked for refusals and sensitive details and approve this exact internal draft for Alex. No contact with the poster.</label>
    <button disabled={busy}>Send this draft to Alex’s Grok</button>
  </form>;
}

export function PairPilot({groups,busy,action,testId}:Controls & {groups:GroupSource[];testId?:string}) {
  const pair=groups.filter(g=>g.enabled);
  const ready=pair.length===2&&pair.every(g=>g.authorized&&g.tier==='fast'&&g.research_rank);
  return <section className={'intel-panel '+styles.group}>
    <h2>Test two groups together</h2>
    <p>Keep processing and delivery paused. Verify individual permission on exactly two fast core groups.
      Both approvals need at least 30 minutes left. This test shortens them to 30 minutes.</p>
    <ul>{pair.map(g=><li key={g.id}>{g.name} · {g.url}</li>)}</ul>
    <form key={pair.map(g=>g.id).join()} onSubmit={event=>{
      event.preventDefault();
      const data=new FormData(event.currentTarget);
      void action({operation:'startBatchPilot',groups:pair.map(({id,url})=>({id,url})),evidence:data.get('evidence'),
        reviewed:data.has('reviewed'),approvePaidPair:data.has('approvePaidPair'),
        reviewTestId:data.has('manual')?testId:undefined});
    }}>
      <label>Approval and results reference<input name="evidence" required minLength={5} maxLength={240}/></label>
      <label className={styles.assertion}><input name="reviewed" type="checkbox" required/>I reviewed the first six receipts, coverage, timing and remaining budget.</label>
      <label className={styles.assertion}><input name="approvePaidPair" type="checkbox" required/>I have explicit approval for this pair only, up to three additional starts in 30 minutes and $0.75 total including AI. Automatic delivery stays off.</label>
      {testId&&<label className={styles.assertion}><input name="manual" type="checkbox"/>Optional. Alex confirmed test {testId}. I have separate permission to offer one private Grok handoff during this test. An administrator must review and send the exact draft.</label>}
      <button disabled={busy||!ready}>Start the paid two-group test</button>
    </form>
  </section>;
}

export function ProviderRecovery({block,busy,action}:Controls & {block:string}) {
  const pilot=block==='pilot_review';
  return <section className={'intel-panel '+styles.group}>
    <h2>{pilot?'Review the collection pilot':'Provider hold'}</h2>
    <p className={styles.held}>{block.replaceAll('_',' ')}</p>
    <form onSubmit={event=>{
      event.preventDefault();
      const data=new FormData(event.currentTarget);
      void action({operation:'resumeProvider',expectedBlock:block,billingConfirmed:data.has('billingConfirmed'),
        approveContinuation:data.has('approveContinuation'),pilotEvidence:data.get('pilotEvidence')});
    }}>
      <p>Check <a href="https://console.apify.com/billing/current-period" target="_blank" rel="noopener noreferrer">Apify usage</a> and resolve any outstanding run first. Releasing this hold allows future paid scans under the current limits. It neither raises limits nor releases reservations.</p>
      {pilot&&<>
        <p>Before continuing, verify actual charges, successful coverage and measured delay to alerts in Performance &amp; health. If evidence is incomplete, leave the hold in place.</p>
        <label>Pilot results and approval reference<input type="text" required minLength={5} maxLength={240} name="pilotEvidence"/></label>
        <label className={styles.assertion}><input type="checkbox" name="approveContinuation" required/>I reviewed the measured results and have explicit approval to continue paid collection beyond the six-start pilot. Every additional group still needs approval.</label>
      </>}
      <label className={styles.assertion}><input required name="billingConfirmed" type="checkbox"/>I verified the provider is available and the approved budget has room to resume paid collection.</label>
      <button disabled={busy}>{pilot?'Approve continued collection':'Release provider hold'}</button>
    </form>
  </section>;
}

function GroupPermissions({s,admin,busy,action}:Controls & {s:GroupSource;admin:boolean}) {
  return <div className={styles.group}>
    <div><strong>{s.research_rank?'#'+s.research_rank+' · ':''}{s.name}</strong>{s.research_rank&&<small>{s.research_key} · Core pass {s.research_pass} · {s.research_cases} sampled cases across {s.research_weeks} weeks</small>}<span className={styles.status}>{s.enabled&&s.authorized?'Authorized · '+s.tier:s.approved_until&&!s.authorized?'Approval expired':'No active approval'}</span></div>
    <div><a href={s.url} target="_blank" rel="noopener noreferrer">Open group <ArrowUpRight size={14}/></a>
      {s.approved_until&&<small>Expiry {date(s.approved_until)}</small>}
      {admin&&s.enabled&&s.authorized&&<button type="button" disabled={busy} onClick={()=>action({operation:'source',id:s.id,name:s.name,url:s.url,enabled:false})}>Pause and revoke</button>}
    </div>
    {admin&&<details>
      <summary>{s.authorized?'Review or renew approval':'Review permission and scheduling'}</summary>
      <form onSubmit={event=>{
        event.preventDefault();
        const data=new FormData(event.currentTarget);
        void action({operation:'authorizeSource',id:s.id,url:s.url,tier:data.get('tier'),reference:data.get('reference'),
          until:localISO(data.get('until')),publicAndAuthorized:data.has('publicAndAuthorized'),approvePaidCollection:data.has('approvePaidCollection')});
      }}>
        <p>Confirm the permission covers this exact group and collection method. Public visibility alone is insufficient.</p>
        <p>{s.url}</p>{s.research_rules&&<p>Research notes · {s.research_rules}</p>}
        <label>Starting frequency for adaptive collection<select name="tier" defaultValue={s.tier}>
          <option value="fast">Fast · {s.research_rank?'10':'15'} min daytime target</option><option value="standard">Standard · hourly</option><option value="slow">Slow · exploratory</option>
        </select></label>
        <label>Approval reference (no credentials)<input name="reference" minLength={3} maxLength={240} defaultValue={s.approval_ref||''} required/></label>
        <label>Permission expires (your local time)<input type="datetime-local" name="until" required/></label>
        <label className={styles.assertion}><input name="publicAndAuthorized" type="checkbox" required/>I verified this group is public and we have permission for automated collection.</label>
        <label className={styles.assertion}><input name="approvePaidCollection" type="checkbox" required/>I authorize paid collection for this group within the current limits. Scans may begin on the next worker pass if enabled.</label>
        <button disabled={busy}>Approve and include group</button>
      </form>
    </details>}
  </div>;
}

export function GroupDirectory({sources,admin,busy,action}:Controls & {sources:GroupSource[];admin:boolean}) {
  const [query,setQuery]=useState('');
  const [show,setShow]=useState(25);
  const visible=sources.filter(s=>(s.name+' '+s.url+' '+(s.research_key??'')).toLowerCase().includes(query.trim().toLowerCase()));
  return <div className={styles.sourceList}>
    <label>Find a saved group<input type="search" value={query} onChange={e=>{setQuery(e.target.value);setShow(25)}}/></label>
    <p>{Math.min(show,visible.length)} of {visible.length} matching groups shown. {sources.length} of 1,000 saved.</p>
    {visible.slice(0,show).map(s=><GroupPermissions key={s.id+':'+s.approved_until} s={s} admin={admin} busy={busy} action={action}/>)}
    {show<visible.length&&<button onClick={()=>setShow(n=>n+25)}>Show more groups</button>}
  </div>;
}
