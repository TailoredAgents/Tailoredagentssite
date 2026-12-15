import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Building2, CalendarDays, ChevronDown, Columns3, FolderKanban, Plus, UsersRound } from "lucide-react";
import { buildAgenda, Priorities, UpcomingCommitments } from "@/components/dashboard/home-agenda";
import { LeadIntroCalls } from "@/components/lead-intro-calls";
import { DailyWorkFocus, ServiceAttention } from "@/components/relationships/daily-work";
import { HandoffQueue } from "@/components/relationships/handoffs";
import { OpportunityTable } from "@/components/sales/opportunity-list";
import { upcomingBookings } from "@/lib/booking/calendar";
import { getDashboardOverview, requireDashboardContext } from "@/lib/dashboard/data";
import { getIntroductionCalls } from "@/lib/lead-intro/data";
import { leadDisplayName, leadCompanyName } from "@/lib/operations/format";
import { getSalesToday } from "@/lib/sales/data";
import { CARD_WORKSPACE } from "@/lib/smart-cards/types";
import { BUSINESS_TIME_ZONE, formatEasternTime } from "@/lib/time";
import "./sales/sales.css";
import styles from "@/components/dashboard/home.module.css";

export const metadata: Metadata = { title: "Home" };

export default async function DashboardPage({ searchParams }: {
  searchParams: Promise<{ scope?: string | string[] }>;
}) {
  const context = await requireDashboardContext();
  const scope = (await searchParams).scope === "team" ? "team" : "mine";
  const mine = scope === "mine";
  const [overview, sales, calls, bookings] = await Promise.all([
    getDashboardOverview(context, scope),
    getSalesToday(context, scope),
    getIntroductionCalls(context, scope),
    context.workspace.id === CARD_WORKSPACE ? upcomingBookings(context, scope) : [],
  ]);
  const now = new Date();
  const agenda = buildAgenda({ overview, sales, bookings, now });
  const date = now.toLocaleDateString("en-US", { timeZone: BUSINESS_TIME_ZONE, weekday: "long", month: "long", day: "numeric" });
  const metrics = [
    { label: "Open prospects", count: overview.counts.leads, href: "/dashboard/leads", icon: UsersRound },
    { label: "Active opportunities", count: overview.counts.opportunities, href: "/dashboard/sales", icon: Columns3 },
    { label: "Active clients", count: overview.counts.clients, href: "/dashboard/clients", icon: Building2 },
    { label: "Active projects", count: overview.counts.projects, href: "/dashboard/projects?status=active", icon: FolderKanban },
  ];
  const needsAttention: typeof sales.opportunities = [];
  const scheduled: typeof sales.opportunities = [];
  for (const opportunity of sales.opportunities) {
    const next = opportunity.nextTask;
    if (!next || Date.parse(next.dueAt) <= now.getTime()) needsAttention.push(opportunity);
    else scheduled.push(opportunity);
  }

  return <>
    <header className="dashboard-topbar"><div><span>Daily work</span><strong>Home</strong></div></header>
    <main className={`dashboard-content sales-workspace ${styles.home}`}>
      <header className={styles.heading}>
        <div>
          <p>{date} · Eastern time</p>
          <h1>Today’s priorities</h1>
        </div>
        <div className={styles.actions}>
          <nav className={styles.scope} aria-label="Daily work scope">
            <Link href="/dashboard" aria-current={mine ? "page" : undefined}>Mine</Link>
            <Link href="/dashboard?scope=team" aria-current={mine ? undefined : "page"}>Team</Link>
          </nav>
          {context.role !== "viewer" && <Link className="dashboard-primary-button" href="/dashboard/capture"><Plus size={17} aria-hidden="true" />Quick capture</Link>}
        </div>
      </header>

      <Priorities {...agenda} />
      <LeadIntroCalls calls={calls} />
      <HandoffQueue context={context} scope={scope} />
      <ServiceAttention context={context} scope={scope} />

      <section aria-label="Business snapshot">
        <div className={styles.sectionHeading}><h2>Business snapshot</h2><span>Company-wide</span></div>
        <div className={styles.metrics}>
          {metrics.map(({ label, count, href, icon: Icon }) => <Link href={href} key={label}>
            <Icon size={19} aria-hidden="true" /><span>{label}</span><strong>{count}</strong>
          </Link>)}
        </div>
      </section>

      <div className={styles.sectionHeading}>
        <h2>{mine ? "Your work" : "Team commitments"}</h2>
        <Link href="/dashboard/calendar"><CalendarDays size={16} aria-hidden="true" />Team calendar</Link>
      </div>
      <UpcomingCommitments {...agenda} />

      <details className={styles.fold}>
        <summary>Opportunity queue <span>{needsAttention.length} to review</span><ChevronDown size={17} aria-hidden="true" /></summary>
        <div className={styles.toolbar}>
          <p>Showing up to 48 active opportunities. Overdue or missing next steps come first.</p>
          <Link href={`/dashboard/sales?owner=${mine ? "mine" : "all"}&view=table`}>Full pipeline <ArrowRight size={15} aria-hidden="true" /></Link>
        </div>
        <OpportunityTable opportunities={[...needsAttention, ...scheduled]} />
      </details>

      {!!sales.mockups.length && <details className={styles.fold}>
        <summary>Requested mockups <span>{sales.mockups.length}</span><ChevronDown size={17} aria-hidden="true" /></summary>
        {sales.mockups.map(item => <Link className={styles.record} key={item.id} href={`/dashboard/sales/${item.opportunityId}`}>
          <strong>{item.businessName}</strong><small>{item.ownerName || "Unassigned"} · {item.status} · Updated {formatEasternTime(item.updatedAt)}</small>
        </Link>)}
      </details>}

      <details className={styles.fold}>
        <summary>Recent open prospects <ChevronDown size={17} aria-hidden="true" /></summary>
        {overview.recentLeads.length ? overview.recentLeads.map(lead => <Link className={styles.record} key={lead.id} href={`/dashboard/leads/${lead.id}`}>
          <strong>{leadDisplayName(lead)}</strong><small>{[leadCompanyName(lead), formatEasternTime(lead.createdAt, { dateOnly: true })].filter(Boolean).join(" · ")}</small>
        </Link>) : <p className={styles.empty}>No open prospects.</p>}
        <div className={styles.toolbar}><Link href="/dashboard/leads?status=new">Review new prospects <ArrowRight size={15} aria-hidden="true" /></Link></div>
      </details>

      <details className={styles.fold}>
        <summary>Recent team activity <ChevronDown size={17} aria-hidden="true" /></summary>
        {overview.activity.length ? overview.activity.map(item => <div className={styles.record} key={item.id}>
          <strong>{item.action.replaceAll(".", " ").replaceAll("_", " ")}</strong><small>{item.actorName} · {formatEasternTime(item.createdAt)}</small>
        </div>) : <p className={styles.empty}>No activity yet.</p>}
        <div className={styles.toolbar}><Link href="/dashboard/activity">All activity <ArrowRight size={15} aria-hidden="true" /></Link></div>
      </details>

      <details className={styles.fold}>
        <summary>Work focus & shortcuts <ChevronDown size={17} aria-hidden="true" /></summary>
        <DailyWorkFocus context={context} />
        {context.role !== "viewer" && <div className={styles.toolbar}>
          <Link href="/dashboard/clients#create-client">Add a client</Link>
          <Link href="/dashboard/projects#create-project">Start a project</Link>
        </div>}
      </details>
    </main>
  </>;
}
