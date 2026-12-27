import Link from "next/link";
import { CalendarDays, ChevronDown, ListChecks } from "lucide-react";
import type { upcomingBookings } from "@/lib/booking/calendar";
import type { getDashboardOverview } from "@/lib/dashboard/data";
import { leadDisplayName } from "@/lib/operations/format";
import type { SalesToday } from "@/lib/sales/types";
import { BUSINESS_TIME_ZONE, businessDateKey, formatEasternTime } from "@/lib/time";
import { HomeList } from "./home-list";
import styles from "./home.module.css";

type AgendaItem = {
  key: string;
  title: string;
  detail: string;
  href: string;
  dueAt: string;
  endAt?: string | null;
  appointment?: boolean;
  dateOnly?: boolean;
  phone?: string | null;
  notes?: string | null;
};

type AgendaProps = {
  overview: Awaited<ReturnType<typeof getDashboardOverview>>;
  sales: SalesToday;
  bookings: Awaited<ReturnType<typeof upcomingBookings>>;
  now: Date;
};

const time = new Intl.DateTimeFormat("en-US", {
  timeZone: BUSINESS_TIME_ZONE, hour: "numeric", minute: "2-digit",
});

function AgendaList({ items, now, empty }: { items: AgendaItem[]; now: Date; empty: string }) {
  if (!items.length) return <p className={styles.empty}>{empty}</p>;
  const today = businessDateKey(now);
  function row(item: AgendaItem) {
    const due = new Date(item.dueAt);
    const day = businessDateKey(due);
    const late = day < today || (!item.appointment && !item.dateOnly && due < now);
    const date = day === today ? "" : formatEasternTime(item.dueAt, {
      dateOnly: true, year: day.slice(0, 4) !== today.slice(0, 4),
    });
    const hours = item.dateOnly ? "" : time.format(due) + (item.endAt ? " – " + time.format(new Date(item.endAt)) : "");
    return <li key={item.key} className={styles.item}>
      <div>
        <Link href={item.href}>{item.title}</Link>
        <small>{item.detail}</small>
        {item.phone && <a className={styles.phone} href={`tel:${item.phone.replace(/[^+\d]/g, "")}`}>{item.phone}</a>}
        {item.notes && <details className={styles.notes}><summary>Notes</summary>{item.notes}</details>}
      </div>
      <time dateTime={item.dueAt} className={late ? styles.late : undefined}>
        {late && <strong>Overdue</strong>}
        {date || (item.dateOnly && "Today")}
        {hours && <span>{hours}</span>}
      </time>
    </li>;
  }
  return <HomeList as="ul" label="items" className={styles.list}>{items.map(row)}</HomeList>;
}

export function buildAgenda({ overview, sales, bookings, now }: AgendaProps) {
  const today = businessDateKey(now);
  const items: AgendaItem[] = [];
  for (const task of [...sales.tasks, ...sales.appointments]) {
    items.push({
      key: "task-" + task.id, title: task.title,
      href: task.opportunityId ? `/dashboard/sales/${task.opportunityId}` : `/dashboard/tasks/${task.id}`,
      detail: [task.businessName, task.location, sales.scope === "team" && (task.ownerName || "Unassigned")].filter(Boolean).join(" · "),
      dueAt: task.dueAt, endAt: task.endAt, appointment: task.kind === "appointment", notes: task.notes,
    });
  }
  for (const lead of overview.followUps) {
    items.push({
      key: "lead-" + lead.id, title: lead.nextAction, detail: leadDisplayName(lead),
      href: `/dashboard/leads/${lead.id}`, dueAt: lead.dueAt, dateOnly: true,
    });
  }
  for (const project of overview.upcomingProjects) {
    items.push({
      key: "project-" + project.id, title: project.name, detail: "Project deadline",
      href: `/dashboard/projects/${project.id}`, dueAt: project.dueAt, dateOnly: true,
    });
  }
  for (const booking of bookings) {
    items.push({
      key: "booking-" + booking.id, title: booking.name || "Consultation",
      detail: "Smart Card consultation · " + booking.display_name,
      href: booking.lead_id ? `/dashboard/leads/${booking.lead_id}` : "/dashboard/calendar",
      dueAt: booking.starts_at.toISOString(), endAt: booking.ends_at.toISOString(), appointment: true, phone: booking.phone,
    });
  }
  const due: AgendaItem[] = [], appointments: AgendaItem[] = [], upcoming: AgendaItem[] = [];
  items.sort((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt));
  for (const item of items) {
    const day = businessDateKey(new Date(item.dueAt));
    if (day > today) upcoming.push(item);
    else if (item.appointment && day === today) appointments.push(item);
    else due.push(item);
  }
  return { due, appointments, upcoming, now };
}

type Agenda = ReturnType<typeof buildAgenda>;

export function Priorities({ due, appointments, now }: Agenda) {
  return <div className={styles.grid}>
    <section className={styles.panel}>
      <h2><ListChecks size={19} aria-hidden="true" />Follow-ups & deadlines</h2>
      <AgendaList items={due} now={now} empty="No overdue tasks or task deadlines today." />
    </section>
    <section className={styles.panel}>
      <h2><CalendarDays size={19} aria-hidden="true" />Today’s appointments</h2>
      <AgendaList items={appointments} now={now} empty="No appointments scheduled today." />
    </section>
  </div>;
}

export function UpcomingCommitments({ upcoming, now }: Agenda) {
  if (!upcoming.length) return null;
  return <details open className={styles.upcoming}>
    <summary>Upcoming commitments <span>{upcoming.length}</span><ChevronDown size={17} aria-hidden="true" /></summary>
    <AgendaList items={upcoming} now={now} empty="" />
  </details>;
}
