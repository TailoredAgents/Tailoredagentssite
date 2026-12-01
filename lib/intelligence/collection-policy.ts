const HOUR = 60 * 60 * 1000;
const eastern = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York", hour: "numeric", minute: "numeric", hourCycle: "h23",
});
function easternTime(date: Date) {
  const parts = eastern.formatToParts(date);
  return {hour: Number(parts.find(p => p.type === "hour")!.value), minute: Number(parts.find(p => p.type === "minute")!.value)};
}
const daytimeHours = [9, 11, 13, 15, 18];
/** Value 30 is the saved daytime mode: 9/11 AM, 1/3/6 PM Eastern; no overnight scans. */
export function nextCollectionAt(now: Date, intervalMinutes: number): Date {
  if (intervalMinutes !== 30) return new Date(now.getTime() + intervalMinutes * 60000);
  // Search absolute minutes instead of assuming an Eastern UTC offset (DST safe).
  for (let time = Math.floor(now.getTime() / 60000) * 60000 + 60000; time <= now.getTime() + 27 * HOUR; time += 60000) {
    const candidate = new Date(time), local = easternTime(candidate);
    if (daytimeHours.includes(local.hour) && local.minute === 0) return candidate;
  }
  throw Error("collection_schedule_unavailable");
}
export function collectionWindowOpen(now: Date, intervalMinutes: number): boolean {
  if (intervalMinutes !== 30) return true;
  const hour = easternTime(now).hour;
  // Let the normal five-minute worker pick up the final 6 PM slot, including delays.
  return hour >= 9 && hour < 19;
}
/** Completed bounded scans advance even with coverage warnings; this is not an exhaustive archive. */
export function collectionHours(checkpoints: Array<Date | string | null>, now = new Date()): number {
  if (!checkpoints.length || checkpoints.some(value => !value)) return 48;
  const oldest = Math.min(...checkpoints.map(value => new Date(value!).getTime()));
  if (!Number.isFinite(oldest)) return 48;
  return Math.max(2, Math.min(48, Math.ceil((now.getTime() - oldest) / HOUR) + 1));
}
/** Unverified or future provider timestamps must not jump the queue. */
export const freshOpportunityOrder = "COALESCE(CASE WHEN o.time_verified AND o.posted_at<=now() THEN o.posted_at END,o.created_at) DESC,o.created_at DESC,o.id";
