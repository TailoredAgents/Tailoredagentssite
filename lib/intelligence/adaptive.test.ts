import { describe, it, expect } from 'vitest';
import { adaptiveDecision, batch, collectionHold, staffed, type Evidence } from './adaptive';
const day = new Date('2026-12-29T16:00:00Z');
const base: Evidence = {
  tier: 'standard',
  checkpoint: null,
  first: null,
  verified: 0,
  newPosts: 0,
  peak: 0,
  clipped: false,
  useful: 0,
  conversations: 0,
  estimatedMicros: 0,
  empty: 0,
};
const plan = (g: Partial<Evidence>, now = day) => adaptiveDecision({ ...base, ...g }, now);
describe('adaptive scan plan', () => {
  it('targets ten minutes for staffed fast core plans with normal backoff', () => {
    const g = { tier: 'fast' as const, core: true };
    expect(plan(g, new Date('2026-12-29T16:00:17Z'))).toMatchObject({
      cadence: 10,
      nextDue: new Date('2026-12-29T16:10:00Z'),
      depth: 32,
    });
    expect(plan({ ...g, verified: 4, peak: 3 }).depth).toBe(8);
    expect(plan({ ...g, verified: 6, newPosts: 1 }).cadence).toBe(45);
    expect(plan({ ...g, empty: 3 }).cadence).toBe(180);
    expect(plan({ ...g, tier: 'standard' }).cadence).toBe(60);
    expect(plan(g, new Date('2026-12-29T23:05:00Z')).cadence).toBe(60);
  });
  it('starts conservative, then uses useful yield, actual outcomes and costs', () => {
    expect(plan({})).toMatchObject({ cadence: 60, hours: 1, depth: 8 });
    expect(plan({ tier: 'fast' })).toMatchObject({ cadence: 15, depth: 32 });
    expect(plan({ tier: 'slow' }).cadence).toBe(180);
    expect(plan({ useful: 3 }).cadence).toBe(15);
    expect(plan({ conversations: 1 }).cadence).toBe(10);
    expect(plan({ verified: 6, newPosts: 15, estimatedMicros: 180000 }).cadence).toBe(180);
    expect(plan({ verified: 7, newPosts: 2 }).cadence).toBe(180);
    expect(plan({ empty: 8 }).cadence).toBe(180);
    expect(plan({ empty: 8, verified: 2 }).cadence).toBe(60);
  });
  it('protects bursts from the recorded 14 and 15 post peaks and grows clipped windows', () => {
    for (const peak of [14, 15]) expect(plan({ peak }).depth).toBe(32);
    expect(plan({ peak: 32, clipped: true }).depth).toBe(64);
    expect(plan({ peak: 90, clipped: true }).depth).toBe(100);
  });
  it('retains a missed window, overlap and start slack instead of silently skipping a gap', () => {
    const checkpoint = new Date(day.getTime() - 58 * 60000);
    expect(plan({ checkpoint })).toMatchObject({
      since: new Date(checkpoint.getTime() - 120000),
      hours: 2,
      gap: false,
    });
    const first = new Date(day.getTime() - 49 * 3600000);
    expect(plan({ first })).toMatchObject({
      gap: true,
      gapFrom: first,
      hours: 1,
      since: new Date(day.getTime() - 1800000),
    });
    const restart = new Date(day.getTime() - 45 * 60000);
    expect(plan({ checkpoint: first, restart })).toMatchObject({ gap: false, since: restart, hours: 1 });
    const newer = new Date(day.getTime() - 10 * 60000);
    expect(plan({ checkpoint: newer, restart })).toMatchObject({
      gap: false,
      since: new Date(newer.getTime() - 120000),
    });
    expect(plan({ checkpoint: new Date(day.getTime() + 10 * 60000) }).invalid).toBe(true);
  });
  it('handles staffing winter and summer, waking at the next 9 AM Eastern opening', () => {
    for (const t of ['2026-12-29T13:45:00Z', '2026-07-01T12:45:00Z']) {
      const time = new Date(t);
      expect(staffed(time)).toBe(false);
      expect(plan({ tier: 'fast' }, time).nextDue.getTime()).toBe(time.getTime() + 900000);
    }
  });
  it('only packs compatible groups within the page, source and charge ceilings', () => {
    for (const depth of [8, 16, 32, 64, 100]) {
      const many = Array.from({ length: 300 }, (_, i) => ({ id: i, hours: 1, depth }));
      const selected = batch([many[0], { ...many[1], hours: 2 }, ...many.slice(2)]);
      expect(selected.some((g) => g.hours !== 1)).toBe(false);
      expect(selected.length).toBeLessThanOrEqual(25);
      expect(selected.length * depth).toBeLessThanOrEqual(400);
      expect(10000 + selected.length * (25000 + 1500 * depth)).toBe(collectionHold(selected.length, depth));
    }
  });
});
