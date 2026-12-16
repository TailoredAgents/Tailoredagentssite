import {setTimeout as wait} from 'node:timers/promises';
import {announceMeetingWorker,runMeetingStep} from '../lib/assistant/managed/worker';
import {getDatabasePool} from '../lib/dashboard/db';

let stop=false;
process.once('SIGTERM',()=>{stop=true;});
process.once('SIGINT',()=>{stop=true;});
async function poll(heartbeat:boolean){
  let nextHeartbeat=0;
  do{
   if(heartbeat&&Date.now()>=nextHeartbeat){await announceMeetingWorker();nextHeartbeat=Date.now()+15000;}
   const checked=await runMeetingStep();
   if(process.argv.includes('--once'))break;
   if(!checked)await wait(1000);
  }while(!stop);
}
// Independent polling loops avoid waiting on the slowest provider call. Keep --once deterministic.
async function main(){
 const count=process.argv.includes('--once')?1:3;
 try{
  const results=await Promise.allSettled(Array.from({length:count},(_,i)=>poll(i===0).catch(e=>{stop=true;throw e;})));
  if(results.some(r=>r.status==='rejected'))throw Error('Managed worker failed');
 }finally{await getDatabasePool().end();}
}
void main().catch(()=>{console.error('Meeting worker stopped. Check project credentials, queue and database availability.');process.exitCode=1;});
