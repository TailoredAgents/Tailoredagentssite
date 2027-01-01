export type Tier = 'fast' | 'standard' | 'slow';
export type Evidence = {
  tier: Tier;
  coveredPace?: 10 | 30;
  alignSlot?: boolean;
  core?: boolean;
  verified: number;
  coveredDays?: number;
  spanHours?: number;
  surge?: boolean;
  recentNeed?: boolean;
  newPosts: number;
  peak: number;
  clipped: boolean;
  useful: number;
  conversations: number;
  estimatedMicros?: number;
  empty: number;
  checkpoint: Date | null;
  first: Date | null;
  restart?: Date | null;
};
const minute = 60000;
const clock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hour: 'numeric',
  hourCycle: 'h23',
});
export function staffed(now: Date) {
  const hour = Number(clock.format(now));
  return hour >= 9 && hour < 18;
}
// Close a staffing gap at the next opening even across a DST transition.
function nextDue(now: Date, cadence: number) {
  const due = new Date(now.getTime() + cadence * minute);
  if (!staffed(now) && staffed(due)) {
    due.setUTCMinutes(0, 0, 0);
    while (staffed(new Date(due.getTime() - 3600000))) due.setTime(due.getTime() - 3600000);
  }
  return due;
}
/** Plan a new bounded watch when the actor cannot reach the old boundary.
 * Only dispatch can persist a restart. The covered checkpoint stays untouched. */
export function monitoringWindow(g: Pick<Evidence, 'first' | 'checkpoint' | 'restart'>, now: Date) {
  const initial = new Date(now.getTime() - 30 * minute);
  const baseline = g.checkpoint ?? g.first;
  const restarted = g.restart && (!baseline || g.restart > baseline) ? g.restart : null;
  const boundary = restarted ?? baseline;
  const candidate =
    restarted ?? (g.checkpoint ? new Date(g.checkpoint.getTime() - 2 * minute) : (g.first ?? initial));
  const invalid = !!boundary && (!Number.isFinite(boundary.getTime()) || boundary > now);
  // Include the overlap and allow five minutes for startup before rounding.
  const gap = !invalid && now.getTime() - candidate.getTime() + 5 * minute > 48 * 3600000;
  const since = gap ? initial : candidate;
  const hours = Math.max(1, Math.ceil((now.getTime() - since.getTime() + 5 * minute) / 3600000));
  return { since, hours, gap, gapFrom: gap ? boundary : null, invalid };
}

// Memo23 accepts whole hours. Keep one hour of provider overlap, with a
// precise local boundary and a five-minute startup margin. Longer delays
// start a fresh interval and leave a visible gap, never a synthetic watermark.
export function regularWatch(g: Pick<Evidence,'checkpoint'|'first'|'restart'>, now: Date, clippedDepth: number) {
  const window = monitoringWindow(g,now);
  if (!window.invalid && window.hours > 1) {
    window.gap = true;
    window.gapFrom = g.checkpoint ?? g.first ?? g.restart ?? null;
    window.since = new Date(+now - 55 * minute);
    window.hours = 1;
  }
  const nextDue = new Date(Math.floor(+now/300000)*300000 + 25*minute);
  return { ...window, nextDue, cadence:25, reason:'Regular day and night checks',
    depth:Math.min(100,Math.max(16,2*clippedDepth)) };
}

