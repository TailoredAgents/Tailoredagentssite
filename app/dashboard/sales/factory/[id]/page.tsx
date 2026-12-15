import { redirect } from "next/navigation";
import { requireDashboardContext } from "@/lib/dashboard/data";
import { getDatabasePool } from "@/lib/dashboard/db";
import { z } from "zod";

// Old project bookmarks point to the prospect. New and settings bookmarks return to Sales.
export default async function LegacyProject({ params }: { params: Promise<{ id: string }> }) {
  const context = await requireDashboardContext();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) redirect("/dashboard/sales");
  const result = await getDatabasePool().query<{ lead_id: string }>(
    `SELECT p.lead_id FROM factory_projects p JOIN leads l ON l.id=p.lead_id AND l.workspace_id=p.workspace_id
     WHERE p.workspace_id=$1 AND p.id=$2 AND l.anonymized_at IS NULL`,
    [context.workspace.id, id],
  );
  const lead = result.rows[0]?.lead_id;
  redirect(lead ? `/dashboard/leads/${lead}` : "/dashboard/sales");
}
