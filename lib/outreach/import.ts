import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { DashboardContext } from "@/lib/dashboard/data";
import { insertAuditLog } from "@/lib/dashboard/db";
import { parseProspectCsv, type ImportRow, normalizeDomain } from "@/lib/sales/import";
import { salesTransaction, SalesInputError } from "@/lib/sales/service";

const cell = z.string().max(2000).optional();
export const outreachRowsSchema = z.object({
  listName: z.string().trim().min(1).max(160),
  rows: z.array(z.object({
    business: cell, name: cell, phone: cell, email: cell, website: cell,
    role: cell, address: cell, alternatePhone: cell, notes: cell,
  }).strict()).min(1).max(500),
});

export function importOutreachRows(context: DashboardContext, input: z.infer<typeof outreachRowsSchema>) {
  const {listName, rows} = outreachRowsSchema.parse(input);
  const headers = ["business","name","phone","email","website","role","address","alternatePhone","notes"] as const;
  const quote = (v: string) => '"' + v.replaceAll('"','""') + '"';
  const csv = [headers.join(","), ...rows.map(row => headers.map(h => quote(row[h] ?? "")).join(","))].join("\n");
  return importOutreachCsv(context, listName, csv);
}

function identityKey(row: ImportRow) {
  const parts = [row.businessName, row.contactName, row.email || row.phone || row.websiteUrl];
  return createHash("sha256").update(JSON.stringify(parts.map(p => p?.trim().toLowerCase() || ""))).digest("hex");
}

export async function importOutreachCsv(context: DashboardContext, name: string, csv: string) {
  const listName = outreachRowsSchema.shape.listName.parse(name);
  const {rows, errors} = parseProspectCsv(csv, {mode:"outreach"});
  if (!rows.length) throw new SalesInputError(errors[0]?.message || "No usable rows.");
  return salesTransaction(context, async db => {
    const workspace = context.workspace.id;
    const list = await db.query<{id:string}>(
      "INSERT INTO outreach_lists(workspace_id,name) VALUES($1,$2) ON CONFLICT(workspace_id,lower(name)) DO UPDATE SET name=outreach_lists.name RETURNING id",
      [workspace,listName]);
    const listId = list.rows[0].id;
    let added = 0, matched = 0;
    for (const row of rows) {
      const args = [workspace,row.email || null,row.phone || null,row.websiteUrl ? normalizeDomain(row.websiteUrl) : null];
      const businesses = await db.query<{id:string;name:string}>(`
        SELECT DISTINCT b.id,b.name FROM crm_businesses b
        LEFT JOIN contacts c ON c.workspace_id=b.workspace_id AND c.business_id=b.id
        WHERE b.workspace_id=$1 AND b.anonymized_at IS NULL AND (
          lower(c.email)=$2 OR b.normalized_email=$2 OR crm_normalized_phone(c.phone)=$3
          OR b.normalized_phone=$3 OR b.normalized_domain=$4) LIMIT 2`,args);
      const business = businesses.rows[0];
      if (businesses.rows.length > 1 || (business && row.businessName && business.name.toLowerCase() !== row.businessName.toLowerCase())) {
        errors.push({row:row.rowNumber,message:"Business identity conflicts with an existing CRM record."});
        continue;
      }
      const contacts = await db.query<{id:string;name:string}>(`
        SELECT id,name FROM contacts WHERE workspace_id=$1 AND (lower(email)=$2 OR crm_normalized_phone(phone)=$3)
        AND ($4::text IS NULL OR lower(name)=lower($4))
        AND ($5::uuid IS NULL OR business_id=$5) LIMIT 2`,
        [workspace,row.email || null,row.phone || null,row.contactName || null,business?.id || null]);
      if (contacts.rows.length > 1) {
        errors.push({row:row.rowNumber,message:"Multiple existing contacts match."});
        continue;
      }
      const result = await db.query(`INSERT INTO outreach_members(list_id,workspace_id,identity_key,details,business_id,contact_id)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(list_id,identity_key) DO NOTHING`,
        [listId,workspace,identityKey(row),row,business?.id || null,contacts.rows[0]?.id || null]);
      if (result.rowCount) added++;
      else matched++;
    }
    await insertAuditLog(db,{ workspaceId:workspace,actorUserId:context.user.id,action:"outreach.imported",targetType:"outreach_list",targetId:listId,metadata:{added,matched,skipped:errors.length}});
    return {listId,added,matched,skipped:errors.length,issues:errors};
  });
}
