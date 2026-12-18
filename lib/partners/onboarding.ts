import "server-only";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import type {DashboardContext} from "@/lib/dashboard/data";
import {activeTeammate,workTransaction} from "@/lib/relationships/transactions";
import {finance,insertAgreement,insertIdentity} from "@/lib/revenue-share/service";
import {event,fail,lock} from "@/lib/revenue-share/core";
import {identityInput,agreementInput} from "@/lib/revenue-share/contract";

const field=z.string().trim().max(300);
const contact=z.object({id:z.uuid(),revision:z.string(),name:field.min(2),email:z.email().toLowerCase(),
  organization:field,phone:field,address:z.string().trim().max(1000),title:field});

export async function saveProspect(c:DashboardContext,input:unknown,prepare:boolean){
  const v=contact.parse(input),ws=c.workspace.id;
  return (prepare?finance:workTransaction)(c,true,async(db,role)=>{
    const p=(await db.query(`SELECT p.*,p.xmin::text AS revision,a.status FROM crm_partner_prospects p
      LEFT JOIN crm_agent_agreements a ON a.id=p.agreement_id AND a.workspace_id=p.workspace_id
      WHERE p.workspace_id=$1 AND p.id=$2 FOR UPDATE OF p`,[ws,v.id])).rows[0];
    if(!p||p.revision!==v.revision||p.agreement_id&&p.status!=="void")fail("This prospect changed. Refresh Partners.");
    if(!prepare&&p.recruiter_id!==c.user.id&&!["owner","admin"].includes(role)&&
      !(await db.query("SELECT FROM crm_finance_access WHERE workspace_id=$1 AND user_id=$2 AND permission='manage'",[ws,c.user.id])).rowCount)
      fail("Prospect unavailable.");
    await db.query(`UPDATE crm_partner_prospects SET name=$2,organization=$3,phone=$4,email=$5,address=$6,
      title=$7,submitted_at=now(),updated_at=now() WHERE id=$1`,[v.id,v.name,v.organization,v.phone,v.email,v.address,v.title]);
    await event(db,ws,"partner_details_submitted",p.id,c.user.id);
    if(!prepare)return null;
    const form=z.object({programId:z.uuid(),partnerId:z.string().optional(),representativeLegalName:field,
      representativeTitle:field,scope:z.string(),cancellation:z.string(),taxEvidence:z.string(),effectiveOn:z.string()}).parse(input);
    const program=(await db.query("SELECT id FROM crm_agent_programs WHERE workspace_id=$1 AND mode='live' AND approved_at IS NOT NULL ORDER BY version DESC LIMIT 1 FOR SHARE",[ws])).rows[0];
    if(!program||program.id!==form.programId)fail("Review the current approved live program first.");
    await activeTeammate(db,c,p.recruiter_id);
    await lock(db,"partner-contact:"+ws+":"+v.email);
    let partnerId=form.partnerId||p.partner_id;
    if(partnerId){
      z.uuid().parse(partnerId);
      if(!(await db.query("SELECT FROM crm_referral_partners WHERE workspace_id=$1 AND id=$2 FOR UPDATE",[ws,partnerId])).rowCount)
        fail("Choose an existing partner in this workspace.");
    }else{
      if((await db.query("SELECT FROM crm_referral_partners WHERE workspace_id=$1 AND lower(name)=lower($2) AND lower(organization)=lower($3)",[ws,v.name,v.organization])).rowCount)
        fail("A matching partner exists. Select their record before continuing.");
      partnerId=randomUUID();
      await db.query("INSERT INTO crm_referral_partners(id,workspace_id,name,organization,created_by) VALUES($1,$2,$3,$4,$5)",[partnerId,ws,v.name,v.organization,c.user.id]);
    }
    const matches=(await db.query(`SELECT * FROM crm_agent_identities WHERE workspace_id=$1 AND kind='partner'
      AND (partner_id=$2 OR email=$3) FOR UPDATE`,[ws,partnerId,v.email])).rows;
    if(matches.length>1||matches.some(i=>i.disabled_at||i.email!==v.email||i.partner_id!==partnerId))
      fail("Signing contact conflict. Check the existing partner and signer email in Finance.");
    const identity=matches[0]??await insertIdentity(db,c,identityInput.parse({
      requestId:randomUUID(),kind:"partner",entityId:partnerId,name:v.name,email:v.email
    }));
    if((await db.query(`SELECT FROM crm_agent_agreements a JOIN crm_agent_programs g ON g.id=a.program_id
      WHERE a.workspace_id=$1 AND a.identity_id=$2 AND g.mode='live' AND a.status NOT IN ('void','declined')`,[ws,identity.id])).rowCount)
      fail("This partner already has a live agreement. Review it in Finance.");
    const agreement=await insertAgreement(db,c,agreementInput.parse({
      requestId:randomUUID(),programId:program.id,identityId:identity.id,kind:"external_referral",
      representativeId:c.user.id,representativeLegalName:form.representativeLegalName,representativeTitle:form.representativeTitle,
      fields:{legalName:v.organization||v.name,address:v.address,signerName:v.name,signerTitle:v.title,
        effectiveOn:form.effectiveOn,scope:form.scope,cancellation:form.cancellation,taxEvidence:form.taxEvidence}
    }));
    await db.query(`UPDATE crm_partner_prospects SET agreement_id=$2,partner_id=$3,authorized_email=NULL,
      authorized_sender=NULL,updated_at=now() WHERE id=$1`,[v.id,agreement.id,partnerId]);
    return agreement.id as string;
  });
}
