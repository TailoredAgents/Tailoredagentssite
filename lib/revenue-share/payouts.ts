import 'server-only';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {PoolClient} from 'pg';
import {getDatabasePool} from '@/lib/dashboard/db';
import {businessDateKey} from '@/lib/time';
import type {Mode} from './contract';
import {transaction,lock,enabled,providerConfig,event,canonical,digest} from './core';
import {AgentStripe,ProviderError,providerOperation} from './stripe';
import {refreshPayee} from './onboarding';
import type {DashboardContext} from '@/lib/dashboard/data';
import {finance} from './service';
import {fail} from './core';

async function currentSources(db:PoolClient,workspaceId:string,mode:Mode,statementId?:string){
 const rows=(await db.query('SELECT e.id,e.hold,b.calculated_at,b.holds,b.forecast FROM crm_agent_enrollments e LEFT JOIN crm_agent_balances b ON b.enrollment_id=e.id WHERE e.workspace_id=$1 AND e.mode=$2 AND ($3::uuid IS NULL OR EXISTS(SELECT 1 FROM crm_referral_earnings x JOIN crm_commission_runs r ON r.id=x.run_id WHERE r.policy_id=e.policy_id AND x.statement_id=$3))',[workspaceId,mode,statementId??null])).rows;
 const holds:string[]=[];for(const r of rows)if(r.hold||!r.calculated_at||Date.now()-r.calculated_at.getTime()>30*60000||r.holds.length)holds.push('Customer reconciliation is incomplete or stale.');
 const jobs=(await db.query("SELECT 1 FROM crm_billing_jobs j JOIN crm_billing_connections c ON c.id=j.connection_id WHERE c.workspace_id=$1 AND c.mode=$2 AND j.status<>'done' LIMIT 1",[workspaceId,mode])).rowCount;if(jobs)holds.push('Billing reconciliation is pending.');
 return {rows,holds};
}
export function fundingAmounts(forecast:Record<string,number>,paid:Record<string,number>,processing:Record<string,number>,availableCents:number,feeReserveCents:number){
 for(const value of [...Object.values(forecast),...Object.values(paid),...Object.values(processing),availableCents,feeReserveCents])if(!Number.isSafeInteger(value))throw new Error('Funding values must be integer cents.');
 // An accepted intent is not proof that Stripe has reserved its funds. Keep
 // processing commissions reserved until a confirmed posted settlement.
 const reserve=Object.entries(forecast).reduce((sum,[key,value])=>sum+Math.max(0,value-(paid[key]??0)),0)+feeReserveCents;
 return {reservedCents:reserve,withdrawableCents:Math.max(0,availableCents-reserve)};
}
async function balance(stripe:AgentStripe,id:string){if(!/^fa_[A-Za-z0-9_]+$/.test(id))throw new ProviderError('FINANCIAL_ACCOUNT_NOT_CONFIGURED');const a=await stripe.request('GET',`/v2/money_management/financial_accounts/${id}`);if(a.id!==id||a.status!=='open'||a.type!=='storage'||String(a.country).toLowerCase()!=='us'||a.balance?.available?.usd?.currency!=='usd')throw new ProviderError('FINANCIAL_ACCOUNT_NOT_READY');return z.number().int().safe().parse(a.balance.available.usd.value);}
export async function reconcilePayout(payoutId:string,stripe?:AgentStripe){
 const scope=(await getDatabasePool().query('SELECT workspace_id,mode FROM crm_agent_payouts WHERE id=$1',[payoutId])).rows[0];if(!scope)return;
 return transaction(async db=>{
  await lock(db,`money:${scope.workspace_id}:${scope.mode}`);
  const p=(await db.query('SELECT p.*,r.stripe_recipient,r.payout_method,c.financial_account FROM crm_agent_payouts p JOIN crm_agent_payees r ON r.id=p.payee_id JOIN crm_agent_controls c ON c.workspace_id=p.workspace_id AND c.mode=p.mode WHERE p.id=$1 FOR UPDATE OF p',[payoutId])).rows[0];if(!p?.provider_id)return;
  const client=stripe??new AgentStripe(p.mode,'payout'),intent=await client.request('GET',`/v2/money_management/payout_intents/${p.provider_id}`);
  if(intent.id!==p.provider_id||intent.amount?.value!==Number(p.amount_cents)||intent.amount?.currency!=='usd'||intent.to?.recipient!==p.stripe_recipient||intent.from?.financial_account!==p.financial_account)throw new ProviderError('PAYOUT_EVIDENCE_MISMATCH');
  let status=intent.status==='posted'?'posted':intent.status==='canceled'?'canceled':intent.status==='requires_action'?'held':'processing';
  let attempt:Record<string,any>|null=null;const outbound=intent.latest_payout?.outbound_payment;
  if(outbound){
   if(!/^obp_[A-Za-z0-9_]+$/.test(outbound))throw new ProviderError('INVALID_PAYOUT_ATTEMPT');
   attempt=await client.request('GET',`/v2/money_management/outbound_payments/${outbound}`);
   if(attempt.id!==outbound||attempt.amount?.value!==Number(p.amount_cents)||attempt.amount?.currency!=='usd'||attempt.from?.financial_account!==p.financial_account||attempt.to?.recipient!==p.stripe_recipient)throw new ProviderError('PAYOUT_ATTEMPT_MISMATCH');
   if(['returned','failed','canceled'].includes(attempt.status))status=attempt.status;else if(status==='posted'&&attempt.status!=='posted')status='processing';
  }
  if(status==='posted'&&!outbound)throw new ProviderError('PAYOUT_ATTEMPT_MISSING');
  const reference=`stripe-global-payout:${p.provider_id}:${outbound??'pending'}`,existing=(await db.query("SELECT * FROM crm_commission_settlements WHERE statement_id=$1 AND reference=$2 AND kind='payment'",[p.statement_id,reference])).rows[0];
  if(status==='posted'&&!existing){
   const settled=Number((await db.query('SELECT COALESCE(sum(amount_cents),0) amount FROM crm_commission_settlements WHERE statement_id=$1',[p.statement_id])).rows[0].amount),total=Number((await db.query('SELECT total_cents FROM crm_referral_statements WHERE id=$1',[p.statement_id])).rows[0].total_cents);
   if(total-settled!==Number(p.amount_cents))throw new ProviderError('STATEMENT_SETTLEMENT_MISMATCH');
   await db.query("INSERT INTO crm_commission_settlements(id,workspace_id,statement_id,kind,amount_cents,group_id,settled_on,reference,evidence) VALUES($1,$2,$3,'payment',$4,$5,$6,$7,$8)",[randomUUID(),p.workspace_id,p.statement_id,p.amount_cents,randomUUID(),businessDateKey(),reference,'Stripe reports posted; bank arrival may occur later.']);
   await db.query("UPDATE crm_referral_statements SET status='paid',revision=revision+1,payment_reference=$2 WHERE id=$1",[p.statement_id,reference]);
  }
  if(status==='returned'&&existing&&!(await db.query('SELECT 1 FROM crm_commission_settlements WHERE reverses_id=$1',[existing.id])).rowCount){
   await db.query("INSERT INTO crm_commission_settlements(id,workspace_id,statement_id,kind,amount_cents,group_id,reverses_id,settled_on,reference,evidence) VALUES($1,$2,$3,'reversal',$4,$5,$6,$7,$8,$9)",[randomUUID(),p.workspace_id,p.statement_id,-Number(existing.amount_cents),randomUUID(),existing.id,businessDateKey(),reference+':returned','Stripe returned the payout. The obligation remains open for reviewed retry.']);
   await db.query("UPDATE crm_referral_statements SET status='approved',revision=revision+1 WHERE id=$1",[p.statement_id]);
  }
  const snapshot={intentId:intent.id,status:intent.status,nextAction:intent.next_action?.type??null,failureReason:intent.next_action?.handle_failure?.failure_reason??null,outboundId:outbound??null,outboundStatus:attempt?.status??null,traceId:attempt?.tracking_details?.bank_account?.trace_id??null,expectedArrival:attempt?.expected_arrival_date??null};
  await db.query('UPDATE crm_agent_payouts SET status=$2,provider_snapshot=$3,last_error=$4,updated_at=now() WHERE id=$1',[p.id,status,snapshot,['held','failed','returned'].includes(status)?'Review Stripe payout requirements or return details.':null]);
  if(p.status!==status)await event(db,p.workspace_id,'payout_'+status,p.id,null,snapshot);return status;
 });
}
export async function sendPayout(payoutId:string){const row=(await getDatabasePool().query('SELECT * FROM crm_agent_payouts WHERE id=$1',[payoutId])).rows[0];if(!row||!enabled('payouts',row.mode))return;
 if(row.provider_id)return reconcilePayout(row.id);
 const stripe=new AgentStripe(row.mode,'payout');await stripe.verify();await refreshPayee(row.payee_id,stripe);
 try{await transaction(async db=>{await lock(db,`money:${row.workspace_id}:${row.mode}`);
  const p=(await db.query('SELECT p.*,r.stripe_recipient,r.payout_method,r.readiness,r.tax_status,r.stripe_account,c.payouts_enabled,c.financial_account,c.fee_reserve_cents FROM crm_agent_payouts p JOIN crm_agent_payees r ON r.id=p.payee_id JOIN crm_agent_controls c ON c.workspace_id=p.workspace_id AND c.mode=p.mode WHERE p.id=$1 FOR UPDATE OF p',[row.id])).rows[0];if(!p||p.provider_id||!p.payouts_enabled||!['queued','held','uncertain'].includes(p.status))return;
  if(providerConfig(p.mode).accountId!==p.stripe_account||providerConfig(p.mode).workspaceId!==p.workspace_id)throw new ProviderError('PAYOUT_ACCOUNT_MISMATCH');
  if(p.readiness!=='ready'||p.tax_status!=='ready')throw new ProviderError('RECIPIENT_SETUP_REQUIRED');
  const sources=await currentSources(db,p.workspace_id,p.mode,p.statement_id);if(sources.holds.length)throw new ProviderError('RECONCILIATION_REQUIRED');
  const notes=(await db.query("SELECT 1 FROM crm_commission_statement_notes n WHERE n.statement_id=$1 AND n.kind='dispute' AND NOT EXISTS(SELECT 1 FROM crm_commission_statement_notes r WHERE r.resolves_id=n.id)",[p.statement_id])).rowCount;if(notes)throw new ProviderError('STATEMENT_DISPUTED');
  // A correction after statement creation must be accounted for before releasing the old amount.
  const adjustments=(await db.query(`SELECT 1 FROM crm_referral_earnings x JOIN crm_agent_payees r ON r.recipient_id=x.recipient_id JOIN crm_commission_runs run ON run.id=x.run_id JOIN crm_commission_policies policy ON policy.id=run.policy_id WHERE r.id=$1 AND policy.mode=$2 AND x.statement_id IS NULL AND x.amount_cents<0 LIMIT 1`,[p.payee_id,p.mode])).rowCount;if(adjustments)throw new ProviderError('NEW_ADJUSTMENT_REQUIRES_REVIEW');
  const available=await balance(stripe,p.financial_account);if(available<Number(p.amount_cents)+Number(p.fee_reserve_cents))throw new ProviderError('INSUFFICIENT_PAYOUT_FUNDS');
  const input={from:{financial_account:p.financial_account,currency:'usd'},to:{recipient:p.stripe_recipient,payout_method:p.payout_method,payout_method_options:{bank_account:{preferred_networks:['ach']}}},amount:{value:Number(p.amount_cents),currency:'usd'},description:`Commission statement ${p.statement_id}`};
  const op=await providerOperation({workspaceId:p.workspace_id,mode:p.mode,kind:'payout',key:`payout:${p.id}`,input},key=>stripe.request('POST','/v2/money_management/payout_intents',input,key));
  await db.query("UPDATE crm_agent_payouts SET provider_id=$2,operation_id=$3,status='processing',last_error=NULL,updated_at=now() WHERE id=$1",[p.id,op.result.id,op.id]);await event(db,p.workspace_id,'payout_submitted',p.id,null,{providerId:op.result.id});
 });}catch(e){const code=e instanceof ProviderError?e.code:'PAYOUT_REVIEW_REQUIRED';await getDatabasePool().query('UPDATE crm_agent_payouts SET status=$2,last_error=$3,updated_at=now() WHERE id=$1 AND provider_id IS NULL',[row.id,e instanceof ProviderError&&e.uncertain?'uncertain':'held',code]);return;}
 return reconcilePayout(row.id,stripe);
}
export async function releaseCompanyFunds(workspaceId:string,mode:Mode,now=new Date()){
 if(!enabled('funding',mode))return;const stripe=new AgentStripe(mode,'payout');await stripe.verify();
 return transaction(async db=>{await lock(db,`money:${workspaceId}:${mode}`);const c=(await db.query('SELECT * FROM crm_agent_controls WHERE workspace_id=$1 AND mode=$2 FOR SHARE',[workspaceId,mode])).rows[0];if(!c?.funding_enabled)return;
  const sources=await currentSources(db,workspaceId,mode);if(sources.holds.length)return {held:true};
  if((await db.query("SELECT 1 FROM crm_agent_provider_operations WHERE workspace_id=$1 AND mode=$2 AND (kind LIKE 'payout%' OR kind='company_transfer') AND status IN ('running','uncertain') LIMIT 1",[workspaceId,mode])).rowCount)return {held:true};
  const forecast:Record<string,number>={};for(const r of sources.rows)for(const [key,value] of Object.entries(r.forecast as Record<string,number>))forecast[key]=(forecast[key]??0)+value;
  const payees=(await db.query('SELECT p.id,p.recipient_id,i.kind,i.partner_id,i.user_id FROM crm_agent_payees p JOIN crm_agent_identities i ON i.id=p.identity_id WHERE p.workspace_id=$1 AND p.mode=$2',[workspaceId,mode])).rows;
  const paid:Record<string,number>={},processing:Record<string,number>={};
  for(const p of payees){const key=p.kind==='partner'?'partner:'+p.partner_id:'user:'+p.user_id;paid[key]=Number((await db.query('SELECT COALESCE(sum(s.amount_cents),0) amount FROM crm_commission_settlements s JOIN crm_agent_statement_cycles c ON c.statement_id=s.statement_id WHERE c.payee_id=$1',[p.id])).rows[0].amount);processing[key]=Number((await db.query("SELECT COALESCE(sum(amount_cents),0) amount FROM crm_agent_payouts WHERE payee_id=$1 AND status='processing'",[p.id])).rows[0].amount);}
  const available=await balance(stripe,c.financial_account),amounts=fundingAmounts(forecast,paid,processing,available,Number(c.fee_reserve_cents)),snapshot=randomUUID();
  await db.query('INSERT INTO crm_agent_funding_snapshots(id,workspace_id,mode,available_cents,reserved_cents,withdrawable_cents,evidence) VALUES($1,$2,$3,$4,$5,$6,$7)',[snapshot,workspaceId,mode,available,amounts.reservedCents,amounts.withdrawableCents,{forecast,paid,processing,sourceFingerprint:digest(canonical(sources.rows.map(r=>r.id)))}]);
  const transferKey=`company-transfer:${workspaceId}:${mode}:${businessDateKey(now)}`;if(!amounts.withdrawableCents||(await db.query('SELECT 1 FROM crm_agent_provider_operations WHERE dedupe_key=$1',[transferKey])).rowCount)return amounts;
  const input={from:{financial_account:c.financial_account,currency:'usd'},to:{payout_method:c.company_payout_method,currency:'usd'},amount:{value:amounts.withdrawableCents,currency:'usd'},description:'Company revenue after commission reserves'};
  const op=await providerOperation({workspaceId,mode,kind:'company_transfer',key:transferKey,input},key=>stripe.request('POST','/v2/money_management/outbound_transfers',input,key));await event(db,workspaceId,'company_transfer_submitted',snapshot,null,{operationId:op.id,amountCents:amounts.withdrawableCents});return amounts;
 });
}

