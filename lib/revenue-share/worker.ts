import 'server-only';
import {getDatabasePool} from '@/lib/dashboard/db';
import {transaction,unseal,keyId,providerConfig,event} from './core';
import {AgentStripe} from './stripe';
import {prepareEnrollmentPayees,reconcileEnrollment,prepareMonthlyStatements} from './ledger';
import {reconcileCheckout,refreshPayee} from './onboarding';
import {sendPayout,reconcilePayout,releaseCompanyFunds} from './payouts';
import {queueBillingJob,runBillingWorkerStep} from '@/lib/billing/reconciliation';
import {StripeReadClient,boundedBody} from '@/lib/billing/stripe';

export async function deliverAgreementMail(transport:typeof fetch=fetch,dedupeKey?:string){
 if(process.env.REVENUE_SHARE_EMAIL_ENABLED!=='true')return false;
 const apiKey=process.env.RESEND_API_KEY,from=process.env.REVENUE_SHARE_FROM_EMAIL??process.env.CONTACT_FROM_EMAIL;
 const item=await transaction(async db=>{const r=(await db.query("SELECT * FROM crm_agent_outbox WHERE (status='pending' AND available_at<=now() OR status='sending' AND lease_until<now()) AND ($1::text IS NULL OR dedupe_key=$1) ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1",[dedupeKey??null])).rows[0];if(!r)return null;
  if(r.dedupe_key.startsWith('agreement-invite:')&&!(await db.query(`SELECT 1 FROM crm_agent_agreements a
    JOIN crm_agent_identities i ON i.id=a.identity_id AND i.disabled_at IS NULL
    WHERE a.workspace_id=$1 AND a.identity_id=$2 AND a.id=$4 AND a.status='sent' AND a.expires_at>now()
    AND 'agreement-invite:'||a.id::text||':'||a.invite_hash=$3`,[r.workspace_id,r.identity_id,r.dedupe_key,r.dedupe_key.split(':')[1]])).rowCount){
   await db.query("UPDATE crm_agent_outbox SET status='failed',lease_until=NULL,last_error='This signing link is no longer active.' WHERE id=$1",[r.id]);return null;
  }
  if(r.attempts>0&&Date.now()-r.created_at.getTime()>23*3600000){await db.query("UPDATE crm_agent_outbox SET status='uncertain',last_error='Check provider delivery before resending an old request.' WHERE id=$1",[r.id]);return null;}
  if(r.dedupe_key.startsWith('verification:')&&Date.now()-r.created_at.getTime()>9*60000){await db.query("UPDATE crm_agent_outbox SET status='failed',last_error='Verification code expired before delivery. Request a new code.' WHERE id=$1",[r.id]);return null;}
  await db.query("UPDATE crm_agent_outbox SET status='sending',attempts=attempts+1,lease_until=now()+interval '60 seconds' WHERE id=$1",[r.id]);return r;});if(!item)return false;
 if(!apiKey||!from){await getDatabasePool().query("UPDATE crm_agent_outbox SET status='failed',lease_until=NULL,last_error='Agreement email sender or API key is not configured.' WHERE id=$1",[item.id]);return true;}
 try{if(item.key_id!==keyId())throw new Error('Private email key is unavailable.');const mail=JSON.parse(unseal(item.ciphertext).toString());
  const response=await transport('https://api.resend.com/emails',{method:'POST',redirect:'error',headers:{Authorization:`Bearer ${apiKey}`,'Content-Type':'application/json','Idempotency-Key':`agent-mail:${item.id}`},body:JSON.stringify({from,...mail}),signal:AbortSignal.timeout(20000)});
  const receipt=JSON.parse(await boundedBody(response,16000));
  const providerId=typeof receipt.id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(receipt.id)?receipt.id:null;
  if(response.ok&&!providerId)throw new Error('Email acceptance receipt is missing.');
  const status=response.ok?'sent':response.status===429||response.status>=500?(item.attempts<4?'pending':'uncertain'):'failed';
  const errorName=typeof receipt.name==='string'&&/^[a-zA-Z0-9_]{1,80}$/.test(receipt.name)?receipt.name:'provider_error';
  await getDatabasePool().query("UPDATE crm_agent_outbox SET status=$2,lease_until=NULL,available_at=now()+interval '1 minute'*LEAST(60,power(2,attempts)),last_error=$3,provider_id=$4,provider_status_code=$5,accepted_at=CASE WHEN $2='sent' THEN now() ELSE NULL END WHERE id=$1",[item.id,status,status==='sent'?null:`Email provider returned ${response.status} (${errorName}). Review delivery configuration.`,response.ok?providerId:null,response.status]);
 }catch{await getDatabasePool().query("UPDATE crm_agent_outbox SET status=CASE WHEN attempts<5 THEN 'pending' ELSE 'uncertain' END,lease_until=NULL,available_at=now()+interval '1 minute'*LEAST(60,power(2,attempts)),last_error='Email delivery outcome needs verification.' WHERE id=$1",[item.id]);}return true;
}
/** Called only after a finance-authorized issue/resend has committed. The lease also protects against the cron worker. */
export async function deliverAgreementInvitation(workspaceId:string,id:string,transport:typeof fetch=fetch){
 const item=(await getDatabasePool().query("SELECT o.dedupe_key FROM crm_agent_agreements a JOIN crm_agent_outbox o ON o.workspace_id=a.workspace_id AND o.dedupe_key='agreement-invite:'||a.id::text||':'||a.invite_hash WHERE a.workspace_id=$1 AND a.id=$2 AND a.status='sent'",[workspaceId,id])).rows[0];
 return item?deliverAgreementMail(transport,item.dedupe_key):false;
}
export async function runAgentWorkerStep(deadline=Date.now()+60000){
 if(process.env.REVENUE_SHARE_WORKER_ENABLED!=='true')return {disabled:true};const db=getDatabasePool();
 for(let i=0;i<5&&Date.now()<deadline-5000;i++)if(!await deliverAgreementMail())break;
 await db.query("UPDATE crm_agent_agreements SET status='expired' WHERE status='sent' AND expires_at<=now()");
 await db.query('DELETE FROM crm_agent_sessions WHERE expires_at<now()');
 for(const mode of ['test','live'] as const){const cfg=providerConfig(mode);if(!cfg.workspaceId||!cfg.accountId||Date.now()>deadline-5000)continue;
  if(!(await db.query("SELECT 1 FROM workspaces WHERE id=$1 AND status='active'",[cfg.workspaceId])).rowCount)continue;
  // A separate restricted reader lets sandbox acceptance run without replacing the live reader.
  const readKey=process.env[`REVENUE_SHARE_${mode.toUpperCase()}_READ_KEY`];
  if(process.env[`REVENUE_SHARE_${mode.toUpperCase()}_IMPORT_ENABLED`]==='true'&&readKey){
   const config={workspaceId:cfg.workspaceId,accountId:cfg.accountId,mode,key:readKey,webhookSecret:''};
   for(let i=0;i<10&&Date.now()<deadline-30000;i++){const result=await runBillingWorkerStep({config,reader:new StripeReadClient(config)});if(result.error||!result.processed)break;}
  }
  const enrollments=(await db.query('SELECT e.* FROM crm_agent_enrollments e LEFT JOIN crm_agent_balances b ON b.enrollment_id=e.id WHERE e.workspace_id=$1 AND e.mode=$2 ORDER BY b.calculated_at NULLS FIRST,e.approved_at LIMIT 500',[cfg.workspaceId,mode])).rows;
  const billing=new AgentStripe(mode,'billing');
  for(const e of enrollments){if(Date.now()>deadline-5000)break;
   try{if(!e.stripe_subscription){const sessions=(await db.query("SELECT provider_id FROM crm_agent_provider_operations WHERE workspace_id=$1 AND mode=$2 AND kind='checkout' AND input->>'client_reference_id'=$3 AND status='succeeded' ORDER BY created_at DESC LIMIT 1",[cfg.workspaceId,mode,e.id])).rows;if(sessions[0])await reconcileCheckout(e.id,await billing.request('GET',`/v1/checkout/sessions/${sessions[0].provider_id}`));}
    await prepareEnrollmentPayees(e.id);await reconcileEnrollment(e.id);
   }catch{await db.query("UPDATE crm_agent_enrollments SET hold='Reconciliation needs review. Check agreement, source evidence and provider configuration.' WHERE id=$1",[e.id]);}
  }
  if(Date.now()>deadline-5000)continue;
  await prepareMonthlyStatements(cfg.workspaceId,mode);
  const payouts=(await db.query("SELECT id,provider_id FROM crm_agent_payouts WHERE workspace_id=$1 AND mode=$2 AND status NOT IN ('canceled') ORDER BY updated_at LIMIT 100",[cfg.workspaceId,mode])).rows;
  for(const p of payouts){if(Date.now()>deadline-5000)break;try{if(p.provider_id)await reconcilePayout(p.id);else await sendPayout(p.id);}catch{/* State and provider receipts remain visible for the next reconciliation pass. */}}
  if(Date.now()<deadline-5000){try{await releaseCompanyFunds(cfg.workspaceId,mode);}catch{await transaction(tx=>event(tx,cfg.workspaceId!,'funding_requires_review',null,null));}}
 }
 return {processed:true};
}
export async function requestAgentRefresh(workspaceId:string,mode:'test'|'live'){
 await transaction(async db=>{const connections=(await db.query('SELECT id FROM crm_billing_connections WHERE workspace_id=$1 AND mode=$2',[workspaceId,mode])).rows;for(const c of connections)await queueBillingJob(db,c.id);});
 const payees=(await getDatabasePool().query('SELECT id FROM crm_agent_payees WHERE workspace_id=$1 AND mode=$2 AND stripe_recipient IS NOT NULL LIMIT 100',[workspaceId,mode])).rows;
 for(const p of payees)await refreshPayee(p.id);
}
