import { z } from "zod";
import { json } from "@/lib/assistant/config";
import { getDashboardOverview, getOptionalDashboardContext, type DashboardContext } from "@/lib/dashboard/data";
import { canBrowseFinance } from "@/lib/commercial/access";
import { listConversationWorkspace } from "@/lib/conversations/data";
import { listClients, listProjects } from "@/lib/operations/data";
import { getSalesToday } from "@/lib/sales/data";
import { getBookingCalendar, upcomingBookings } from "@/lib/booking/calendar";
import { shiftDay, viewDays } from "@/lib/booking/display";
import { CARD_WORKSPACE } from "@/lib/smart-cards/types";
import { businessDateKey } from "@/lib/time";
import { partnersWorkspace } from "@/lib/partners/service";
import { listClientServices } from "@/lib/client-services/service";
import { agreementRegister } from "@/lib/revenue-share/register";
import { commercialWorkspace } from "@/lib/commercial/service";
import { projectInbox } from "@/lib/mobile/inbox";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const requestSchema = z.object({
  view: z.enum(["profile", "home", "inbox", "calendar", "clients", "projects", "services", "partners", "finance", "agreements"]),
  q: z.string().max(120).default(""),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  conversation: z.uuid().optional(),
  filter: z.enum(["team", "mine", "unread", "needs_reply"]).default("team"),
  date: z.iso.date().optional(),
  span: z.enum(["day", "week"]).default("week"),
}).strict();

type Entry = { id: string; kind: string; title: string; detail: string; path: string; due?: string | null };
const byTime = (a: Entry, b: Entry) => (a.due ?? "~").localeCompare(b.due ?? "~");

async function home(context: DashboardContext) {
  const [sales, overview, calendar] = await Promise.allSettled([
    getSalesToday(context, "mine"),
    getDashboardOverview(context, "mine"),
    context.workspace.id === CARD_WORKSPACE ? upcomingBookings(context, "mine") : [],
  ]);
  const items: Entry[] = [];
  const unavailable: string[] = [];
  if (sales.status === "fulfilled") {
    const { tasks, appointments, opportunities } = sales.value;
    for (const t of [...tasks, ...appointments]) {
      items.push({ id: t.id, kind: t.kind === "appointment" ? "meeting" : "task", due: t.dueAt,
        title: t.title, detail: t.businessName, path: t.opportunityId ? "/dashboard/sales/" + t.opportunityId : "/dashboard/tasks/" + t.id });
    }
    for (const deal of opportunities) {
      items.push({ id: deal.id, kind: "deal", due: deal.nextTask?.dueAt,
        title: deal.title, detail: [deal.stage, deal.nextTask?.title].filter(Boolean).join(" · "), path: "/dashboard/sales/" + deal.id });
    }
  } else unavailable.push("Sales");
  if (overview.status === "fulfilled") {
    for (const lead of overview.value.followUps) {
      items.push({ id: lead.id, kind: "lead", title: lead.organization || lead.name || "Follow up",
        detail: lead.nextAction, due: lead.dueAt, path: "/dashboard/leads/" + lead.id });
    }
    for (const project of overview.value.upcomingProjects) {
      items.push({ id: project.id, kind: "project", title: project.name, detail: "Project due",
        due: project.dueAt, path: "/dashboard/projects/" + project.id });
    }
  } else unavailable.push("Priorities");
  if (calendar.status === "fulfilled") {
    for (const booking of calendar.value) {
      items.push({ id: booking.id, kind: "meeting", title: booking.name || "Consultation", due: booking.starts_at.toISOString(),
        detail: booking.display_name + " · Booked", path: booking.lead_id ? "/dashboard/leads/" + booking.lead_id : "/dashboard/calendar" });
    }
  } else unavailable.push("Bookings");
  return { items: items.sort(byTime), unavailable };
}

