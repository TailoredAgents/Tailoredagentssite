"use server";

import { requireDashboardContext } from "@/lib/dashboard/data";
import { z } from "zod";
import {recordOutcome} from "./handoff";
import {SalesInputError} from "@/lib/sales/service";
import {linkSchema} from "./results";
import { performanceReport } from "./performance";
import { insertAuditLog } from "@/lib/dashboard/db";
import { lineAccess } from "@/lib/voice/data";
import { normalizePhone, normalizeEmail } from "@/lib/sales/import";
import { salesTransaction } from "@/lib/sales/service";
import { importOutreachCsv } from "./import";

export async function myPerformance(input:unknown) {
  return performanceReport(await requireDashboardContext(),input);
}

export async function correctRespondent(raw:unknown) {
  const context=await requireDashboardContext();
  const {id,previous,role}=z.object({id:z.uuid(),previous:z.string(),role:linkSchema.shape.answeredBy.unwrap()}).parse(raw);
  return salesTransaction(context,async db=>{
    const ws=context.workspace.id,user=context.user.id;
    const row=(await db.query(`SELECT v.line_id,r.answered_by FROM outreach_attempts r
      JOIN voice_calls v ON v.id=r.source_call_id AND v.workspace_id=$1 AND v.actor_user_id=$2
      JOIN voice_conversations t ON t.id=v.voice_conversation_id AND t.deleted_at IS NULL
      JOIN outreach_members m ON m.id=r.member_id AND m.workspace_id=$1
      WHERE r.id=$3 AND r.actor_user_id=$2 AND r.answered_by IS NOT NULL FOR UPDATE OF r`,[ws,user,id])).rows[0];
    if(!row||row.answered_by!==previous)return false;
    await lineAccess(db,context,row.line_id);
    await db.query("UPDATE outreach_attempts SET answered_by=$2 WHERE id=$1",[id,role]);
    await insertAuditLog(db,{workspaceId:ws,actorUserId:user,action:"outreach.respondent.corrected",targetType:"outreach_attempt",targetId:id,metadata:{previous,role}});
    return true;
  });
}

export async function importOutreachFile(form: FormData) {
  const context = await requireDashboardContext();
  const file = form.get("file");
  if (!(file instanceof File) || file.size > 2 * 1024 * 1024)
    throw new Error("Choose a CSV file up to 2 MB.");
  return importOutreachCsv(context, String(form.get("listName") || ""), await file.text());
}

export async function saveOutreachDetails(form: FormData) {
  const context = await requireDashboardContext();
  const text = (key: string) => String(form.get(key) ?? "").trim();
  const details = Object.fromEntries(["contactName","role","phone","alternatePhone","email","address","ownerName","ownerPhone","notes"].map(key=>[key,text(key)]));
  for (const [key,value] of Object.entries(details)) {
    if (value.length > (key === "notes" ? 20000 : 2000)) return {error:"A field is too long."};
  }
  for (const key of ["phone","alternatePhone","ownerPhone"]) {
    if (!details[key]) continue;
    const phone = normalizePhone(details[key]);
    if (!phone) return {error:"Check the phone number and try again."};
    details[key] = phone;
  }
  if (details.email) {
    const email = normalizeEmail(details.email);
    if (!email) return {error:"Check the email address."};
    details.email = email;
  }
  return salesTransaction(context, async db => {
    const result = await db.query(`
      UPDATE outreach_members SET details=details || $4::jsonb,
        contact_id=CASE WHEN coalesce(details->>'contactName','') <> $5 OR coalesce(details->>'email','') <> $6 OR coalesce(details->>'phone','') <> $7 THEN NULL ELSE contact_id END
      WHERE workspace_id=$1 AND id::text=$2 AND xmin::text=$3
        AND coalesce(nullif(details->>'businessName',''), nullif(details->>'websiteUrl',''),nullif($5,''),nullif($6,''),nullif($7,''),nullif($8,''),nullif($9,'')) IS NOT NULL`,
      [context.workspace.id,text("id"),text("revision"),details,details.contactName,details.email,details.phone,details.ownerName,details.ownerPhone]);
    return result.rowCount ? {error:""} : {error:"Refresh to check the latest version. Keep at least one name or contact method."};
  });
}

export async function saveOutreachOutcome(form: FormData):Promise<{error:string;href?:string}> {
  const context=await requireDashboardContext();
  try{return await recordOutcome(context,form)}catch(e){if(e instanceof SalesInputError)return {error:e.message};throw e;}
}

// Append to the shared timeline without changing queue position, ownership or callbacks.
export async function addOutreachNote(id: string, requestId: string, text: string) {
  const context = await requireDashboardContext();
  const note = text.trim();
  if (!note || note.length > 4000 || !z.uuid().safeParse(requestId).success)
    return {error:"Enter a note of up to 4,000 characters."};
  return salesTransaction(context, async db => {
    const result = await db.query(`
      INSERT INTO outreach_attempts(member_id,actor_user_id,event_key,outcome,note)
      SELECT id,$3,$4,'Internal note',$5 FROM outreach_members WHERE workspace_id=$1 AND id::text=$2
      ON CONFLICT(member_id,event_key) DO UPDATE SET note=outreach_attempts.note
      WHERE outreach_attempts.note=EXCLUDED.note`,
      [context.workspace.id,id,context.user.id,"note:"+context.user.id+":"+requestId,note]);
    return {error:result.rowCount ? "" : "Refresh to check this contact and the previous note."};
  });
}
