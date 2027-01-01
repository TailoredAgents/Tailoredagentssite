import "server-only";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {businessDateKey} from "@/lib/time";
import {getDatabasePool} from "@/lib/dashboard/db";
import {authorizeSales,SalesAccessError} from "@/lib/sales/data";
import {SalesInputError} from "@/lib/sales/service";
import {CardError} from "@/lib/smart-cards/http";
import {lineAccess,VoiceAccessError} from "@/lib/voice/data";
import {outreachTimes,bookOutreach} from "@/lib/outreach/bookings";
import {recordOutcome} from "@/lib/outreach/handoff";
import {followUpDraft} from "@/lib/outreach/draft";
import {saveProspect} from "@/lib/partners/onboarding";
import {assistantSmsSchema,smsReview,executeSms} from "../sms";
import {AssistantError,type AssistantScope} from "../config";
import type {Principal} from "../oauth";
import type {ReadTool} from "./reads";
import type {ChangeTool} from "./changes";

const read:AssistantScope[]=["operations:read","conversations:read"];
const write:AssistantScope[]=[...read,"operations:write"];
export const interactiveVision=(p:Principal)=>p.context.role!=="viewer"&&(
  (p.clientId==="ta_native_dashboard"&&!!p.sessionId)||
  (p.clientId==="ta_native_background"&&p.authority==="background"));
