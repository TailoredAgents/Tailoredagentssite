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

// Require both the numeric group URL and exact post ID. These slugs were
// independently matched to public headers and retained numeric receipts.
export const charlestonId='521960291577669';
const knownAlias=new Map([
  ['1374768984707436','hvacbusinessownersnetwork'],
  ['682391005183010','LawnCareandLandscapingBusiness'],
  ['609879185205181','athenssmallbiz'],
  ['653609307153887','warnerrobins'],
  ['377050122475767','AtlantaWEP'],
  [charlestonId,'charlestonbusinessnetwork'],
]);

// One settled Georgia receipt. These identities must match both the saved
// snapshot and the provider evidence. Never infer an alias from a result.
export function privateLinkIncident():{hash:string;until:number;denied:string;blank?:string;readable:string;older:string[];items:number}{
  return {hash:'a881a0830a421f436adf35f05f4af7870d8ceaada6405f0cd9487cca98b4cd38',
    until:Date.parse('2027-01-02T02:26:00Z'),items:2,
    denied:'945927845425673',blank:'609879185205181',readable:'384237987584473',
    older:['321456698290856','800155558823934','965488419022994','377050122475767']};
}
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
  const privateLinks=new Set<string>(),olderLinks=new Set<string>();
  let privateSummary:number[]|undefined;
  const zeroSample=new Set<string>();
  let unexpectedLink=false;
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
    // Only this final, source-addressed format can explain a private
    // aggregate. Never infer the restricted source from group order.
    const link=msg.match(/^\[Link\] (PRIVATE|OUT_OF_TIME_FRAME) https:\/\/www\.facebook\.com\/groups\/(\d+)\/ \((age_restricted_18_plus|public_group)\)$/);
    if(link){
      const id=byGroup.get(link[2]),isPrivate=link[1]==='PRIVATE';
      if(!id||isPrivate!==(link[3]==='age_restricted_18_plus')||finished||
         privateLinks.has(id)||olderLinks.has(id)){
        unexpectedLink=true;
        if(isPrivate)complete=false;
      }
      else if(isPrivate){privateLinks.add(id);blocked.add(id)}
      else olderLinks.add(id);
      continue;
    }
    const summary=msg.match(/^INFO[ \t]+\[Status message\]: Done: (\d+) posts? from (\d+) of (\d+) links?\. 1 group is private\. (\d+) groups? had no posts in your time frame\. The Log tab lists them\.$/);
    if(summary){
      if(finished)complete=false;
      privateSummary=summary.slice(1).map(Number);
      finished=true;
      continue;
    }
    if(privateSummary)complete=false;
    if(msg.startsWith('[Link]'))unexpectedLink=true;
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
      if(!seen)zeroSample.add(id);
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
    if((gid===charlestonId && String(r.group_id)!==gid)||
       r.error||r.errorMessage||r.statusMessage||r.ok===false||r._sample||r._uncharged||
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
  if(privateLinks.size||privateSummary){
    // The only inaccessible source must have fetched nothing. Every other
    // source must reconcile to its own terminal count and public data.
    const expected=[rows.length,counts.size,sources.length,olderLinks.size];
    if(unexpectedLink||!privateSummary||expected.some((n,i)=>n!==privateSummary?.[i])||
       privateLinks.size!==1||blocked.size!==1||invalid.size||quiet.size!==olderLinks.size||
       [...privateLinks].some(id=>!zeroSample.has(id)||counts.has(id))||
       [...olderLinks].some(id=>!quiet.has(id))||
       counts.size+olderLinks.size+privateLinks.size!==sources.length)complete=false;
  }
  return {complete:complete&&build&&finished,restrictedToken,blocked,invalid,quiet,rows:converted};
}
