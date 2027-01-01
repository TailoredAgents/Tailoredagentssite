import { accessIssue } from './recovery';
import {receiptUrl} from './source-alias';
import {accessTargets} from './access-log';

export type WindowReceipt = {
  source_snapshot?:{id:string;url:string}[];
  url: string; build: string; total: number; groups: number; hours: number; start: Date; since: Date;
};
type Decision = { kind: 'access' | 'unproven' } | { kind: 'filtered'; latest: Date };

// Evidence for another *future* window only. These lines cannot prove order,
// completeness, public consent, or quiet. Never infer alias identity by position.
export function filteredWindow(log: string, r: WindowReceipt): Decision {
  const unknown = {kind:'unproven'} as const;
  const slug = /^https:\/\/www\.facebook\.com\/groups\/([A-Za-z0-9._-]+)\/$/.exec(receiptUrl(r.url))?.[1];
  if (!slug || !log || !r.build || !r.since || !Number.isFinite(r.since.getTime()) ||
      !Number.isFinite(r.start.getTime()) || r.since>r.start || r.hours<1 || r.hours>48) return unknown;
  const lines = log.trim().split(/\r?\n/);
  let opened = 0, closed = 0, bad = false, latest: Date | undefined;
  let processed=false, finished=false, counted=false;
  for (const line of lines) {
    const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z)\s*(.*)$/.exec(line);
    const text = m?.[2] ?? line;
    if (!m || !Number.isFinite(Date.parse(m[1])) ||
        Date.parse(m[1])<+r.start-60_000 || Date.parse(m[1])>+r.start+10*60_000) bad = true;
    if (/^ACTOR:\s+Running (?:under "LIMITED_PERMISSIONS"\.|in restricted permission mode set by the token\. Things may break!)$/.test(text)) continue;
    // Numeric telemetry is not an HTTP status. Only skip the actor's exact
    // timing line. Any appended warning or ambiguous line still gets checked.
    if (/^\[GROUP_FEED\] Page payload length: \d+ \(Processing: \d+\) fetched in \d+ ms$/.test(text)) continue;
    if (accessIssue(text) || /\blog[ -]?in\b|not available|restricted|rate.limit|blocked|permission denied|not public|unauthori[sz]ed|challenge|\b(401|403|429)\b/i.test(text)) {
      const targets=accessTargets(text).map(t=>receiptUrl(t).split('/')[4]);
      // Unscoped access failures cannot safely be assigned to a sibling.
      if (!targets.length || targets.includes(slug)) return {kind:'access'};
      if (!/^\d+$/.test(slug) || targets.some(t=>!/^\d+$/.test(t) ||
          (r.source_snapshot && r.source_snapshot.filter(s=>receiptUrl(s.url).split('/')[4]===t).length!==1))) bad=true;
      continue;
    }
    if (text.startsWith('ACTOR:') && /Pulling container image of build /.test(text)) {
      if (!text.includes('build '+r.build+' from registry.') || opened || closed) bad=true;
      opened++;
    }
    if (text==='[GROUP_FEED] Processed '+r.groups+'/'+r.groups+' group(s).') processed=!!latest;
    if (text==='Crawl finished.') finished=processed;
    if (text.startsWith('[MAIN] Dataset item count: ')) {
      counted=finished && text.split(' |')[0]==='[MAIN] Dataset item count: '+r.total;
      if(!counted) bad=true;
    }
    if (/row\(s\) delivered|\[MAIN\] zeroReason=/.test(text)) {
      const terminal=r.total===0 ? text==='[MAIN] zeroReason=filtered_out'
        : text.startsWith('✓ '+r.total+' row(s) delivered.');
      if (!opened || closed || !counted || !terminal) bad=true;
      closed++;
    }
    if (/truncat|partial|timed? out|timeout|stopped early|budget (?:reached|exceeded)|limit reached|aborted|incomplete|skipping group|giving up|fatal|error/i.test(text)) bad=true;
    // A transient connection retry alone is never evidence. Require a later
    // successful filtered observation for this exact group and a closed run.
    if (/\bfailed\b/i.test(text) && !/Failed to connect to the server\..*(retrying| for https:\/\/www\.facebook\.com\/groups\/)/i.test(text)) bad=true;
    if (!text.startsWith('[GROUP_FEED] Group '+slug+':')) continue;
    const match=/^\[GROUP_FEED\] Group \d+: fetched ([1-9]\d*) post\(s\) covering (\S+) → (\S+), but none survived the active filter\(s\): newer-than=(\d+) hours?\.$/.exec(text);
    if (!match || !opened || closed || latest || Number(match[4])!==r.hours) {bad=true;continue;}
    const first=new Date(match[2]);
    latest=new Date(match[3]);
    if (!Number.isFinite(+first) || !Number.isFinite(+latest) ||
        first.toISOString()!==match[2] || latest.toISOString()!==match[3] ||
        first>latest || latest>=r.since || +latest>=+r.start-r.hours*3600000) bad=true;
  }
  return !bad && opened===1 && closed===1 && latest ? {kind:'filtered',latest} : unknown;
}