const unavailable=()=>new AssistantError("outreach_changed","Open the correct contact in Outreach and check the latest call, assignment and appointment.",409);
const host=z.enum(["austin","jeffrey"]);
const lookup=z.object({
  member:z.uuid().optional(),callId:z.uuid().optional(),
  name:z.string().trim().min(2).max(200).optional(),recent:z.literal(true).optional()
}).strict();
const target=z.object({member:z.uuid(),revision:z.string().regex(/^\d+$/),callId:z.uuid().optional()}).strict();
const log=target.extend({
  outcome:z.enum(["Client interested","Partner interested","Partner next step agreed","Callback requested","Not interested","Partner offer declined","Do not contact"]),
  note:z.string().trim().max(4000),callback:z.string().max(20).optional(),
  phone:z.string().max(50).optional()
});
const appointment=target.extend({
  profile:host,slot:z.uuid(),startsAt:z.iso.datetime(),endsAt:z.iso.datetime(),
  kind:z.enum(["call","visit"]),purpose:z.enum(["client","partner"]),
  phone:z.string().max(50),note:z.string().trim().max(2000),agreed:z.literal(true),
  previous:z.object({id:z.uuid(),version:z.string()}).strict().optional()
});
const textMessage=target.extend({...assistantSmsSchema.shape,draftVersion:z.string().min(1),requested:z.literal(true)}).strict();
const submit=target.extend({prospect:z.uuid(),prospectRevision:z.string(),confirmedEmail:z.email()});
const profileLink=(id:string)=>"/dashboard/partners?focus="+id+"#prospect-"+id;
async function check(p:Principal){
  if(!interactiveVision(p)||!read.every(s=>p.scopes.includes(s)))throw unavailable();
  await authorizeSales(p.context,true);
}
async function resolve(p:Principal,v:z.infer<typeof lookup>){
  await check(p);
  if(!v.member&&!v.recent&&!v.name&&!v.callId)throw unavailable();
  const c=p.context,db=getDatabasePool();
  const rows=(await db.query(`SELECT m.id,m.list_id,m.xmin::text revision,m.details,m.wrong_phones,m.outcome,
      (SELECT id FROM crm_opportunities WHERE id=m.opportunity_id AND workspace_id=m.workspace_id AND owner_user_id=$2) opportunity_id,m.partner_prospect_id,
      a.matches,a.call_id,a.phone,a.line_id,a.ended_at,a.wrapped,a.linked_booking,a.internal_test
    FROM outreach_members m
    LEFT JOIN LATERAL (
      SELECT count(*) OVER() matches,h.call_id,h.phone,v.line_id,v.ended_at,r.id IS NOT NULL wrapped,r.booking_id linked_booking,(coalesce(r.internal_test,false) OR coalesce(h.internal_test,false)) internal_test
      FROM outreach_attempts h JOIN voice_calls v ON v.id=h.call_id AND v.actor_user_id=h.actor_user_id
      JOIN voice_conversations t ON t.id=v.voice_conversation_id AND t.deleted_at IS NULL
      LEFT JOIN outreach_attempts r ON r.source_call_id=v.id AND r.member_id=m.id AND r.actor_user_id=$2
      WHERE h.member_id=m.id AND h.actor_user_id=$2 AND v.workspace_id=$1 AND v.direction='outbound'
      AND v.to_phone=h.phone AND h.tracking_started AND v.ended_at BETWEEN now()-interval '24 hours' AND now()
      AND ($4::uuid IS NULL OR v.id=$4)
      ORDER BY v.ended_at DESC LIMIT 1
    ) a ON true
    WHERE m.workspace_id=$1 AND (m.assigned_user_id IS NULL OR m.assigned_user_id=$2)
      AND ($3::uuid IS NULL OR m.id=$3)
      AND ($5::text IS NULL OR lower($5) IN (lower(m.details->>'businessName'),lower(m.details->>'ownerName'),lower(m.details->>'contactName')))
      AND (NOT $6 OR a.call_id IS NOT NULL)
    ORDER BY a.ended_at DESC NULLS LAST LIMIT 2`,[c.workspace.id,c.user.id,v.member,v.callId,v.name,!!(v.recent||v.callId)])).rows;
  if(rows.length!==1)return {status:rows.length?"ambiguous" as const:"unavailable" as const,
    instruction:"Ask for the exact contact. Select the entry in Outreach and use Ask Vision. Do not guess."};
  const r=rows[0],d=r.details;
  if(Number(r.matches)>1)return {status:"ambiguous" as const,instruction:"Select the exact call in Outreach and use Ask Vision."};
  if(r.call_id){
    try{await lineAccess(db,c,r.line_id);}
    catch(error){if(error instanceof VoiceAccessError)throw unavailable();throw error;}
  }
  if(r.internal_test)throw unavailable();
  const phones=[...new Set<string>([d.phone,d.ownerPhone,d.alternatePhone].filter(Boolean))].filter(n=>!r.wrong_phones.includes(n));
  if(r.call_id&&!phones.includes(r.phone))throw unavailable();
  const slots=(await db.query(`SELECT s.id,s.xmin::text version,s.profile_slug profile,p.display_name person,s.starts_at::text starts,s.ends_at::text ends,
      s.event_location location,s.outreach_phone phone,s.event_title LIKE 'Referral partner · %' partner,true upcoming
    FROM booking_slots s JOIN smart_card_profiles p ON p.workspace_id=s.workspace_id AND p.slug=s.profile_slug
    WHERE s.workspace_id=$1 AND s.outreach_member_id=$2 AND s.ends_at>now() AND s.status='booked' LIMIT 2`,[c.workspace.id,r.id])).rows;
  if(slots.length>1)throw unavailable();
  const slot=slots[0];
  const referral=r.partner_prospect_id?(await db.query(`SELECT id,xmin::text revision,name,email,organization,phone,address,title,
    submitted_at IS NOT NULL submitted,agreement_id IS NOT NULL prepared FROM crm_partner_prospects
    WHERE workspace_id=$1 AND recruiter_id=$2 AND id=$3`,[c.workspace.id,c.user.id,r.partner_prospect_id])).rows[0]:null;
  return {status:"matched" as const,member:r.id,revision:r.revision,contact:d.contactName||d.ownerName||"",business:d.businessName||"",
    phones,email:d.email||"",address:d.address||"",outcome:r.outcome,called:r.phone,callId:r.call_id||undefined,
    wrapped:!!r.wrapped,linkedBooking:r.linked_booking,appointment:slot??null,deal:r.opportunity_id,referral:referral?{...referral,url:profileLink(referral.id)}:null,
    draft:r.outcome==="Do not contact"?null:followUpDraft(r.revision,slot),
    url:"/dashboard/outreach?list="+r.list_id+"&member="+r.id};
}
async function current(p:Principal,v:z.infer<typeof target>){
  const r=await resolve(p,{member:v.member,callId:v.callId});
  if(r.status!=="matched"||r.revision!==v.revision||r.callId!==v.callId)throw unavailable();
  return r;
}

