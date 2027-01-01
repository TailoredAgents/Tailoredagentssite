'use client';

import {cohort,cohortMembers,needsControl} from '@/lib/intelligence/cohort';
import {observationGroups,observationPlan} from '@/lib/intelligence/observation-plan';
import {useState} from 'react';
import Link from 'next/link';
import {ArrowUpRight} from 'lucide-react';
import type {GroupSource, Opportunity, Workspace} from '@/lib/intelligence/service';
import {watchScope,doorScope,doorConsent} from '@/lib/intelligence/contract';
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
  const preview=item.alexPreview;
  const next=!!data.settings.previous_pair;
  if(!data.admin||!data.settings.enabled||!data.health.pairUntil||Date.parse(data.health.pairUntil)<=Date.now()
    ||!connection?.revision||connection.activeSince||!test?.test||test.status!=='accepted'||test.id!==data.settings.batch_test_id
    ||!data.settings.batch_sources?.includes(item.source_id)||!item.reviewed_at||item.contact_blocked||item.acknowledged_at
    ||!['new','reviewing'].includes(item.status)||!item.event_at||age<0||!Number.isFinite(age)||item.handled_at
    ||(next?(!preview||age>86400000):(age>900000
    ||Date.parse(item.event_at)<new Date(data.settings.batch_started_at!).getTime()
    ||(item.score??0)<Math.max(85,data.settings.minimum_score)))||a?.confidence!=='high'||!a.problem?.trim()
    ||item.qualification?.suggestedComment!==item.draft||!item.draft.trim())return null;
  return <form className={styles.group} onSubmit={event=>{
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    const approved=form.has('approve');
    if(approved)void action({operation:'grok',connection:{kind:'reviewedPair',revision:connection.revision,
      testId:test.id,opportunityId:item.id,opportunityRevision:item.revision,reviewedAt:item.reviewed_at,approved,
      ...(preview?{digest:preview.digest,verifiedOpen:form.has('open')}: {})}});
  }}>
    <h3>One private review for Alex</h3>
    <p>The routine receives the score, publication time, source and CRM links, problem and suggested reply. Verify the source, author and group rules first.</p>
    {preview?<div key={preview.digest}>
      <strong>{age<=1800000?'Priority · within 30 minutes':age<=21600000?'Open need · within six hours':'Exceptional need · verify again'}</strong>
      <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(preview.payload,null,2)}</pre>
      <label className={styles.assertion}><input type="checkbox" name="open" required/>I checked the current thread and requester. This is an unresolved buying need, permitted for private review, with no prior handling or prohibited participation.</label>
    </div>:<><p>{a.problem}</p><blockquote>{item.draft}</blockquote></>}
    <label className={styles.assertion}><input name="approve" type="checkbox" required/>I checked for refusals and sensitive details and approve this exact internal draft for Alex. No contact with the poster.</label>
    <button disabled={busy}>Send this draft to Alex’s Grok</button>
  </form>;
}

