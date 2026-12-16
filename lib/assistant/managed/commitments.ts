import {z} from 'zod';

export const commitment=z.object({
 label:z.string().trim().min(1).max(180),
 status:z.enum(['open','done','cancelled']),
}).strict();
export type Commitment=z.infer<typeof commitment>;
const changes=z.array(commitment.extend({
 basis:z.enum(['employee','record','unchanged','none']),
 quote:z.string().trim().max(2000),
}).strict()).max(20);
const invalid=()=>new Error('Unverified commitment transition');

// A new completion must point to the current employee update or an actual citation.
// Store the outcome with the verified turn, never the raw proof a second time.
export function verifyCommitments(raw:unknown,prior:Commitment[],employee:string|null,citations:string[],state:string,due:boolean){
 const next=changes.parse(raw);
 const labels=new Set(next.map(x=>x.label));
 if(labels.size!==next.length||prior.some(x=>!labels.has(x.label)))throw invalid();
 const open=next.some(x=>x.status==='open');
 if(state==='waiting'&&!open||state==='completed'&&open&&!due)throw invalid();
 return next.map(({label,status,basis,quote})=>{
  const old=prior.find(x=>x.label===label);
  if(old?.status===status){
   if(basis!=='unchanged'||quote)throw invalid();
  }else if(status==='open'&&!old){
   if(basis!=='none'||quote)throw invalid();
  }else{
   if(!quote)throw invalid();
   if(basis==='employee'){
    if(!employee?.includes(quote))throw invalid();
   }else if(basis!=='record'||!citations.includes(quote)||status==='cancelled'||old?.status==='cancelled')throw invalid();
  }
  return {label,status};
 });
}
