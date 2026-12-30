// Offline file-to-file preparation. Never write the references or overwrite a previous review.
import { readFileSync, writeFileSync } from 'node:fs';
import { readCoreList } from '../lib/intelligence/core-list';
import { preparePool, readPool, researchPlan } from '../lib/intelligence/research-pool';

const [reference,baseline,output]=process.argv.slice(2);
if(!reference || !baseline || !output?.endsWith('.preview.json'))
  throw Error('Expected reference, paused core list and a new .preview.json path');
const read=(path:string)=>JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,''));
const core=readCoreList(read(baseline));
const directory=core.groups.map(g=>({
  url:g.url,research_key:g.key,research_rank:g.rank,research_pass:core.pass,
}));
const pool=preparePool(read(reference),directory);
const {rows,primary,secondary}=readPool(pool,directory);
writeFileSync(output,JSON.stringify(pool,null,2)+'\n',{flag:'wx'});
console.log('Disabled primary and secondary counts',primary.length,secondary.length);
for(const group of [primary,rows]){
  const plan=researchPlan(group);
  console.log('Candidates, starts per shift, modeled daily USD',plan.groups,plan.shifts.map(s=>s.starts),plan.daily);
}
