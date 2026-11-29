import {describe,it,expect} from 'vitest';
import {nextCollectionAt,collectionHours} from './collection-policy';
describe('opportunity collection cadence',()=>{
 it('uses Eastern daytime, overnight and unchanged fixed schedules',()=>{
  expect(nextCollectionAt(new Date('2026-11-29T15:00:00Z'),30).toISOString()).toBe('2026-11-29T15:30:00.000Z');
  expect(nextCollectionAt(new Date('2026-11-29T23:00:00Z'),30).toISOString()).toBe('2026-11-30T02:00:00.000Z');
  expect(nextCollectionAt(new Date('2026-11-29T15:00:00Z'),360).toISOString()).toBe('2026-11-29T21:00:00.000Z');
 });
 it('opens at nine rather than sleeping through it, in summer and winter',()=>{
  expect(nextCollectionAt(new Date('2026-11-29T13:00:00Z'),30).toISOString()).toBe('2026-11-29T14:00:00.000Z');
  expect(nextCollectionAt(new Date('2026-07-01T12:00:00Z'),30).toISOString()).toBe('2026-07-01T13:00:00.000Z');
 });
 it('handles DST transitions without assuming a fixed Eastern offset',()=>{
  expect(nextCollectionAt(new Date('2026-03-08T06:00:00Z'),30).toISOString()).toBe('2026-03-08T09:00:00.000Z');
  expect(nextCollectionAt(new Date('2026-11-01T05:00:00Z'),30).toISOString()).toBe('2026-11-01T08:00:00.000Z');
 });
 it('overlaps successful scans, preserves new-source backfill and bounds outage recovery',()=>{
  const now=new Date('2026-11-29T16:00:00Z');
  expect(collectionHours(['2026-11-29T15:30:00Z'],now)).toBe(2);
  expect(collectionHours(['2026-11-29T15:30:00Z','2026-11-29T12:30:00Z'],now)).toBe(5);
  expect(collectionHours(['2026-11-29T15:30:00Z',null],now)).toBe(48);
  expect(collectionHours(['2026-11-01T15:30:00Z'],now)).toBe(48);
 });
});
