import {inspectAccessLog} from './access-log';
import {filteredWindow,type WindowReceipt} from './filtered-window';

type Source = {id:string;url:string};
type Counts = {source_id:string;coverage:string;returned:number;quarantined?:boolean};
const feed='[GROUP_FEED] ';
const decode=feed+'Feed page request failed: Impit Body read failed: error decoding response body for url (https://www.facebook.com/api/graphql/); retrying';
const stop=feed+'Hit 5 consecutive pages outside the requested window (newer than 1 hour). Stopping pagination.';
const request=feed+'Feed page request failed: The internal HTTP library has thrown an error:; retrying';
const fallback=feed+'Feed page retry failed: fallback returned an HTML error page instead of the feed';

// Do not attribute interleaved failures by ordering. Only exclude this
// specific later sequence from a source that already finished all five
// pages. The final reload must name the quarantined sibling, and the caller
// still requires every page, terminal count and timestamp to reconcile.
function laterReload(lines:string[],target:string,url:string) {
  const tail=[feed+'Request failed: Both connections failed (last: fallback returned an HTML error page instead of the feed)',
    feed+'Retrying...',feed+'Reloading the group page on the new connection...',
    feed+'Read the group page for '+url+'.',feed+'Group page reloaded; retrying from the same position.'];
  const sequence=[request,fallback,request,fallback,request,fallback,...tail];
  let closed=0,step=0,previous=0,recoveredAt=-1;
  for(const [i,line] of lines.entries()){
    const text=line.replace(/^\S+\s+/,'');
    const time=Date.parse(line.split(/\s/,1)[0]);
    if(!Number.isFinite(time)||time<previous)return;
    previous=time;
    if(text.startsWith(feed+'Group '+target+':'))closed=time;
    if(step===sequence.length && recoveredAt===-1) {
      if(!/^\[GROUP_FEED\] Page payload length: [1-9]\d* \(Processing: 2\) fetched in \d+ ms$/.test(text))return;
      recoveredAt=i;
    }else if(text===sequence[step]){
      if(!closed || closed>=time)return;
      lines[i]=line.replace(text,feed+'later sibling telemetry');
      step++;
    }else if(text===request || text===fallback || tail.includes(text) && (!text.startsWith(feed+'Read ') || step>0) ||
             /\b(retrying|reload(?:ing|ed)?|failed|fallback|error)\b/i.test(text))return;
  }
  if(step===0 || recoveredAt!==-1)return recoveredAt;
}

