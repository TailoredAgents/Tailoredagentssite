import { describe, it, expect } from 'vitest';
import { adaptiveDecision, regularWatch, batch, slotBatch, collectionHold, coveredPace, staffed, type Evidence } from './adaptive';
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
  it('regular watch keeps slot alignment and overlap day and night, with explicit gaps after missed slots',()=>{
    for(const stamp of ['2027-01-01T15:01:41Z','2027-01-02T04:56:14Z','2027-01-02T05:20:00Z']){
      const now=new Date(stamp);
      const checkpoint=new Date(+now-25*60000);
      const normal=regularWatch({...base,checkpoint},now,0);
      expect(normal).toMatchObject({hours:1,depth:16,cadence:25,gap:false,invalid:false,
        since:new Date(+checkpoint-120000),nextDue:new Date(Math.floor(+now/300000)*300000+1500000)});
      const missed=new Date(+now-90*60000);
      expect(regularWatch({...base,checkpoint:missed},now,16)).toMatchObject({
        hours:1,depth:32,gap:true,gapFrom:missed,since:new Date(+now-55*60000)});
      expect(regularWatch({...base,checkpoint:new Date(+now+1)},now,0).invalid).toBe(true);
    }
  });
  it('limits the covered pace to exact tier and public group identities',()=>{
    const url='https://www.facebook.com/groups/';
    for(const id of ['1374768984707436','621837677543651']){
      expect(coveredPace(url+id+'/','standard')).toBe(30);
      expect(coveredPace(url+id+'0/','standard')).toBeUndefined();
      expect(coveredPace(url+id+'/','slow')).toBeUndefined();
    }
    expect(coveredPace(url+'1043562064382224/','fast')).toBe(10);
    expect(coveredPace(url+'1043562064382224/','standard')).toBeUndefined();
  });
  it.each([
    ['2026-12-31T13:59:00Z',180,60],['2026-12-31T14:00:00Z',30,10],
    ['2026-12-31T22:59:00Z',30,10],['2026-12-31T23:00:00Z',30,10],
    ['2027-01-01T02:59:00Z',30,10],['2027-01-01T03:00:00Z',180,60],
    ['2027-07-01T22:00:00Z',30,10],
  ] as const)('keeps a verified evening schedule and normal overnight rules at %s',(t,standard,fast)=>{
    const now=new Date(t);
    expect(plan({coveredPace:30,verified:1},now).cadence).toBe(standard);
    expect(plan({tier:'fast',core:true,coveredPace:10,verified:1},now).cadence).toBe(fast);
    expect(plan({verified:1},now).cadence).toBe(staffed(now)?60:180);
  });
  it('preserves burst priority and never speeds an expired coverage window',()=>{
    expect(plan({coveredPace:30,surge:true}).cadence).toBe(10);
    expect(plan({coveredPace:30,conversations:1}).cadence).toBe(10);
    expect(plan({coveredPace:30,useful:3}).cadence).toBe(15);
    expect(plan({coveredPace:30,checkpoint:new Date(+day-49*3600000)})).toMatchObject({gap:true,cadence:60});
  });
  it('aligns later compatible slots without changing actual observation times or delaying urgent checks',()=>{
    const early=new Date(+day+29000),late=new Date(+day+112000);
    const aligned=[early,late].map(t=>plan({alignSlot:true,checkpoint:t},t));
    expect(aligned.map(p=>+p.nextDue)).toEqual([+day+3600000,+day+3600000]);
    expect(aligned.map(p=>+p.since)).toEqual([+early-120000,+late-120000]);
    const urgent={...plan({tier:'fast',core:true,verified:4,peak:11}),recoveryOf:null};
    const follow=aligned.map(p=>({...plan({alignSlot:true,checkpoint:new Date(+p.since+120000)},p.nextDue),recoveryOf:null}));
    expect(slotBatch([...follow,urgent],day,true,'fast')).toEqual([urgent]);
    expect(slotBatch(follow,day,true,'oldest')).toEqual(follow);
    expect(+plan({alignSlot:true},new Date(+day+121000)).nextDue).toBe(+day+3721000);
    expect(+plan({},late).nextDue).toBe(+late+3600000);
  });
  it('targets ten minutes for staffed fast core plans with normal backoff', () => {
    const g = { tier: 'fast' as const, core: true };
    expect(plan(g, new Date('2026-12-29T16:00:17Z'))).toMatchObject({
      cadence: 10,
      nextDue: new Date('2026-12-29T16:10:00Z'),
      depth: 32,
    });
    expect(plan({ ...g, verified: 4, peak: 3 }).depth).toBe(8);
    expect(plan({ ...g, verified: 6, newPosts: 1 }).cadence).toBe(10);
    expect(plan({ ...g, empty: 3 }).cadence).toBe(180);
    expect(plan({ ...g, tier: 'standard' }).cadence).toBe(60);
    expect(plan(g, new Date('2026-12-29T23:05:00Z')).cadence).toBe(60);
  });
  it('aligns a productive fast evening group to the next ten-minute slot without speeding up quiet sources',()=>{
    const g={tier:'fast' as const,verified:3,newPosts:9,peak:6,useful:1};
    const evening=new Date('2026-12-31T01:01:05Z');
    expect(plan(g,evening)).toMatchObject({cadence:10,nextDue:new Date('2026-12-31T01:10:00Z')});
    expect(plan({...g,useful:0},evening).cadence).toBe(60);
    expect(plan({...g,tier:'standard'},evening).cadence).toBe(180);
    expect(plan(g,new Date('2026-12-31T03:01:05Z')).cadence).toBe(60);
  });
  it('starts conservative and never reduces cadence based on spending alone', () => {
    expect(plan({})).toMatchObject({ cadence: 60, hours: 1, depth: 8 });
    expect(plan({ tier: 'fast' })).toMatchObject({ cadence: 15, depth: 32 });
    expect(plan({ tier: 'slow' }).cadence).toBe(180);
    expect(plan({ useful: 3 }).cadence).toBe(15);
    expect(plan({ conversations: 1 }).cadence).toBe(10);
    expect(plan({ verified: 6, newPosts: 15, estimatedMicros: 180000 }).cadence).toBe(60);
    expect(plan({ verified: 7, newPosts: 2 }).cadence).toBe(60);
    expect(plan({ empty: 8 }).cadence).toBe(180);
    expect(plan({ empty: 8, verified: 2 }).cadence).toBe(60);
  });
  it('protects new sources and busy groups from a short or costly sample',()=>{
    const fast={tier:'fast' as const,core:true,verified:6,newPosts:20,estimatedMicros:150000};
    expect(plan(fast).cadence).toBe(10);
    const quiet={...fast,verified:20,newPosts:2,coveredDays:3,spanHours:48};
    expect(plan({...quiet,spanHours:47}).cadence).toBe(10);
    expect(plan({...quiet,coveredDays:2}).cadence).toBe(10);
    expect(plan({...quiet,newPosts:40}).cadence).toBe(10);
    expect(plan(quiet).cadence).toBe(30);
    expect(plan({...quiet,tier:'standard'}).cadence).toBe(120);
    expect(plan({...quiet,useful:1}).cadence).toBe(10);
    expect(plan({...quiet,tier:'slow',surge:true}).cadence).toBe(10);
    expect(plan({...quiet,tier:'slow',recentNeed:true}).cadence).toBe(10);
    expect(plan({...quiet,recentNeed:true},new Date('2026-12-31T00:30:00Z')).cadence).toBe(10);
    expect(plan({...quiet,surge:true},new Date('2026-12-31T04:30:00Z')).cadence).toBe(60);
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
  it('reserves alternating slots for fresh fast groups while retaining oldest-due turns and pilot order',()=>{
    const slow={hours:4,depth:32,cadence:180,recoveryOf:null};
    const fast={hours:1,depth:32,cadence:10,recoveryOf:null};
    const recovery={...fast,recoveryOf:'old'};
    const queue=[slow,recovery,...Array(6).fill(fast)];
    expect(slotBatch(queue,day,true)).toEqual(Array(6).fill(fast));
    expect(slotBatch(queue,new Date(+day+300000),true)).toEqual([slow]);
    expect(slotBatch(queue,day,false)).toEqual([slow]);
    expect(slotBatch(queue,day,true,'oldest')).toEqual([slow]);
    expect(slotBatch(queue,new Date(+day+300000),true,'fast')).toEqual(Array(6).fill(fast));
    expect(slotBatch([slow,recovery],day,true)).toEqual([slow]);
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
