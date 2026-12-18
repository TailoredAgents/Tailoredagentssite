import "server-only";
import {createHash} from "node:crypto";
import type {PoolClient} from "pg";
import type {DashboardContext} from "@/lib/dashboard/data";
import {workTransaction} from "@/lib/relationships/transactions";
import {fail} from "@/lib/revenue-share/core";
import {authorizedSources,scopes} from "@/lib/conversations/access";
import {getConversationRecipient} from "@/lib/conversations/recipients";
import {authorizeInbox} from "@/lib/inbox/data";

type Details={name:string;organization:string;email:string;phone:string;address:string;title:string};
async function add(db:PoolClient,c:DashboardContext,key:string,source:"Outreach"|"Inbox",d:Details,next:boolean){
  // A shared phone or display name alone cannot identify a signing contact.
  const hash=createHash("sha256").update(key).digest("hex");
  const result=await db.query(`INSERT INTO crm_partner_prospects AS p
    (workspace_id,recruiter_id,source_key,source,name,organization,email,phone,address,title,next_step)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
    ON CONFLICT(workspace_id,source_key) DO UPDATE SET
      next_step=p.next_step OR excluded.next_step,updated_at=now()
    RETURNING id,recruiter_id`,[c.workspace.id,c.user.id,hash,source,d.name,d.organization,d.email.toLowerCase(),d.phone,d.address,d.title,next]);
  const row=result.rows[0];
  return row.recruiter_id===c.user.id?row.id as string:null;
}

export async function outreachProspect(db:PoolClient,c:DashboardContext,member:string,next:boolean){
  const row=(await db.query(`SELECT m.contact_id,m.details,m.identity_key,p.name,p.email,p.phone,p.title
    FROM outreach_members m LEFT JOIN contacts p ON p.workspace_id=m.workspace_id AND p.id=m.contact_id
    WHERE m.workspace_id=$1 AND m.id=$2`,[c.workspace.id,member])).rows[0];
  if(!row)fail("Contact unavailable.");
  const d=row.details;
  return add(db,c,row.contact_id?"contact:"+row.contact_id:"outreach:"+row.identity_key,"Outreach",{
    name:row.name||d.contactName||d.ownerName||"",organization:d.businessName||"",
    email:row.email||d.email||"",phone:row.phone||d.phone||d.ownerPhone||d.alternatePhone||"",
    address:d.address||"",title:row.title||d.role||""
  },next);
}

export async function directoryProspect(c:DashboardContext,kind:string,id:string){
  await authorizeInbox(c,true);
  const recipient=await getConversationRecipient(c,kind,id);
  if(!recipient)fail("Contact unavailable.");
  return workTransaction(c,true,db=>add(db,c,kind+":"+id,"Inbox",{
    name:recipient.name,organization:recipient.businessName||"",email:recipient.email||"",
    phone:recipient.phone||"",title:"",address:""
  },false));
}

export async function inboxProspect(c:DashboardContext,id:string,d:Details){
  await authorizeInbox(c,true);
  return workTransaction(c,true,async db=>{
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",["unified-work:"+c.workspace.id]);
    if(!(await authorizedSources(c,await scopes(c),id)).length)fail("Conversation unavailable.");
    const row=(await db.query(`SELECT t.contact_id,t.lead_id,p.name,p.email,p.phone,p.title,b.name AS organization
      FROM crm_conversations t LEFT JOIN contacts p ON p.id=t.contact_id AND p.workspace_id=t.workspace_id
      LEFT JOIN crm_businesses b ON b.id=t.business_id AND b.workspace_id=t.workspace_id
      WHERE t.workspace_id=$1 AND t.id=$2 AND t.deleted_at IS NULL AND t.merged_into_id IS NULL`,[c.workspace.id,id])).rows[0];
    if(!row)fail("Conversation unavailable.");
    return add(db,c,row.contact_id?"contact:"+row.contact_id:row.lead_id?"lead:"+row.lead_id:"inbox:"+id,"Inbox",{
      name:row.name||d.name,organization:row.organization||d.organization,email:row.email||d.email,
      phone:row.phone||d.phone,address:"",title:row.title||""
    },false);
  });
}

export type Prospect=Details & {
  id:string;recruiter:string;mine:boolean;source:string;next_step:boolean;submitted:boolean;
  agreement_id:string|null;status:string|null;ready:boolean;linked:boolean;revision:string;
  recruiterAgreement:string|null;destination:string|null;delivery:string|null;
};

export async function prospects(c:DashboardContext){
  return workTransaction(c,false,async (db,role)=>{
    const manage=["owner","admin"].includes(role)||!!(await db.query(
      "SELECT 1 FROM crm_finance_access WHERE workspace_id=$1 AND user_id=$2 AND permission='manage'",[c.workspace.id,c.user.id])).rowCount;
    const rows=(await db.query<Prospect>(`SELECT p.id,p.name,p.organization,p.email,p.phone,p.address,p.title,
      p.source,p.next_step,p.xmin::text AS revision,p.submitted_at IS NOT NULL AS submitted,
      u.name AS recruiter,p.recruiter_id=$2 AS mine,p.agreement_id,a.status,
      p.authorized_sender=$2 AND p.authorized_email=i.email AND a.status='draft' AS ready,
      p.authorized_email AS destination,
      (SELECT status FROM crm_agent_outbox WHERE workspace_id=p.workspace_id
       AND dedupe_key='agreement-invite:'||a.id::text||':'||a.invite_hash) AS delivery,
      EXISTS(SELECT FROM crm_agent_recruitments r WHERE r.workspace_id=p.workspace_id AND r.partner_agreement_id=a.id) AS linked,
      CASE WHEN $3 AND a.status='completed' THEN (
       SELECT CASE WHEN count(*)=1 THEN min(r.id::text) END FROM crm_agent_agreements r
       JOIN crm_agent_identities j ON j.id=r.identity_id AND j.workspace_id=r.workspace_id
       WHERE r.workspace_id=p.workspace_id AND r.program_id=a.program_id AND j.user_id=p.recruiter_id
       AND j.disabled_at IS NULL AND r.kind='internal_commission' AND r.status='completed'
       AND NOT EXISTS(SELECT FROM crm_agent_departures WHERE identity_id=j.id)
      ) END AS "recruiterAgreement"
      FROM crm_partner_prospects p LEFT JOIN "user" u ON u.id=p.recruiter_id
      LEFT JOIN crm_agent_agreements a ON a.workspace_id=p.workspace_id AND a.id=p.agreement_id
      LEFT JOIN crm_agent_identities i ON i.workspace_id=p.workspace_id AND i.id=a.identity_id
      WHERE p.workspace_id=$1 AND ($3 OR ($4 AND p.recruiter_id=$2))
      ORDER BY p.updated_at DESC`,[c.workspace.id,c.user.id,manage,role!=="viewer"])).rows;
    const program=manage?(await db.query<{id:string;version:number}>(`SELECT id,version FROM crm_agent_programs
      WHERE workspace_id=$1 AND mode='live' AND approved_at IS NOT NULL ORDER BY version DESC LIMIT 1`,[c.workspace.id])).rows[0]:null;
    return {rows,manage,program};
  });
}