async function calendar(context: DashboardContext, input: z.output<typeof requestSchema>) {
  const date = input.date ?? businessDateKey();
  const days = viewDays(date, input.span);
  const data = await getBookingCalendar(context, { start: days[0], end: shiftDay(days.at(-1)!, 1) });
  const path = "/dashboard/calendar?date=" + date + "&view=" + input.span;
  const slots = data.slots.filter(s => s.status !== "cancelled").map(s => ({
    id: s.id, kind: "slot", title: s.title || (s.status === "booked" ? s.name || "Consultation" : s.status),
    detail: s.person + " · " + s.status, due: s.startsAt, path,
  }));
  const tasks = data.tasks.map(t => ({
    id: t.id, kind: "meeting", title: t.title, detail: t.owner_name || "Unassigned", due: t.due_at, path,
  }));
  return {
    items: [...slots, ...tasks].filter(e => (e.title + " " + e.detail).toLowerCase().includes(input.q.toLowerCase())).sort(byTime),
    unavailable: data.truncated ? ["Some events omitted"] : [],
  };
}

// This endpoint only projects records already accessible through the employee dashboard.
// Never accept a workspace, user, role, grant or mailbox identity from the device.
export async function GET(request: Request) {
  try {
    const context = await getOptionalDashboardContext();
    if (!context) return json({ error: "signed_out" }, 401);
    const parsed = requestSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) return json({ error: "invalid_request" }, 400);
    const input = parsed.data;
    const list = { page: String(input.page), q: input.q };
    const pageOf = (items: Entry[], more: boolean) => json({
      items: items.filter(e => (e.title + " " + e.detail).toLowerCase().includes(input.q.toLowerCase())),
      unavailable: more ? ["Additional records in full view"] : [],
    });
    switch (input.view) {
      case "profile":
        return json({ id: context.user.id, name: context.user.name, workspace: context.workspace.id,
          role: context.role, finance: await canBrowseFinance(context).catch(() => false) });
      case "home": return json(await home(context));
      case "calendar": return json(await calendar(context, input));
      case "inbox": {
        const data = await listConversationWorkspace(context, { ...list, view: input.filter, conversation: input.conversation });
        if (input.conversation && data.selected?.conversation.id !== input.conversation) return json({ error: "unavailable" }, 404);
        return json(projectInbox(data, input.conversation));
      }
      case "services": {
        const data = await listClientServices(context, { scope: "team", page: input.page });
        return pageOf(data.items.map(s => ({
          id: s.id, kind: "service", title: s.name, detail: [s.client_name, s.health, s.status, s.owner].filter(Boolean).join(" · "),
          path: "/dashboard/services/" + s.id,
        })), data.hasMore);
      }
      case "partners": {
        const data = await partnersWorkspace(context);
        return pageOf(data.partners.map(p => ({ id: p.id, kind: "partner", title: p.name,
          detail: p.organization || "Referral partner", path: "/dashboard/partners/" + p.id })), data.partners.length >= data.limit);
      }
      case "agreements":
      case "finance": {
        if (!await canBrowseFinance(context)) return json({ error: "access_denied" }, 403);
        // Both source functions independently enforce live commercial access in their transaction.
        if (input.view === "agreements") {
          const data = await agreementRegister(context, { q: input.q, page: input.page });
          return json({ items: data.items.map(a => ({ id: a.id, kind: "agreement", title: a.name || "Agreement",
            detail: [a.stage, a.delivery].filter(Boolean).join(" · "), path: "/dashboard/finance/agreements/" + a.id })),
            unavailable: data.hasMore ? ["Additional agreements in full view"] : [] });
        }
        const data = await commercialWorkspace(context, input.page);
        return pageOf(data.documents.map(d => ({ id: d.id, kind: "document", title: d.title,
          detail: (d.signing_status || d.status) + " · Version " + d.version,
          path: (d.signing_status ? "/dashboard/finance/agreements/" : "/dashboard/finance/") + d.id })), data.more);
      }
      case "clients": {
        const data = await listClients(context, list);
        return json({ items: data.items.map(c => ({ id: c.id, kind: "client", title: c.name,
          detail: [c.status, c.primary_name].filter(Boolean).join(" · "), path: "/dashboard/clients/" + c.id })),
          unavailable: data.pages > 1 ? ["More clients in full view"] : [] });
      }
      case "projects": {
        const data = await listProjects(context, list);
        return json({ items: data.items.map(p => ({ id: p.id, kind: "project", title: p.name, due: p.dueAt,
          detail: [p.client_name, p.status, p.milestonesOpen + " open milestones"].join(" · "), path: "/dashboard/projects/" + p.id })),
          unavailable: data.pages > 1 ? ["More projects in full view"] : [] });
      }
    }
  } catch {
    return json({ error: "workspace_unavailable" }, 503);
  }
}
