import 'server-only';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {getDatabasePool} from '@/lib/dashboard/db';
import {agreementFieldsSchema,type Mode} from './contract';
import {transaction,lock,providerConfig,fail,enabled,origin,event} from './core';
import type {PortalSession} from './signing';
import {AgentStripe,providerOperation,safeStripeUrl,ProviderError} from './stripe';

function fullPortal(s:PortalSession){if(s.agreementId)fail('Sign in to the private portal to manage billing or payment details.');}
export async function ensurePayee(identityId:string,mode:Mode){return transaction(async db=>{
 await lock(db,`payee:${identityId}:${mode}`);const i=(await db.query("SELECT * FROM crm_agent_identities WHERE id=$1 AND kind IN ('partner','recruiter') AND disabled_at IS NULL",[identityId])).rows[0];if(!i)fail('Recipient unavailable.');
 if(!(await db.query("SELECT 1 FROM crm_agent_agreements a JOIN crm_agent_programs p ON p.id=a.program_id WHERE a.identity_id=$1 AND a.status='completed' AND p.mode=$2",[identityId,mode])).rowCount)fail('Complete the recipient agreement first.');
 const cfg=providerConfig(mode);if(!cfg.accountId||cfg.workspaceId!==i.workspace_id)fail('The matching payment account is not configured.');
 await db.query('INSERT INTO crm_commission_recipients(id,workspace_id,partner_id,user_id) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING',[randomUUID(),i.workspace_id,i.partner_id,i.user_id]);
 const r=(await db.query('SELECT id FROM crm_commission_recipients WHERE workspace_id=$1 AND (partner_id=$2 OR user_id=$3)',[i.workspace_id,i.partner_id,i.user_id])).rows[0];
 await db.query('INSERT INTO crm_agent_payees(id,workspace_id,identity_id,recipient_id,mode,stripe_account) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(identity_id,mode) DO NOTHING',[randomUUID(),i.workspace_id,i.id,r.id,mode,cfg.accountId]);
 return (await db.query('SELECT p.*,i.email,i.name FROM crm_agent_payees p JOIN crm_agent_identities i ON i.id=p.identity_id WHERE p.identity_id=$1 AND p.mode=$2',[identityId,mode])).rows[0];
 });}
