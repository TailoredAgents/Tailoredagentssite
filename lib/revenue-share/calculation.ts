import {calculateCommissions,monthEnd,type CommissionRole} from '@/lib/commissions/calculation';
import {businessDateKey} from '@/lib/time';
import type {InvoiceFacts,BillingReview} from '@/lib/billing/contract';
import type {ProgramSettings} from './contract';

export function calendarAfter(date:string,months:number){const d=new Date(`${date}T12:00:00Z`),end=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+months+1,0));end.setUTCDate(Math.min(d.getUTCDate(),end.getUTCDate()));return end.toISOString().slice(0,10);}
export function agentRoles(v:{settings:ProgramSettings;firstPaidOn:string;approvedOn:string;departedOn:string|null;externalId:string;recruiterId:string;partnerId:string;userId:string;partnerAgreementId:string;recruiterAgreementId:string}):CommissionRole[]{
 const roles:CommissionRole[]=[{id:v.externalId,recipientKey:'partner:'+v.partnerId,agreementId:v.partnerAgreementId,role:'external',rateBps:v.settings.partnerRateBps,startsOn:v.firstPaidOn,endsBefore:calendarAfter(v.firstPaidOn,v.settings.partnerMonths),anchor:v.firstPaidOn,windowMonths:null}];
 if(!v.departedOn||v.firstPaidOn<v.departedOn&&v.approvedOn<v.departedOn)roles.push({id:v.recruiterId,recipientKey:'user:'+v.userId,agreementId:v.recruiterAgreementId,role:'originator',rateBps:v.settings.recruiterRateBps,startsOn:v.firstPaidOn,endsBefore:v.departedOn?calendarAfter(v.departedOn,v.settings.departureMonths):null,anchor:v.firstPaidOn,windowMonths:null});
 return roles;
}
export function signedInvoiceLines(f:InvoiceFacts,v:{recurringPrice:string;setupPrice:string|null;subscription:string}):BillingReview['lines']{
 const lines:BillingReview['lines']=[];
 for(const l of f.lines){const recurring=l.priceId===v.recurringPrice&&l.subscriptionId===v.subscription,setup=!!v.setupPrice&&l.priceId===v.setupPrice;
  if(!recurring&&!setup)throw new Error('An invoice line is outside the signed price mapping.');
  if(l.amountCents<0||l.discountCents>l.amountCents||l.taxCents<0)throw new Error('Prorations and credit allocations require review.');
  if(recurring&&(!l.periodStart||!l.periodEnd||l.periodEnd<=l.periodStart))throw new Error('Verified recurring service dates are missing.');
  lines.push({sourceId:l.id,description:l.description,classification:recurring?'recurring':'upfront',amountCents:l.amountCents-l.discountCents,startsOn:recurring?businessDateKey(new Date(l.periodStart!*1000)):null,endsOn:recurring?businessDateKey(new Date(l.periodEnd!*1000-1)):null});
  if(l.taxCents)lines.push({sourceId:l.id+':tax',description:'Tax',classification:'tax',amountCents:l.taxCents,startsOn:null,endsOn:null});
 }
 if(lines.length>50||lines.reduce((n,l)=>n+l.amountCents,0)!==f.totalCents)throw new Error('Signed invoice allocations do not reconcile.');return lines;
}
export const AGENT_CALCULATION_REVISION='agent-service-v3-r2' as const;
/** Round each entitlement's invoice share once, then apportion cents across its
 * service months. The allocation is independent of the recognition cutoff. */
export function calculateAgentShares(input:Parameters<typeof calculateCommissions>[0]){
 const current=calculateCommissions(input),last=input.lines.filter(l=>l.classification==='recurring'&&l.endsOn).map(l=>monthEnd(l.endsOn!)).sort().at(-1);
 const full=last&&last>input.asOf?calculateCommissions({...input,asOf:last}):current;
 const holds=[...new Set([...current.holds,...full.holds])];
 if(holds.length)return {...current,algorithm:AGENT_CALCULATION_REVISION,holds,entries:[],commissionCents:0,unallocatedCents:current.eligibleCents};
 const entries=full.entries.map(e=>({...e}));
 const gcd=(a:bigint,b:bigint):bigint=>b===0n?a:gcd(b,a%b);
 for(const id of new Set(entries.map(e=>e.entitlementId))){
  const parts=entries.filter(e=>e.entitlementId===id).map(e=>({e,n:BigInt(e.basisCents)*BigInt(e.rateBps)*BigInt(e.eligibleDays),d:10000n*BigInt(e.serviceDays)}));
  const denominator=parts.reduce((d,p)=>d/gcd(d,p.d)*p.d,1n);
  const total=parts.reduce((n,p)=>n+p.n*(denominator/p.d),0n);
  const rounded=Number((total+denominator/2n)/denominator);
  for(const p of parts)p.e.amountCents=Number(p.n/p.d);
  let residual=rounded-parts.reduce((n,p)=>n+p.e.amountCents,0);
  const ranked=parts.map(p=>({...p,remainder:(p.n%p.d)*(denominator/p.d)})).sort((a,b)=>a.remainder===b.remainder?a.e.key.localeCompare(b.e.key):a.remainder>b.remainder?-1:1);
  for(const p of ranked){if(residual--<=0)break;p.e.amountCents++;}
 }
 // Independent entitlement rounding must still respect each month's revenue.
 const totals=new Map<string,{amount:number;basis:number}>();
 for(const e of entries){const key=JSON.stringify([e.lineId,e.month]),old=totals.get(key);totals.set(key,{amount:(old?.amount??0)+e.amountCents,basis:e.basisCents});}
 if([...totals.values()].some(v=>v.amount>v.basis))holds.push('Combined recipient components exceed this service-month revenue.');
 const recognized=holds.length?[]:entries.filter(e=>monthEnd(e.month)<=input.asOf),commissionCents=recognized.reduce((n,e)=>n+e.amountCents,0);
 return {...current,algorithm:AGENT_CALCULATION_REVISION,holds,entries:recognized,commissionCents,unallocatedCents:current.eligibleCents-commissionCents};
}
