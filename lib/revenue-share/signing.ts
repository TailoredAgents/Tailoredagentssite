import 'server-only';
import {PDFDocument} from 'pdf-lib';
import {randomInt,randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {PoolClient} from 'pg';
import type {DashboardContext} from '@/lib/dashboard/data';
import {getDatabasePool} from '@/lib/dashboard/db';
import {businessDateKey} from '@/lib/time';
import {checkDocument} from './preflight';
import {typedSignatureSchema,SIGNING_CONSENT,releasedInvitation} from './contract';
import {workTransaction} from "@/lib/relationships/transactions";
import {finance} from './service';
import {digest,codeHash,fail,transaction,lock,token,event,enqueueMail,origin,artifact,unseal,keyId} from './core';
import {agreementPdf} from './pdf';

export type PortalSession={identityId:string;workspaceId:string;kind:'partner'|'recruiter'|'customer';name:string;email:string;agreementId:string|null;verifiedAt:Date};
export async function rateLimit(db:PoolClient,key:string,maximum=6){const r=(await db.query("INSERT INTO crm_agent_rate_limits(key,window_start,count) VALUES($1,now(),1) ON CONFLICT(key) DO UPDATE SET window_start=CASE WHEN crm_agent_rate_limits.window_start<now()-interval '1 hour' THEN now() ELSE crm_agent_rate_limits.window_start END,count=CASE WHEN crm_agent_rate_limits.window_start<now()-interval '1 hour' THEN 1 ELSE crm_agent_rate_limits.count+1 END RETURNING count",[key])).rows[0];return r.count<=maximum;}
const agreementLabel=(kind:string)=>kind==='external_referral'?'Partner agreement':kind==='internal_commission'?'Internal recruiter agreement':'Customer agent-service agreement';
function png(value?:string){if(!value)return null;if(!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(value))fail('Draw a valid signature or use a typed signature.');const b=Buffer.from(value.split(',')[1],'base64');if(b.length<24||b.length>128000||b.readUInt32BE(16)>1600||b.readUInt32BE(20)>800||b.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')fail('Signature image is invalid.');return b;}
async function signRow(db:PoolClient,a:Record<string,any>,role:string,input:z.infer<typeof typedSignatureSchema>,authentication:Record<string,unknown>){
 if(a.digest!==input.digest||digest(a.body)!==a.digest)fail('The agreement changed. Review the current document before signing.');
 await db.query('INSERT INTO crm_agent_signatures(id,agreement_id,role,name,document_digest,consent,authentication,signature_image) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[randomUUID(),a.id,role,input.name,a.digest,SIGNING_CONSENT,authentication,png(input.image)]);
}
export async function signAndSend(c:DashboardContext,id:string,input:unknown){const v=typedSignatureSchema.extend({delegate:z.boolean().optional(),releaseTo:z.email().optional()}).parse(input);z.uuid().parse(id);return finance(c,true,async db=>{
 const a=(await db.query('SELECT a.*,i.email FROM crm_agent_agreements a JOIN crm_agent_identities i ON i.id=a.identity_id AND i.workspace_id=a.workspace_id AND i.disabled_at IS NULL WHERE a.workspace_id=$1 AND a.id=$2 FOR UPDATE OF a,i',[c.workspace.id,id])).rows[0];if(!a||a.representative_id!==c.user.id)fail('Only the named company representative can sign this agreement.');
 if(a.status!=='draft')fail('This agreement has already been issued.');if(v.name!==a.representative_name)fail('The signature name must match the named representative.');
 await checkDocument(a.body);
 if(v.releaseTo&&(v.delegate||v.releaseTo!==a.email))fail('Review the exact recipient and choose a single delivery method.');
 if((await db.query("SELECT 1 FROM crm_agent_signatures WHERE agreement_id=$1 AND role='representative'",[id])).rowCount)
  fail('This agreement is already signed. Check its delivery authorization.');
 await signRow(db,a,'representative',v,{method:'authenticated_company_session',userId:c.user.id,email:c.user.email});
 if(v.releaseTo){
  await event(db,c.workspace.id,'agreement_delivery_released',id,c.user.id,{recipient:a.email,digest:a.digest});
  return {id,held:true};
 }
 if(v.delegate){
   const prospect=await db.query(`UPDATE crm_partner_prospects p SET authorized_sender=recruiter_id,
     authorized_email=$3,updated_at=now() WHERE p.workspace_id=$1 AND p.agreement_id=$2
     AND EXISTS(SELECT FROM workspace_memberships m WHERE m.user_id=p.recruiter_id
       AND m.workspace_id=p.workspace_id AND m.status='active' AND m.role IN ('member','owner','admin'))
     RETURNING recruiter_id`,[c.workspace.id,id,a.email]);
   if(!prospect.rowCount||a.kind!=="external_referral")fail("Recruiter unavailable.");
   await event(db,c.workspace.id,"agreement_delivery_authorized",id,c.user.id,{sender:prospect.rows[0].recruiter_id});
   return {id,held:true};
 }
 return issueInvitation(db,c,id,a);
 });}

/** A human can hold a signed document for their own connection. The release
 * is recorded separately from the shared PDF. Lock and recheck it at issue. */
export async function releasedAgreement(c:DashboardContext,input:unknown,issue=false){
 const v=releasedInvitation.parse(input);
 return finance(c,true,async db=>{
  const a=(await db.query(`SELECT a.*,i.email,p.mode FROM crm_agent_agreements a
   JOIN crm_agent_programs p ON p.id=a.program_id AND p.workspace_id=a.workspace_id AND p.approved_at IS NOT NULL
   JOIN crm_agent_identities i ON i.id=a.identity_id AND i.workspace_id=a.workspace_id AND i.disabled_at IS NULL
   JOIN crm_agent_signatures s ON s.agreement_id=a.id AND s.role='representative' AND s.document_digest=a.digest
   JOIN crm_agent_events e ON e.workspace_id=a.workspace_id AND e.target_id=a.id
    AND e.kind='agreement_delivery_released' AND e.actor_id=a.representative_id
    AND e.details->>'recipient'=i.email AND e.details->>'digest'=a.digest
   WHERE a.workspace_id=$1 AND a.id=$2 AND a.representative_id=$3 AND a.status='draft'
    AND a.digest=$4 AND i.email=$5 AND p.mode=$6 FOR UPDATE OF a,i`,
   [c.workspace.id,v.id,c.user.id,v.digest,v.recipient,v.mode])).rows[0];
  if(!a||digest(a.body)!==v.digest)fail('This exact invitation is not released for your account. Check the agreement in Finance.');
  if(issue)await issueInvitation(db,c,a.id,a);
  return {...v,kind:a.kind,legalName:a.fields.legalName,signer:a.fields.signerName};
 });
}

export async function sendAsRecruiter(c:DashboardContext,id:string,email:string){
 z.uuid().parse(id);
 return workTransaction(c,true,async db=>{
  const a=(await db.query(`SELECT a.*,i.email FROM crm_agent_agreements a
    JOIN crm_partner_prospects p ON p.workspace_id=a.workspace_id AND p.agreement_id=a.id
    JOIN crm_agent_identities i ON i.id=a.identity_id AND i.workspace_id=a.workspace_id AND i.partner_id=p.partner_id
    JOIN crm_agent_signatures s ON s.agreement_id=a.id AND s.role='representative' AND s.document_digest=a.digest
    WHERE a.workspace_id=$1 AND a.id=$2 AND a.kind='external_referral' AND a.status='draft'
      AND p.recruiter_id=$3 AND p.authorized_sender=$3 AND p.authorized_email=$4
      AND i.email=$4 AND i.disabled_at IS NULL FOR UPDATE OF a,p,i`,[c.workspace.id,id,c.user.id,email])).rows[0];
  if(!a||digest(a.body)!==a.digest)fail("This invitation is unavailable or already sent. Refresh Partners.");
  return issueInvitation(db,c,id,a);
 });
}

async function mailPrefix(db:PoolClient,programId:string){
 const {mode}=(await db.query('SELECT mode FROM crm_agent_programs WHERE id=$1',[programId])).rows[0];
 return mode==='test'?'[Sandbox] ':'';
}
async function issueInvitation(db:PoolClient,c:DashboardContext,id:string,a:Record<string,any>){
 const prefix=await mailPrefix(db,a.program_id);
 const invite=token();await db.query("UPDATE crm_agent_agreements SET status='sent',invite_hash=$2,expires_at=now()+interval '14 days' WHERE id=$1",[id,digest(invite)]);
 await db.query("UPDATE crm_commercial_documents SET status='reviewed',revision=revision+1 WHERE id=$1",[id]);
 await enqueueMail(db,c.workspace.id,a.identity_id,`agreement-invite:${id}:${digest(invite)}`,{to:a.email,subject:`${prefix}${agreementLabel(a.kind)} ready to review — Tailored Agents`,text:`Review and sign your agreement securely: ${origin()}/sign/${invite}\n\nThis link expires in 14 days. You can download a completed copy after signing. If you prefer paper signing, contact the company representative.`});
 await event(db,c.workspace.id,'agreement_sent',id,c.user.id);return {id};
 }
export async function resendAgreement(c:DashboardContext,id:string){z.uuid().parse(id);return finance(c,true,async db=>{const a=(await db.query('SELECT a.*,i.email FROM crm_agent_agreements a JOIN crm_agent_identities i ON i.id=a.identity_id AND i.workspace_id=a.workspace_id AND i.disabled_at IS NULL WHERE a.workspace_id=$1 AND a.id=$2 FOR UPDATE OF a,i',[c.workspace.id,id])).rows[0];if(!a||!['sent','expired'].includes(a.status))fail('Only an unsigned issued agreement can be resent.');const t=token();await db.query("UPDATE crm_agent_agreements SET status='sent',invite_hash=$2,expires_at=now()+interval '14 days' WHERE id=$1",[id,digest(t)]);await db.query('DELETE FROM crm_agent_sessions WHERE agreement_id=$1',[id]);await db.query('UPDATE crm_agent_auth_challenges SET consumed_at=now() WHERE agreement_id=$1 AND consumed_at IS NULL',[id]);await enqueueMail(db,c.workspace.id,a.identity_id,`agreement-invite:${id}:${digest(t)}`,{to:a.email,subject:`${await mailPrefix(db,a.program_id)}New signing link: ${agreementLabel(a.kind)} — Tailored Agents`,text:`Your replacement signing link: ${origin()}/sign/${t}\nThis link expires in 14 days.`});await event(db,c.workspace.id,'agreement_resent',id,c.user.id);});}
export async function voidAgreement(c:DashboardContext,id:string){z.uuid().parse(id);return finance(c,true,async db=>{const a=(await db.query("UPDATE crm_agent_agreements SET status='void',invite_hash=NULL WHERE workspace_id=$1 AND id=$2 AND status IN ('draft','sent','expired','declined') RETURNING id",[c.workspace.id,id])).rows[0];if(!a)fail('A completed agreement must be replaced by a signed amendment.');await db.query('DELETE FROM crm_agent_sessions WHERE agreement_id=$1',[id]);await event(db,c.workspace.id,'agreement_voided',id,c.user.id);});}
export async function invitation(invite:string){if(!/^[a-f0-9]{64}$/.test(invite))return null;const a=(await getDatabasePool().query("SELECT a.id,a.identity_id,a.workspace_id,a.status,a.expires_at,i.name,i.email FROM crm_agent_agreements a JOIN crm_agent_identities i ON i.id=a.identity_id WHERE a.invite_hash=$1 AND i.disabled_at IS NULL",[digest(invite)])).rows[0];return a&&a.status==='sent'&&a.expires_at>new Date()?a:null;}
export async function requestCode(v:{invite?:string;email?:string;identityId?:string},ip:string){
 const result=await transaction(async db=>{if(!await rateLimit(db,`auth-ip:${digest(ip)}`,20))return {error:'Please wait before requesting another code.'};let identity:Record<string,any>|undefined,agreementId:string|null=null;
  if(v.invite){const a=await invitation(v.invite);if(a){identity=(await db.query('SELECT * FROM crm_agent_identities WHERE id=$1',[a.identity_id])).rows[0];agreementId=a.id;}}
  else if(v.email&&z.email().safeParse(v.email).success){const rows=(await db.query('SELECT * FROM crm_agent_identities WHERE email=$1 AND disabled_at IS NULL ORDER BY created_at LIMIT 20',[v.email.toLowerCase()])).rows;identity=v.identityId?rows.find(r=>r.id===v.identityId):rows[0];}
  if(!identity)return {challengeId:randomUUID()};if(!await rateLimit(db,`auth-id:${identity.id}`))return {error:'Please wait before requesting another code.'};
  const id=randomUUID(),code=String(randomInt(100000,1000000));await db.query("INSERT INTO crm_agent_auth_challenges(id,identity_id,agreement_id,code_hash,expires_at) VALUES($1,$2,$3,$4,now()+interval '10 minutes')",[id,identity.id,agreementId,codeHash(id,code)]);
  await enqueueMail(db,identity.workspace_id,identity.id,`verification:${id}`,{to:identity.email,subject:'Your Tailored Agents verification code',text:`Your verification code is ${code}. It expires in 10 minutes.\nDo not share this code. If you did not request it, you can ignore this message.`});return {challengeId:id};
 });if('error'in result)fail(result.error!);return result;
}
export async function verifyCode(challengeId:string,code:string){z.uuid().parse(challengeId);z.string().regex(/^\d{6}$/).parse(code);const result=await transaction(async db=>{
 const c=(await db.query('SELECT c.*,i.disabled_at FROM crm_agent_auth_challenges c JOIN crm_agent_identities i ON i.id=c.identity_id WHERE c.id=$1 FOR UPDATE OF c',[challengeId])).rows[0];if(!c||c.consumed_at||c.expires_at<=new Date()||c.attempts>=5||c.disabled_at)return null;
 await db.query('UPDATE crm_agent_auth_challenges SET attempts=attempts+1 WHERE id=$1',[c.id]);if(c.code_hash!==codeHash(c.id,code))return null;
 if(c.agreement_id&&!(await db.query("SELECT 1 FROM crm_agent_agreements WHERE id=$1 AND status='sent' AND expires_at>now()",[c.agreement_id])).rowCount)return null;
 const t=token();await db.query('UPDATE crm_agent_auth_challenges SET consumed_at=now() WHERE id=$1',[c.id]);await db.query("INSERT INTO crm_agent_sessions(token_hash,identity_id,agreement_id,expires_at) VALUES($1,$2,$3,now()+interval '8 hours')",[digest(t),c.identity_id,c.agreement_id]);return t;
 });if(!result)fail('The code is invalid or expired. Request a new code if needed.');return result;}
export async function portalSession(raw:string|undefined):Promise<PortalSession|null>{if(!raw||!/^[a-f0-9]{64}$/.test(raw))return null;const s=(await getDatabasePool().query('SELECT s.*,i.workspace_id,i.kind,i.name,i.email FROM crm_agent_sessions s JOIN crm_agent_identities i ON i.id=s.identity_id JOIN workspaces w ON w.id=i.workspace_id AND w.status=\'active\' WHERE s.token_hash=$1 AND s.expires_at>now() AND i.disabled_at IS NULL',[digest(raw)])).rows[0];return s?{identityId:s.identity_id,workspaceId:s.workspace_id,kind:s.kind,name:s.name,email:s.email,agreementId:s.agreement_id,verifiedAt:s.verified_at}:null;}
export async function signingDocument(session:PortalSession,id:string){z.uuid().parse(id);const a=(await getDatabasePool().query(`SELECT id,kind,body,digest,CASE WHEN status='sent' AND expires_at<=now() THEN 'expired' ELSE status END status,
 expires_at,jsonb_build_object('signerName',fields->'signerName') AS fields FROM crm_agent_agreements
 WHERE workspace_id=$1 AND id=$2 AND identity_id=$3 AND status NOT IN ('draft','void')`,[session.workspaceId,id,session.identityId])).rows[0];if(!a||session.agreementId&&session.agreementId!==id)fail('Agreement unavailable.');const artifacts=(await getDatabasePool().query('SELECT id,kind FROM crm_agent_artifacts WHERE agreement_id=$1 AND identity_id=$2',[id,session.identityId])).rows;return {...a,artifacts};}
async function complete(db:PoolClient,a:Record<string,any>){
 const signatures=(await db.query('SELECT * FROM crm_agent_signatures WHERE agreement_id=$1 ORDER BY signed_at,id',[a.id])).rows;
 const pdf=await agreementPdf({id:a.id,body:a.body,digest:a.digest},signatures);await artifact(db,{workspaceId:a.workspace_id,agreementId:a.id,identityId:a.identity_id,kind:'executed_pdf',bytes:pdf.bytes});
 await db.query("UPDATE crm_agent_agreements SET status='completed',completed_at=now() WHERE id=$1",[a.id]);await db.query("UPDATE crm_commercial_documents SET status='executed',revision=revision+1,effective_on=$2,evidence=$3 WHERE id=$1",[a.id,a.fields.effectiveOn,`Native signing complete. Document SHA-256 ${a.digest}; PDF SHA-256 ${pdf.digest}.`]);
 const i=(await db.query('SELECT * FROM crm_agent_identities WHERE id=$1',[a.identity_id])).rows[0];
 await enqueueMail(db,a.workspace_id,i.id,`agreement-complete:${a.id}`,{to:i.email,subject:`${await mailPrefix(db,a.program_id)}${agreementLabel(a.kind)} completed — Tailored Agents`,text:`Your agreement is signed. View and download it from your private portal: ${origin()}/partner-portal\nUse this email address to sign in. You can also finish payment setup there.`});
 const rep=(await db.query('SELECT email FROM "user" WHERE id=$1',[a.representative_id])).rows[0];if(rep)await enqueueMail(db,a.workspace_id,null,`agreement-rep-complete:${a.id}`,{to:rep.email,subject:(await mailPrefix(db,a.program_id))+'Agreement completed',text:`The agreement is complete. View the signed record: ${origin()}/dashboard/finance/agreements/${a.id}`});
 await event(db,a.workspace_id,'agreement_completed',a.id,i.id,{documentDigest:a.digest,pdfDigest:pdf.digest});
}
export async function signAgreement(session:PortalSession,id:string,input:unknown){const v=typedSignatureSchema.parse(input);z.uuid().parse(id);return transaction(async db=>{
 await lock(db,`sign:${id}`);const a=(await db.query('SELECT * FROM crm_agent_agreements WHERE workspace_id=$1 AND id=$2 AND identity_id=$3 FOR UPDATE',[session.workspaceId,id,session.identityId])).rows[0];if(!a||session.agreementId&&session.agreementId!==id)fail('Agreement unavailable.');if(a.status==='completed')return {id};if(a.status!=='sent'||a.expires_at<=new Date())fail('This agreement is no longer available for signing.');if(v.name!==a.fields.signerName)fail('The signature must match the named authorized signer.');
 if(!(await db.query("SELECT 1 FROM crm_agent_signatures WHERE agreement_id=$1 AND role='representative'",[id])).rowCount)fail('The company representative must sign first.');
 await signRow(db,a,'counterparty',v,{method:'email_code',email:session.email,verifiedAt:session.verifiedAt.toISOString()});await complete(db,a);return {id};
 });}
export async function declineAgreement(session:PortalSession,id:string){z.uuid().parse(id);return transaction(async db=>{if(session.agreementId&&session.agreementId!==id)fail('Agreement unavailable.');const r=await db.query("UPDATE crm_agent_agreements SET status='declined' WHERE workspace_id=$1 AND id=$2 AND identity_id=$3 AND status='sent' RETURNING id",[session.workspaceId,id,session.identityId]);if(!r.rowCount)fail('Agreement unavailable.');await event(db,session.workspaceId,'agreement_declined',id,session.identityId);});}
export async function readArtifact(session:PortalSession,id:string){z.uuid().parse(id);const a=(await getDatabasePool().query('SELECT * FROM crm_agent_artifacts WHERE workspace_id=$1 AND identity_id=$2 AND id=$3',[session.workspaceId,session.identityId,id])).rows[0];if(!a||session.agreementId&&a.agreement_id!==session.agreementId||a.key_id!==keyId())fail('Document unavailable.');const bytes=unseal(a.ciphertext);if(digest(bytes)!==a.digest)fail('Document integrity verification failed.');return {bytes,kind:a.kind};}
export async function uploadTaxDocument(session:PortalSession,bytes:Uint8Array){if(session.agreementId||session.kind==='customer')fail('Sign in to the recipient portal to upload tax documentation.');if(bytes.length>8_000_000||Buffer.from(bytes.subarray(0,5)).toString()!=='%PDF-')fail('Upload a PDF up to 8 MB.');return transaction(async db=>{const id=await artifact(db,{workspaceId:session.workspaceId,identityId:session.identityId,kind:'tax_document',bytes});await db.query("UPDATE crm_agent_payees SET tax_status='review' WHERE identity_id=$1",[session.identityId]);await event(db,session.workspaceId,'tax_document_uploaded',id,session.identityId);return {id};});}
export async function recordPaperAgreement(c:DashboardContext,id:string,bytes:Uint8Array,evidence:string){z.uuid().parse(id);z.string().min(20).max(4000).parse(evidence);if(Buffer.from(bytes.subarray(0,5)).toString()!=='%PDF-')fail('Upload the signed PDF.');return finance(c,true,async(db,role)=>{if(!['owner','admin'].includes(role))fail('An owner must verify paper signature evidence.');const a=(await db.query('SELECT * FROM crm_agent_agreements WHERE workspace_id=$1 AND id=$2 FOR UPDATE',[c.workspace.id,id])).rows[0];if(!a||!['draft','sent'].includes(a.status))fail('Choose an unsigned current agreement.');
 if(bytes.length>8_000_000)fail('Signed PDFs must be 8 MB or smaller.');
 const paper=await PDFDocument.load(bytes,{updateMetadata:false}).catch(()=>null);
 if(!paper||!paper.getPageCount())fail('Upload a readable, unencrypted PDF containing the signed pages.');
 await artifact(db,{workspaceId:c.workspace.id,agreementId:id,identityId:a.identity_id,kind:'paper_agreement',bytes});await db.query('INSERT INTO crm_agent_signatures(id,agreement_id,role,name,document_digest,consent,authentication) VALUES($1,$2,\'paper_evidence\',$3,$4,$5,$6)',[randomUUID(),id,c.user.name,a.digest,'Staff verified both parties signed the exact agreement.',{method:'reviewed_paper',userId:c.user.id,evidence,paperDigest:digest(bytes),reviewedOn:businessDateKey()}]);await complete(db,a);});}
