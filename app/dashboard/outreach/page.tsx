import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { requireDashboardContext } from "@/lib/dashboard/data";
import { outreachWorkspace } from "@/lib/outreach/workspace";
import { Outreach } from "@/components/outreach/workspace";
import "../inbox/sms.css";
import "../inbox/voice.css";
import "../inbox/inbox.css";
import "../inbox/conversations.css";
import "./outreach.css";

export const metadata = { title: "Outreach" };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    list?: string;
    page?: string;
    member?: string;
    view?: string;
    next?: string;
    q?: string;
    filter?: string;
  }>;
}) {
  const c = await requireDashboardContext();
  const query = await searchParams;
  const cookie = "outreach-" + encodeURIComponent(c.workspace.id + "-" + c.user.id);
  const [list, page, member] = ((await cookies()).get(cookie)?.value || "").split(".");
  const explicit = Boolean(query.list);
  const data = await outreachWorkspace(
    c,
    query.list || list,
    Number(explicit ? query.page || 1 : page),
    explicit ? query.member || "" : member,
    query.next === "1",
    query.q,
    query.filter,
    query.view === "last",
  );
  if (query.next === "1" && data.active && data.selected)
    redirect(
      "/dashboard/outreach?" +
        new URLSearchParams({
          list: data.active.id,
          page: String(data.page),
          member: data.selected.id,
          filter: data.filter,
          q: data.q,
        }),
    );
  return (
    <Outreach data={data} cookie={cookie} detailOpen={Boolean((query.next || query.member || query.view === "first" || query.view === "last") && query.view !== "list")} />
  );
}