// Only the final import transaction can supply the just-settled row counts.
// A closed five-page sample may keep a future slot only when the later
// recovery belongs to a different group and all pages reconcile.
export function settledSibling(log:string,r:WindowReceipt & {source_snapshot:Source[]},counts:Counts[]) {
  const urls=r.source_snapshot.map(s=>s.url);
  const isolated=counts.find(c=>c.quarantined);
  const target=r.url.split('/')[4];
  if(r.hours!==1 || r.total<1 || r.groups<2 || r.groups!==urls.length ||
     new Set(urls).size!==r.groups || urls.some(u=>!/^https:\/\/www\.facebook\.com\/groups\/[1-9]\d{4,24}\/$/.test(u)) ||
     !urls.includes(r.url) || counts.length!==r.groups || (!isolated && !log.includes(decode)) ||
     new Set(r.source_snapshot.map(s=>s.id)).size!==r.groups || counts.reduce((n,c)=>n+c.returned,0)!==r.total)return;
  const access=inspectAccessLog(log,{source_snapshot:r.source_snapshot,build_ref:r.build,created_at:r.start},r.total);
  if(!access.complete || access.blocked.size)return;
  const expected=new Map<string,number>();
  for(const s of r.source_snapshot){
    const c=counts.find(x=>x.source_id===s.id);
    if(!c)return;
    if(s.url===r.url || (isolated && c.coverage==='empty')){
      if(c.coverage!=='empty'||c.returned!==0)return;
    }else if(c===isolated){
      if(c.coverage!=='invalid'||c.returned!==1)return;
    }else if(c.coverage!=='covered'||!(c.returned>0))return;
    expected.set(s.url.split('/')[4],c.returned);
  }
  const lines=log.trim().split(/\r?\n/);
  const quarantined=isolated && r.source_snapshot.find(s=>s.id===isolated.source_id);
  const recoveredAt=quarantined && laterReload(lines,target,quarantined.url);
  if(isolated && (!quarantined || quarantined.url===r.url || recoveredAt===undefined))return;
  const done=new Set<string>(),pages=new Set<string>(),requests=new Map<string,number>();
  let payloads=0,parsed=0,stops=0,retry=-1,remaining='',last='';
  for(const [i,line] of lines.entries()){
    const text=line.replace(/^\S+\s+/,'');
    if(text.startsWith(feed+'Processed ') && done.size!==r.groups)return;
    if(text===decode){
      const pending=[...expected.keys()].filter(id=>!done.has(id));
      if(retry!==-1 || pending.length!==1 || !done.has(r.url.split('/')[4]) ||
         !requests.has(pending[0]) || pages.size!==parsed+1 || payloads!==parsed || stops!==done.size)return;
      retry=i;
      remaining=pending[0];
    }else if(text.startsWith(feed+'fetching page')){
      const m=/^\[GROUP_FEED\] fetching page for (\d+) with cursor: (null|[\w+/=-]{8,})$/.exec(text);
      if(!m || retry!==-1 || !expected.has(m[1]) || done.has(m[1]) || pages.has(text) ||
         requests.has(m[1])===(m[2]==='null'))return;
      requests.set(m[1],(requests.get(m[1])??0)+1);
      pages.add(text);
    }else if(quarantined && i===recoveredAt){
      const id=quarantined.url.split('/')[4];
      if(done.size!==r.groups-1 || done.has(id) || !requests.has(id) ||
         pages.size!==parsed+1 || payloads!==parsed)return;
      payloads++;
    }else if(/^\[GROUP_FEED\] Page payload length: [1-9]\d* \(Processing: 1\) fetched in \d+ ms$/.test(text)){
      if(++payloads>pages.size)return;
    }else if(/^\[GROUP_FEED\] Page parsed into [1-9]\d* lines$/.test(text)){
      if(++parsed>payloads)return;
    }else if(text.startsWith(feed+'Page ') || (text.startsWith(feed+'Hit ') && text!==stop))return;
    else if(text===stop)stops++;
    else if((text.startsWith(feed+'Group ') && !text.startsWith(feed+'Group page ')) || text.startsWith(feed+'Waiting for final ')){
      const sample=/^\[GROUP_FEED\] Group (\d+): fetched 15 post\(s\) covering /.exec(text);
      const pushed=/^\[GROUP_FEED\] Waiting for final ([1-9]\d*) items to push for group (\d+)\.\.\.$/.exec(text);
      const id=sample?.[1]??pushed?.[2];
      if(!id || last!==stop || done.has(id) ||
         (sample ? expected.get(id)!==0 || requests.get(id)!==5
           : (requests.get(id)??0)<6 || expected.get(id)!==Number(pushed?.[1])) ||
         (retry!==-1 && (remaining!==id || parsed!==pages.size)))return;
      done.add(id);
    }else if(/\b(warn(?:ing)?|denied|unavailable|private|privacy|fallback|unresolved|skipped|restriction)\b/i.test(text))return;
    else if(/\b(failed|retrying)\b/i.test(text)){
      const opening=feed+'Group page request failed (Failed to connect to the server.); retrying ';
      const named=feed+'Group page retry also failed (Failed to connect to the server.) for ';
      if(retry!==-1 || !((text.startsWith(opening) && urls.includes(text.slice(opening.length))) ||
         text===feed+'Initial fetch failed (Failed to connect to the server.); retrying, attempt 2/5' ||
         (text.startsWith(named) && urls.includes(text.slice(named.length)))))return;
    }
    last=text;
  }
  if((!isolated && retry<0) || done.size!==r.groups || stops!==r.groups || parsed!==pages.size || payloads!==parsed)return;
  // Recheck the entire log, including original timestamps, other errors,
  // strict age bounds and the exact dataset terminal.
  if(retry>=0)lines[retry]=lines[retry].replace(decode,feed+'reconciled sibling');
  const sample=filteredWindow(lines.join('\n'),r);
  if(sample.kind==='filtered')return {sample,pages:parsed};
}