export function adaptiveDecision(g: Evidence, now: Date) {
  const productive = g.conversations > 0 || g.useful >= 3;
  // Price is enforced at reservation. It is not evidence of low demand.
  const boost = !!(g.surge || g.recentNeed);
  const lowReturn = !g.conversations && !g.useful && !boost &&
    g.verified >= 12 && (g.coveredDays ?? 0) >= 3 && (g.spanHours ?? 0) >= 48 && g.newPosts <= 2;
  const baseline = g.tier === 'fast' ? 15 : g.tier === 'slow' ? 180 : 60;
  // Preserve fast evening coverage for productive groups.
  const hour = Number(clock.format(now));
  const evening = hour >= 18 && hour < 22 && (productive || g.useful > 0);
  const fastCore = g.tier === 'fast' && !lowReturn &&
    ((staffed(now) && (g.core || productive || g.useful>0)) || evening);
  const normal = staffed(now)
    ? productive
      ? g.conversations
        ? 10
        : 15
      : lowReturn
        ? Math.min(360, baseline * 2)
        : baseline
    : productive || boost || g.tier === 'fast'
      ? 60
      : g.tier === 'standard'
        ? 180
        : 360;
  // Back off repeated unconfirmed reads without calling those groups quiet.
  const backoff = !productive && !boost && !g.useful && g.empty >= 3 && g.verified === 0;
  const accelerated = boost && hour>=9 && hour<22;
  const usual = backoff ? Math.max(180, normal) : accelerated || fastCore ? 10 : normal;
  const window = monitoringWindow(g, now);
  const cadence = !backoff && !window.invalid && !window.gap && hour>=9 && hour<22 && g.coveredPace
    ? Math.min(g.coveredPace,usual) : usual;
  const reason = cadence<usual ? 'Priority after verified coverage' :
    backoff ? 'Repeated unverified windows' :
    accelerated ? g.recentNeed ? 'Recent qualified need' : 'Recent burst of new posts' :
    !staffed(now) && !fastCore ? 'Off-hours schedule' :
    lowReturn ? 'At most two new posts over three or more covered days' :
    productive || fastCore && g.useful ? 'Useful discussions or sales activity' : 'Assigned priority';
  const hours = window.hours;
  const need = Math.max(
    g.tier === 'fast' && g.verified < 3 ? 32 : 8,
    Math.ceil(g.peak * (g.clipped ? 2 : 1.3)),
    hours > 1 ? Math.min(40, 8 * hours) : 0,
  );
  const depth = [8, 16, 32, 64, 100].find((n) => n >= need) ?? 100;
  const due = nextDue(now, cadence);
  // Absorb seconds of cron jitter without rounding the coverage checkpoint.
  if (cadence <= 15 || (g.tier === 'fast' && cadence === 60) ||
      (g.alignSlot && !window.invalid && !window.gap && due.getTime()%300000<=120000)) {
    // A 09:01 invocation is the 09:00 slot. Avoid sliding its next check
    // out to 09:15. Never schedule faster than one slot.
    due.setUTCMinutes(Math.floor(due.getUTCMinutes()/5)*5,0,0);
  }
  return { cadence, reason, nextDue: due, depth, ...window };
}

// Only the exact saved public identities in the approved TA watch. These
// targets never grant access. The caller verifies the latest settled window.
export const priorityWatches = [
  {tier:'fast',url:'https://www.facebook.com/groups/1043562064382224/',minutes:10},
  {tier:'standard',url:'https://www.facebook.com/groups/1374768984707436/',minutes:30},
  {tier:'standard',url:'https://www.facebook.com/groups/621837677543651/',minutes:30},
] as const;
export function coveredPace(url:string,tier:Tier):10|30|undefined {
  return priorityWatches.find(p=>p.url===url && p.tier===tier)?.minutes;
}
// This is a hard pre-authorization, not a price prediction. The runtime ledger
// only settles the authenticated cost. Keep space for startup and comment events.
export function collectionHold(count: number, depth: number) {
  return Math.min(500000, 10000 + count * (25000 + depth * 1500));
}
// Alternate a priority slot with an oldest-due slot. Preserve compatible
// packing inside either slot. Never move a recovery ahead of a live check.
export function slotBatch<T extends { hours:number; depth:number; cadence:number; recoveryOf:string|null }>(
  ready:T[], now:Date, ongoing:boolean, priority?: 'fast'|'oldest',
) {
  if (!ongoing || priority==='oldest' || (!priority && Math.floor(now.getTime()/300000)%2!==0)) return batch(ready);
  const preferred=ready.filter(p=>p.cadence===10 && !p.recoveryOf);
  return batch(preferred.concat(ready.filter(p=>p.cadence!==10 || !!p.recoveryOf)));
}

export function batch<T extends { hours: number; depth: number }>(ordered: T[]) {
  const head = ordered[0];
  if (!head) return [];
  return ordered
    .filter((g) => g.hours === head.hours && g.depth === head.depth)
    .slice(0, Math.min(25, Math.floor(400 / head.depth), Math.floor(490000 / (25000 + head.depth * 1500))));
}
