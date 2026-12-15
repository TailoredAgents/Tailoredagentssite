import {describe,expect,it,vi} from 'vitest';
import {executeRead,verifyAnalysis} from './analysis';
import {calculate,verifyEquations} from './arithmetic';

vi.mock('server-only',()=>({}));
const record={id:'10000000-0000-4000-8000-000000000001',title:'Orders',hash:'abc',revision:2,partial:true,
 lines:['Agent — Six ordered.','Buyer — Two are pending.']};
const read=(name:string,args:unknown)=>executeRead({call_id:'c',name,arguments:args},[record]);

describe('Evidence and arithmetic in managed answers',()=>{
 it('limits evidence to passages actually returned to the model',()=>{
  const result=read('search_transcripts',{query:'pending'});
  expect(JSON.parse(result.output).meetings[0].lines).toEqual([record.lines[1]]);
  const check=(quote:string)=>verifyAnalysis(JSON.stringify({answer:'Awaiting confirmation.',citations:[{id:record.id,quote}]}),[record],[result.receipt]);
  expect(check(record.lines[1]).references).toEqual([{id:record.id,line:1}]);
  expect(()=>check(record.lines[0])).toThrow('citation');
  expect(()=>check('Different words')).toThrow('citation');
 });
 it('never substitutes a private record or permits a broader tool',()=>{
  expect(JSON.parse(read('read_meeting',{id:'unknown'}).output)).toEqual({meetings:[]});
  expect(()=>read('read_meeting',{id:record.id,workspace:'elsewhere'})).toThrow();
  expect(()=>read('send_email',{})).toThrow();
 });
 it('calculates without interpreting executable text',()=>{
  expect(calculate('3 × (7 − 2.5) / -2')).toBe(-6.75);
  expect(JSON.parse(read('calculate',{expression:'3+2*4'}).output).value).toBe(11);
  for(const expression of ['1/0','Infinity','2e4','9*','(2+5','1; 1','x.y()','8'.repeat(300)])
   expect(()=>calculate(expression)).toThrow();
 });
 it('catches the live regression even when quotations are valid',()=>{
  const readAll=read('read_meeting',{id:record.id});
  const reply=JSON.stringify({answer:'The combined load is 32 + 27 = 57.',citations:[{id:record.id,quote:record.lines[0]}]});
  expect(()=>verifyAnalysis(reply,[record],[readAll.receipt])).toThrow('numeric equality');
  expect(()=>verifyEquations('Capacity is 2 × (30 − 2) = **56**. Margin is 56 − 59 = −3.')).not.toThrow();
  expect(()=>verifyEquations('For this month, **4 × (12 − 3) = 44**.')).toThrow();
 });
});
