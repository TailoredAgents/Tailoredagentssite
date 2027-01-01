import "server-only";
import {createHash,randomUUID} from "node:crypto";
import type {PoolClient} from "pg";
import type {DashboardContext} from "@/lib/dashboard/data";
import {z} from "zod";
import {easternInputCandidates} from "@/lib/time";
import {salesTransaction,SalesInputError,linkOutreachDeal} from "@/lib/sales/service";
import {outreachProspect} from "../partners/prospects";
import {checkCall,linkSchema,respondent} from "./results";
import {outcomes,canScheduleCallback,canBookOutcome} from "./outcomes";

export async function checkContactable(db:PoolClient,ws:string,m:{outcome:string;wrong_phones:string[]},phone:string|null) {
  if(m.outcome==="Do not contact" || (phone && (m.wrong_phones.includes(phone) ||
    (await db.query("SELECT 1 FROM crm_channel_preferences WHERE workspace_id=$1 AND channel='call' AND normalized_address=$2 AND status='blocked'",[ws,phone])).rowCount)))
    throw new SalesInputError("This number is unavailable. Check contact preferences.");
}

export async function linkPartner(db:PoolClient,c:DashboardContext,id:string,next:boolean) {
  const linked=(await db.query("SELECT partner_prospect_id FROM outreach_members WHERE workspace_id=$1 AND id=$2",[c.workspace.id,id])).rows[0];
  const prospect=linked.partner_prospect_id||await outreachProspect(db,c,id,next);
  const update=await db.query(`UPDATE crm_partner_prospects SET next_step=next_step OR $4,updated_at=now()
    WHERE workspace_id=$1 AND id=$2 AND recruiter_id=$3`,[c.workspace.id,prospect,c.user.id,next]);
  if(!update.rowCount)throw new SalesInputError("A teammate owns this referral. Ask Finance to review.");
  await db.query("UPDATE outreach_members SET partner_prospect_id=$3 WHERE workspace_id=$1 AND id=$2",[c.workspace.id,id,prospect]);
  return prospect as string;
}

export async function syncCallback(db:PoolClient,c:DashboardContext,m:{id:string;callback_task_id:string|null;opportunity_id:string|null},due?:string,note=""){
  const ws=c.workspace.id;
  if(m.callback_task_id)await db.query(`UPDATE crm_tasks SET status='cancelled',updated_at=now() WHERE workspace_id=$1 AND id=$2
    AND opportunity_id=$3 AND owner_user_id=$4 AND kind='follow_up' AND status='open'`,[ws,m.callback_task_id,m.opportunity_id,c.user.id]);
  let task=null;
  if(due && m.opportunity_id){
    task=randomUUID();
    const saved=await db.query(`INSERT INTO crm_tasks(id,workspace_id,opportunity_id,owner_user_id,title,due_at,notes)
      SELECT $1,$2,id,$3,'Outreach callback',$4,$5 FROM crm_opportunities WHERE workspace_id=$2 AND id=$6 AND owner_user_id=$3
      AND stage NOT IN ('won','lost','archived')`,[task,ws,c.user.id,due,note,m.opportunity_id]);
    if(!saved.rowCount)throw new SalesInputError("Review the linked deal and owner first.");
  }
  if(task || m.callback_task_id)await db.query("UPDATE outreach_members SET callback_task_id=$3 WHERE workspace_id=$1 AND id=$2",[ws,m.id,task]);
}

