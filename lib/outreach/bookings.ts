import "server-only";
import {createHash} from "node:crypto";
import {z} from "zod";
import {lockCalendar,requireOpenSlot,availableSlots} from "@/lib/booking/calendar";
import type {DashboardContext} from "@/lib/dashboard/data";
import {getDatabasePool,insertAuditLog} from "@/lib/dashboard/db";
import {authorizeSales} from "@/lib/sales/data";
import {salesTransaction} from "@/lib/sales/service";
import {CARD_WORKSPACE} from "@/lib/smart-cards/types";
import {CardError} from "@/lib/smart-cards/http";
import {checkCall, linkSchema, respondent} from "./results";
import {outreachProspect} from "../partners/prospects";
import {outcomes,canBookOutcome,isPartnerOutcome} from "./outcomes";
import {normalizePhone} from "@/lib/sales/import";

const profileSchema=z.enum(["austin","jeffrey"]);
const inputSchema=z.object({
  member:z.uuid(),request:z.uuid(),slot:z.uuid(),profile:profileSchema,kind:z.enum(["visit","call"]),
  person:z.string().trim().max(300),phone:z.string().trim().max(50),address:z.string().trim().max(200),
  note:z.string().trim().max(2000),
  partnerMeeting:z.literal("on").optional(),
  wrap:linkSchema.extend({outcome:z.enum(outcomes),note:z.string().trim().max(4000),phone:z.string().max(50),revision:z.string()}).optional(),
});

export async function outreachTimes(c:DashboardContext,profile:string,day:string){
  await authorizeSales(c,true);
  if(c.workspace.id!==CARD_WORKSPACE)throw new CardError("The team calendar is unavailable here.");
  return availableSlots(profileSchema.parse(profile),undefined,day || undefined);
}

