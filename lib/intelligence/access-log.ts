import {receiptUrl} from './source-alias';
import {accessIssue} from './recovery';

type Run = {created_at:Date; build_ref:string|null; source_snapshot:{id:string;url:string}[]};

// Only trusted actor telemetry, never post text, a row position or a guessed alias.
// The actor may report a login wall on an earlier attempt and still deliver rows.
function logAccess(line:string) {
  const text=line.replace(/https?:\/\/\S+/g,'');
  if (/^ACTOR:\s+Running (?:under "LIMITED_PERMISSIONS"\.|in restricted permission mode set by the token\. Things may break!)$/.test(text)) return false;
  return accessIssue(text) || /\blog[ -]?in\b|not available|restricted|blocked|not public|challenge|\b(?:HTTP(?: status)?|status(?: code)?|error)[: =]+(?:401|403|429)\b|^(?:401|403|429)\b/i.test(text);
}

// The actor uses both URL and numeric warning lines, including on zero-item runs.
export function accessTargets(text:string) {
  const targets=[...text.matchAll(/https:\/\/www\.facebook\.com\/groups\/[\w.-]+\/(?=$|[\s);,])/g)].map(m=>m[0]);
  const explicit=/^\[GROUP_FEED\] Group (\d+):/.exec(text);
  if (explicit) targets.push('https://www.facebook.com/groups/'+explicit[1]+'/');
  return targets;
}

export function inspectAccessLog(log:string, run:Run, total:number) {
  const blocked=new Set<string>();
  const groups=run.source_snapshot.length;
  let opened=false, processed=false, finished=false, counted=false, closed=false, bad=false;
  for (const line of log.trim().split(/\r?\n/)) {
    const match=/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z)\s*(.*)$/.exec(line);
    const text=match?.[2]??line;
    const time=match && Date.parse(match[1]);
    if (!time || time<+run.created_at-60000 || time>+run.created_at+600000) bad=true;
    if (logAccess(text)) {
      const targets=accessTargets(text);
      const ids=targets.map(url=>{
        const hits=run.source_snapshot.filter(g=>receiptUrl(g.url)===receiptUrl(url));
        return hits.length===1?hits[0].id:undefined;
      });
      // Unscoped access denial affects this batch only. An unknown target is
      // insufficient evidence for a clean batch, not proof every feed was denied.
      if (!ids.length) {
        if (/facebook\.com\/groups\//i.test(text)) bad=true;
        else for (const source of run.source_snapshot) blocked.add(source.id);
      }
      for (const id of ids) {
        if (id) blocked.add(id);
        else bad=true;
      }
    }
    if (/^ACTOR:\s+Pulling container image of build /.test(text)) {
      if (opened || (run.build_ref && !text.includes('build '+run.build_ref+' from registry.'))) bad=true;
      opened=true;
    }
    if (text==='[GROUP_FEED] Processed '+groups+'/'+groups+' group(s).') processed=opened;
    if (text==='Crawl finished.') finished=processed;
    if (text.startsWith('[MAIN] Dataset item count: ')) {
      if (!finished || counted || text.split(' |')[0]!=='[MAIN] Dataset item count: '+total) bad=true;
      counted=true;
    }
    if (text.includes('row(s) delivered.')) {
      if (!counted || closed || !text.startsWith('✓ '+total+' row(s) delivered.')) bad=true;
      closed=true;
    }
  }
  return {blocked,complete:closed && !bad};
}
