import {expect,it} from 'vitest';
import { holidayDelay, holidayPeriod } from './holiday';

it('limits the exception to the approved winter window in Eastern time',()=>{
  const {start,review}=holidayPeriod();
  expect(new Date(start).toISOString()).toBe('2026-12-31T19:39:47.000Z');
  expect(new Date(review).toISOString()).toBe('2027-01-05T18:00:00.000Z');
});

it('distinguishes a slower holiday check from a normal responsive cadence',()=>{
  const day=new Date('2027-01-02T14:00:00Z');
  const night=new Date('2027-01-03T03:00:00Z');
  expect(holidayDelay('fast',10,3,day)).toBe(60);
  expect(holidayDelay('standard',60,1,day)).toBe(60);
  expect(holidayDelay('standard',60,3,day)).toBe(180);
  expect(holidayDelay('standard',10,3,day)).toBe(60);
  expect(holidayDelay('slow',180,1,day)).toBe(180);
  expect(holidayDelay('fast',60,3,night)).toBe(180);
  expect(holidayDelay('slow',360,3,night)).toBe(360);
  expect(holidayDelay('slow',360,3,day)).toBe(360);
});
