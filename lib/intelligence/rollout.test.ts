import {describe,expect,it} from 'vitest';
import {validateFinalRollout,validateRollout} from './rollout';

function fictional(){
 return {status:'provisional',source:'Fictional pass',pilotKeys:['E0001'],
  groups:Array.from({length:34},(_,i)=>({
   rank:i+1,sourceRank:i<16?i+1:i+3,key:i===0?'E0001':'G'+String(i).padStart(4,'0'),
   name:'Fictional group '+i,url:'https://www.facebook.com/groups/fictional'+i+'/',
   enabled:false,visibility:'public',reason:'Scheduling questions',cases:2,weeks:1,rules:'Review before participation.',
  }))};
}

describe('offline social rollout',()=>{
 it('preserves the cohort when researchers reorder the final ranking',()=>{
  const baseline=fictional(),final=fictional();
  final.status='final';
  final.groups=final.groups.reverse().map((group,i)=>({...group,rank:i+1,sourceRank:i+1}));
  expect(validateFinalRollout(final,baseline)).toEqual(final);
  expect(()=>validateFinalRollout(baseline,baseline)).toThrow(/final ranking/);
  final.groups[33].url+='x';
  expect(()=>validateFinalRollout(final,baseline)).toThrow();
  final.groups[33].url='https://www.facebook.com/groups/other/';
  expect(()=>validateFinalRollout(final,baseline)).toThrow(/differs/);
 });
 it('rejects partial lists, activation, grants, private sources, post links and repeated identities',()=>{
  const list=fictional();
  expect(()=>validateRollout({...list,groups:list.groups.slice(1)})).toThrow();
  for(const change of [{enabled:true},{approval_ref:'made up'},{visibility:'private'},{rank:8},{sourceRank:2},
   {url:list.groups[0].url+'posts/11/'},{url:'https://www.facebook.com/groups/FICTIONAL1/'},{key:list.groups[1].key}]){
    const groups=[{...list.groups[0],...change},...list.groups.slice(1)];
    expect(()=>validateRollout({...list,groups})).toThrow();
  }
 });
 it('limits the pilot shortlist to distinct members',()=>{
  for(const pilotKeys of [[],['G0999'],['G0001','G0001'],['G0001','G0002','G0003','G0004']]){
   expect(()=>validateRollout({...fictional(),pilotKeys})).toThrow();
  }
 });
});
