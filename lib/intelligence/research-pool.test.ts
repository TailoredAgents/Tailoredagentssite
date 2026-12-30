import {expect,it} from 'vitest';
import {syntheticPool} from '../../tests/intelligence/research-fixture';
import {numericAlias, readPool, researchPlan} from './research-pool';
import {readCoreList} from './core-list';

const fixture=syntheticPool();
const directory=fixture.primary.map(g=>({
  research_pass:68,research_key:g.sourceKey,research_rank:g.rank68,url:g.url,
}));
it('keeps primary rank distinct from monitoring order, and leaves both pools disabled',()=>{
  const file=syntheticPool();
  file.primary[0].order=2;
  file.primary[1].order=1;
  const pool=readPool(file,directory);
  expect(pool.primary.map(g=>g.sourceKey)).toEqual(directory.map(g=>g.research_key));
  expect(pool.rows[0].rank68).toBe(2);
  expect(pool.secondary).toHaveLength(156);
  expect(pool.rows.every(g=>!g.enabled)).toBe(true);
  expect(()=>readCoreList(file)).toThrow();
});
it('rejects a transferred key, wrong core, alias collision, duplicate, manual approval or altered permission',()=>{
  for(const patch of [{sourceKey:'G0001'},{url:numericAlias},{url:directory[0].url},
    {enabled:true},{order:1},{rank68:1},{list:'Primary'},{collectionPermission:'yes'},{responsePermission:'yes'}]){
    const input=syntheticPool();
    Object.assign(input.secondary[1],patch);
    expect(()=>readPool(input,directory)).toThrow();
  }
  expect(()=>readPool(fixture,directory.slice(1))).toThrow();
  for(const patch of [{research_pass:69},{research_rank:2},{url:directory[1].url},{research_key:'E0001'}]){
    expect(()=>readPool(fixture,[{...directory[0],...patch},...directory.slice(1)])).toThrow();
  }
});
it('keeps a known numeric alias attached only to the matching slug',()=>{
  const input=syntheticPool();
  const url='https://www.facebook.com/groups/6figurevirtualbookkeeper/';
  Object.assign(input.primary[0],{sourceKey:'G0100',url});
  const saved=[{...directory[0],research_key:'G0100',url},...directory.slice(1)];
  expect(readPool(input,saved).primary[0].url).toBe(url);
  expect(()=>readPool(input,[...saved,{url:numericAlias}])).toThrow();
});
it('repacks each cohort using actual depth, lookback and hold constraints',()=>{
  const pool=readPool(fixture,directory);
  const plan=researchPlan(pool.rows);
  expect(plan).toMatchObject({groups:102,manual:96});
  expect(plan.shifts.map(s=>s.starts)).toEqual([117,85]);
  expect(plan.shifts[0].packs.map(p=>[p.hours,p.depth,p.batches])).toEqual([[1,32,1],[2,16,3],[4,32,12]]);
  expect(plan.shifts[1].packs.map(p=>[p.hours,p.depth,p.batches])).toEqual([[2,16,1],[4,32,5],[7,64,18]]);
  const fast=researchPlan(pool.rows.slice(0,6));
  expect(fast.initial.map(p=>p.hold)).toEqual([448000]);
  const one=researchPlan(pool.rows.slice(0,1));
  expect(one.initial[0].hold).toBe(83000);
  expect(one.daily).toBeCloseTo(69*.008+30/720*(54+15*2)*.0015,7);
  expect(researchPlan(pool.rows.slice(-96))).toMatchObject({daily:0,initial:[]});
});
