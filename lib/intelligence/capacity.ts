import {doorHold,selectedScope} from './thedoor';
import {doorScope} from './contract';
import { adaptiveDecision, batch, collectionHold, regularWatch, type Tier } from './adaptive';
import { DAILY_LIMIT, monthlyProtection, protectedRoom, type Allowance } from './allowance';

type Source = { authorized: boolean; tier: string };
type Receipt = {
  since: string | null;
  status: string;
  createdAt: string;
  finishedAt: string | null;
  cost: number | null;
  held: number;
  groups: readonly { coverage: string | null }[];
};

// An initial sweep models all sources coming due together without learned history.
// Keep this independent of group names, credentials, writes and network access.
function firstWindow(tier: Tier, now: Date) {
  return adaptiveDecision(
    {
      tier,
      verified: 0,
      newPosts: 0,
      peak: 0,
      clipped: false,
      useful: 0,
      conversations: 0,
      estimatedMicros: 0,
      empty: 0,
      checkpoint: null,
      first: null,
    },
    now,
  );
}

function sweep(plans: ReturnType<typeof firstWindow>[]) {
  const holds: number[] = [];
  let pending = plans;
  while (pending.length) {
    // Duplicate plans still represent different groups. Remove by index.
    const selected = batch(pending.slice(0, 100).map((p, index) => ({ ...p, index })));
    const used = new Set(selected.map((p) => p.index));
    const reserve=selectedScope()===doorScope?doorHold:collectionHold;
    holds.push(reserve(selected.length, selected[0].depth));
    pending = pending.filter((_, index) => !used.has(index));
  }
  return {
    groups: plans.length,
    batches: holds.length,
    totalMicros: holds.reduce((sum, value) => sum + value, 0),
    largestMicros: Math.max(0, ...holds),
    // Upper bound on the mean time per serial batch if all 15 minutes went
    // to collection. The worker, AI and notification still need their own time.
    secondsPerBatch: holds.length ? (15 * 60) / holds.length : null,
  };
}

// Lower bound for a single serial scheduler. Model each tier independently:
// a depth or lookback mismatch cannot share a paid start. This is demand,
// not an authorization. An authorization can expire before a sweep completes.
export function staffedDemand(waves: { count:number; cadence:number; depth:number }[], minutes:number) {
  const slots=Math.floor(minutes/5);
  let starts=0, checks=0, largestHold=0;
  for (const { count,cadence,depth } of waves) {
    if(!Number.isInteger(count)||count<0||count>1000||!Number.isInteger(cadence)||cadence<10||
       ![8,16,32,64,100].includes(depth)) throw Error('invalid_capacity_input');
    const width=batch(Array.from({length:count},()=>({hours:1,depth}))).length;
    if(!width)continue;
    const cycles=Math.ceil(minutes/cadence);
    checks+=count*cycles;
    starts+=Math.ceil(count/width)*cycles;
    largestHold=Math.max(largestHold,collectionHold(width,depth));
  }
  return {slots,starts,checks,largestHold,spare:slots-starts};
}

function observations(receipts: readonly Receipt[]) {
  // Only adaptive requests populate requested_since. The pilot counter also
  // includes fixed runs, which cannot establish adaptive throughput.
  const runs = receipts.slice(0, 12).filter((r) => r.since !== null);
  const times: number[] = [];
  let costMicros = 0,
    pendingMicros = 0,
    covered = 0,
    attempted = 0;
  for (const run of runs) {
    if (run.cost === null) pendingMicros += Math.round(run.held * 1e6);
    else costMicros += Math.round(run.cost * 1e6);
    attempted += run.groups.length;
    if (run.status !== 'completed') continue;
    covered += run.groups.filter((g) => g.coverage === 'covered').length;
    if (!run.finishedAt) continue;
    const elapsed = (Date.parse(run.finishedAt) - Date.parse(run.createdAt)) / 1000;
    if (Number.isFinite(elapsed) && elapsed >= 0) times.push(elapsed);
  }
  times.sort((a, b) => a - b);
  const middle = Math.floor(times.length / 2);
  return {
    runs: runs.length,
    attempted,
    covered,
    costMicros,
    pendingMicros,
    timed: times.length,
    medianSeconds: times.length ? (times[middle] + times[Math.floor((times.length - 1) / 2)]) / 2 : null,
    worstSeconds: times.at(-1) ?? null,
  };
}

export function collectionCapacity(
  sources: readonly Source[],
  allowance: Allowance,
  receipts: readonly Receipt[],
  now = new Date(),
  exampleCount = 34,
  regular = false,
) {
  const dailyRoom = (allowance.dailyLimit ?? DAILY_LIMIT) - allowance.daily;
  const roomMicros = Math.max(0, Math.min(
    dailyRoom - protectedRoom(allowance, 'collection'),
    allowance.monthlyLimit - allowance.monthly - monthlyProtection(allowance, 'collection'),
  ));
  const tiers = ['fast', 'standard', 'slow'] as const;
  const windows = tiers.map((tier) => regular
    ? regularWatch({first:null,checkpoint:null},now,0) : firstWindow(tier, now));
  const authorized = tiers.flatMap((tier, index) =>
    sources.filter((g) => g.authorized && g.tier === tier).map(() => windows[index]),
  );
  return {
    roomMicros,
    regular,
    examples: [50,100].map(count=>({count,...staffedDemand(regular ? [{count,cadence:25,depth:16}] : [
      {count:3,cadence:10,depth:32},{count:10,cadence:60,depth:16},
      {count:count-13,cadence:180,depth:32},
    ],240)})),
    approved: sweep(authorized),
    hypothetical: sweep(Array.from({ length: exampleCount }, () => windows[0])),
    observed: observations(receipts),
  };
}
