import {setTimeout as wait} from 'node:timers/promises';
import {announceMeetingWorker,runMeetingStep} from '../lib/assistant/managed/worker';
import {getDatabasePool} from '../lib/dashboard/db';

let stop=false;
process.once('SIGTERM',()=>{stop=true;});
process.once('SIGINT',()=>{stop=true;});
async function main(){
 try{
  let nextHeartbeat=0;
  do{
   if(Date.now()>=nextHeartbeat){await announceMeetingWorker();nextHeartbeat=Date.now()+15000;}
   const checked=await runMeetingStep();
   if(process.argv.includes('--once'))break;
   if(!checked)await wait(1000);
  }while(!stop);
 }finally{await getDatabasePool().end();}
}
void main().catch(()=>{console.error('Meeting worker stopped. Check project credentials, queue and database availability.');process.exitCode=1;});
