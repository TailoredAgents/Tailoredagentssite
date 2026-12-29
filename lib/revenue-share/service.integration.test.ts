import {PDFDocument} from 'pdf-lib';
import {paperworkReview,paperworkSummary} from './review';
import {agreementRegister} from './register';
import {outreachProspect,prospects} from "../partners/prospects";
import {saveProspect} from "../partners/onboarding";
import {recordPaperAgreement,releasedAgreement,sendAsRecruiter} from "./signing";
import {workTransaction} from "../relationships/transactions";
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {beforeAll,beforeEach,afterAll,describe,it,expect,vi} from 'vitest';
vi.mock('server-only',()=>({}));
import type {DashboardContext} from '@/lib/dashboard/data';
import {getDatabasePool} from '@/lib/dashboard/db';
import {saveProgram,approveProgram,saveIdentity,createAgreement,linkRecruitment,enrollCustomer,recordDeparture,agentWorkspace,getAgreement} from './service';
import {signAndSend,requestCode,verifyCode,portalSession,signAgreement,invitation,signingDocument,readArtifact,resendAgreement,voidAgreement} from './signing';
import {starterTemplates} from './templates';
import {unseal,digest} from './core';
import {portalData} from './portal';
import {prepareEnrollmentPayees,reconcileEnrollment,prepareMonthlyStatements} from './ledger';
import {reconcilePayout,fundingAmounts} from './payouts';
import {AgentStripe} from './stripe';
import {providerOperation} from './stripe';
import {refreshPayee} from './onboarding';
import {deliverAgreementInvitation,deliverAgreementMail} from './worker';
const url=process.env.AGENT_TEST_DATABASE_URL,ws='00000000-0000-4000-8000-000000000001',foreignWs='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',req=()=>randomUUID();
const actor=(id:string,role:DashboardContext['role']='owner',workspace=ws):DashboardContext=>({user:{id,name:'Synthetic '+id,email:id+'@example.test'},workspace:{id:workspace,name:'Synthetic agreements',slug:'synthetic'},role});
const owner=actor('agreement-owner'),member=actor('agreement-member','member'),foreign=actor('agreement-foreign','owner',foreignWs);
const settings={company:{legalName:'Synthetic Services Inc',address:'1 Example Road',jurisdiction:'Synthetic jurisdiction',contactEmail:'contracts@example.test'},partnerRateBps:1300,recruiterRateBps:317,partnerMonths:7,departureMonths:4,payoutDay:12};
const fields={legalName:'Synthetic Counterparty',address:'2 Example Road',signerName:'Synthetic Signer',signerTitle:'Owner',effectiveOn:'2025-01-01',scope:'Synthetic agent service and responsibilities.',cancellation:'Written notice ends future service and preserves earned rights.',recurringCents:100000,setupCents:0,interval:'month',taxTreatment:'not_taxable',taxEvidence:'Synthetic tax review evidence'};
let db:ReturnType<typeof getDatabasePool>,partner:string,client:string,program:string,partnerIdentity:string,recruiterIdentity:string,customerIdentity:string;
async function complete(kind:string,identityId:string){const a=await createAgreement(owner,{requestId:req(),programId:program,identityId,representativeId:owner.user.id,representativeTitle:'Director',kind,fields});const draft=await getAgreement(owner,a.id);await signAndSend(owner,a.id,{name:owner.user.name,digest:draft.agreement.digest,consent:true});const mail=(await db.query("SELECT * FROM crm_agent_outbox WHERE dedupe_key LIKE $1",[`agreement-invite:${a.id}:%`])).rows[0],text=JSON.parse(unseal(mail.ciphertext).toString()).text;const invite=text.match(/\/sign\/([a-f0-9]+)/)[1];const challenge=await requestCode({invite},'127.0.0.1');const otp=(await db.query('SELECT * FROM crm_agent_outbox WHERE dedupe_key=$1',['verification:'+challenge.challengeId])).rows[0],code=JSON.parse(unseal(otp.ciphertext).toString()).text.match(/\b\d{6}\b/)[0];const raw=await verifyCode(challenge.challengeId!,code),session=(await portalSession(raw))!;await signAgreement(session,a.id,{name:fields.signerName,digest:draft.agreement.digest,consent:true});return {id:a.id,session,invite,raw};}
async function enrolled(){const p=await complete('external_referral',partnerIdentity),r=await complete('internal_commission',recruiterIdentity),c=await complete('customer_service',customerIdentity),recruitment=await linkRecruitment(owner,{requestId:req(),partnerAgreementId:p.id,recruiterAgreementId:r.id}),enrollment=await enrollCustomer(owner,{requestId:req(),recruitmentId:recruitment.id,customerAgreementId:c.id,evidence:'Synthetic verified introduction and no conflicting source.'});await prepareEnrollmentPayees(enrollment.id);return {p,r,c,recruitment,enrollment};}
async function source(enrollmentId:string,refunded=0,pending=false){const e=(await db.query('SELECT * FROM crm_agent_enrollments WHERE id=$1',[enrollmentId])).rows[0];await db.query("UPDATE crm_agent_enrollments SET stripe_customer='cus_synthetic',stripe_subscription='sub_synthetic',recurring_price='price_synthetic',approved_at='2026-10-01T12:00:00Z' WHERE id=$1",[e.id]);let connection=(await db.query("SELECT id FROM crm_billing_connections WHERE account_id='acct_synthetic'")).rows[0];if(!connection){connection={id:req()};await db.query("INSERT INTO crm_billing_connections(id,workspace_id,account_id,mode,api_version,last_scan_at) VALUES($1,$2,'acct_synthetic','test','2026-10-28.endive',now())",[connection.id,ws]);}let invoice=(await db.query("SELECT id FROM crm_billing_invoices WHERE connection_id=$1 AND provider_id='in_synthetic'",[connection.id])).rows[0];if(!invoice){invoice={id:req()};await db.query("INSERT INTO crm_billing_invoices(id,workspace_id,connection_id,provider_id) VALUES($1,$2,$3,'in_synthetic')",[invoice.id,ws,connection.id]);}const facts={providerId:'in_synthetic',customerId:'cus_synthetic',currency:'usd',status:'paid',totalCents:100000,paidCents:100000,remainingCents:0,holds:[],credits:[],lines:[{id:'il_synthetic',priceId:'price_synthetic',description:'Synthetic monthly service',amountCents:100000,discountCents:0,taxCents:0,periodStart:Date.parse('2026-11-01T04:00:00Z')/1000,periodEnd:Date.parse('2026-12-01T05:00:00Z')/1000,subscriptionId:'sub_synthetic'}],receipts:[{paymentId:'inpay_synthetic',chargeId:'ch_synthetic',amountCents:100000,allocatedCents:100000,currency:'usd',paid:true,collectedOn:'2026-11-01',balanceId:'txn_synthetic',balanceStatus:pending?'pending':'available',availableOn:'2026-11-03',feeCents:4000,refundedCents:refunded,refunds:refunded?[{id:'re_synthetic',amountCents:refunded,status:'succeeded',createdOn:'2026-12-01'}]:[],disputes:[],holds:[]}]};const snapshot=req();await db.query('INSERT INTO crm_billing_snapshots(id,invoice_id,fingerprint,facts) VALUES($1,$2,$3,$4)',[snapshot,invoice.id,digest(JSON.stringify(facts)),facts]);await db.query('UPDATE crm_billing_invoices SET snapshot_id=$2,revision=revision+1,observed_at=now() WHERE id=$1',[invoice.id,snapshot]);return {invoiceId:invoice.id,snapshot,facts};}
describe.skipIf(!url)('Native agreements and agent commissions',()=>{
 beforeAll(async()=>{const parsed=new URL(url!);if(!['127.0.0.1','localhost'].includes(parsed.hostname)||parsed.pathname!=='/ta_agreements_test')throw new Error('Use the isolated local ta_agreements_test database.');vi.stubEnv('DATABASE_URL',url!);vi.stubEnv('NODE_ENV','test');vi.stubEnv('REVENUE_SHARE_ARTIFACT_KEY',Buffer.alloc(32,7).toString('base64'));vi.stubEnv('REVENUE_SHARE_WORKSPACE_ID',ws);vi.stubEnv('REVENUE_SHARE_TEST_ACCOUNT_ID','acct_synthetic');vi.stubEnv('REVENUE_SHARE_TEST_POSTING_ENABLED','true');vi.stubEnv('REVENUE_SHARE_EMAIL_ENABLED','false');db=getDatabasePool();await db.query('CREATE TABLE IF NOT EXISTS schema_migrations(filename text PRIMARY KEY,applied_at timestamptz DEFAULT now())');for(const f of (await readdir('db/migrations')).filter(f=>f.endsWith('.sql')).sort()){if((await db.query('SELECT 1 FROM schema_migrations WHERE filename=$1',[f])).rowCount)continue;await db.query(await readFile('db/migrations/'+f,'utf8'));await db.query('INSERT INTO schema_migrations(filename) VALUES($1)',[f]);}},30000);
 beforeEach(async()=>{await db.query('TRUNCATE "user",leads,clients,crm_businesses,crm_opportunities,audit_logs CASCADE');await db.query('TRUNCATE crm_agent_rate_limits,crm_agent_provider_operations CASCADE');await db.query("INSERT INTO workspaces(id,slug,name,kind,status) VALUES($1,'agreement-other','Other','internal','active') ON CONFLICT(id) DO NOTHING",[foreignWs]);for(const a of [owner,member,foreign]){await db.query('INSERT INTO "user"(id,name,email) VALUES($1,$2,$3)',[a.user.id,a.user.name,a.user.email]);await db.query("INSERT INTO workspace_memberships(id,workspace_id,user_id,role,status) VALUES($1,$2,$3,$4,'active')",[req(),a.workspace.id,a.user.id,a.role]);}client=req();partner=req();await db.query("INSERT INTO clients(id,workspace_id,name) VALUES($1,$2,'Synthetic customer')",[client,ws]);await db.query("INSERT INTO crm_referral_partners(id,workspace_id,name,organization) VALUES($1,$2,'Synthetic partner','Synthetic organization')",[partner,ws]);program=(await saveProgram(owner,{requestId:req(),mode:'test',settings,templates:starterTemplates})).id;const p=(await db.query('SELECT fingerprint FROM crm_agent_programs WHERE id=$1',[program])).rows[0];await approveProgram(owner,{id:program,fingerprint:p.fingerprint,confirm:true});partnerIdentity=(await saveIdentity(owner,{requestId:req(),kind:'partner',entityId:partner,name:'Synthetic partner',email:'partner@example.test'})).id;recruiterIdentity=(await saveIdentity(owner,{requestId:req(),kind:'recruiter',entityId:member.user.id,name:'Synthetic recruiter',email:'recruiter@example.test'})).id;customerIdentity=(await saveIdentity(owner,{requestId:req(),kind:'customer',entityId:client,name:'Synthetic customer',email:'customer@example.test'})).id;await db.query("INSERT INTO crm_agent_controls(workspace_id,mode,posting_enabled) VALUES($1,'test',true)",[ws]);});
 it("deduplicates partner interest, prepares once and releases only the signed invitation to the recruiter",async()=>{
   const list=req(),entry=req();
   await db.query("INSERT INTO outreach_lists(id,workspace_id,name) VALUES($1,$2,$3)",[list,ws,"Partner test "+list]);
   await db.query("INSERT INTO outreach_members(id,list_id,workspace_id,identity_key,details) VALUES($1,$2,$3,$5,$4)",[entry,list,ws,{contactName:"Test Lead",businessName:"Test Co",email:"lead@example.test"},entry]);
   const id=await workTransaction(member,true,d=>outreachProspect(d,member,entry,false));
   expect(await workTransaction(member,true,d=>outreachProspect(d,member,entry,true))).toBe(id);
   expect(await workTransaction(owner,true,d=>outreachProspect(d,owner,entry,true))).toBeNull();
   expect((await prospects(foreign)).rows).toHaveLength(0);
   const [row]=(await prospects(member)).rows;
   expect(row).toMatchObject({id,mine:true,next_step:true,email:"lead@example.test"});
   const live=await saveProgram(owner,{requestId:req(),mode:"live",settings,templates:starterTemplates});
   const form={...row,title:"Owner",address:"100 Example Street",programId:live.id,
     effectiveOn:fields.effectiveOn,scope:fields.scope,cancellation:fields.cancellation,taxEvidence:fields.taxEvidence,
     representativeLegalName:owner.user.name,representativeTitle:"Director"};
   await expect(saveProspect(owner,form,true)).rejects.toThrow();
   const {fingerprint}=(await db.query("SELECT fingerprint FROM crm_agent_programs WHERE id=$1",[live.id])).rows[0];
   await approveProgram(owner,{id:live.id,fingerprint,confirm:true});
   await expect(saveProspect(member,form,true)).rejects.toThrow();
   const agreement=(await saveProspect(owner,form,true))!;
   await expect(saveProspect(owner,form,true)).rejects.toThrow();
   const draft=await getAgreement(owner,agreement);
   expect(draft.sender).toBe(member.user.name);
   await expect(sendAsRecruiter(member,agreement,row.email)).rejects.toThrow();
   await signAndSend(owner,agreement,{name:owner.user.name,digest:draft.agreement.digest,consent:true,delegate:true});
   expect((await prospects(member)).rows[0].ready).toBe(true);
   expect((await db.query("SELECT FROM crm_agent_outbox WHERE dedupe_key LIKE $1",["agreement-invite:"+agreement+":%"])).rowCount).toBe(0);
   await expect(sendAsRecruiter(owner,agreement,row.email)).rejects.toThrow();
   await expect(sendAsRecruiter(member,agreement,"changed@example.test")).rejects.toThrow();
   await sendAsRecruiter(member,agreement,row.email);
   await expect(sendAsRecruiter(member,agreement,row.email)).rejects.toThrow();
   expect((await db.query("SELECT FROM crm_agent_outbox WHERE dedupe_key LIKE $1",["agreement-invite:"+agreement+":%"])).rowCount).toBe(1);
   const inviteRow=(await db.query("SELECT ciphertext FROM crm_agent_outbox WHERE dedupe_key LIKE $1",["agreement-invite:"+agreement+":%"])).rows[0];
   const invite=JSON.parse(unseal(inviteRow.ciphertext).toString()).text.match(/\/sign\/([a-f0-9]+)/)[1];
   const challenge=await requestCode({invite},"127.0.0.1");
   const otp=(await db.query("SELECT ciphertext FROM crm_agent_outbox WHERE dedupe_key=$1",["verification:"+challenge.challengeId])).rows[0];
   const code=JSON.parse(unseal(otp.ciphertext).toString()).text.match(/\b\d{6}\b/)[0];
   const session=(await portalSession(await verifyCode(challenge.challengeId!,code)))!;
   await signAgreement(session,agreement,{name:row.name,digest:draft.agreement.digest,consent:true});
   expect((await prospects(owner)).rows[0].recruiterAgreement).toBeNull();
   program=live.id;
   const recruiter=await complete("internal_commission",recruiterIdentity);
   expect((await prospects(owner)).rows[0].recruiterAgreement).toBe(recruiter.id);
   expect((await prospects(member)).rows[0].recruiterAgreement).toBeNull();
   await linkRecruitment(owner,{requestId:req(),partnerAgreementId:agreement,recruiterAgreementId:recruiter.id});
   expect((await prospects(member)).rows[0].linked).toBe(true);
 });
 it('keeps pre-issue drafts, void documents and staff tax references out of recipient reads',async()=>{
  const {c}=await enrolled(),portal={...c.session,agreementId:null};
  const next=await createAgreement(owner,{requestId:req(),programId:program,identityId:customerIdentity,
    representativeId:owner.user.id,representativeTitle:'Director',kind:'customer_service',fields:{...fields,interval:'year'}});
  const summary=(await db.query('SELECT details FROM crm_commercial_documents WHERE id=$1',[next.id])).rows[0].details;
  expect(summary.paymentTerms).toContain('per year');
  const data=await portalData(portal);
  expect(data.agreements.map(a=>a.id)).toEqual([c.id]);
  expect(data.subscriptions[0].fields).toEqual({interval:'month',recurringCents:100000,setupCents:0});
  expect(JSON.stringify(data)).not.toContain(fields.taxEvidence);
  expect((await signingDocument(c.session,c.id)).fields).toEqual({signerName:fields.signerName});
  await expect(signingDocument(portal,next.id)).rejects.toThrow(/unavailable/);
  await voidAgreement(owner,next.id);
  await expect(signingDocument(portal,next.id)).rejects.toThrow(/unavailable/);
 });
 it('blocks invalid templates and unprintable or unfinished documents before issue',async()=>{
  for(const body of [starterTemplates.customer_service.replace('{{recurring_price}}',''),
    starterTemplates.customer_service+' {{recruiter_rate}}',starterTemplates.customer_service+' {{bad}']){
   await expect(saveProgram(owner,{requestId:req(),mode:'live',settings,templates:{...starterTemplates,customer_service:body}})).rejects.toThrow(/template|private/);
  }
  for(const scope of ['Replace {{missing}}','Unprintable 🚀']){
   await expect(createAgreement(owner,{requestId:req(),programId:program,identityId:partnerIdentity,
    representativeId:owner.user.id,representativeTitle:'Director',kind:'external_referral',fields:{...fields,scope}})).rejects.toThrow(/unfilled|font/);
  }
  expect((await agentWorkspace(owner)).agreements).toHaveLength(0);
 });
 it('never dispatches an old queued link after replacement or void',async()=>{
  const {id}=await createAgreement(owner,{requestId:req(),programId:program,identityId:partnerIdentity,
    representativeId:owner.user.id,representativeTitle:'Director',kind:'external_referral',fields});
  const {agreement}=await getAgreement(owner,id);
  await signAndSend(owner,id,{name:owner.user.name,digest:agreement.digest,consent:true});
  await resendAgreement(owner,id);
  const transport=vi.fn<typeof fetch>(async()=>Response.json({id:'blocked'}));
  vi.stubEnv('REVENUE_SHARE_EMAIL_ENABLED','true');vi.stubEnv('RESEND_API_KEY','synthetic');vi.stubEnv('REVENUE_SHARE_FROM_EMAIL','sender@example.test');
  try{
   await deliverAgreementMail(transport);
   await voidAgreement(owner,id);
   await deliverAgreementMail(transport);
   expect(transport).not.toHaveBeenCalled();
   expect((await db.query("SELECT id FROM crm_agent_outbox WHERE status='failed'")).rowCount).toBe(2);
  }finally{vi.stubEnv('REVENUE_SHARE_EMAIL_ENABLED','false');}
 });
 it('summarizes the entire workspace for Finance without exporting personal or business details',async()=>{
  await expect(paperworkSummary(member)).rejects.toThrow(/Finance/);
  await db.query("INSERT INTO clients(id,workspace_id,name) SELECT gen_random_uuid(),$1,'Do not disclose '||i FROM generate_series(1,10) i",[ws]);
  await saveProgram(owner,{requestId:req(),mode:'live',settings,templates:starterTemplates});
  await complete('external_referral',partnerIdentity);
  const summary=await paperworkSummary(owner);
  expect(summary).toContain('Active client records  11');
  expect(summary).toContain('LIVE   /   latest version 1   /   latest approved version none');
  expect(summary).toContain('TEST   /   external_referral   /   completed');
  expect(summary).toContain('Checks requiring review  34');
  expect(summary).not.toMatch(/Do not disclose|Synthetic|@|%|\{\{|[a-f0-9]{8}-[a-f0-9]{4}-/i);
  const other=await paperworkSummary(foreign);
  expect(other).toContain('Checks requiring review  0');
  expect(other).toContain('TEST agreements  0');
  expect(other).not.toContain('latest version 1');
 });
 it('protects approved versions and refuses to use an inconsistent imported approval',async()=>{
  await expect(db.query("UPDATE crm_agent_programs SET templates='{}' WHERE id=$1",[program])).rejects.toThrow(/immutable/);
  const imported=req();
  await db.query(`INSERT INTO crm_agent_programs(id,workspace_id,version,mode,settings,templates,fingerprint,approved_by,approved_at,created_by)
    SELECT $1,workspace_id,2,mode,settings,$2,fingerprint,approved_by,approved_at,created_by FROM crm_agent_programs WHERE id=$3`,
    [imported,{...starterTemplates,external_referral:starterTemplates.external_referral+' Changed.'},program]);
  await expect(createAgreement(owner,{requestId:req(),programId:imported,identityId:partnerIdentity,kind:'external_referral',representativeId:owner.user.id,representativeTitle:'Director',fields})).rejects.toThrow(/wording changed/);
  expect((await agreementRegister(owner,{})).total).toBe(0);
 });
 it('distinguishes missing CRM evidence, shared portal identities and live authority from confirmed signing',async()=>{
  await expect(paperworkReview(member,{})).rejects.toThrow(/Finance/);
  expect((await paperworkReview(foreign,{})).total).toBe(0);
  const results=await paperworkReview(owner,{});
  expect(results.items.filter(i=>i.record==='client')).toHaveLength(3);
  expect(results.items.filter(i=>i.record==='partner')).toHaveLength(1);
  await db.query("UPDATE clients SET account_manager_user_id=$1 WHERE id=$2",[member.user.id,client]);
  await db.query("INSERT INTO contacts(id,workspace_id,client_id,name,email,is_primary) VALUES($1,$2,$3,'Primary','test@example.test',true)",[req(),ws,client]);
  const live=await saveProgram(owner,{requestId:req(),mode:'live',settings,templates:starterTemplates});
  const {fingerprint}=(await db.query('SELECT fingerprint FROM crm_agent_programs WHERE id=$1',[live.id])).rows[0];
  await approveProgram(owner,{id:live.id,fingerprint,confirm:true});
  program=live.id;
  await complete('customer_service',customerIdentity);
  await complete('external_referral',partnerIdentity);
  expect((await paperworkReview(owner,{})).total).toBe(0);
  const {id}=await createAgreement(owner,{requestId:req(),programId:program,identityId:recruiterIdentity,kind:'internal_commission',
    representativeId:owner.user.id,representativeTitle:'Director',fields});
  await recordDeparture(owner,{requestId:req(),identityId:recruiterIdentity,departedOn:'2026-01-01',reason:'Confirmed departure'});
  expect((await paperworkReview(owner,{})).items[0].id).toBe(id);
  const extra=req();
  await db.query("INSERT INTO clients(id,workspace_id,name,status) VALUES($1,$2,'Other','inactive')",[extra,ws]);
  await saveIdentity(owner,{requestId:req(),kind:'customer',entityId:extra,email:'partner@example.test',name:'Shared mailbox'});
  expect((await paperworkReview(owner,{})).items.filter(i=>i.record==='identity')).toHaveLength(2);
  await expect(db.query("UPDATE crm_agent_agreements SET body=body||' Changed.' WHERE program_id=$1 AND kind='customer_service'",[program])).rejects.toThrow(/Replace the agreement/);
  expect(await paperworkSummary(owner)).not.toContain('Check signed PDF and matching signature evidence');
 });
 it('binds the release to the signer account and resolves concurrent issue attempts once',async()=>{
  const {id}=await createAgreement(owner,{requestId:req(),programId:program,identityId:customerIdentity,kind:'customer_service',
    representativeId:owner.user.id,representativeTitle:'Director',fields});
  const {agreement}=await getAgreement(owner,id),input={id,mode:'test',digest:agreement.digest,recipient:agreement.email};
  const signature={consent:true,digest:agreement.digest,name:owner.user.name,releaseTo:agreement.email};
  await expect(signAndSend(owner,id,{...signature,releaseTo:'wrong@example.test'})).rejects.toThrow(/recipient/);
  await signAndSend(owner,id,signature);
  await db.query("UPDATE workspace_memberships SET role='admin' WHERE user_id=$1",[member.user.id]);
  await expect(releasedAgreement(member,input,true)).rejects.toThrow(/released/);
  await expect(releasedAgreement(foreign,input,true)).rejects.toThrow(/released/);
  expect((await agreementRegister(owner,{party:client,stage:'released'})).total).toBe(1);
  expect((await agreementRegister(owner,{representative:member.user.id})).total).toBe(0);
  const results=await Promise.allSettled([releasedAgreement(owner,input,true),releasedAgreement(owner,input,true)]);
  expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
  expect((await db.query("SELECT id FROM crm_agent_outbox WHERE dedupe_key LIKE $1",['agreement-invite:'+id+':%'])).rowCount).toBe(1);
 });
 it('requires readable paper records and preserves both the upload and the completion receipt',async()=>{
  const {id}=await createAgreement(owner,{requestId:req(),programId:program,identityId:partnerIdentity,
   representativeId:owner.user.id,representativeTitle:'Director',kind:'external_referral',fields});
  const note='Verified both signatures against the synthetic agreement.';
  await expect(recordPaperAgreement(owner,id,Buffer.from('%PDF-invalid'),note)).rejects.toThrow(/readable/);
  const pdf=await PDFDocument.create();pdf.addPage().drawText('Synthetic paper record');
  const bytes=await pdf.save();
  await expect(recordPaperAgreement(member,id,bytes,note)).rejects.toThrow(/Finance/);
  await recordPaperAgreement(owner,id,bytes,note);
  const data=await getAgreement(owner,id);
  expect(data.agreement.status).toBe('completed');
  expect(data.artifacts.map(a=>a.kind).sort()).toEqual(['executed_pdf','paper_agreement']);
  expect(data.signatures[0].role).toBe('paper_evidence');
 });
 it('rechecks the stored content before approving the exact reviewed version',async()=>{
  const draft=await saveProgram(owner,{requestId:req(),mode:'live',settings,templates:starterTemplates});
  const {fingerprint}=(await db.query('SELECT fingerprint FROM crm_agent_programs WHERE id=$1',[draft.id])).rows[0];
  await db.query('UPDATE crm_agent_programs SET templates=$2 WHERE id=$1',[draft.id,{...starterTemplates,customer_service:starterTemplates.customer_service+' Altered.'}]);
  await expect(approveProgram(owner,{id:draft.id,fingerprint,confirm:true})).rejects.toThrow(/wording changed/);
 });
 afterAll(async()=>{await db?.end();vi.unstubAllEnvs();});
 it('attempts only the authorized invitation, records provider acceptance and never sends it twice',async()=>{
  const a=await createAgreement(owner,{requestId:req(),programId:program,identityId:partnerIdentity,representativeId:owner.user.id,representativeTitle:'Director',kind:'external_referral',fields});
  const draft=await getAgreement(owner,a.id);expect(draft.delivery).toBeNull();
  await signAndSend(owner,a.id,{name:owner.user.name,digest:draft.agreement.digest,consent:true});
  const transport=vi.fn<typeof fetch>(async()=>Response.json({id:'synthetic-mail-receipt'}));
  expect(await deliverAgreementInvitation(ws,a.id,transport)).toBe(false);
  vi.stubEnv('REVENUE_SHARE_EMAIL_ENABLED','true');vi.stubEnv('RESEND_API_KEY','synthetic');vi.stubEnv('REVENUE_SHARE_FROM_EMAIL','sender@example.test');
  try{
   expect(await deliverAgreementInvitation(foreignWs,a.id,transport)).toBe(false);
   await deliverAgreementInvitation(ws,a.id,transport);await deliverAgreementInvitation(ws,a.id,transport);
   expect(transport).toHaveBeenCalledTimes(1);
   const request=transport.mock.calls[0][1]!;expect(JSON.parse(String(request.body)).to).toBe('partner@example.test');expect(JSON.parse(String(request.body)).subject).toBe('[Sandbox] Partner agreement ready to review — Tailored Agents');expect(new Headers(request.headers).get('Idempotency-Key')).toMatch(/^agent-mail:/);
   const saved=await getAgreement(owner,a.id);expect(saved.delivery).toMatchObject({status:'sent',provider_id:'synthetic-mail-receipt',provider_status_code:200,attempts:1});expect(saved.delivery.accepted_at).toBeInstanceOf(Date);expect(saved.delivery).not.toHaveProperty('ciphertext');expect(saved.delivery).not.toHaveProperty('dedupe_key');
  }finally{vi.stubEnv('REVENUE_SHARE_EMAIL_ENABLED','false');}
 });
 it('shows a rejected invitation without exposing provider content and safely retries uncertain sends',async()=>{
  const a=await createAgreement(owner,{requestId:req(),programId:program,identityId:partnerIdentity,representativeId:owner.user.id,representativeTitle:'Director',kind:'external_referral',fields});const draft=await getAgreement(owner,a.id);await signAndSend(owner,a.id,{name:owner.user.name,digest:draft.agreement.digest,consent:true});
  vi.stubEnv('REVENUE_SHARE_EMAIL_ENABLED','true');vi.stubEnv('RESEND_API_KEY','synthetic');vi.stubEnv('REVENUE_SHARE_FROM_EMAIL','sender@example.test');
  try{
   await deliverAgreementInvitation(ws,a.id,async()=>Response.json({name:'validation_error',message:'Private provider content'},{status:403}));
   const rejected=await getAgreement(owner,a.id);expect(rejected.delivery).toMatchObject({status:'failed',provider_status_code:403,provider_id:null,accepted_at:null});expect(rejected.delivery.last_error).toContain('validation_error');expect(JSON.stringify(rejected.delivery)).not.toContain('Private provider content');
   await resendAgreement(owner,a.id);
   const retry=vi.fn<typeof fetch>().mockRejectedValueOnce(new Error('Network result unknown')).mockResolvedValueOnce(Response.json({id:'synthetic-retry-receipt'}));
   await deliverAgreementInvitation(ws,a.id,retry);expect((await getAgreement(owner,a.id)).delivery.status).toBe('pending');
   await db.query("UPDATE crm_agent_outbox SET available_at=now() WHERE status='pending'");await deliverAgreementInvitation(ws,a.id,retry);
   expect(new Headers(retry.mock.calls[0][1]!.headers).get('Idempotency-Key')).toBe(new Headers(retry.mock.calls[1][1]!.headers).get('Idempotency-Key'));
   expect((await getAgreement(owner,a.id)).delivery.status).toBe('sent');
   expect(await deliverAgreementMail(retry)).toBe(false);
  }finally{vi.stubEnv('REVENUE_SHARE_EMAIL_ENABLED','false');}
 });
 it('enforces finance and workspace access and preserves approved programs',async()=>{await expect(agentWorkspace(member)).rejects.toThrow(/Finance/);expect((await agentWorkspace(foreign)).programs).toHaveLength(0);await expect(db.query("UPDATE crm_agent_programs SET settings='{}' WHERE id=$1",[program])).rejects.toThrow(/immutable/);});
 it('completes exact-version signatures and preserves an encrypted downloadable PDF',async()=>{const a=await complete('external_referral',partnerIdentity);const saved=await getAgreement(owner,a.id);expect(saved.agreement.status).toBe('completed');expect(saved.signatures).toHaveLength(2);const artifact=(await db.query("SELECT * FROM crm_agent_artifacts WHERE agreement_id=$1 AND kind='executed_pdf'",[a.id])).rows[0];expect(artifact.ciphertext.subarray(0,5).toString()).not.toBe('%PDF-');expect((await readArtifact(a.session,artifact.id)).bytes.subarray(0,5).toString()).toBe('%PDF-');await expect(db.query("UPDATE crm_agent_agreements SET body='changed' WHERE id=$1",[a.id])).rejects.toThrow(/Replace|immutable/);await expect(db.query('DELETE FROM crm_agent_signatures WHERE agreement_id=$1',[a.id])).rejects.toThrow(/append-only/);expect(await signAgreement(a.session,a.id,{name:fields.signerName,digest:saved.agreement.digest,consent:true})).toEqual({id:a.id});});
 it('requires the actual representative and rejects stale signatures',async()=>{const a=await createAgreement(owner,{requestId:req(),programId:program,identityId:partnerIdentity,representativeId:owner.user.id,representativeTitle:'Director',kind:'external_referral',fields});await expect(signAndSend(foreign,a.id,{name:foreign.user.name,digest:'0'.repeat(64),consent:true})).rejects.toThrow(/representative/);await expect(signAndSend(owner,a.id,{name:owner.user.name,digest:'0'.repeat(64),consent:true})).rejects.toThrow(/changed/);});
 it('does not grant internal memberships and keeps private recruiter terms out of partner reads',async()=>{const {p,r}=await enrolled();const before=Number((await db.query('SELECT count(*) FROM workspace_memberships')).rows[0].count);const data=await portalData({...p.session,agreementId:null});expect(JSON.stringify(data)).not.toContain('3.17%');expect(data.agreements.every(a=>a.kind==='external_referral')).toBe(true);await expect(signingDocument(p.session,r.id)).rejects.toThrow(/unavailable/);expect(Number((await db.query('SELECT count(*) FROM workspace_memberships')).rows[0].count)).toBe(before);});
 it('limits verification attempts and invalidates previous links on resend',async()=>{const a=await createAgreement(owner,{requestId:req(),programId:program,identityId:partnerIdentity,representativeId:owner.user.id,representativeTitle:'Director',kind:'external_referral',fields});const d=await getAgreement(owner,a.id);await signAndSend(owner,a.id,{name:owner.user.name,digest:d.agreement.digest,consent:true});const out=(await db.query("SELECT * FROM crm_agent_outbox WHERE dedupe_key LIKE 'agreement-invite:%'")).rows[0],invite=JSON.parse(unseal(out.ciphertext).toString()).text.match(/\/sign\/([a-f0-9]+)/)[1],challenge=await requestCode({invite},'127.0.0.1');for(let n=0;n<6;n++)await expect(verifyCode(challenge.challengeId!,'000000')).rejects.toThrow(/invalid/);expect((await db.query('SELECT attempts FROM crm_agent_auth_challenges WHERE id=$1',[challenge.challengeId])).rows[0].attempts).toBe(5);await resendAgreement(owner,a.id);expect(await invitation(invite)).toBeNull();});
 it('starts at the successful payment while waiting for funds to clear',async()=>{const {enrollment}=await enrolled();await source(enrollment.id,0,true);const result=await reconcileEnrollment(enrollment.id,new Date('2026-12-15T15:00:00Z'));expect(result?.holds).toEqual([]);expect((await db.query('SELECT first_paid_on FROM crm_agent_enrollments WHERE id=$1',[enrollment.id])).rows[0].first_paid_on.toISOString().slice(0,10)).toBe('2026-11-01');expect(Number((await db.query('SELECT COALESCE(sum(amount_cents),0) total FROM crm_referral_earnings')).rows[0].total)).toBe(0);});
 it('posts once, creates monthly statements once, and carries refunds as adjustments',async()=>{const {enrollment}=await enrolled();await source(enrollment.id);const now=new Date('2026-12-15T15:00:00Z');expect((await reconcileEnrollment(enrollment.id,now))?.holds).toEqual([]);await reconcileEnrollment(enrollment.id,now);expect(Number((await db.query('SELECT sum(amount_cents) total FROM crm_referral_earnings')).rows[0].total)).toBe(16170);await prepareMonthlyStatements(ws,'test',now);await prepareMonthlyStatements(ws,'test',now);expect(Number((await db.query('SELECT count(*) FROM crm_agent_payouts')).rows[0].count)).toBe(2);await source(enrollment.id,100000);await reconcileEnrollment(enrollment.id,now);expect(Number((await db.query('SELECT sum(amount_cents) total FROM crm_referral_earnings')).rows[0].total)).toBe(0);expect(Number((await db.query('SELECT count(*) FROM crm_referral_earnings WHERE amount_cents<0')).rows[0].count)).toBe(2);});
 it('records departure without deleting portal access or original attribution',async()=>{const {enrollment,p}=await enrolled();await source(enrollment.id);await recordDeparture(owner,{requestId:req(),identityId:recruiterIdentity,departedOn:'2026-12-01',reason:'Synthetic official departure evidence.'});expect((await reconcileEnrollment(enrollment.id,new Date('2026-12-15T15:00:00Z')))?.holds).toEqual([]);expect((await portalData({...p.session,agreementId:null})).customers).toHaveLength(1);await expect(recordDeparture(owner,{requestId:req(),identityId:recruiterIdentity,departedOn:'2026-11-30',reason:'Cannot rewrite an official departure.'})).rejects.toThrow();});
 it('reuses provider operations across key ordering and refuses changed amounts',async()=>{const input={workspaceId:ws,mode:'test' as const,kind:'synthetic',key:'synthetic-operation',input:{amount:100,currency:'usd'}},run=vi.fn(async()=>({id:'synthetic_provider_result'}));await providerOperation(input,run);await providerOperation({...input,input:{currency:'usd',amount:100}},run);expect(run).toHaveBeenCalledTimes(1);await expect(providerOperation({...input,input:{amount:101,currency:'usd'}},run)).rejects.toThrow(/different details/);});
 it('keeps pending collections reserved and protects the original payment clock',async()=>{const {enrollment}=await enrolled();await source(enrollment.id,0,true);const r=await reconcileEnrollment(enrollment.id,new Date('2026-12-15T15:00:00Z'));expect(Object.values(r!.forecast).reduce((a,b)=>a+b,0)).toBe(16170);expect(fundingAmounts(r!.forecast,{}, {},96000,200).reservedCents).toBe(16370);const row=(await agentWorkspace(owner)).enrollments.find(e=>e.id===enrollment.id);expect(row).toMatchObject({projected_partner_cents:'13000',projected_recruiter_cents:'3170',earned_partner_cents:'0',earned_recruiter_cents:'0'});expect((await agentWorkspace(foreign)).enrollments).toHaveLength(0);});
 it('accepts an eligible US payout method and rejects archived methods',async()=>{
  await enrolled();const p=(await db.query('SELECT id FROM crm_agent_payees LIMIT 1')).rows[0];await db.query("UPDATE crm_agent_payees SET stripe_recipient='acct_recipient' WHERE id=$1",[p.id]);
  const stripe=new AgentStripe('test','payout');let archived=false;
  vi.spyOn(stripe,'request').mockImplementation(async(_method,path)=>path.includes('/accounts/')?{id:'acct_recipient',identity:{country:'us'},configuration:{recipient:{capabilities:{bank_accounts:{ach:{status:'active'}}}}},defaults:{}}:{data:[{id:'usba_synthetic',type:'bank_account',archived,bank_account:{country:'US',supported_currencies:['usd']},usage_status:{payments:'eligible'}}],next_page_url:null});
  expect(await refreshPayee(p.id,stripe)).toMatchObject({ready:true,method:'usba_synthetic'});archived=true;expect(await refreshPayee(p.id,stripe)).toMatchObject({ready:false,method:null});
 });
 it('reconciles posted, returned and retried attempts without losing or duplicating the obligation',async()=>{
  const {enrollment}=await enrolled();await source(enrollment.id);const now=new Date('2026-12-15T15:00:00Z');await reconcileEnrollment(enrollment.id,now);await prepareMonthlyStatements(ws,'test',now);
  const p=(await db.query('SELECT * FROM crm_agent_payouts ORDER BY amount_cents DESC LIMIT 1')).rows[0];await db.query("UPDATE crm_agent_controls SET financial_account='fa_synthetic' WHERE workspace_id=$1 AND mode='test'",[ws]);await db.query("UPDATE crm_agent_payees SET stripe_recipient='acct_recipient',payout_method='usba_synthetic' WHERE id=$1",[p.payee_id]);await db.query("UPDATE crm_agent_payouts SET provider_id='poi_synthetic',status='processing' WHERE id=$1",[p.id]);
  const stripe=new AgentStripe('test','payout');let status='posted',attempt='obp_first';
  vi.spyOn(stripe,'request').mockImplementation(async(_method,path)=>path.includes('payout_intents')?{id:'poi_synthetic',amount:{value:Number(p.amount_cents),currency:'usd'},to:{recipient:'acct_recipient'},from:{financial_account:'fa_synthetic'},status:status==='returned'?'requires_action':'posted',latest_payout:{outbound_payment:attempt}}:{id:attempt,amount:{value:Number(p.amount_cents),currency:'usd'},to:{recipient:'acct_recipient'},from:{financial_account:'fa_synthetic'},status});
  await reconcilePayout(p.id,stripe);await reconcilePayout(p.id,stripe);expect(Number((await db.query('SELECT sum(amount_cents) total FROM crm_commission_settlements WHERE statement_id=$1',[p.statement_id])).rows[0].total)).toBe(Number(p.amount_cents));
  status='returned';await reconcilePayout(p.id,stripe);await reconcilePayout(p.id,stripe);expect(Number((await db.query('SELECT sum(amount_cents) total FROM crm_commission_settlements WHERE statement_id=$1',[p.statement_id])).rows[0].total)).toBe(0);
  status='posted';attempt='obp_retry';await reconcilePayout(p.id,stripe);await reconcilePayout(p.id,stripe);expect(Number((await db.query('SELECT sum(amount_cents) total FROM crm_commission_settlements WHERE statement_id=$1',[p.statement_id])).rows[0].total)).toBe(Number(p.amount_cents));expect(Number((await db.query('SELECT count(*) total FROM crm_commission_settlements WHERE statement_id=$1',[p.statement_id])).rows[0].total)).toBe(3);
 });

});
