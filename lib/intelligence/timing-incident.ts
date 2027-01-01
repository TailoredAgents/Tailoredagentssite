import {filteredWindow,type WindowReceipt} from './filtered-window';

// Single audited HVAC receipt. No configurable bypass or customer content.
export function timingIncident(){
  return {
    url:'https://www.facebook.com/groups/1374768984707436/',
    runHash:'c953b85a152a1b99a235741f060966df106ad73989f5622340e56a5e252034dd',
    start:new Date('2026-12-31T23:06:00Z'),end:new Date('2026-12-31T23:07:00Z'),
    timing:'2026-12-31T23:06:19.663Z',sample:'2026-12-31T23:06:19.679Z',
    first:'2026-12-31T20:25:06.000Z',latest:'2026-12-31T20:25:12.000Z',
    hours:2,
  };
}

export function verifiedTiming(log:string,row:WindowReceipt,ref:ReturnType<typeof timingIncident>){
  if(row.url!==ref.url || row.total!==0 || row.groups!==1 || row.hours!==ref.hours ||
     row.start<ref.start || row.start>=ref.end)return null;
  const timing=ref.timing+' [GROUP_FEED] Page payload length: 492653 (Processing: 1) fetched in 429 ms';
  const sample=ref.sample+' [GROUP_FEED] Group '+ref.url.split('/')[4]+': fetched 15 post(s) covering '+
    ref.first+' → '+ref.latest+', but none survived the active filter(s): newer-than='+ref.hours+' hour.';
  const lines=log.trim().split(/\r?\n/).map(l=>l.replace(/^(\S+)\s+/,'$1 '));
  if(lines.filter(l=>l===timing).length!==1 || lines.indexOf(sample)<=lines.indexOf(timing) ||
    lines.some(l=>/\b(failed|warning|warn|retrying|403|401)\b/i.test(l.slice(25)) ||
      [...l.matchAll(/facebook\.com\/groups\/([\w.-]+)/gi)].some(m=>m[1]!==ref.url.split('/')[4])))return null;
  const evidence=filteredWindow(log,row);
  return evidence.kind==='filtered' && evidence.latest.toISOString()===ref.latest ? evidence.latest : null;
}
