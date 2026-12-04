import 'server-only';
import {getDatabasePool} from '@/lib/dashboard/db';
import {fail,day,addMonths,digest,transaction,token} from './core';
import type {PortalSession} from './signing';

export async function portalData(session:PortalSession){if(session.agreementId)fail('Sign in to your private portal.');const db=getDatabasePool(),i=session.identityId;
 const identities=(await db.query('SELECT id,name,kind FROM crm_agent_identities WHERE workspace_id=$1 AND email=$2 AND disabled_at IS NULL ORDER BY kind,name',[session.workspaceId,session.email])).rows;
 const agreements=(await db.query('SELECT a.id,a.kind,a.status,a.completed_at,a.created_at,p.mode FROM crm_agent_agreements a JOIN crm_agent_programs p ON p.id=a.program_id WHERE a.identity_id=$1 ORDER BY a.created_at DESC LIMIT 100',[i])).rows;
 const artifacts=(await db.query('SELECT id,agreement_id,kind,created_at FROM crm_agent_artifacts WHERE identity_id=$1 ORDER BY created_at DESC LIMIT 200',[i])).rows;
 const payees=(await db.query('SELECT id,mode,readiness,tax_status,checked_at FROM crm_agent_payees WHERE identity_id=$1 ORDER BY mode',[i])).rows;
 const subscriptions=session.kind==='customer'?(await db.query('SELECT e.id,e.mode,e.stripe_subscription,e.first_paid_on,e.hold,a.fields FROM crm_agent_enrollments e JOIN crm_agent_agreements a ON a.id=e.customer_agreement_id WHERE a.identity_id=$1',[i])).rows:[];
 const customers=session.kind==='customer'?[]:(await db.query(`SELECT e.id,c.name,e.first_paid_on,e.mode,e.hold,p.settings->>'partnerMonths' partner_months,d.departed_on,p.settings->>'departureMonths' departure_months FROM crm_agent_enrollments e JOIN crm_agent_recruitments r ON r.id=e.recruitment_id JOIN crm_agent_programs p ON p.id=e.program_id JOIN clients c ON c.id=e.client_id LEFT JOIN crm_agent_departures d ON d.identity_id=r.recruiter_identity_id WHERE ${session.kind==='partner'?'r.partner_identity_id':'r.recruiter_identity_id'}=$1 ORDER BY c.name LIMIT 500`,[i])).rows.map(r=>({id:r.id,name:r.name,mode:r.mode,firstPayment:r.first_paid_on?day(r.first_paid_on):null,endsBefore:session.kind==='partner'?(r.first_paid_on?addMonths(day(r.first_paid_on),Number(r.partner_months)):null):(r.departed_on?addMonths(day(r.departed_on),Number(r.departure_months)):null),status:r.hold?'Under review':r.first_paid_on?'Tracking revenue':'Awaiting first payment'}));
 const earnings=(await db.query(`SELECT x.id,x.amount_cents,x.service_month,c.name customer,x.details->'component'->>'basisCents' revenue_cents,x.details->'component'->>'rateBps' rate_bps,x.details->>'mode' mode,x.statement_id FROM crm_referral_earnings x JOIN crm_agent_payees p ON p.recipient_id=x.recipient_id JOIN crm_commission_runs run ON run.id=x.run_id JOIN crm_agent_enrollments e ON e.policy_id=run.policy_id AND e.mode=p.mode JOIN clients c ON c.id=e.client_id WHERE p.identity_id=$1 ORDER BY x.created_at DESC,x.id LIMIT 500`,[i])).rows;
 const statements=(await db.query('SELECT s.id,s.starts_on,s.ends_on,s.total_cents,s.mode,s.status,p.status payout_status,p.provider_snapshot FROM crm_referral_statements s JOIN crm_agent_statement_cycles cy ON cy.statement_id=s.id JOIN crm_agent_payees r ON r.id=cy.payee_id LEFT JOIN crm_agent_payouts p ON p.statement_id=s.id WHERE r.identity_id=$1 ORDER BY s.created_at DESC LIMIT 100',[i])).rows;
 const referrals=session.kind==='partner'?(await db.query('SELECT referral_code FROM crm_agent_recruitments WHERE partner_identity_id=$1 ORDER BY created_at DESC',[i])).rows:[];
 return {identity:{name:session.name,kind:session.kind,email:session.email},identities,agreements,artifacts,payees,subscriptions,customers,earnings,statements,referrals};
}
export async function switchPortalIdentity(session:PortalSession,id:string){if(session.agreementId)fail('Sign in to the portal first.');return transaction(async db=>{const row=(await db.query('SELECT id FROM crm_agent_identities WHERE id=$1 AND workspace_id=$2 AND email=$3 AND disabled_at IS NULL',[id,session.workspaceId,session.email])).rows[0];if(!row)fail('That portal identity is unavailable.');const raw=token();await db.query("INSERT INTO crm_agent_sessions(token_hash,identity_id,expires_at,verified_at) VALUES($1,$2,now()+interval '8 hours',$3)",[digest(raw),id,session.verifiedAt]);return raw;});}

export async function continueToPortal(session:PortalSession){
 if(!session.agreementId||Date.now()-session.verifiedAt.getTime()>15*60000)fail('Verify your email again to open the private portal.');
 return transaction(async db=>{
  if(!(await db.query("SELECT 1 FROM crm_agent_agreements WHERE id=$1 AND workspace_id=$2 AND identity_id=$3 AND status='completed'",[session.agreementId,session.workspaceId,session.identityId])).rowCount)fail('Complete your agreement before continuing.');
  const raw=token();await db.query("INSERT INTO crm_agent_sessions(token_hash,identity_id,expires_at,verified_at) VALUES($1,$2,now()+interval '8 hours',$3)",[digest(raw),session.identityId,session.verifiedAt]);return raw;
 });
}
