import {doorScope, facebookUrl, watchScope} from './contract';
import {accessIssue} from './recovery';
import type {AdaptiveCollection} from './provider';

// Limit the one-off review to the exact, previously paid 18:30 ET receipt.
export function mixedTextIncident(){
  return {hash:'0e1eb4017e79b57954bb6d2ab950a962fc80556c3b64ac1c2e14d664091edcd8',until:Date.parse('2027-01-02T00:30:00Z')};
}
export const doorActor='thedoor~facebook-group-post-scraper';
export const doorId='NQRRvw9jBQ3q7G2y9';
export const doorBuild='OdsibXhJnhpKaWxS9';
export type Target={url:string;scope:typeof doorScope|typeof watchScope};

// Stage code before a coordinated cutover. Never fall back on provider failure.
export function selectedScope(){
  const provider=process.env.LEAD_INTELLIGENCE_PROVIDER;
  if(!provider||provider==='memo23')return watchScope;
  if(provider==='thedoor')return doorScope;
  throw Error('invalid_collection_provider');
}
export function grantCondition(alias:string) {
  return alias+'.thedoor_approved_at IS '+(selectedScope()===doorScope?'NOT ':'')+'NULL';
}
export const numericGroup=(url:string)=>/^https:\/\/www\.facebook\.com\/groups\/[1-9]\d{4,29}\/$/.test(url);
export function doorHold(count:number,depth:number){
  // One GB startup and the maximum paid results, plus margin to distinguish a full batch from a billing cutoff.
  return 5000+count*depth*1500+Math.max(1500,Math.ceil(count*depth*1500*.03));
}
export function doorRequest(targets:Target[],window:AdaptiveCollection){
  if(!targets.length || targets.length>25 || targets.some(t=>t.scope!==doorScope||!numericGroup(t.url)||
       Object.keys(t).some(k=>k!=='url'&&k!=='scope'))||
     new Set(targets.map(t=>t.url)).size!==targets.length)throw Error('unsupported_collection_scope');
  const {hours,depth,holdMicros}=window;
  if(Object.keys(window).some(k=>!['hours','depth','holdMicros','since'].includes(k)) ||
    !Number.isFinite(Date.parse(window.since)) || hours!==1 || !Number.isSafeInteger(depth) ||
    depth<1 || depth>100 || depth*targets.length>320 ||
    holdMicros!==doorHold(targets.length,depth)) throw Error('invalid_collection_window');
  return {
    path:'actors/'+doorActor+'/runs?build=1.8.56&memory=1024&maxTotalChargeUsd='+holdMicros/1e6+
      '&timeout=180&restartOnError=false&waitForFinish=8',
    input:{url:targets.map(t=>t.url),maxPosts:depth,maxPostsPerRun:depth*targets.length,
      sortingOrder:'newest_posts',postsNewerThanHours:hours,onlyNewPosts:false,
      includeTopComment:false,fetchAllComments:false,fetchCommentReplies:false,
      skipNoTextPosts:false,skipSpamPosts:false,filterAgain:false}
  };
}

// A URL slug is not an identity. This pair was observed together in the
// retained HVAC receipt, with matching post ID and numeric group URL.
const knownAlias=new Map([['1374768984707436','hvacbusinessownersnetwork']]);
type Source={id:string;url:string};
const denied=(s:string)=>accessIssue(s)||/\b(?:login|blocked|private|denied|captcha|401|403|429|checkpoint|restricted)\b/i.test(s);
const warning=(s:string)=>/\b(?:error|warn(?:ing)?|retry|failed|truncated|timeout|timed out|partial|limit reached)\b/i.test(s);

