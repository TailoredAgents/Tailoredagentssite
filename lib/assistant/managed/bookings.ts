import 'server-only';
import {createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {getDatabasePool} from '@/lib/dashboard/db';
import {eligibleSlots,slotResult,type PublicSlot} from '@/lib/booking/calendar';
import {ensureRecurringSlots} from '@/lib/booking/recurring';
import {bookConsultationInTransaction,bookConsultationSchema} from '@/lib/booking/staff';
import {cardAccess} from '@/lib/smart-cards/data';
import {CardError} from '@/lib/smart-cards/http';
import {formatEasternTime} from '@/lib/time';
import {AssistantError} from '../config';
import type {Principal} from '../oauth';
import type {RecordView,Analysis} from './analysis';

const pins=z.array(z.object({
 workspace:z.uuid(),employee:z.string(),profile:bookConsultationSchema.shape.profile,
 host:z.string().trim().min(1).max(80),day:z.iso.date(),ref:z.uuid(),
}).strict()).max(40);
type Host=z.infer<typeof pins>[number];
type Slot=PublicSlot&{version:string;leadId:string|null};
export type BookingScope={pin:Host;slots:Slot[]};
type Reader=Pick<PoolClient,'query'>;
const changed=()=>new AssistantError('calendar_changed','The appointment, time or calendar access changed. Check availability again.',409);
export const booking=z.object({leadId:z.uuid(),slotId:z.uuid(),previousSlotId:z.uuid().nullable()}).strict();
export type BookingProposal=z.infer<typeof booking>;
export const bookingInput=booking.extend({turnId:z.uuid(),profile:bookConsultationSchema.shape.profile,
 host:z.string(),startsAt:z.iso.datetime(),endsAt:z.iso.datetime(),previousStart:z.iso.datetime().nullable(),
 previousEnd:z.iso.datetime().nullable(),version:z.string(),slotVersion:z.string(),previousVersion:z.string().nullable()});
type Input=z.infer<typeof bookingInput>;

async function enrollment(p:Principal,db:Reader){
 const matches=pins.parse(JSON.parse(process.env.TA_AGENT_BOOKINGS||'[]'))
  .filter(r=>r.workspace===p.context.workspace.id&&r.employee===p.context.user.id);
 if(!matches.length)return;
 const pin=matches[0];
 if(matches.length!==1||!p.context.user.email.endsWith('@example.test'))throw changed();
 const role=await cardAccess(p.context,false,db);
 if(!['owner','admin'].includes(role))throw changed();
 const host=await db.query(`SELECT 1 FROM smart_card_profiles WHERE workspace_id=$1 AND slug=$2 AND published
  AND display_name=$3 AND lower(trim(login_email))=lower($4) FOR SHARE`,[pin.workspace,pin.profile,pin.host,p.context.user.email]);
 if(!host.rowCount)throw changed();
 return pin;
}

async function snapshot(db:Reader,pin:Host,leads:string[]){
 const open=await eligibleSlots(db,pin.profile,pin.day);
 const current=await db.query(`SELECT id,starts_at,ends_at,lead_id,extract(epoch from updated_at)::text version
  FROM booking_slots WHERE workspace_id=$1 AND profile_slug=$2 AND status='booked' AND lead_id=ANY($3::uuid[])
  AND (starts_at AT TIME ZONE 'America/New_York')::date=$4::date ORDER BY id`,[pin.workspace,pin.profile,leads,pin.day]);
 return [...open.map(s=>({...slotResult(s),version:s.version,leadId:null})),
  ...current.rows.map(s=>({...slotResult(s),version:String(s.version),leadId:String(s.lead_id)}))];
}
export async function bookingScope(p:Principal,db:PoolClient,leads:string[]){
 const pin=await enrollment(p,db);
 if(!pin)return;
 await ensureRecurringSlots(pin.workspace);
 return {pin,slots:await snapshot(db,pin,leads)};
}
const sameSlot=(a:Slot,b:Slot)=>a.id===b.id&&a.version===b.version&&a.leadId===b.leadId&&a.startsAt===b.startsAt&&a.endsAt===b.endsAt;
export async function bookingRecords(p:Principal,scope:BookingScope,leads:RecordView[],historical:boolean,db:Reader=getDatabasePool()){
 const {pin,slots}=scope;
 const active=await enrollment(p,db);
 if(!active||Object.entries(pin).some(([k,v])=>active[k as keyof Host]!==v))throw changed();
 if(!historical){
  const current=await snapshot(db,pin,leads.map(l=>l.id));
  if(current.length!==slots.length||current.some((s,i)=>!sameSlot(s,slots[i])))throw changed();
 }
 const record=(kind:'booking'|'availability',id:string,line:string):RecordView=>({
  kind,id,title:pin.host,lines:[line],hash:createHash('sha256').update(line).digest('hex'),revision:1,partial:false,
 });
 return [record('availability',pin.ref,`${pin.host} · ${pin.day} Eastern · ${slots.filter(s=>!s.leadId).length} open phone consultation times`),
  ...slots.map(s=>{
   const time=pin.host+' · '+formatEasternTime(s.startsAt)+' to '+formatEasternTime(s.endsAt);
   if(!s.leadId)return record('availability',s.id,'Open · '+time);
   const lead=leads.find(l=>l.id===s.leadId);
   if(!lead)throw changed();
   return record('booking',s.id,'Booked · '+lead.lines[0]+' · '+time);
  })];
}
export function selection(scope:BookingScope,v:BookingProposal,evidence?:Analysis){
 const target=scope.slots.find(s=>s.id===v.slotId&&!s.leadId);
 const current=scope.slots.find(s=>s.leadId===v.leadId);
 if(!target||(current?.id??null)!==v.previousSlotId)throw changed();
 if(evidence&&[v.slotId,v.previousSlotId].some(id=>id&&!evidence.references.some(r=>r.id===id)))throw changed();
 return {profile:scope.pin.profile,host:scope.pin.host,startsAt:target.startsAt,endsAt:target.endsAt,slotVersion:target.version,
  previousStart:current?.startsAt??null,previousEnd:current?.endsAt??null,previousVersion:current?.version??null};
}
export async function saveBooking(db:PoolClient,p:Principal,scope:BookingScope,v:Input,actionId:string){
 const expected=selection(scope,v);
 if(Object.entries(expected).some(([k,value])=>v[k as keyof Input]!==value))throw changed();
 const slots=await db.query(`SELECT id,lead_id,status,starts_at,ends_at,updated_at,extract(epoch from updated_at)::text version
  FROM booking_slots WHERE workspace_id=$1 AND profile_slug=$2 AND id=ANY($3::uuid[]) ORDER BY id FOR UPDATE`,
  [p.context.workspace.id,v.profile,[v.slotId,v.previousSlotId].filter(Boolean)]);
 for(const id of [v.slotId,v.previousSlotId]){
  if(!id)continue;
  const s=slots.rows.find(r=>r.id===id);
  if(!s||s.status!==(id===v.slotId?'open':'booked')||
   !scope.slots.some(old=>sameSlot(old,{...slotResult(s),version:s.version,leadId:s.lead_id})))throw changed();
 }
 const lead=await db.query('SELECT updated_at FROM leads WHERE workspace_id=$1 AND id=$2 AND extract(epoch from updated_at)::text=$3',
  [p.context.workspace.id,v.leadId,v.version]);
 if(!lead.rowCount)throw changed();
 const previous=slots.rows.find(r=>r.id===v.previousSlotId);
 const input={profile:v.profile,slotId:v.slotId,...(previous?{bookingId:previous.id,expectedUpdatedAt:previous.updated_at.toISOString()}:
  {leadId:v.leadId,expectedLeadUpdatedAt:lead.rows[0].updated_at.toISOString()})};
 try{return await bookConsultationInTransaction(db,p.context,input,!!previous,undefined,actionId);}
 catch(e){if(e instanceof CardError)throw new AssistantError('booking_unavailable',e.message,409);throw e;}
}

export async function verifiedBooking(p:Principal,id:string){
 const result=await getDatabasePool().query(`SELECT a.input->>'previousSlotId' prior FROM assistant_actions a
  JOIN booking_slots s ON s.workspace_id=a.workspace_id AND s.id::text=a.input->>'slotId'
  JOIN audit_logs l ON l.workspace_id=a.workspace_id AND l.target_id=s.id::text AND l.metadata->>'actionId'=a.id::text
  WHERE a.id=$1 AND a.grant_id=$2 AND a.workspace_id=$3 AND a.user_id=$4 AND l.actor_user_id=a.user_id
  AND l.action=CASE WHEN a.input->>'previousSlotId' IS NULL THEN 'appointment.staff_booked' ELSE 'appointment.rescheduled' END
  AND l.metadata->>'notificationSent'='false' AND l.metadata->>'leadId'=s.lead_id::text
  AND (l.metadata->>'previousSlotId') IS NOT DISTINCT FROM (a.input->>'previousSlotId')
  AND s.status='booked' AND s.profile_slug=a.input->>'profile' AND s.lead_id::text=a.input->>'leadId'
  AND s.starts_at=(a.input->>'startsAt')::timestamptz AND s.ends_at=(a.input->>'endsAt')::timestamptz
  AND s.updated_at=l.created_at`,[id,p.grantId,p.context.workspace.id,p.context.user.id]);
 if(result.rowCount===1)return result.rows[0].prior?'Rescheduled and verified':'Booked and verified';
}
