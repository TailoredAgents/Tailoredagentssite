import { cookies } from "next/headers";
import { requireDashboardContext } from "@/lib/dashboard/data";
import { outreachWorkspace } from "@/lib/outreach/workspace";
import { Outreach } from "@/components/outreach/workspace";
import "./outreach.css";

export const metadata = { title: "Outreach" };
export default async function Page({searchParams}:{searchParams:Promise<{list?:string;page?:string;member?:string;view?:string}>}) {
  const c = await requireDashboardContext();
  const query = await searchParams;
  const cookie = "outreach-" + encodeURIComponent(c.workspace.id + "-" + c.user.id);
  const [list,page,member] = ((await cookies()).get(cookie)?.value || "").split(".");
  const explicit = Boolean(query.list);
  const data = await outreachWorkspace(c,query.list || list,Number(explicit ? query.page || 1 : page),explicit ? query.member || "" : member);
  return <><header className="dashboard-topbar"><div><span>Sales &amp; prospects</span><strong>Outreach</strong></div></header>
    <main className="dashboard-content outreach"><Outreach data={data} cookie={cookie} detailOpen={Boolean(query.member && query.view!=="list")}/></main></>;
}
