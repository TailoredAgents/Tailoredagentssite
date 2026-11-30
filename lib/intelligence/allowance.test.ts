import {describe,it,expect} from 'vitest';
import {allowanceDecision,type Allowance} from './allowance';
const base:Allowance={daily:0,monthly:0,ai:0,sms:0,monthlyLimit:50_000_000,alertsEnabled:true};
describe('protected daily processing room',()=>{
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
