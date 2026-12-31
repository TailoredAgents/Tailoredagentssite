import { budgetWorkspace } from './allowance';

// One reviewed period, never annual. Both the receipt and the next dispatch
// must be inside it for a third or later filtered window. No grant extension.
export function holidayPeriod() {
  return { start: '2026-12-31T14:39:47-05:00', review: '2027-01-05T13:00:00-05:00' };
}

export function holidayActive(run: 'prev' | 'r') {
  const { start, review } = holidayPeriod();
  return `(${run}.workspace_id='${budgetWorkspace}' AND ${run}.created_at >= '${start}'::timestamptz
    AND ${run}.created_at <= now() AND clock_timestamp() < '${review}'::timestamptz)`;
}

// The database stores a first and a repeat stage. Each subsequent receipt
// is still distinct and may fund only one future window.
export function holidayDelay(tier: string, cadence: number, step: number, start: Date) {
  const hour=Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',hourCycle:'h23'}).format(start));
  const night=hour<9 || hour>=22;
  const floor=night ? (tier==='slow'?360:180) : tier==='fast' || cadence<=15 || step===1 ? 60 : 180;
  return Math.max(cadence,floor);
}
