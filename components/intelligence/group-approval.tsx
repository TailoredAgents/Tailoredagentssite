'use client';
import {approvedAddress,verifiedName} from '@/lib/intelligence/source-alias';
import {watchScope,doorScope,doorConsent} from '@/lib/intelligence/contract';
import {useState} from 'react';
import type {Workspace} from '@/lib/intelligence/service';

type Props={data:Workspace;busy:boolean;action:(v:Record<string,unknown>)=>Promise<unknown>};
function preview(text:string,sources:Workspace['sources']) {
  const seen=new Set<string>();
  return text.trim().split(/\r?\n/).map((line,i)=>{
    const [name,url,tier,provider,...extra]=line.split('\t').map(v=>v.trim());
    const saved=sources.find(s=>s.url===url);
    const valid=name && name.length<=100 && approvedAddress(url) &&
      ['fast','standard','slow'].includes(tier) && !extra.length && !seen.has(url) &&
      (saved ? saved.name===name && ((!saved.enabled && !saved.authorized)||(saved.enabled && saved.authorized && saved.tier===tier)) && saved.coverageHeld && /^[a-zA-Z0-9]{5,40}$/.test(provider||'') : !provider && !verifiedName(url));
    if(!valid)throw Error('Check row '+(i+1)+'. Use a new group or the exact saved name, address and last run for an empty result.');
    seen.add(url);
    return {name,url,tier,previous:saved?{id:saved.id,provider}:null};
  });
}
function AliasReview({data,busy,action}:Props){
  const [preview,setPreview]=useState<{id:string;key:string}|null>(null);
  const candidates=data.sources.filter(g=>g.authorized&&g.enabled&&g.coverageHeld&&
    /^https:\/\/www\.facebook\.com\/groups\/(653609307153887|377050122475767|521960291577669)\/$/.test(g.url));
  if(!candidates.length)return null;
  return <details className="intel-post">
    <summary>Review January 2 group link fixes</summary>
    <p>Check the original receipt without starting collection. Only a verified link mismatch can qualify. Previous gaps stay open.</p>
    {candidates.map(g=>{
      const request={operation:'reviewAlias',source:g.id,revision:data.settings.budget_revision};
      return <div key={g.id}><strong>{g.name}</strong>{' '}
        <button type="button" disabled={busy} onClick={async()=>{
          setPreview(null);
          const result=await action(request) as {reviewKey?:string}|null;
          if(result?.reviewKey)setPreview({id:g.id,key:result.reviewKey});
        }}>Check saved receipt</button>
        {preview?.id===g.id&&<form onSubmit={async e=>{
          e.preventDefault();
          if(busy)return;
          setPreview(null);
          await action({...request,approval:{reviewKey:preview.key,approvePaidCollection:true}});
        }}>
          <p>Receipt matched. The first check waits one hour so the provider’s one-hour window contains only future posts. Then checks run every 25 minutes through January 31 under the existing permission.</p>
          <label><input type="checkbox" required/> I approve paid TheDoor checks for {g.name} within $12 daily and $250 monthly. No replay or outreach.</label>
          <button disabled={busy}>Schedule future checks for {g.name}</button>
        </form>}
      </div>;
    })}
  </details>;
}

export function GroupApproval({data,busy,action}:Props){
  const [text,setText]=useState('');
  const [notice,setNotice]=useState('');
  if(!data.canManageBudget||!data.settings.enabled||!data.settings.adaptive||!data.settings.expanded_budget||
      !data.settings.budget_revision||data.settings.alerts_enabled||data.dailyLimit!==12||data.monthlyLimit!==250)return null;
  let rows:ReturnType<typeof preview>=[],error='';
  try{
    if(text.trim())rows=preview(text,data.sources);
    if(rows.length>20)error='Review up to 20 groups at a time.';
  }catch(e){error=(e as Error).message;}
  const door=data.collectionScope===doorScope;
  if(door&&rows.some(g=>g.previous))error='Use the individual provider approval for a saved group. Existing holds remain in place.';
  const active=rows.map(g=>data.sources.find(s=>s.id===g.previous?.id&&s.authorized&&s.enabled&&!verifiedName(s.url)));
  const freshUntil=active.find(s=>s)?.approved_until;
  if(freshUntil&&active.some(s=>s?.approved_until!==freshUntil))
    error='Use a separate list for active numeric groups with the same expiry.';
  return <>{door&&<AliasReview data={data} busy={busy} action={action}/>}<details className="intel-post">
    <summary>Approve a list of public groups</summary>
    <p>Paste up to 20 spreadsheet rows without a header. Use separate columns for the saved name, full numeric Facebook group URL, and tier (fast, standard or slow). For an eligible empty result, use the exact saved URL and include its last Apify run ID in a fourth column. A verified named group on hold keeps its existing tier and expiry when already authorized.</p>
    <label>Groups for review<textarea rows={4} value={text} disabled={busy} onChange={e=>{setText(e.target.value);setNotice('');}}/></label>
    {error&&<p role="alert">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {!error&&rows.length>0&&<form key={data.collectionScope+':'+text} onSubmit={async e=>{
      e.preventDefault();
      if(busy)return;
      const fields=new FormData(e.currentTarget);
      const ok=await action({operation:'authorizeGroups',revision:data.settings.budget_revision,groups:rows,
        reference:fields.get('reference'),until:freshUntil||new Date(String(fields.get('until'))).toISOString(),
        ...(fields.has('fresh')?{freshOnly:true}:{}),
        scope:fields.get('rights'),verifiedDistinct:fields.has('distinct'),publicAndAuthorized:fields.has('rights'),approvePaidCollection:fields.has('paid')});
      if(ok){setText('');setNotice('Approved '+rows.length+' groups. Check Performance & health for actual coverage.');}
    }}>
      <ol>{rows.map(g=><li key={g.url}><strong>{g.name}</strong> · {g.tier} · {g.previous?'One fresh check after an unverified window':'New group'}<br/>{g.url}</li>)}</ol>
      <p>Existing gaps remain open. A paused group can resume regular monitoring only after a successful fresh check. Any conflict blocks the whole list.</p>
      <label>Permission reference for these groups<input name="reference" required minLength={5} maxLength={240}/></label>
      {freshUntil?<p><label><input type="checkbox" name="fresh" required/> Schedule one new window only after verifying the latest settled result sampled older posts. Keep existing permissions through {new Date(freshUntil).toLocaleString()}, speeds and earlier gaps. Another empty result stays held.</label></p>:
        <label>Permission expires (your local time)<input name="until" type="datetime-local" required/></label>}
      <p><label><input type="checkbox" required name="distinct"/> I verified each exact group, normal public access, relevance and rules. None duplicate another group or bypass a restriction.</label></p>
      <p><label><input type="checkbox" required name="rights" value={door?doorScope:watchScope}/> {door?doorConsent+' This applies to each listed group.':'Permission covers Memo23 collection of public posts and permitted comments, AI review and private Alex summaries for every group through this date. Leave posts-only groups out.'}</label></p>
      <p><label><input type="checkbox" required name="paid"/> I approve paid checks for this list under the shared $12 Eastern daily and $250 monthly limits. Checks may start on the next scheduled pass.</label></p>
      <button className="primary" disabled={busy}>{freshUntil?'Schedule one fresh check for':'Approve'} {rows.length} {rows.length===1?'group':'groups'}{freshUntil?'':' and schedule checks'}</button>
    </form>}
  </details></>;
}