export async function retryPayout(c:DashboardContext,input:unknown){
 const v=z.object({id:z.uuid(),evidence:z.string().trim().min(20).max(4000),confirm:z.literal(true)}).parse(input);
 const scoped=await finance(c,true,async(db,role)=>{if(!['owner','admin'].includes(role))fail('An owner must review a returned payout.');return (await db.query('SELECT * FROM crm_agent_payouts WHERE workspace_id=$1 AND id=$2',[c.workspace.id,v.id])).rows[0];});
 if(!scoped?.provider_id||!enabled('payouts',scoped.mode))fail('This payout is unavailable for retry.');
 const stripe=new AgentStripe(scoped.mode,'payout');await stripe.verify();await reconcilePayout(v.id,stripe);await refreshPayee(scoped.payee_id,stripe);
 await finance(c,true,async db=>{
  await lock(db,`money:${c.workspace.id}:${scoped.mode}`);
  const p=(await db.query('SELECT p.*,r.stripe_recipient,r.payout_method,r.readiness,r.tax_status,c.payouts_enabled,c.financial_account,c.fee_reserve_cents FROM crm_agent_payouts p JOIN crm_agent_payees r ON r.id=p.payee_id JOIN crm_agent_controls c ON c.workspace_id=p.workspace_id AND c.mode=p.mode WHERE p.id=$1 FOR UPDATE OF p',[v.id])).rows[0];
  if(!p.payouts_enabled||!['failed','returned','held'].includes(p.status)||p.readiness!=='ready'||p.tax_status!=='ready')fail('Resolve payout and recipient readiness before retrying.');
  if((await currentSources(db,c.workspace.id,p.mode,p.statement_id)).holds.length)fail('Refresh customer reconciliation first.');
  if((await db.query("SELECT 1 FROM crm_commission_statement_notes n WHERE n.statement_id=$1 AND n.kind='dispute' AND NOT EXISTS(SELECT 1 FROM crm_commission_statement_notes r WHERE r.resolves_id=n.id)",[p.statement_id])).rowCount)fail('Resolve the statement dispute first.');
  if((await db.query('SELECT 1 FROM crm_referral_earnings WHERE recipient_id=$1 AND statement_id IS NULL AND amount_cents<0 LIMIT 1',[scoped.recipient_id??(await db.query('SELECT recipient_id FROM crm_agent_payees WHERE id=$1',[p.payee_id])).rows[0].recipient_id])).rowCount)fail('Reconcile pending refund adjustments first.');
  if(await balance(stripe,p.financial_account)<Number(p.amount_cents)+Number(p.fee_reserve_cents))fail('The payout balance is insufficient.');
  let intent=await stripe.request('GET',`/v2/money_management/payout_intents/${p.provider_id}`);
  if(intent.status!=='requires_action'||intent.next_action?.type!=='handle_failure'||intent.amount?.value!==Number(p.amount_cents)||intent.to?.recipient!==p.stripe_recipient||intent.from?.financial_account!==p.financial_account)fail('Review the required Stripe action before retrying.');
  const previous=intent.latest_payout?.outbound_payment;if(!previous||!['failed','returned'].includes(p.provider_snapshot?.outboundStatus))fail('Verify the failed payout attempt before retrying.');
  const key=`payout-retry:${p.id}:${previous}:${p.payout_method}`;
  if(intent.to.payout_method!==p.payout_method){const change={to:{payout_method:p.payout_method}};intent=(await providerOperation({workspaceId:c.workspace.id,mode:p.mode,kind:'payout_retry_update',key:key+':method',input:change},id=>stripe.request('POST',`/v2/money_management/payout_intents/${p.provider_id}`,change,id))).result;}
  if(intent.status==='requires_action')await providerOperation({workspaceId:c.workspace.id,mode:p.mode,kind:'payout_retry',key:key+':confirm',input:{intentId:p.provider_id}},id=>stripe.request('POST',`/v2/money_management/payout_intents/${p.provider_id}/confirm`,{},id));
  await db.query("UPDATE crm_agent_payouts SET status='processing',last_error=NULL,updated_at=now() WHERE id=$1",[p.id]);
  await event(db,c.workspace.id,'payout_retry_reviewed',p.id,c.user.id,{previousAttempt:previous,evidence:v.evidence});
 });return reconcilePayout(v.id,stripe);
}
