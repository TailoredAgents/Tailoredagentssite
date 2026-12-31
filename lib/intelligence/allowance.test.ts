import {describe,it,expect} from 'vitest';
import {allowanceDecision,dailyLimitFor,type Allowance} from './allowance';
import {collectionCapacity} from './capacity';
const base:Allowance={daily:0,monthly:0,ai:0,sms:0,monthlyLimit:50_000_000,alertsEnabled:true};
describe('protected daily processing room',()=>{
 it('applies the one-time TA increase only inside the approved Eastern date, never to a waiting transaction after midnight',()=>{
  const ws='00000000-0000-4000-8000-000000000001';
  const first=new Date('2026-12-30T23:24:05Z'),last=new Date('2026-12-31T04:59:59.999Z'),end=new Date('2026-12-31T05:00:00Z');
  expect(dailyLimitFor(ws,true,false,first,first)).toBe(3000000);
  expect(dailyLimitFor(ws,true,false,last,last)).toBe(3000000);
  expect(dailyLimitFor(ws,true,false,new Date(+first-1),first)).toBe(1500000);
  expect(dailyLimitFor(ws,true,false,last,end)).toBe(1500000);
  expect(dailyLimitFor(ws,true,false,end,end)).toBe(1500000);
  expect(dailyLimitFor(ws,false,false,first,last)).toBe(1500000);
  expect(dailyLimitFor(ws,true,true,first,last)).toBe(1500000);
  expect(dailyLimitFor('other',true,false,first,last)).toBe(1500000);
 });
 it('uses one limit for committed spend, AI protection and displayed room while preserving the monthly cap',()=>{
  const a={...base,dailyLimit:3000000,daily:2500000,alertsEnabled:false};
  expect(allowanceDecision(a,'collection',250000)).toBeNull();
  expect(allowanceDecision(a,'collection',250001)).toContain('protected');
  expect(allowanceDecision(a,'ai',500001)).toContain('Daily');
  expect(allowanceDecision({...a,monthly:49999999},'ai',10000)).toContain('Monthly');
  expect(collectionCapacity([],a,[],new Date()).roomMicros).toBe(250000);
 });
 it('keeps ordinary dates at the normal limit across the Eastern year and summer day boundaries',()=>{
   for(const date of ['2026-12-31T23:59:59-05:00','2027-01-01T00:00:00-05:00','2027-07-01T00:00:00-04:00']){
     const t=new Date(date);
     expect(dailyLimitFor('00000000-0000-4000-8000-000000000001',true,false,t,t)).toBe(1500000);
   }
 });
 it('allows the first scan but keeps room for review and an alert',()=>{
  expect(allowanceDecision(base,'collection',500000)).toBeNull();
  expect(allowanceDecision({...base,daily:500000},'collection',500000)).toContain('protected');
  expect(allowanceDecision({...base,daily:500000},'ai',10000)).toBeNull();
  expect(allowanceDecision({...base,daily:500000},'sms',500000)).toBeNull();
 });
 it('counts downstream spend against its protection instead of holding it twice',()=>{
  expect(allowanceDecision({...base,daily:750000,ai:250000,sms:0},'collection',250000)).toBeNull();
  expect(allowanceDecision({...base,daily:1000000,ai:0,sms:500000},'collection',250000)).toBeNull();
  expect(allowanceDecision({...base,daily:1000000,ai:0,sms:500000},'collection',500000)).toContain('protected');
 });
 it('AI preserves SMS room; SMS still respects hard daily and monthly caps',()=>{
  expect(allowanceDecision({...base,daily:1000000},'ai',10000)).toContain('protected');
  expect(allowanceDecision({...base,daily:1000001},'sms',500000)).toContain('Daily');
  expect(allowanceDecision({...base,monthly:49_999_999},'ai',10000)).toContain('Monthly');
 });
 it('does not protect SMS room while alerts are disabled or allow invalid reservations',()=>{
  expect(allowanceDecision({...base,daily:500000,alertsEnabled:false},'collection',500000)).toBeNull();
  expect(allowanceDecision(base,'sms',-1)).toContain('Invalid');
 });
});