export function CohortPilot({groups,busy,action,testId}:Controls & {groups:GroupSource[];testId?:string}){
  const rows=cohortMembers(groups);
  const ready=rows.every(Boolean)&&groups.every(g=>!g.enabled&&!g.authorized);
  return <section className={'intel-panel '+styles.group}>
    <h2>Review the six-group trial</h2>
    <p>Starts 10–12 only. Three shared scans in 30 staffed minutes, up to $0.75 including AI. No backfill across gaps. Enter known public posts under 30 minutes old. Bookkeepers and Tax Pro Support require controls. For the other groups, leave both control fields blank only if none is known. Empty feeds are unverified. By default, incomplete coverage stops the batch.</p>
    {!ready&&<p>Check the six saved primary identities and revoke any active approvals first.</p>}
    <form onSubmit={event=>{
      event.preventDefault();
      if(!ready)return;
      const d=new FormData(event.currentTarget);
      void action({operation:'startCohort',groups:rows.map((r,i)=>({id:r!.id,url:r!.url,reference:d.get('ref'+i),
        control:d.get('post'+i)||undefined,minute:d.get('time'+i)?localISO(d.get('time'+i)):undefined,permitted:d.has('allow'+i)})),
        evidence:d.get('evidence'),reviewed:d.has('reviewed'),approvePaidCohort:d.has('paid'),
        minimumScore:Number(d.get('minimum')), ...(d.has('independent')?{independent:true}:{}), ...(testId&&d.has('manual')?{reviewTestId:testId,privateReviewOnly:true}:{})});
    }}>
      {cohort.map(([key,,name],i)=><fieldset style={{minWidth:0}} key={key}>
        <legend style={{overflowWrap:'anywhere'}}>{key} · {name}</legend>
        <p style={{overflowWrap:'anywhere'}}>{rows[i]?.url??'Missing or changed identity'}</p>
        <p>{rows[i]?.research_rules}</p>
        <label>Permission reference for {key}<input name={'ref'+i} required minLength={5} maxLength={240}/></label>
        <label>Public control post ID for {key}<input name={'post'+i} required={needsControl(key)} pattern="[0-9]{5,30}"/></label>
        <label>Publication minute for {key} (local)<input type="datetime-local" name={'time'+i} required={needsControl(key)}/></label>
        <label className={styles.assertion}><input type="checkbox" name={'allow'+i} required/>I verified public status, platform and group permission for Memo23 posts and returned comments, AI review and any private sharing for {key}.</label>
      </fieldset>)}
      <label>Prior receipts and approval reference<input name="evidence" required minLength={5} maxLength={240}/></label>
      <label>Alex’s minimum score<input type="number" name="minimum" defaultValue={75} min={75} max={100} required/></label>
      <p>Priority within 30 minutes. Check unresolved needs up to six hours. Through 24 hours require fit 90+ and buying intent 80+. Older posts require a new verified independent request.</p>
      <label className={styles.assertion}><input type="checkbox" name="reviewed" required/>I reviewed nine starts, including incomplete coverage, and verified budget and staffing.</label>
      {testId&&<label className={styles.assertion}><input type="checkbox" name="manual"/>Optional. I verified Alex received test {testId}, his private routine is review-only, and one administrator-reviewed draft is authorized.</label>}
      <label className={styles.assertion}><input type="checkbox" name="independent"/>Allow later scans of healthy groups only if a source is incomplete. Hold each affected source until reviewed. Keep the same expiry, shared starts and total budget.</label>
      <label className={styles.assertion}><input type="checkbox" name="paid" required/>I authorize up to three joint starts and $0.75 total for this window only. Automatic messages stay off.</label>
      <button disabled={busy||!ready}>Start the paid six-group trial</button>
    </form>
  </section>;
}