export async function recipientOnboarding(session:PortalSession,mode:Mode,entityType:'individual'|'company'){
 fullPortal(session);if(session.kind==='customer')fail('Customer accounts cannot create commission recipients.');z.enum(['individual','company']).parse(entityType);
 if(process.env.REVENUE_SHARE_ONBOARDING_ENABLED!=='true')fail('Recipient payment onboarding is not activated yet.');
 const p=await ensurePayee(session.identityId,mode),stripe=new AgentStripe(mode,'payout');await stripe.verify();
 let accountId=p.stripe_recipient;
 if(!accountId){const input={contact_email:p.email,display_name:p.name,identity:{country:'us',entity_type:entityType},configuration:{recipient:{capabilities:{bank_accounts:{ach:{requested:true}}}}},include:['identity','configuration.recipient','requirements']};
  const op=await providerOperation({workspaceId:session.workspaceId,mode,kind:'recipient',key:`recipient:${p.id}`,input},async key=>{const a=await stripe.request('POST','/v2/core/accounts',input,key);return {id:z.string().regex(/^acct_[A-Za-z0-9]+$/).parse(a.id)};});accountId=op.result.id;
  await getDatabasePool().query("UPDATE crm_agent_payees SET stripe_recipient=$2,readiness='needs_information' WHERE id=$1 AND stripe_recipient IS NULL",[p.id,accountId]);
 }
 const input={account:accountId,use_case:{type:p.readiness==='ready'?'account_update':'account_onboarding',[p.readiness==='ready'?'account_update':'account_onboarding']:{return_url:origin()+'/partner-portal?payment_setup=returned',refresh_url:origin()+'/partner-portal?payment_setup=expired'}}};
 const op=await providerOperation({workspaceId:session.workspaceId,mode,kind:'recipient_link',key:`recipient-link:${p.id}:${randomUUID()}`,input},key=>stripe.request('POST','/v2/core/account_links',input,key));return safeStripeUrl(op.result.url);
}
export async function refreshPayee(payeeId:string,stripe?:AgentStripe){const db=getDatabasePool(),p=(await db.query('SELECT * FROM crm_agent_payees WHERE id=$1',[payeeId])).rows[0];if(!p?.stripe_recipient)return {ready:false};const client=stripe??new AgentStripe(p.mode,'payout');
 const a=await client.request('GET',`/v2/core/accounts/${p.stripe_recipient}`,{include:['identity','configuration.recipient','defaults']});if(a.id!==p.stripe_recipient)throw new ProviderError('RECIPIENT_IDENTITY_MISMATCH');
 const methods=await client.request('GET','/v2/money_management/payout_methods',{},undefined,p.stripe_recipient);if(!Array.isArray(methods.data)||methods.next_page_url)throw new ProviderError('RECIPIENT_METHODS_REQUIRE_REVIEW');
 const ids=methods.data.filter((m:Record<string,any>)=>m.type==='bank_account'&&String(m.bank_account?.country).toLowerCase()==='us'&&m.archived===false&&m.bank_account?.supported_currencies?.includes('usd')&&m.usage_status?.payments==='eligible').map((m:Record<string,unknown>)=>m.id),defaultMethod=a.defaults?.payout_methods?.usd;
 const method=defaultMethod&&ids.includes(defaultMethod)?defaultMethod:ids.length===1?ids[0]:null;
 const ready=String(a.identity?.country).toLowerCase()==='us'&&a.configuration?.recipient?.capabilities?.bank_accounts?.ach?.status==='active'&&!!method;
 await db.query('UPDATE crm_agent_payees SET readiness=$2,payout_method=$3,checked_at=now() WHERE id=$1',[p.id,ready?'ready':'needs_information',method]);return {ready,method,recipient:p.stripe_recipient};
}
export async function startCheckout(session:PortalSession,enrollmentId:string){
 fullPortal(session);z.uuid().parse(enrollmentId);if(session.kind!=='customer')fail('Use the customer’s private portal.');
 const db=getDatabasePool(),e=(await db.query('SELECT e.*,a.fields,a.digest,i.email,i.name FROM crm_agent_enrollments e JOIN crm_agent_agreements a ON a.id=e.customer_agreement_id JOIN crm_agent_identities i ON i.id=a.identity_id WHERE e.workspace_id=$1 AND e.id=$2 AND a.identity_id=$3 AND a.status=\'completed\'',[session.workspaceId,enrollmentId,session.identityId])).rows[0];if(!e)fail('Your signed agreement is waiting for staff to confirm onboarding.');
 const controls=(await db.query('SELECT * FROM crm_agent_controls WHERE workspace_id=$1 AND mode=$2',[session.workspaceId,e.mode])).rows[0];if(!enabled('billing',e.mode)||!controls?.billing_enabled)fail('Automatic billing is not activated for this agreement yet.');if(e.stripe_subscription)fail('A subscription already exists. Contact the team for changes.');
 const cfg=providerConfig(e.mode);if(cfg.accountId!==e.stripe_account||cfg.workspaceId!==e.workspace_id)fail('Payment account verification is required.');
 const stripe=new AgentStripe(e.mode,'billing');await stripe.verify();const terms=agreementFieldsSchema.parse(e.fields);
 let customer=e.stripe_customer,recurring=e.recurring_price,setup=e.setup_price;
 if(!customer){const input={name:terms.legalName,email:e.email,'metadata[ta_enrollment]':e.id};const op=await providerOperation({workspaceId:e.workspace_id,mode:e.mode,kind:'customer',key:`customer:${e.id}`,input},key=>stripe.request('POST','/v1/customers',input,key));customer=op.result.id;await db.query('UPDATE crm_agent_enrollments SET stripe_customer=$2 WHERE id=$1 AND stripe_customer IS NULL',[e.id,customer]);}
 if(!recurring){const input={currency:'usd',unit_amount:String(terms.recurringCents),'recurring[interval]':terms.interval,'product_data[name]':'Agent services','metadata[ta_agreement]':e.customer_agreement_id,'tax_behavior':'exclusive'};const op=await providerOperation({workspaceId:e.workspace_id,mode:e.mode,kind:'price',key:`recurring-price:${e.id}`,input},key=>stripe.request('POST','/v1/prices',input,key));recurring=op.result.id;await db.query('UPDATE crm_agent_enrollments SET recurring_price=$2 WHERE id=$1',[e.id,recurring]);}
 if(terms.setupCents&&!setup){const input={currency:'usd',unit_amount:String(terms.setupCents),'product_data[name]':'Agent setup','metadata[ta_agreement]':e.customer_agreement_id,'tax_behavior':'exclusive'};const op=await providerOperation({workspaceId:e.workspace_id,mode:e.mode,kind:'price',key:`setup-price:${e.id}`,input},key=>stripe.request('POST','/v1/prices',input,key));setup=op.result.id;await db.query('UPDATE crm_agent_enrollments SET setup_price=$2 WHERE id=$1',[e.id,setup]);}
 // Serialize session selection across parallel tabs. Provider operation keys survive crashes.
 const selection=await transaction(async tx=>{await lock(tx,`checkout:${e.id}`);const current=(await tx.query('SELECT stripe_subscription FROM crm_agent_enrollments WHERE id=$1 FOR UPDATE',[e.id])).rows[0];if(current.stripe_subscription)fail('This customer already has a subscription.');const ops=(await tx.query("SELECT * FROM crm_agent_provider_operations WHERE workspace_id=$1 AND kind='checkout' AND input->>'client_reference_id'=$2 ORDER BY created_at DESC LIMIT 1",[e.workspace_id,e.id])).rows;const old=ops[0];if(old&&old.status!=='failed')return {key:old.dedupe_key,old};return {key:old?`checkout:${e.id}:after:${old.id}`:`checkout:${e.id}:1`,old:null};});
 let sessionKey=selection.key;if(selection.old?.status==='succeeded'){const old=await stripe.request('GET',`/v1/checkout/sessions/${selection.old.provider_id}`);if(old.status==='complete'){await reconcileCheckout(e.id,old);fail('Your payment has been submitted. Refresh your portal for its status.');}if(old.status==='open')return safeStripeUrl(old.url);if(old.status!=='expired')fail('Stripe is still confirming the previous checkout.');sessionKey=selection.key+':next';}
 const input:Record<string,string>={mode:'subscription',customer,'client_reference_id':e.id,'line_items[0][price]':recurring,'line_items[0][quantity]':'1','subscription_data[metadata][ta_enrollment]':e.id,'subscription_data[metadata][ta_agreement_digest]':e.digest,'metadata[ta_enrollment]':e.id,'success_url':origin()+'/partner-portal?checkout=complete','cancel_url':origin()+'/partner-portal?checkout=canceled','automatic_tax[enabled]':String(terms.taxTreatment==='automatic_tax'),'billing_address_collection':'required','allowed_payment_method_types[0]':'card','customer_update[address]':'auto'};
 if(setup){input['line_items[1][price]']=setup;input['line_items[1][quantity]']='1';}
 const op=await providerOperation({workspaceId:e.workspace_id,mode:e.mode,kind:'checkout',key:sessionKey,input},key=>stripe.request('POST','/v1/checkout/sessions',input,key));return safeStripeUrl(op.result.url);
}
export async function reconcileCheckout(enrollmentId:string,session:Record<string,any>){return transaction(async db=>{const e=(await db.query('SELECT * FROM crm_agent_enrollments WHERE id=$1 FOR UPDATE',[enrollmentId])).rows[0];if(!e||session.client_reference_id!==e.id||session.customer!==e.stripe_customer||session.livemode!==(e.mode==='live')||session.mode!=='subscription')throw new ProviderError('CHECKOUT_IDENTITY_MISMATCH');if(session.status!=='complete')return;if(!/^sub_[A-Za-z0-9]+$/.test(session.subscription))throw new ProviderError('SUBSCRIPTION_MISSING');if(e.stripe_subscription&&e.stripe_subscription!==session.subscription)throw new ProviderError('DUPLICATE_SUBSCRIPTION');await db.query('UPDATE crm_agent_enrollments SET stripe_subscription=$2 WHERE id=$1',[e.id,session.subscription]);await event(db,e.workspace_id,'subscription_connected',e.id,null,{subscription:session.subscription});});}

