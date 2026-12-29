import {readFileSync} from 'node:fs';
import {validateFinalRollout,validateRollout} from '../lib/intelligence/rollout';

const read=(file:string):unknown=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));

try{
 const [path,mode,baseline,...extra]=process.argv.slice(2);
 if(!path||extra.length||(mode!==undefined&&(mode!=='--require-final'||!baseline))){
  throw Error('Usage: node --import tsx scripts/validate-intelligence-rollout.ts <manifest.json> [--require-final <baseline.json>]');
 }
 const list=baseline?validateFinalRollout(read(path),read(baseline)):validateRollout(read(path));
 console.log(JSON.stringify({status:list.status,groups:list.groups.length,enabled:0,proposed:list.pilotKeys,
  checkedAgainstBaseline:!!baseline,scope:'Offline format check only. No permission, activation or spend.'}));
}catch(error){
 console.error(error instanceof Error?error.message:'Invalid manifest');
 process.exitCode=1;
}
