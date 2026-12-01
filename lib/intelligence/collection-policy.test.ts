import {describe,it,expect} from 'vitest';
import {nextCollectionAt,collectionHours,collectionWindowOpen} from './collection-policy';
describe('opportunity collection cadence',()=>{
 it.each([
  ['2026-12-01T13:59:00Z',['14:00','16:00','18:00','20:00','23:00']],
  ['2026-07-01T12:59:00Z',['13:00','15:00','17:00','19:00','22:00']],
 ] as const)('visits all five Eastern slots exactly once from %s', (start,expected)=>{
  let current=new Date(start);
  for(const time of expected){current=nextCollectionAt(current,30);expect(current.toISOString().slice(11,16)).toBe(time);expect(collectionWindowOpen(current,30)).toBe(true);}
  expect(nextCollectionAt(current,30).getTime()-current.getTime()).toBe(15*60*60*1000);
 });
 it('allows a delayed six-PM worker but closes at seven in both seasons',()=>{
  for(const date of ['2026-12-01T23:05:00Z','2026-07-01T22:05:00Z'])expect(collectionWindowOpen(new Date(date),30)).toBe(true);
  for(const date of ['2026-12-02T00:00:00Z','2026-07-01T23:00:00Z'])expect(collectionWindowOpen(new Date(date),30)).toBe(false);
 });
 it('uses Eastern daytime, overnight and unchanged fixed schedules',()=>{
  expect(nextCollectionAt(new Date('2026-11-29T15:00:00Z'),30).toISOString()).toBe('2026-11-29T16:00:00.000Z');
  expect(nextCollectionAt(new Date('2026-11-29T23:00:00Z'),30).toISOString()).toBe('2026-11-30T14:00:00.000Z');
  expect(nextCollectionAt(new Date('2026-11-29T15:00:00Z'),360).toISOString()).toBe('2026-11-29T21:00:00.000Z');
 });
 it('opens at nine rather than sleeping through it, in summer and winter',()=>{
  expect(nextCollectionAt(new Date('2026-11-29T13:00:00Z'),30).toISOString()).toBe('2026-11-29T14:00:00.000Z');
  expect(nextCollectionAt(new Date('2026-07-01T12:00:00Z'),30).toISOString()).toBe('2026-07-01T13:00:00.000Z');
 });
 it('handles DST transitions without assuming a fixed Eastern offset',()=>{
  expect(nextCollectionAt(new Date('2026-03-08T06:00:00Z'),30).toISOString()).toBe('2026-03-08T13:00:00.000Z');
  expect(nextCollectionAt(new Date('2026-11-01T05:00:00Z'),30).toISOString()).toBe('2026-11-01T14:00:00.000Z');
 });
 it('overlaps successful scans, preserves new-source backfill and bounds outage recovery',()=>{
  const now=new Date('2026-11-29T16:00:00Z');
  expect(collectionHours(['2026-11-29T15:30:00Z'],now)).toBe(2);
  expect(collectionHours(['2026-11-29T15:30:00Z','2026-11-29T12:30:00Z'],now)).toBe(5);
  expect(collectionHours(['2026-11-29T15:30:00Z',null],now)).toBe(48);
  expect(collectionHours(['2026-11-01T15:30:00Z'],now)).toBe(48);
 });
});

it('waits until morning after the last slot and rejects overdue overnight starts',()=>{
 expect(nextCollectionAt(new Date('2026-11-30T23:00:00Z'),30).toISOString()).toBe('2026-12-01T14:00:00.000Z');
 expect(collectionWindowOpen(new Date('2026-12-01T00:00:00Z'),30)).toBe(false);
 expect(collectionWindowOpen(new Date('2026-11-30T13:59:00Z'),30)).toBe(false);
 expect(collectionWindowOpen(new Date('2026-11-30T14:00:00Z'),30)).toBe(true);
 expect(collectionWindowOpen(new Date('2026-11-30T23:01:00Z'),360)).toBe(true);
});