export async function recordOutcome(context:DashboardContext, form: FormData):Promise<{error:string;href?:string}> {
  const field = (key:string) => String(form.get(key) ?? "").trim();
  const outcome = field("outcome"), rawTime = field("callback"), phone = field("phone"), note = field("note");
  const times = rawTime ? easternInputCandidates(rawTime) : [];
  if (!outcomes.some(value=>value===outcome) || note.length>4000 || !z.uuid().safeParse(field("requestId")).success)
    return {error:"Choose a result and keep the note under 4,000 characters."};
  if ((outcome==="Callback requested"&&!rawTime)||rawTime && (times.length!==1 || Date.parse(times[0])<=Date.now() || !canScheduleCallback(outcome)))
    return {error:"Choose a future, unambiguous Eastern callback time for a contactable outcome."};
  return salesTransaction(context,async db=>{
    const ws=context.workspace.id, actor=context.user.id, id=field("id");
    const member=(await db.query(`SELECT *,xmin::text AS revision FROM outreach_members WHERE workspace_id=$1 AND id::text=$2 FOR UPDATE`,[ws,id])).rows[0];
    if (!member) return {error:"This contact is unavailable."};
    if(member.assigned_user_id && member.assigned_user_id!==actor)return {error:"This contact belongs to a teammate."};
    const receipt=()=>{
      if(field("internal")!=="on"){
        if(outcome==="Client interested" && member.opportunity_id)return {error:"",href:"/dashboard/sales/"+member.opportunity_id};
        if(["Partner interested","Partner next step agreed"].includes(outcome)&&member.partner_prospect_id)
          return {error:"",href:"/dashboard/partners?focus="+member.partner_prospect_id+"#prospect-"+member.partner_prospect_id};
      }
      return {error:""};
    };
    const key="wrap:"+actor+":"+field("requestId");
    const fingerprint=createHash("sha256").update(JSON.stringify(["id","revision","outcome","phone","callId","answeredBy","internal","note","callback"].map(field))).digest("hex");
    const prior=(await db.query("SELECT member_id,request_hash FROM outreach_attempts WHERE actor_user_id=$1 AND event_key=$2",[actor,key])).rows[0];
    if(prior)return prior.member_id===id && prior.request_hash===fingerprint?receipt():{error:"This request was already used for a different result."};
    if(member.outcome==="Do not contact" && outcome!=="Do not contact")return {error:"This contact opted out."};
    if(member.revision!==field("revision")) return {error:"A teammate updated this entry. Refresh and review their result before saving."};
    const numbers=[member.details.phone,member.details.ownerPhone,member.details.alternatePhone].filter(Boolean);
    if ((phone && !numbers.includes(phone)) || (!phone && (["Wrong number","Do not contact"].includes(outcome) || (numbers.length && (canBookOutcome(outcome)||times.length)))))
      return {error:"Choose a saved phone number for this result."};
    const link=linkSchema.parse({callId:field("callId")||undefined,answeredBy:field("answeredBy")||undefined,internal:field("internal")==="on"});
    if(!await checkCall(db,context,id,phone,link.callId))return {error:"This call changed or already has a result. Review its history before saving."};
    if(!link.internal && (canBookOutcome(outcome)||times.length))await checkContactable(db,ws,member,phone);
    if(!link.internal && outcome==="Client interested")member.opportunity_id=await linkOutreachDeal(db,context,id,key,note);
    if(!link.internal && ["Partner interested","Partner next step agreed"].includes(outcome))
      member.partner_prospect_id=await linkPartner(db,context,id,outcome==="Partner next step agreed");
    if(!link.internal)await syncCallback(db,context,member,times[0],note);
    if(outcome==="Do not contact") await db.query(`INSERT INTO crm_channel_preferences(workspace_id,channel,normalized_address,status,evidence,actor_user_id)
      SELECT $1,c,$2,'blocked','Do not contact requested during outreach',$3 FROM unnest(ARRAY['call','sms']) c
      ON CONFLICT(workspace_id,channel,normalized_address) DO UPDATE SET status='blocked',evidence=EXCLUDED.evidence,actor_user_id=$3,updated_at=now()`,[ws,phone,actor]);
    await db.query(`UPDATE outreach_members SET assigned_user_id=$2,outcome=$3,callback_at=$4,worked_at=now(),
      wrong_phones=CASE WHEN $3='Wrong number' AND NOT ($5=ANY(wrong_phones)) THEN array_append(wrong_phones,$5) ELSE wrong_phones END WHERE id=$1`,
      [id,actor,outcome,times[0] || null,phone]);
    await db.query("INSERT INTO outreach_attempts(member_id,actor_user_id,event_key,outcome,note,phone,source_call_id,answered_by,callback_due,internal_test,request_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",[id,actor,key,outcome,note || null,phone || null,link.callId,respondent(outcome,link.answeredBy),times[0]||null,!!link.internal,fingerprint]);
    return receipt();
  });
}
