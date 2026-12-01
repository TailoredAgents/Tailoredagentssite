"use server";

import { requireDashboardContext } from "@/lib/dashboard/data";
import { normalizePhone, normalizeEmail } from "@/lib/sales/import";
import { salesTransaction } from "@/lib/sales/service";
import { importOutreachCsv } from "./import";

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
