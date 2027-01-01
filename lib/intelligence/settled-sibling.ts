import {inspectAccessLog} from './access-log';
import {filteredWindow,type WindowReceipt} from './filtered-window';

type Source = {id:string;url:string};
type Counts = {source_id:string;coverage:string;returned:number};
const feed='[GROUP_FEED] ';
const decode=feed+'Feed page request failed: Impit Body read failed: error decoding response body for url (https://www.facebook.com/api/graphql/); retrying';
const stop=feed+'Hit 5 consecutive pages outside the requested window (newer than 1 hour). Stopping pagination.';
const prefix='https://www.facebook.com/groups/';

// Only the final import transaction can supply the just-settled row counts.
// A closed five-page sample may keep a future slot if a *different* group's
// last page was the sole outstanding request and all pages reconcile.
export function settledSibling(log:string,r:WindowReceipt & {source_snapshot:Source[]},counts:Counts[]) {
  const urls=r.source_snapshot.map(s=>s.url);
  if(r.hours!==1 || r.total<1 || r.groups<2 || r.groups!==urls.length ||
     new Set(urls).size!==r.groups || urls.some(u=>!/^https:\/\/www\.facebook\.com\/groups\/[1-9]\d{4,24}\/$/.test(u)) ||
     !urls.includes(r.url) || counts.length!==r.groups || !log.includes(decode) ||
     new Set(r.source_snapshot.map(s=>s.id)).size!==r.groups || counts.reduce((n,c)=>n+c.returned,0)!==r.total)return;
  const access=inspectAccessLog(log,{source_snapshot:r.source_snapshot,build_ref:r.build,created_at:r.start},r.total);
  if(!access.complete || access.blocked.size)return;
  const expected=new Map<string,number>();
  for(const s of r.source_snapshot){
    const c=counts.find(x=>x.source_id===s.id);
    if(!c || (s.url===r.url ? c.coverage!=='empty'||c.returned!==0 : c.coverage!=='covered'||!(c.returned>0)))return;
    expected.set(s.url.split('/')[4],c.returned);
  }
  const lines=log.trim().split(/\r?\n/);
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
         (sample ? prefix+id+'/'!==r.url || requests.get(id)!==5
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
  if(retry<0 || done.size!==r.groups || stops!==r.groups || parsed!==pages.size || payloads!==parsed)return;
  // Recheck the entire log, including original timestamps, other errors,
  // strict age bounds and the exact dataset terminal.
  lines[retry]=lines[retry].replace(decode,feed+'reconciled sibling');
  const sample=filteredWindow(lines.join('\n'),r);
  if(sample.kind==='filtered')return {sample,pages:parsed};
}