export function ObservationPanel({data,busy,action}:Controls & {data:Workspace}){
  const o=data.observation;
  const groups=observationGroups(data.sources);
  if(!o&&(!data.settings.pilot_reviewed_at||groups.some(g=>!g)))return null;
  const ready=!data.settings.enabled&&!data.settings.alerts_enabled&&!data.grokLive&&
    data.settings.adaptive&&!data.settings.provider_block&&data.settings.minimum_score===75&&
    !data.sources.some(g=>g.enabled||g.authorized)&&groups.every(Boolean);
  return <section className={'intel-panel '+styles.group}>
    <h2>Timed observation</h2>
    {o&&<div><strong>{o.closed?'Paused · '+o.reason:o.expired?'Expired · awaiting cleanup':'Active'}</strong>
      <p>{date(o.start)} – {date(o.until)} · ${(o.committed/1e6).toFixed(6)} committed of ${(o.ceiling/1e6).toFixed(2)},
        including ${(o.pending/1e6).toFixed(6)} reserved. Refresh for the latest receipts.</p>
      {!o.closed&&<button disabled={busy} onClick={()=>void action({operation:'stopObservation',id:o.id})}>Stop observation and revoke grants</button>}
    </div>}
    {(!o||o.closed)&&ready&&<details>
      <summary>Review ten primary groups for 90 minutes</summary>
      <p>Maximum $0.75 including AI. Daily and monthly limits still apply. Internal review only, score 75.
        Existing coverage holds remain in place. Grant expiry blocks new charges. Accepted runs can settle later.</p>
      <form onSubmit={event=>{
        event.preventDefault();
        const d=new FormData(event.currentTarget);
        void action({operation:'startObservation',previous:o?.id??null,minutes:90,ceilingMicros:750000,
          evidence:d.get('reference'),paid:d.has('paid'),groups:groups.map((g,i)=>({
            id:g!.id,url:g!.url,tier:observationPlan[i][3],permitted:d.has('grant'+i)}))});
      }}>
        <p>Confirm each public source permits Memo23 collection of posts and returned comments, TA AI review and internal sharing, including required platform permission.</p>
        {groups.map((g,i)=><label key={g!.id} className={styles.assertion}>
          <input type="checkbox" name={'grant'+i} required/>{g!.research_key} · {g!.name} · {observationPlan[i][3]} · {g!.url}
          {g!.coverageHeld&&<strong> · Held for coverage review. No automatic scan.</strong>}</label>)}
        <label>Permission reference<input name="reference" required minLength={10} maxLength={240}/></label>
        <label className={styles.assertion}><input type="checkbox" name="paid" required/>I approve up to $0.75 for this staffed observation. No outbound messages.</label>
        <button disabled={busy}>Start paid 90-minute observation</button>
      </form>
    </details>}
  </section>;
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

function GroupPermissions({s,admin,busy,action,door}:Controls & {door:boolean;s:GroupSource;admin:boolean}) {
  return <div className={styles.group}>
    <div><strong>{s.research_rank?'#'+s.research_rank+' · ':''}{s.name}</strong>{s.research_rank&&<small>{s.research_key} · Core pass {s.research_pass} · {s.research_cases} sampled cases across {s.research_weeks} weeks</small>}<span className={styles.status}>{s.otherProvider?'Other provider · approval needed':s.enabled&&s.authorized?'Authorized · '+s.tier:s.approved_until&&!s.authorized?'Approval expired':'No active approval'}</span></div>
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
          until:localISO(data.get('until')),scope:data.get('publicAndAuthorized'),publicAndAuthorized:data.has('publicAndAuthorized'),approvePaidCollection:data.has('approvePaidCollection')});
      }}>
        <p>Confirm the permission covers this exact group and collection method. Public visibility alone is insufficient.</p>
        <p>{s.url}</p>{s.research_rules&&<p>Research notes · {s.research_rules}</p>}
        <label>Starting frequency for adaptive collection<select name="tier" defaultValue={s.tier}>
          <option value="fast">Fast · {s.research_rank?'10':'15'} min daytime target</option><option value="standard">Standard · hourly</option><option value="slow">Slow · exploratory</option>
        </select></label>
        <label>Approval reference (no credentials)<input name="reference" minLength={3} maxLength={240} defaultValue={s.approval_ref||''} required/></label>
        <label>Permission expires (your local time)<input type="datetime-local" name="until" required/></label>
        <label className={styles.assertion}><input name="publicAndAuthorized" type="checkbox" value={door?doorScope:watchScope} required/>{door?doorConsent:'I verified this group is public and permission covers Memo23 collecting public posts and permitted comments, AI review and private summaries for Alex. Posts-only approval is insufficient.'}</label>
        <label className={styles.assertion}><input name="approvePaidCollection" type="checkbox" required/>I authorize paid collection for this group within the current limits. Scans may begin on the next worker pass if enabled.</label>
        <button disabled={busy}>Approve and include group</button>
      </form>
    </details>}
  </div>;
}

export function GroupDirectory({sources,admin,busy,action,door=false}:Controls & {door?:boolean;sources:GroupSource[];admin:boolean}) {
  const [query,setQuery]=useState('');
  const [show,setShow]=useState(25);
  const visible=sources.filter(s=>(s.name+' '+s.url+' '+(s.research_key??'')).toLowerCase().includes(query.trim().toLowerCase()));
  return <div className={styles.sourceList}>
    <label>Find a saved group<input type="search" value={query} onChange={e=>{setQuery(e.target.value);setShow(25)}}/></label>
    <p>{Math.min(show,visible.length)} of {visible.length} matching groups shown. {sources.length} of 1,000 saved.</p>
    {visible.slice(0,show).map(s=><GroupPermissions door={door} key={String(door)+':'+s.id+':'+s.approved_until} s={s} admin={admin} busy={busy} action={action}/>)}
    {show<visible.length&&<button onClick={()=>setShow(n=>n+25)}>Show more groups</button>}
  </div>;
}
