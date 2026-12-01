import "server-only";
import type { DashboardContext } from "@/lib/dashboard/data";
import { getDatabasePool } from "@/lib/dashboard/db";
import { authorizeSales } from "@/lib/sales/data";
import type { ImportRow } from "@/lib/sales/import";

export type Details = ImportRow & { ownerName?: string; ownerPhone?: string };
type Member = {id: string; details: Details; outcome: string | null; callback: string | null; revision: string};
export const pageSize = 40;

export async function outreachWorkspace(context: DashboardContext, list: string, requestedPage: number, selected: string) {
  const role = await authorizeSales(context);
  const db = getDatabasePool();
  const ws = context.workspace.id;
  const lists = (await db.query<{id:string;name:string;count:number}>(`
    SELECT l.id,l.name,count(m.id)::int AS count FROM outreach_lists l
    LEFT JOIN outreach_members m ON m.list_id=l.id WHERE l.workspace_id=$1
    GROUP BY l.id ORDER BY l.created_at DESC,l.id`,[ws])).rows;
  const active = lists.find(l => l.id === list) || lists[0];
  const pages = Math.max(1, Math.ceil((active?.count || 0) / pageSize));
  const page = Math.min(pages,Math.max(1, Number.isSafeInteger(requestedPage) ? requestedPage : 1));
  const members = active ? (await db.query<Member>(`
    SELECT id,details,outcome,callback_at::text AS callback,xmin::text AS revision
    FROM outreach_members WHERE workspace_id=$1 AND list_id=$2
    ORDER BY created_at,(details->>'rowNumber')::int,id LIMIT $3 OFFSET $4`,
    [ws,active.id,pageSize,(page-1)*pageSize])).rows : [];
  return {lists,active,page,pages,members,selected:members.find(m=>m.id===selected) || members[0],editable:role!=="viewer"};
}
export type Workspace = Awaited<ReturnType<typeof outreachWorkspace>>;
