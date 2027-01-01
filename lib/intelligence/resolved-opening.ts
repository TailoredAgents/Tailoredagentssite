import {filteredWindow,type WindowReceipt} from './filtered-window';

// Bound retrospective review to the one inspected Dec 31 receipt. No general
// scan of earlier holds. The normal four-hour and grant checks still apply.
export function openingIncident(){
  return {hash:'7030528c8623d0dc93421b2f0c62336e584049beda9b2c20dfbea91b8910fe42',
    start:new Date('2027-01-01T00:31:00Z'),end:new Date('2027-01-01T00:32:00Z')};
}

// No retrospective review of the morning holds, even for an unreviewed log.
export function singleOpeningFrom(){return new Date('2027-01-01T08:00:00-05:00')}

const timeout='(Request timeout (45000 ms) exceeded. (TimeoutException(Some(45000))))';
const first='[GROUP_FEED] Group page request failed '+timeout+'; retrying ';
const named='[GROUP_FEED] Group page retry also failed '+timeout+' for ';
const retry='[GROUP_FEED] Initial fetch failed '+timeout+'; retrying, attempt 2/5';

// A timeout while opening the last remaining group is distinguishable
// from lost pagination only if its exact URL loads and starts at cursor
// null, and each source independently reports a strictly older sample.
export function resolvedOpening(log:string, rows:WindowReceipt[]) {
  const size=rows.length;
  if((size!==1 && size!==2) || !log.includes(first) ||
    rows.some(r=>r.groups!==size || r.total!==0 || r.hours!==1 || !/^https:\/\/www\.facebook\.com\/groups\/[1-9]\d{4,24}\/$/.test(r.url)
      || filteredWindow(log,r).kind!=='unproven'))return false;
  const lines=log.trim().split(/\r?\n/);
  const events=lines.map(l=>l.replace(/^\S+\s+/,''));
  const i=events.findIndex(e=>e.startsWith(first));
  if(i<0 || !events[i+1]?.startsWith(named) || events[i+2]!==retry)return false;
  const url=events[i+1].slice(named.length);
  const other=rows.find(r=>r.url!==url)?.url;
  if((size===2 && !other) || events[i]!==first+url || !rows.some(r=>r.url===url))return false;
  const trace=(address:string,attempt:number)=>[
    '[GROUP_FEED] Group page loaded (attempt '+attempt+'/5)',
    '[GROUP_FEED] Read the group page for '+address+'.',
    '[GROUP_FEED] fetching page for '+address.split('/')[4]+' with cursor: null',
  ];
  const opens=events.filter(e=>e.startsWith('[GROUP_FEED] Opening '));
  if(opens.length!==size || !rows.every(r=>opens.includes('[GROUP_FEED] Opening '+r.url)))return false;
  const sample=(u:string)=>events.findIndex(e=>e.startsWith('[GROUP_FEED] Group '+u.split('/')[4]+': fetched '));
  const a=other ? events.indexOf(trace(other,1)[0]) : -1;
  const stop='[GROUP_FEED] Hit 5 consecutive pages outside the requested window (newer than 1 hour). Stopping pagination.';
  function pages(address:string,from:number){
    const end=sample(address);
    const part=events.slice(from,end);
    const prefix='[GROUP_FEED] fetching page for '+address.split('/')[4]+' with cursor: ';
    const calls=part.filter(e=>e.startsWith('[GROUP_FEED] fetching page'));
    return events[end]?.includes(': fetched 15 post(s) covering ') &&
      events[end-1]===stop && calls.length===5 && new Set(calls).size===5 &&
      calls.slice(1).every(e=>e.startsWith(prefix) && /^[\w+/=-]{8,}$/.test(e.slice(prefix.length))) &&
      part.filter(e=>e.startsWith('[GROUP_FEED] Page parsed into ')).length===5 &&
      part.filter(e=>e==='[GROUP_FEED] Skipping post older than 1 hour').length===15;
  }
  if(other && (a<=events.lastIndexOf(opens[1]) || sample(other)<=a+2 || sample(other)>=i ||
    !pages(other,a+2) || !trace(other,1).every((e,n)=>events[a+n]===e)))return false;
  if(i<=events.lastIndexOf(opens[size-1]) || sample(url)<=i+5 || !pages(url,i+5) ||
    events.filter(e=>e.startsWith('[GROUP_FEED] fetching page')).length!==5*size ||
    !trace(url,2).every((e,n)=>events[i+3+n]===e))return false;
  // A solitary group needs the entire trace. Reject any other source or
  // additional page result, even when the final reported total is zero.
  if(!other){
    const steps=events.filter(e=>/^\[GROUP_FEED\] (fetching page|Page parsed into|Skipping post)/.test(e));
    if(steps.length!==25 || steps.some((e,n)=>n%5===0 ? !e.startsWith('[GROUP_FEED] fetching page') :
      n%5===1 ? !/^\[GROUP_FEED\] Page parsed into [1-9]\d* lines$/.test(e) :
      e!=='[GROUP_FEED] Skipping post older than 1 hour'))return false;
    if(events.filter(e=>e.startsWith('[GROUP_FEED] Group ') && /: fetched /.test(e)).length!==1 ||
      events.some(e=>[...e.matchAll(/https:\/\/www\.facebook\.com\/groups\/[\w.-]+\//g)].some(m=>m[0]!==url)))return false;
  }
  for(const [index,event] of events.entries()){
    if(index>=i && index<=i+2)continue;
    if(/\b(warn(?:ing)?|failed|retrying|fallback|decode|blocked|unavailable|denied)\b/i.test(event))return false;
    if(/^\[GROUP_FEED\] (Group page loaded|Read the group page)/.test(event)
      && !(other && index>=a && index<=a+2 || index>=i+3 && index<=i+5))return false;
  }
  // Re-evaluate every original timestamp, build, sample, warning and terminal
  // marker. Only the three exact resolved request diagnostics are exempt.
  const checked=lines.map((l,n)=>n>=i && n<=i+2 ? l.slice(0,-events[n].length)+'[GROUP_FEED]':l).join('\n');
  return rows.every(r=>filteredWindow(checked,r).kind==='filtered') ? checked : false;
}
