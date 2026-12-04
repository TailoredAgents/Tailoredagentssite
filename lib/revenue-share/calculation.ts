import {calculateCommissions,type CommissionRole} from '@/lib/commissions/calculation';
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
export function calculateAgentShares(input:Parameters<typeof calculateCommissions>[0]){return {...calculateCommissions(input),algorithm:'agent-service-v3' as const};}