// The actor emits intermediate progress lines with a denominator. Count
// terminal numeric group summaries only. Never use feed position as identity.
export function doorReceipt(log:string,sources:Source[],rows:unknown[],depth:number){
  const blocked=new Set<string>(),invalid=new Set<string>(),quiet=new Set<string>();
  const byGroup=new Map(sources.map(s=>[s.url.split('/')[4],s.id]));
  const totals=new Map<string,number>(),counts=new Map<string,number>();
  let complete=byGroup.size===sources.length && sources.every(s=>numericGroup(s.url));
  let build=false,finished=false,restrictedToken=false;
  for(const line of log.split(/\r?\n/)){
    if(!line.trim()||/^\d{4}-[\dT:.Z-]+$/.test(line.trim()))continue;
    const m=line.match(/^([\dT:.Z-]+)\s+(.*)$/);
    if(!m||!Number.isFinite(Date.parse(m[1]))){complete=false;continue}
    // Raw Apify logs color the ACTOR and INFO labels. Strip only SGR
    // styling, never cursor movement, line erasure or other controls.
    const msg=m[2].replace(new RegExp(String.fromCharCode(27)+'\\[[0-9;]{0,40}m','g'),'');
    if(msg.includes(String.fromCharCode(27))){complete=false;continue}
    // Apify prints this platform notice for the least-privilege token.
    // Match the entire platform line, never group messages or extra text.
    if(msg==='ACTOR: Running in restricted permission mode set by the token. Things may break!'){
      restrictedToken=true;
      continue;
    }
    if(msg.startsWith('ACTOR: Pulling container image of build ')){
      if(build||!msg.includes('build '+doorBuild+' from registry'))complete=false;
      build=true;
    }
    const group=msg.match(/^\[Group \d+\/\d+\] .*?\((\d+)\)(.*)$/);
    const id=group&&byGroup.get(group[1]);
    if(group&&!id)complete=false;
    const detail=group?group[2]:msg;
    if(denied(detail)||warning(detail)){
      if(id)(denied(detail)?blocked:invalid).add(id);
      else complete=false;
    }
    const end=detail.match(/^ fetched=(\d+) in_timeframe=(\d+) out_timeframe=(\d+)\s*$/);
    if(id&&end){
      const [,seen,inside,outside]=end.map(Number);
      if(totals.has(id)||!Number.isSafeInteger(seen)||inside+outside!==seen)invalid.add(id);
      totals.set(id,inside);
      if(!inside&&seen>0)quiet.add(id);
    }
    if(/^INFO[ \t]+\[Status message\]: Done:/.test(msg))finished=true;
  }
  const converted=rows.map(raw=>{
    const r=raw as Record<string,unknown>|null;
    const url=r?.group_url;
    if(!r||typeof url!=='string'||!numericGroup(url)){complete=false;return {}}
    const gid=url.split('/')[4],id=byGroup.get(gid);
    if(!id){complete=false;return {}}
    counts.set(id,(counts.get(id)??0)+1);
    if([r.error,r.errorMessage,r.statusMessage].some(v=>typeof v==='string'&&denied(v))||
       [r.privacy,r.groupPrivacy,r.group_privacy,r.visibility].some(p=>p!=null&&!['PUBLIC','Public group','public'].includes(String(p)))||
       r.is_private===true||r.is_public===false)blocked.add(id);
    const bad={inputUrl:url,error:'invalid_provider_row'};
    if(r.error||r.errorMessage||r.statusMessage||r.ok===false||r._sample||r._uncharged||
       [r.topComment,r.comments,r.replies,r.topComments].some(c=>c!=null&&!(Array.isArray(c)&&!c.length))){
      invalid.add(id);return bad;
    }
    const post=r.post_id,t=r.creation_timestamp;
    if(typeof post!=='string'||!/^\d{1,30}$/.test(post)||typeof r.post_url!=='string'||
       typeof t!=='number'||!Number.isSafeInteger(t)||t<1e12||t>8.64e15||
       typeof r.creation_time!=='string'||Date.parse(r.creation_time)!==t){invalid.add(id);return bad}
    let link;
    try{link=facebookUrl(r.post_url)}catch{invalid.add(id);return bad}
    const canonical=url+'posts/'+post+'/';
    if(link!==canonical&&(!knownAlias.has(gid)||
       link!=='https://www.facebook.com/groups/'+knownAlias.get(gid)+'/posts/'+post+'/')){
      invalid.add(id);return bad;
    }
    // Public-only actor, current explicit public grant and attributed receipt.
    // No provider privacy field is synthesized. No profiles, media, replies or
    // opaque attributes are forwarded to the CRM.
    return {inputUrl:url,facebookId:gid,url:canonical,legacyId:post,text:r.text,
      time:new Date(t).toISOString(),timeSource:'story',topComments:[]};
  });
  for(const {id} of sources){
    const n=counts.get(id)??0;
    if(totals.get(id)!==n||n>depth)invalid.add(id);
    if(invalid.has(id)||blocked.has(id))quiet.delete(id);
  }
  return {complete:complete&&build&&finished,restrictedToken,blocked,invalid,quiet,rows:converted};
}