export async function customerBillingPortal(session:PortalSession,enrollmentId:string){
 fullPortal(session);z.uuid().parse(enrollmentId);if(session.kind!=='customer')fail('Use your customer portal.');
 const e=(await getDatabasePool().query('SELECT e.* FROM crm_agent_enrollments e JOIN crm_agent_agreements a ON a.id=e.customer_agreement_id WHERE e.workspace_id=$1 AND e.id=$2 AND a.identity_id=$3',[session.workspaceId,enrollmentId,session.identityId])).rows[0];
 if(!e?.stripe_customer||!e.stripe_subscription)fail('Complete your payment setup first.');
 if(providerConfig(e.mode).accountId!==e.stripe_account)fail('The billing account needs verification.');
 const stripe=new AgentStripe(e.mode,'billing');await stripe.verify();
 const configuration=process.env[`REVENUE_SHARE_${e.mode.toUpperCase()}_CUSTOMER_PORTAL_CONFIGURATION`];
 if(!configuration||!/^bpc_[A-Za-z0-9]+$/.test(configuration))fail('Customer billing access is not activated yet.');
 const input={customer:e.stripe_customer,configuration,return_url:origin()+'/partner-portal'};
 const op=await providerOperation({workspaceId:session.workspaceId,mode:e.mode,kind:'billing_portal',key:`billing-portal:${e.id}:${randomUUID()}`,input},key=>stripe.request('POST','/v1/billing_portal/sessions',input,key));return safeStripeUrl(op.result.url);
}
