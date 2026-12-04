import 'server-only';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {invoiceFactsSchema,type BillingReview} from '@/lib/billing/contract';
import {collectionEvidence} from '@/lib/billing/allocation';
import {currentExceptionApproval} from '@/lib/billing/exceptions';
import {monthEnd} from '@/lib/commissions/calculation';
import type {Component} from '@/lib/commissions/contract';
import {businessDateKey,easternInputValue} from '@/lib/time';
import {programSettingsSchema,type Mode} from './contract';
import {agentRoles,signedInvoiceLines,calculateAgentShares,AGENT_CALCULATION_REVISION} from './calculation';
import {canonical,digest,day,completedMonth,transaction,lock,enabled,event,enqueueMail,origin} from './core';
import {ensurePayee} from './onboarding';

async function postRun(db:PoolClient,e:Record<string,any>,invoiceId:string,runId:string,result:ReturnType<typeof calculateAgentShares>,today:string){
 if((await db.query('SELECT 1 FROM crm_commission_postings WHERE run_id=$1',[runId])).rowCount)return;
 const rows=(await db.query('SELECT x.component_key,x.amount_cents,x.details FROM crm_referral_earnings x JOIN crm_commission_runs r ON r.id=x.run_id WHERE r.policy_id=$1 AND r.invoice_id=$2',[e.policy_id,invoiceId])).rows;
 const previous=new Map<string,{amount:number;component:Component}>();for(const r of rows){const old=previous.get(r.component_key);previous.set(r.component_key,{amount:(old?.amount??0)+Number(r.amount_cents),component:r.details.component});}
 const target=new Map(result.entries.map(p=>[p.key,p]));
 if(![...new Set([...previous.keys(),...target.keys()])].some(key=>(target.get(key)?.amountCents??0)!==(previous.get(key)?.amount??0)))return;
 await db.query('INSERT INTO crm_commission_postings(run_id,evidence) VALUES($1,$2)',[runId,'Automatic posting under the signed program and approved customer attribution.']);
 let source=(await db.query('SELECT id FROM crm_referral_sources WHERE workspace_id=$1 AND source_key=$2',[e.workspace_id,`agent:${e.id}:${invoiceId}`])).rows[0];
 if(!source){source={id:randomUUID()};await db.query("INSERT INTO crm_referral_sources(id,workspace_id,source_key,client_id,kind,units,amount_cents,basis,occurred_on,reference,program) VALUES($1,$2,$3,$4,'non_document_revenue',0,$5,'collected',$6,$7,'recurring')",[source.id,e.workspace_id,`agent:${e.id}:${invoiceId}`,e.client_id,result.netCents,today,'Verified signed agent-service billing.']);}
 for(const key of [...new Set([...previous.keys(),...target.keys()])].sort()){const old=previous.get(key),next=target.get(key),amount=(next?.amountCents??0)-(old?.amount??0);if(!amount)continue;const component=next??old!.component;
  const recipient=(await db.query('SELECT id FROM crm_commission_recipients WHERE workspace_id=$1 AND (partner_id::text=$2 OR user_id=$3)',[e.workspace_id,component.role==='external'?component.recipientKey.slice(8):null,component.role==='originator'?component.recipientKey.slice(5):null])).rows[0];if(!recipient)throw new Error('Recipient mapping missing.');
  await db.query("INSERT INTO crm_referral_earnings(id,workspace_id,source_id,allocation_bps,amount_cents,earned_on,eligibility_note,program,recipient_id,run_id,component_key,service_month,details) VALUES($1,$2,$3,10000,$4,$5,$6,'recurring',$7,$8,$9,$10,$11)",[randomUUID(),e.workspace_id,source.id,amount,today,'Signed agent service; immutable adjustment against previously posted amounts.',recipient.id,runId,key,component.month,{component,mode:e.mode,priorCents:old?.amount??0,targetCents:next?.amountCents??0,enrollmentId:e.id}]);
 }
}
export async function reconcileEnrollment(enrollmentId:string,now=new Date()){
 return transaction(async db=>{
  const scope=(await db.query('SELECT workspace_id,mode FROM crm_agent_enrollments WHERE id=$1',[enrollmentId])).rows[0];if(!scope)return;
  await lock(db,`money:${scope.workspace_id}:${scope.mode}`);await lock(db,`ledger:${enrollmentId}`);const e=(await db.query(`SELECT e.*,p.settings,r.partner_identity_id,r.recruiter_identity_id,r.partner_agreement_id,r.recruiter_agreement_id,pi.partner_id,ri.user_id,d.departed_on
   FROM crm_agent_enrollments e JOIN crm_agent_programs p ON p.id=e.program_id JOIN crm_agent_recruitments r ON r.id=e.recruitment_id JOIN crm_agent_identities pi ON pi.id=r.partner_identity_id JOIN crm_agent_identities ri ON ri.id=r.recruiter_identity_id LEFT JOIN crm_agent_departures d ON d.identity_id=ri.id WHERE e.id=$1 FOR UPDATE OF e`,[enrollmentId])).rows[0];if(!e)return;
  const settings=programSettingsSchema.parse(e.settings),today=businessDateKey(now),asOf=completedMonth(now),holds:string[]=[];
  const connection=(await db.query('SELECT * FROM crm_billing_connections WHERE workspace_id=$1 AND account_id=$2 AND mode=$3',[e.workspace_id,e.stripe_account,e.mode])).rows[0];
  if(!connection||!e.stripe_customer||!e.stripe_subscription)holds.push('Waiting for the authorized customer subscription and imported payment evidence.');
  const invoices=connection&&e.stripe_customer?(await db.query('SELECT i.*,s.facts FROM crm_billing_invoices i JOIN crm_billing_snapshots s ON s.id=i.snapshot_id WHERE i.connection_id=$1 AND s.facts->>\'customerId\'=$2 ORDER BY i.id LIMIT 501 FOR SHARE OF i',[connection.id,e.stripe_customer])).rows:[];
  if(invoices.length>500)holds.push('Customer history exceeds the complete reconciliation limit.');
  if(connection&&(!connection.last_scan_at||Date.now()-connection.last_scan_at.getTime()>86400000||(await db.query("SELECT 1 FROM crm_billing_jobs WHERE connection_id=$1 AND status<>'done' LIMIT 1",[connection.id])).rowCount))holds.push('Complete source reconciliation before calculating.');
  const prepared:{invoice:Record<string,any>;facts:ReturnType<typeof invoiceFactsSchema.parse>;review:BillingReview;reviewId:string;collection:ReturnType<typeof collectionEvidence>}[]=[];
  const candidates:{date:string;charge:string}[]=[];
  for(const invoice of invoices){
   const facts=invoiceFactsSchema.parse(invoice.facts);if((['draft','void'].includes(facts.status)||facts.totalCents===0)&&facts.paidCents===0)continue;
   if(Date.now()-invoice.observed_at.getTime()>86400000)holds.push('Refresh stale invoice evidence.');
   let lines:BillingReview['lines'];try{lines=signedInvoiceLines(facts,{recurringPrice:e.recurring_price,setupPrice:e.setup_price,subscription:e.stripe_subscription});}catch(error){holds.push(error instanceof Error?error.message:'Invoice mapping requires review.');continue;}
   let review=(await db.query('SELECT * FROM crm_billing_reviews WHERE invoice_id=$1 AND snapshot_id=$2 ORDER BY created_at DESC,id DESC LIMIT 1',[invoice.id,invoice.snapshot_id])).rows[0];
   if(review&&(review.client_id!==e.client_id||canonical(review.lines)!==canonical(lines)))holds.push('A manually reviewed allocation differs from the signed price mapping.');
   if(!review){const id=randomUUID();await db.query("INSERT INTO crm_billing_reviews(id,workspace_id,invoice_id,snapshot_id,client_id,policy,lines,bank_evidence,evidence) VALUES($1,$2,$3,$4,$5,'processor_available',$6,'[]',$7)",[id,e.workspace_id,invoice.id,invoice.snapshot_id,e.client_id,JSON.stringify(lines),'Automatically matched exact signed prices, subscription and approved customer.']);review={id,client_id:e.client_id,lines,policy:'processor_available',bank_evidence:[]};}
   await db.query('INSERT INTO crm_billing_customer_maps(connection_id,customer_id,workspace_id,client_id,evidence) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[connection.id,e.stripe_customer,e.workspace_id,e.client_id,'Customer created for this signed and approved enrollment.']);
   const mapping=(await db.query('SELECT client_id FROM crm_billing_customer_maps WHERE connection_id=$1 AND customer_id=$2',[connection.id,e.stripe_customer])).rows[0];if(mapping.client_id!==e.client_id)holds.push('Stripe customer mapping conflicts with this agreement.');
   if(lines.some(l=>l.classification==='recurring'&&l.amountCents>0))for(const r of facts.receipts)if(r.paid&&r.allocatedCents>0&&r.currency==='usd'&&r.holds.length===0)candidates.push({date:r.collectedOn,charge:r.chargeId});
   const input={lines:review.lines,policy:review.policy,bankEvidence:review.bank_evidence} as BillingReview,approval=await currentExceptionApproval(db,invoice.id,invoice.snapshot_id,review.id),collection=collectionEvidence(facts,input,today,approval);
   holds.push(...collection.holds);prepared.push({invoice,facts,review:input,reviewId:review.id,collection});
  }
  candidates.sort((a,b)=>a.date.localeCompare(b.date)||a.charge.localeCompare(b.charge));const first=candidates[0];
  if(first&&!e.first_paid_on&&!holds.length){e.first_paid_on=first.date;e.first_charge_id=first.charge;await db.query('UPDATE crm_agent_enrollments SET first_paid_on=$2,first_charge_id=$3 WHERE id=$1 AND first_paid_on IS NULL',[e.id,first.date,first.charge]);await event(db,e.workspace_id,'first_payment_recorded',e.id,null,first);}
  if(first&&e.first_paid_on&&first.date<day(e.first_paid_on))holds.push('Earlier payment evidence requires an audited original-window correction.');
  const earned:Record<string,number>={},forecast:Record<string,number>={};
  const roles=e.first_paid_on?agentRoles({settings,firstPaidOn:day(e.first_paid_on),approvedOn:businessDateKey(e.approved_at),departedOn:e.departed_on?day(e.departed_on):null,externalId:e.external_entitlement_id,recruiterId:e.recruiter_entitlement_id,partnerId:e.partner_id,userId:e.user_id,partnerAgreementId:e.partner_agreement_id,recruiterAgreementId:e.recruiter_agreement_id}):[];
  const controls=(await db.query('SELECT * FROM crm_agent_controls WHERE workspace_id=$1 AND mode=$2',[e.workspace_id,e.mode])).rows[0];
  // Never partially post a customer when another source in the same customer is held.
  const staged:{invoiceId:string;runId:string;calc:ReturnType<typeof calculateAgentShares>}[]=[];
  if(!holds.length&&roles.length){for(const item of prepared){
   const {invoice,collection}=item,inputs={calculationRevision:AGENT_CALCULATION_REVISION,enrollmentId:e.id,programId:e.program_id,sourceSnapshot:invoice.snapshot_id,reviewId:item.reviewId,exceptionApprovalId:collection.exceptionApprovalId,firstPaidOn:day(e.first_paid_on),roles,collection,asOf};
   const calc=calculateAgentShares({asOf,netCents:collection.netCents,lines:collection.effectiveLines,roles}),last=collection.effectiveLines.map(l=>l.endsOn??asOf).sort().at(-1)!,future=calculateAgentShares({asOf:monthEnd(last.slice(0,7)+'-01'),netCents:collection.netCents+collection.pendingCents,lines:collection.effectiveLines,roles});
   if(calc.holds.length||future.holds.length){holds.push(...calc.holds,...future.holds);break;}
   for(const part of calc.entries)earned[part.recipientKey]=(earned[part.recipientKey]??0)+part.amountCents;
   for(const part of future.entries)forecast[part.recipientKey]=(forecast[part.recipientKey]??0)+part.amountCents;
   const fingerprint=digest(canonical(inputs));let run=(await db.query('SELECT id FROM crm_commission_runs WHERE policy_id=$1 AND invoice_id=$2 AND as_of=$3 AND fingerprint=$4',[e.policy_id,invoice.id,asOf,fingerprint])).rows[0];if(!run){run={id:randomUUID()};await db.query('INSERT INTO crm_commission_runs(id,workspace_id,policy_id,invoice_id,as_of,fingerprint,inputs,result) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[run.id,e.workspace_id,e.policy_id,invoice.id,asOf,fingerprint,JSON.stringify(inputs),JSON.stringify({holds:[],calculation:calc})]);}
   staged.push({invoiceId:invoice.id,runId:run.id,calc});
  }}
  if(!holds.length&&enabled('posting',e.mode)&&controls?.posting_enabled)for(const item of staged)await postRun(db,e,item.invoiceId,item.runId,item.calc,today);
  const unique=[...new Set(holds)];await db.query('UPDATE crm_agent_enrollments SET hold=$2 WHERE id=$1',[e.id,unique.length?unique.join(' '):null]);await db.query('INSERT INTO crm_agent_balances(enrollment_id,as_of,forecast,earned,holds,source_fingerprint) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(enrollment_id) DO UPDATE SET as_of=$2,forecast=$3,earned=$4,holds=$5,source_fingerprint=$6,calculated_at=now()',[e.id,asOf,forecast,earned,JSON.stringify(unique),digest(canonical(prepared.map(p=>p.invoice.snapshot_id)))]);
  return {enrollmentId:e.id,holds:unique,earned,forecast};
 });
}
export async function prepareEnrollmentPayees(enrollmentId:string){const {getDatabasePool}=await import('@/lib/dashboard/db');const r=(await getDatabasePool().query('SELECT e.mode,r.partner_identity_id,r.recruiter_identity_id FROM crm_agent_enrollments e JOIN crm_agent_recruitments r ON r.id=e.recruitment_id WHERE e.id=$1',[enrollmentId])).rows[0];if(r){await ensurePayee(r.partner_identity_id,r.mode);await ensurePayee(r.recruiter_identity_id,r.mode);}}
export async function prepareMonthlyStatements(workspaceId:string,mode:Mode,now=new Date()){
 if(!enabled('posting',mode))return;const today=businessDateKey(now),time=easternInputValue(now.toISOString()).slice(11),cycle=today.slice(0,7)+'-01',through=completedMonth(now);
 return transaction(async db=>{await lock(db,`money:${workspaceId}:${mode}`);await lock(db,`statements:${workspaceId}:${mode}:${cycle}`);const controls=(await db.query('SELECT * FROM crm_agent_controls WHERE workspace_id=$1 AND mode=$2',[workspaceId,mode])).rows[0];if(!controls?.posting_enabled)return;
 const payees=(await db.query('SELECT p.*,i.email,i.name FROM crm_agent_payees p JOIN crm_agent_identities i ON i.id=p.identity_id WHERE p.workspace_id=$1 AND p.mode=$2 ORDER BY p.id',[workspaceId,mode])).rows;
 for(const p of payees){
  const programs=(await db.query('SELECT settings FROM crm_agent_programs pr WHERE pr.id IN(SELECT a.program_id FROM crm_agent_agreements a WHERE a.identity_id=$1 AND a.status=\'completed\') AND pr.mode=$2',[p.identity_id,mode])).rows;
  if(!programs.length)continue;const dueDay=Math.max(...programs.map(r=>programSettingsSchema.parse(r.settings).payoutDay));if(Number(today.slice(8))<dueDay||Number(today.slice(8))===dueDay&&time<'09:00')continue;
  if((await db.query('SELECT 1 FROM crm_agent_statement_cycles WHERE payee_id=$1 AND cycle=$2',[p.id,cycle])).rowCount)continue;
  const entries=(await db.query(`SELECT x.id,x.amount_cents FROM crm_referral_earnings x JOIN crm_commission_runs r ON r.id=x.run_id JOIN crm_agent_enrollments e ON e.policy_id=r.policy_id WHERE x.workspace_id=$1 AND x.recipient_id=$2 AND e.mode=$3 AND x.statement_id IS NULL AND x.service_month<=$4 AND e.hold IS NULL ORDER BY x.created_at,x.id LIMIT 1001 FOR UPDATE OF x`,[workspaceId,p.recipient_id,mode,through])).rows;
  if(!entries.length||entries.length>1000)continue;const total=entries.reduce((n,r)=>n+Number(r.amount_cents),0),id=randomUUID();
  await db.query("INSERT INTO crm_referral_statements(id,workspace_id,starts_on,ends_on,total_cents,program,recipient_id,mode,due_on) VALUES($1,$2,$3,$4,$5,'recurring',$6,$7,$8)",[id,workspaceId,through.slice(0,7)+'-01',through,total,p.recipient_id,mode,today.slice(0,8)+String(dueDay).padStart(2,'0')]);
  for(const e of entries)await db.query('INSERT INTO crm_referral_statement_items(statement_id,earning_id,amount_cents) VALUES($1,$2,$3)',[id,e.id,e.amount_cents]);await db.query('UPDATE crm_referral_earnings SET statement_id=$1 WHERE id=ANY($2::uuid[])',[id,entries.map(e=>e.id)]);
  for(const status of ['reviewed','approved'])await db.query('UPDATE crm_referral_statements SET status=$2,revision=revision+1 WHERE id=$1',[id,status]);
  await db.query('INSERT INTO crm_agent_statement_cycles(statement_id,workspace_id,payee_id,cycle) VALUES($1,$2,$3,$4)',[id,workspaceId,p.id,cycle]);
  let remaining=total;if(total>0){const credits=(await db.query("SELECT s.id,s.total_cents-COALESCE((SELECT sum(amount_cents) FROM crm_commission_settlements WHERE statement_id=s.id),0) amount FROM crm_referral_statements s JOIN crm_agent_statement_cycles c ON c.statement_id=s.id WHERE c.payee_id=$1 AND s.total_cents<0 AND s.status='approved' ORDER BY s.created_at FOR UPDATE OF s",[p.id])).rows;
   for(const credit of credits){const amount=Math.min(remaining,Math.max(0,-Number(credit.amount)));if(!amount)continue;const group=randomUUID();for(const [statementId,value] of [[id,amount],[credit.id,-amount]])await db.query("INSERT INTO crm_commission_settlements(id,workspace_id,statement_id,kind,amount_cents,group_id,settled_on,reference,evidence) VALUES($1,$2,$3,'offset',$4,$5,$6,$7,$8)",[randomUUID(),workspaceId,statementId,value,group,today,`agent-offset:${group}`,'Automatic refund recovery under signed terms.']);remaining-=amount;}
   if(remaining>0)await db.query('INSERT INTO crm_agent_payouts(id,workspace_id,payee_id,statement_id,cycle,amount_cents,mode) VALUES($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),workspaceId,p.id,id,cycle,remaining,mode]);else await db.query("UPDATE crm_referral_statements SET status='paid',revision=revision+1,payment_reference=$2 WHERE id=$1",[id,`agent-offset-only:${id}`]);
  }
  await enqueueMail(db,workspaceId,p.identity_id,`statement:${id}`,{to:p.email,subject:'Your Tailored Agents monthly statement',text:`Your monthly statement is ready in your private portal: ${origin()}/partner-portal\nStatement total: USD ${(total/100).toFixed(2)}. Payment status and any adjustments are shown there.`});await event(db,workspaceId,'statement_prepared',id,null,{totalCents:total,scheduledCents:Math.max(0,remaining)});
 }
 });
}