export const outreachReads:ReadTool[]=[
  {name:"find_outreach_contact",description:"Resolve an Outreach post-call contact before deals, callbacks, referral agreements, meetings or follow-up drafts. Use selected member ID, callId, exact person/business name or recent=true for my last 24h of calls. Ask when ambiguous. Preserve returned callId and revision.",schema:lookup,scopes:read,limits:"Your assigned or unassigned contacts. No recordings or messages. Draft only, never delivery.",run:(p,v)=>resolve(p,lookup.parse(v))},
  {name:"outreach_openings",description:"List actual Austin or Jeffrey Outreach appointment slots for an Eastern date. Ask for an agreed exact time before booking.",schema:z.object({profile:host,day:z.iso.date()}).strict(),scopes:read,limits:"Time slots only. Rechecked when booked.",run:async(p,v)=>{await check(p);return outreachTimes(p.context,String(v.profile),String(v.day))}}
];

export async function outreachReview(p:Principal,name:string,input:unknown){
  if(!write.every(s=>p.scopes.includes(s)))throw unavailable();
  const r=await current(p,target.strip().parse(input));
  if(name==="send_outreach_text"){
    const v=textMessage.parse(input);
    if(!p.scopes.includes("conversations:send")||!r.draft||v.draftVersion!==r.draft.version||!r.phones.includes(v.to)||
      (r.appointment&&r.appointment.phone!==v.to)||v.text!==r.draft.text)throw unavailable();
    return {contact:r.contact,business:r.business,appointment:r.appointment,outreach:r.url,
      message:await smsReview(p,v),text:v.text,notice:"Send this exact text now. Messaging charges apply. You cannot recall this text."};
  }
  const review={contact:r.contact,business:r.business,outreach:r.url,called:r.called??null,previous:r.appointment,notice:"No external message or signature. Review delivery separately in Outreach or Partners."};
  if(name==="book_outreach_meeting"){
    const v=appointment.parse(input),old=r.appointment;
    if(old?.id===v.slot){
      if(!r.draft||!r.phones.includes(v.phone)||v.previous||!r.callId||r.linkedBooking!==old.id||
          old.profile!==v.profile||old.phone!==v.phone||old.partner!==(v.purpose==="partner")||
          old.location!==(v.kind==="call"?"By phone":r.address)||Date.parse(old.starts)!==Date.parse(v.startsAt)||
          Date.parse(old.ends)!==Date.parse(v.endsAt))throw unavailable();
      return {...review,existingBooking:v.slot,notice:"Already booked on this call. Keep the existing notes and time. No new booking or notification."};
    }
    if((old?.id!==v.previous?.id)||(old?.version!==v.previous?.version)||!r.phones.includes(v.phone)||
       (old&&old.partner!==(v.purpose==="partner"))||(v.kind==="visit"&&!r.address))throw unavailable();
    if(!r.draft)throw unavailable();
    const times=await outreachTimes(p.context,v.profile,businessDateKey(new Date(v.startsAt)));
    if(!times.some(s=>s.id===v.slot&&s.startsAt===v.startsAt&&s.endsAt===v.endsAt))
      throw new AssistantError("outreach_slot_unavailable","That time is no longer available. No booking was made. Keep your note and choose another opening.",409);
    return {...review,host:v.profile,startsAt:v.startsAt,endsAt:v.endsAt,address:v.kind==="visit"?r.address:"By phone",recipient:v.phone};
  }
  if(name==="submit_outreach_partner"){
    const v=submit.parse(input),ref=r.referral;
    if(!ref||ref.id!==v.prospect||ref.revision!==v.prospectRevision||ref.email!==v.confirmedEmail||ref.prepared||ref.submitted||r.outcome==="Do not contact")throw unavailable();
    return {...review,details:ref};
  }
  const v=log.parse(input);
  if(!r.draft&&v.outcome!=="Do not contact")throw unavailable();
  if((v.phone&&!r.phones.includes(v.phone))||(r.called&&v.phone!==r.called)||(!r.called&&r.phones.length&&!v.phone))throw unavailable();
  if(r.wrapped&&["Client interested","Partner interested","Partner next step agreed"].includes(v.outcome)){
    const id=v.outcome==="Client interested"?r.deal:r.referral?.id;
    if(!id||v.callback||r.outcome!==v.outcome)throw unavailable();
    const saved=await getDatabasePool().query(`SELECT 1 FROM outreach_attempts WHERE member_id=$1
      AND actor_user_id=$2 AND source_call_id=$3 AND outcome=$4 AND coalesce(note,'')=$5 AND callback_due IS NULL`,
      [v.member,p.context.user.id,v.callId,v.outcome,v.note]);
    if(!saved.rowCount)throw unavailable();
    return {...review,existingRecord:v.outcome==="Client interested"?"/dashboard/sales/"+id:profileLink(id),
      notice:"This call already has that result. Open the existing record without adding another entry."};
  }
  return review;
}
async function perform(p:Principal,name:string,input:unknown){
  try{
    const checked=await outreachReview(p,name,input);
    if("existingBooking" in checked)return {booking:checked.existingBooking,review:checked.outreach,reused:true,sent:false};
    if("existingRecord" in checked)return {saved:true,review:checked.existingRecord,reused:true,sent:false};
    const r=await current(p,target.strip().parse(input));
    if(name==="send_outreach_text"){
      const v=textMessage.parse(input);
      return await executeSms(p,v,{outreachId:r.member,outreachReview:v.draftVersion,beforeDelivery:async()=>{
        const fresh=await current(p,v);
        if(fresh.draft?.version!==v.draftVersion||fresh.draft.text!==v.text)throw unavailable();
      }});
    }
    const callId=r.wrapped?undefined:r.callId;
    if(name==="book_outreach_meeting"){
      const v=appointment.parse(input);
      const id=await bookOutreach(p.context,{...v,request:randomUUID(),person:r.contact,address:v.kind==="visit"?r.address:"",
        partnerMeeting:r.wrapped&&v.purpose==="partner"?"on":undefined,
        wrap:r.wrapped?undefined:{callId,revision:v.revision,outcome:v.purpose==="partner"?"Partner next step agreed":"Client interested",phone:r.called||v.phone,note:v.note}});
      return {booking:id,review:r.url,confirmation:followUpDraft(r.revision,{id,version:"",person:v.profile==="austin"?"Austin":"Jeffrey",starts:v.startsAt,location:v.kind==="call"?"By phone":r.address,upcoming:true}).text,sent:false};
    }
    if(name==="submit_outreach_partner"){
      await saveProspect(p.context,r.referral,false);
      return {submittedForFinance:true,review:r.referral.url,signed:false,sent:false};
    }
    const v=log.parse(input),form=new FormData();
    for(const [key,value] of Object.entries({...v,callId,id:v.member,requestId:randomUUID()}))if(value)form.set(key,value);
    const result=await recordOutcome(p.context,form);
    if(result.error)throw new AssistantError("outreach_rejected",result.error,409);
    return {saved:true,contact:r.url,review:result.href??r.url,sent:false,check:"Read find_outreach_contact again for the current linked deal or prefilled partner."};
  }catch(e){
    if(e instanceof SalesInputError||e instanceof CardError||e instanceof SalesAccessError)throw new AssistantError("outreach_rejected",e.message,409);
    throw e;
  }
}
function change(name:string,title:string,description:string,schema:z.ZodObject):ChangeTool{
  return {name,title,description,schema,scopes:write,reviewRequired:true,run:(p,v)=>perform(p,name,v)};
}
export const outreachChanges:ChangeTool[]=[
  {...change("send_outreach_text","Send reviewed Outreach text","Only on explicit request. After a successful booking or follow-up, read find_outreach_contact again. Use its exact draft.text and draft.version as draftVersion. Check get_sms_recipient for the approved number, recipient, conversation and last message. Preserve requestId. Requires separate employee review before sending. Never claim acceptance is delivery.",textMessage),external:true,scopes:[...write,"conversations:send"]},
  change("save_outreach_result","Log Outreach next step","After find_outreach_contact, record exact outcome with confirmed note and chosen phone. Client interested links a Sales deal. Callback requested needs YYYY-MM-DDTHH:mm Eastern callback. Partner interested prefills Partners. Do not contact blocks calls and texts. Never infer consent.",log),
  change("book_outreach_meeting","Review Outreach appointment","Book or reschedule the agreed exact outreach_openings slot. Include previous id and version for moves. Client meetings link Sales. A reused booking keeps the existing note and needs no duplicate confirmation. No sending.",appointment),
  change("submit_outreach_partner","Submit partner details for Finance","Request revenue-share agreement preparation using the exact prefilled recruiter prospect and confirmed signer email after review. Finance supplies the approved program and terms, signs and releases. Never sends or signs.",submit)
];
