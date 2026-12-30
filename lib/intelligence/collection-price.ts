/** Authenticated run fields only. Never infer prices from rows or today's store listing. */
type MapValue = Record<string, unknown>;
function map(value: unknown): MapValue | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as MapValue : undefined;
}

// Do not turn e.g. $0.0165 into an extra microdollar through binary noise.
function micros(value: unknown, count = 1) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return null;
  const scaled = value * count * 1e6;
  const rounded = Math.ceil(scaled - 1e-8);
  return Number.isSafeInteger(rounded) && (value === 0 || rounded > 0) ? rounded : null;
}

export function collectionPrice(run: MapValue, previous?: { signature?: string | null } | null) {
  const total = micros(run.usageTotalUsd);
  const counts = map(run.chargedEventCounts);
  const accounted = map(run.accountedChargedEventCounts);
  const usage = map(run.eventUsage);
  const pricing = map(run.pricingInfo);
  const prices = map(map(pricing?.pricingPerEvent)?.actorChargeEvents);
  const keys = [...new Set([counts, accounted, usage].flatMap(x => Object.keys(x ?? {})))].sort();
  const events: Record<string, number> = Object.create(null);
  const items: number[] = [];
  let complete = !!counts && keys.length > 0 && keys.length <= 100 &&
    (run.accountedChargedEventCounts == null || !!accounted) &&
    (run.eventUsage == null || !!usage);
  let itemized = 0;
  for (const key of keys.slice(0,100)) {
    const n = counts?.[key] ?? (counts && !Object.hasOwn(counts,key) ? 0 : null);
    if (!/^[\w.-]{1,100}$/.test(key) || typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) {
      complete = false;
      continue;
    }
    events[key] = n;
    if (accounted && (Object.hasOwn(accounted,key) ? accounted[key] : 0) !== n) complete = false;
    const flat = micros(map(prices?.[key])?.eventPriceUsd, n);
    // Tiered rates must use the run's actual bill, never a guessed tier.
    const amount = usage && Object.hasOwn(usage,key)
      ? micros(map(usage[key])?.eventTotalUsd) : n === 0 ? 0 : flat;
    if (amount === null || (flat !== null && amount !== flat) ||
        (!n && amount !== 0) || (n > 0 && amount === 0 && flat !== 0)) {
      complete = false;
      continue;
    }
    items.push(amount);
    itemized += amount;
  }
  const freeFailure = run.status !== 'SUCCEEDED' && total === 0 && !keys.length &&
    [run.chargedEventCounts,run.eventUsage,run.accountedChargedEventCounts].every(v=>v==null || !!map(v));
  const known = freeFailure || (complete && Number.isSafeInteger(itemized) &&
    total !== null && total > 0 && itemized > 0);
  const signature = known ? JSON.stringify([total,events,items,!!accounted,!!usage]) : null;
  // A stable itemized bill can outlive a stale summary. If the provider
  // supplies accounted counts, they must already match every charged event.
  // Never sum two representations of the same bill or release at the lower value.
  const stable = !!signature && previous?.signature === signature && (!!accounted || !!usage);
  const cost = known && total !== null && (total === itemized || stable) ? Math.max(total,itemized) : null;
  return {cost, events, total, itemized: complete ? itemized : null, signature};
}
