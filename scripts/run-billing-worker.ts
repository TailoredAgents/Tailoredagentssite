import {runBillingWorkerStep} from '../lib/billing/reconciliation';
import {getDatabasePool} from '../lib/dashboard/db';
import {runAgentWorkerStep} from '../lib/revenue-share/worker';
async function main(){
 const deadline=Date.now()+210_000;
 try{
  for(let count=0;process.env.BILLING_STRIPE_IMPORT_ENABLED==='true'&&count<50&&Date.now()<deadline-105_000;count++){
   const result=await runBillingWorkerStep();
   if(result.disabled)break;
   if(result.error){console.error('Billing source requires retry/review:',result.error);process.exitCode=1;break;}
   if(!result.processed)break;
  }
  await runAgentWorkerStep(deadline);
  console.log('Billing reconciliation pass finished; review the finance collection queue.');
 }finally{await getDatabasePool().end();}
}
void main().catch(()=>{console.error('Billing worker stopped. Review source reconciliation and agreement operation receipts before retrying.');process.exitCode=1;});
