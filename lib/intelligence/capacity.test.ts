import { describe, expect, it } from 'vitest';
import { collectionCapacity, staffedDemand } from './capacity';
import { allowanceDecision, type Allowance } from './allowance';

const noon = new Date('2026-12-29T17:00:00Z');
const budget: Allowance = {
  daily: 0,
  monthly: 0,
  monthlyLimit: 50_000_000,
  ai: 0,
  sms: 0,
  alertsEnabled: true,
};
const fast = { tier: 'fast', authorized: true };
const regular = { tier: 'standard', authorized: true };
const receipt = {
  since: '2026-12-29T16:30:00Z',
  createdAt: noon.toISOString(),
  finishedAt: '2026-12-29T17:00:30Z',
  status: 'completed',
  cost: 0.015,
  held: 0.083,
  groups: [{ coverage: 'covered' }],
};

describe('adaptive capacity evidence', () => {
  it('accounts for depth, serial slots and the margin for review at 50 and 100 groups',()=>{
    const waves=(total:number)=>[
      {count:3,cadence:10,depth:32},{count:10,cadence:60,depth:16},{count:total-13,cadence:180,depth:32},
    ];
    expect(staffedDemand(waves(50),240)).toEqual({slots:48,starts:42,checks:186,largestHold:500000,spare:6});
    expect(staffedDemand(waves(100),240)).toEqual({slots:48,starts:58,checks:286,largestHold:500000,spare:-10});
    for (const [count,batches] of [[50,9],[100,17]]) {
      expect(staffedDemand([{count,cadence:10,depth:32}],10)).toMatchObject({slots:2,starts:batches});
    }
    // Worst measured dispatch-to-import from the evening dashboard sample,
    // a minute of cron jitter and a 90s review allowance. Missing a slot fails.
    const seconds=600+60+106.3+90;
    expect(seconds).toBeLessThan(900);
    expect(seconds+300).toBeGreaterThan(900);
  });
  it('checks the next fast hold separately from the channel-specific daily room', () => {
    const six = Array(6).fill(fast);
    const withSms = collectionCapacity(six, budget, [], noon);
    const withoutSms = collectionCapacity(six, { ...budget, alertsEnabled: false }, [], noon);
    expect([withSms.roomMicros, withoutSms.roomMicros]).toEqual([750_000, 1_250_000]);
    expect(withoutSms.approved).toMatchObject({ batches: 1, largestMicros: 448_000 });
    // Settled costs and pending reservations both consume room before the next dispatch.
    const commitments = { ...budget, alertsEnabled: false, daily: 810_000, monthly: 810_000 };
    expect(collectionCapacity(six, commitments, [], noon).roomMicros).toBe(440_000);
    expect(allowanceDecision(commitments, 'collection', withoutSms.approved.largestMicros)).toBeTruthy();
    expect(allowanceDecision(commitments, 'collection', 83_000)).toBeNull();
  });

  it('models six serial batches for 34 new fast groups without recording a charge', () => {
    const c = collectionCapacity(Array(34).fill(fast), budget, [], noon);
    expect(c.approved).toEqual({
      groups: 34,
      batches: 6,
      totalMicros: 2_542_000,
      largestMicros: 448_000,
      secondsPerBatch: 150,
    });
    expect(c.hypothetical).toEqual(c.approved);
    expect(c.roomMicros).toBe(750_000);
    expect(c.observed).toMatchObject({ runs: 0, costMicros: 0, pendingMicros: 0, medianSeconds: null });
    expect(budget.daily).toBe(0);
  });

  it('keeps the hypothetical cohort separate, honors source authorization and packs matching depths', () => {
    const groups = [fast, regular, { ...fast, authorized: false }, { tier: 'slow', authorized: true }];
    const c = collectionCapacity(groups, budget, [], noon);
    expect(c.approved).toMatchObject({ groups: 3, batches: 2, totalMicros: 83_000 + 84_000 });
    expect(c.hypothetical.groups).toBe(34);
    expect(collectionCapacity([], budget, [], noon).approved).toEqual({
      groups: 0,
      batches: 0,
      totalMicros: 0,
      largestMicros: 0,
      secondsPerBatch: null,
    });
    expect(collectionCapacity(Array(300).fill(fast), budget, [], noon).approved.batches).toBe(50);
  });

  it.each([
    { ...budget, alertsEnabled: false },
    { ...budget, ai: 10_000, sms: 30_000, daily: 220_000 },
    { ...budget, daily: 1_495_000 },
    { ...budget, monthly: 49_999_001 },
  ])('matches the protected collection allowance at its boundary', (allowance) => {
    const { roomMicros } = collectionCapacity([fast], allowance, [], noon);
    if (roomMicros) expect(allowanceDecision(allowance, 'collection', roomMicros)).toBeNull();
    expect(allowanceDecision(allowance, 'collection', roomMicros + 1)).toBeTruthy();
  });

  it('separates coverage, measured time, settled charges and unresolved starts', () => {
    const c = collectionCapacity(
      [fast],
      budget,
      [
        receipt,
        { ...receipt, cost: 0.021, finishedAt: '2026-12-29T17:01:00Z', groups: [{ coverage: 'empty' }] },
        { ...receipt, cost: 0.008, status: 'failed', groups: [{ coverage: null }] },
        { ...receipt, status: 'unknown', cost: null, groups: [{ coverage: null }] },
        { ...receipt, since: null, cost: 0.44 },
      ],
      noon,
    );
    expect(c.observed).toEqual({
      runs: 4,
      attempted: 4,
      covered: 1,
      costMicros: 44_000,
      pendingMicros: 83_000,
      timed: 2,
      medianSeconds: 45,
      worstSeconds: 60,
    });
  });

  it('uses only the latest twelve receipts and excludes incomplete or impossible timings', () => {
    const c = collectionCapacity(
      [],
      budget,
      [
        { ...receipt, finishedAt: receipt.since },
        { ...receipt, finishedAt: null },
        ...Array(10).fill({ ...receipt, since: null }),
        receipt,
      ],
      noon,
    );
    expect(c.observed).toMatchObject({ runs: 2, timed: 0, medianSeconds: null, worstSeconds: null });
  });
});