export async function bookOutreach(c:DashboardContext,raw:unknown){
  const v=inputSchema.parse(raw);
  const phone=normalizePhone(v.phone);
  if(v.kind==="visit" && !v.address)throw new CardError("Enter the meeting address.");
  if((v.kind==="call" || v.phone) && !phone)throw new CardError("Enter a valid contact phone.");
  if(c.workspace.id!==CARD_WORKSPACE)throw new CardError("The team calendar is unavailable here.");
  const hash=createHash("sha256").update(JSON.stringify(v)).digest("hex");
  return salesTransaction(c,async db=>{
    const ws=c.workspace.id;
    await lockCalendar(db,ws);
    const previous=(await db.query("SELECT id,outreach_request_hash,status FROM booking_slots WHERE workspace_id=$1 AND outreach_request_id=$2",[ws,v.request])).rows[0];
    if(previous){
      if(previous.outreach_request_hash!==hash || previous.status!=="booked")throw new CardError("The previous booking changed. Refresh before booking again.",409);
      return previous.id as string;
    }
    const row=(await db.query("SELECT details,xmin::text AS revision FROM outreach_members WHERE workspace_id=$1 AND id=$2 FOR UPDATE",[ws,v.member])).rows[0];
    if(!row)throw new CardError("This outreach entry is unavailable.",404);
    if(v.wrap){
      const {outcome,phone:called,revision}=v.wrap;
      if(revision!==row.revision)throw new CardError("This contact changed. Refresh and review before booking.",409);
      if(!canBookOutcome(outcome) ||
         (called && ![row.details.phone,row.details.ownerPhone,row.details.alternatePhone].includes(called)))
        throw new CardError("Check the call outcome and selected number.");
      if(!await checkCall(db,c,v.member,called,v.wrap.callId))throw new CardError("This call changed or already has a result.",409);
    }
    const existing=await db.query("SELECT id FROM booking_slots WHERE workspace_id=$1 AND outreach_member_id=$2 AND status='booked' AND ends_at>now()",[ws,v.member]);
    if(existing.rowCount)throw new CardError("This contact already has an upcoming appointment. Refresh to see it.",409);
    const slot=await requireOpenSlot(db,v.slot,v.profile);
    const who=row.details.businessName || v.person || row.details.contactName || phone || "Outreach contact";
    const partner=v.wrap?isPartnerOutcome(v.wrap.outcome):v.partnerMeeting==="on";
    const title=((partner?"Referral partner · ":"")+(v.kind==="visit"?"On-site visit":"Phone appointment")+" · "+who).slice(0,120);
    await db.query(`UPDATE booking_slots SET status='booked',event_title=$3,event_kind='appointment',event_location=$4,
      event_notes=$5,outreach_contact=$6,outreach_phone=$7,outreach_member_id=$8,outreach_request_id=$9,outreach_request_hash=$10,
      updated_at=now() WHERE workspace_id=$1 AND id=$2`,[ws,slot.id,title,v.kind==="visit"?v.address:"By phone",v.note,v.person,phone,v.member,v.request,hash]);
    await db.query("UPDATE outreach_members SET worked_at=now(),callback_at=NULL,assigned_user_id=$3,outcome='Meeting booked' WHERE workspace_id=$1 AND id=$2",[ws,v.member,c.user.id]);
    await db.query("INSERT INTO outreach_attempts(member_id,actor_user_id,event_key,outcome,note,phone,booking_id,internal_test) VALUES($1,$2,$3,$8,$4,$5,$6,$7)",[v.member,c.user.id,"book:"+slot.id,v.note,phone,slot.id,!!v.wrap?.internal,partner?"Partner meeting booked":"Meeting booked"]);
    if(v.wrap)await db.query("INSERT INTO outreach_attempts(member_id,actor_user_id,event_key,outcome,note,phone,source_call_id,answered_by,booking_id,internal_test) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [v.member,c.user.id,"wrap:booking:"+v.request,partner?"Partner next step agreed":v.wrap.outcome,v.wrap.note || null,v.wrap.phone || null,v.wrap.callId,respondent(v.wrap.outcome,v.wrap.answeredBy),slot.id,!!v.wrap.internal]);
    if(partner&&!v.wrap?.internal)await outreachProspect(db,c,v.member,true);
    await insertAuditLog(db,{workspaceId:ws,actorUserId:c.user.id,action:"outreach.booked",targetType:"booking_slot",targetId:slot.id,metadata:{memberId:v.member,profile:v.profile}});
    return slot.id;
  });
}

export async function outreachReport(workspace:string,list:string,member?:string){
  const db=getDatabasePool();
  const [totals,appointments]=await Promise.all([
    db.query<{attempted:number;owners:number;due:number;booked:number}>(`WITH entries AS (
      SELECT m.id,m.contact_id,m.callback_at,coalesce(m.business_id::text,nullif(lower(trim(m.details->>'businessName')),''),m.id::text) business
      FROM outreach_members m WHERE m.workspace_id=$1 AND m.list_id=$2)
      SELECT count(DISTINCT business) FILTER(WHERE EXISTS(SELECT 1 FROM outreach_attempts a WHERE a.member_id=e.id AND (a.call_id IS NOT NULL OR a.event_key LIKE 'wrap:%')))::int attempted,
      count(DISTINCT coalesce(contact_id,id)) FILTER(WHERE EXISTS(SELECT 1 FROM outreach_attempts a WHERE a.member_id=e.id AND (a.outcome='Reached owner' OR a.answered_by='Owner')))::int owners,
      count(*) FILTER(WHERE callback_at<=now())::int due,
      (SELECT count(*)::int FROM booking_slots s JOIN entries m ON m.id=s.outreach_member_id WHERE s.workspace_id=$1 AND s.status='booked') booked FROM entries e`,[workspace,list]),
    db.query<{id:string;person:string;starts:string;location:string;status:string;title:string;upcoming:boolean}>(`SELECT s.id,p.display_name person,s.starts_at::text starts,s.event_location location,s.status,(s.status='booked' AND s.ends_at>now()) upcoming,s.event_title title
      FROM booking_slots s JOIN smart_card_profiles p ON p.workspace_id=s.workspace_id AND p.slug=s.profile_slug
      WHERE s.workspace_id=$1 AND s.outreach_member_id=$2 ORDER BY (s.status='booked' AND s.ends_at>now()) DESC,s.starts_at DESC LIMIT 1`,[workspace,member || null])
  ]);
  return {totals:totals.rows[0],appointment:appointments.rows[0] || null};
}
