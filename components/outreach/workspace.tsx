"use client";

import { useConversationViewport } from "@/components/conversations/use-conversation-viewport";
import { displayPhone } from "@/lib/conversations/phone-options";
import { businessDateKey } from "@/lib/time";
import { Performance } from "./performance";
import { FollowUp } from "./follow-up";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MessagesSquare,
  RefreshCw,
  Search,
  Upload,
  UsersRound,
  UserRound,
} from "lucide-react";
import { parseProspectCsv } from "@/lib/sales/import";
import { formatEasternTime } from "@/lib/time";
import { saveOutreachDetails } from "@/lib/outreach/actions";
import type { Details, Workspace } from "@/lib/outreach/workspace";

const fields = {
  contactName: "Contact name",
  role: "Role",
  phone: "Main phone",
  alternatePhone: "Alternate phone",
  email: "Email",
  address: "Address",
  ownerName: "Owner name",
  ownerPhone: "Owner direct phone",
  notes: "Notes",
} as const;
const keys = Object.keys(fields) as (keyof typeof fields)[];
const title = (d: Details) =>
  d.businessName || d.contactName || d.ownerName || d.email || d.phone || d.websiteUrl || "Contact";
const href = (list: string, page = 1, member = "", q = "", filter = "all") =>
  "/dashboard/outreach?" +
  new URLSearchParams({
    list,
    page: String(page),
    ...(member ? { member } : {}),
    ...(q ? { q } : {}),
    ...(filter !== "all" ? { filter } : {}),
  });
type Member = NonNullable<Workspace["selected"]>;

function Contact({ member, editable }: { member: Member; editable: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const editRevision = useRef(member.revision);
  const d = member.details;
  return (
    <article className="out-detail">
      <div className="out-head">
        <div>
          <h2>{title(d)}</h2>
          <p>
            {d.city}
            {d.city && d.state ? ", " : ""}
            {d.state}
          </p>
        </div>
        {editable && !editing && (
          <button
            onClick={() => {
              editRevision.current = member.revision;
              setEditing(true);
              setMessage("");
            }}
          >
            Edit details
          </button>
        )}
      </div>
      <p role="status">{message}</p>
      {editing ? (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            setBusy(true);
            try {
              const result = await saveOutreachDetails(form);
              if (result.error) setMessage(result.error);
              else {
                setEditing(false);
                setMessage("Details saved.");
                router.refresh();
              }
            } catch {
              setMessage("Could not save the contact. Try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <input type="hidden" name="id" value={member.id} />
          <input type="hidden" name="revision" value={editRevision.current} />
          <div className="out-fields">
            {keys.map((k) => (
              <label key={k}>
                {fields[k]}
                {k === "notes" ? (
                  <textarea name={k} defaultValue={d[k]} rows={3} />
                ) : (
                  <input
                    name={k}
                    defaultValue={d[k]}
                    type={k === "email" ? "email" : k.toLowerCase().includes("phone") ? "tel" : "text"}
                  />
                )}
              </label>
            ))}
          </div>
          <div className="out-actions">
            <button className="out-primary" disabled={busy}>
              Save details
            </button>
            <button type="button" disabled={busy} onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <dl className="out-fields">
            {keys
              .filter((k) => k !== "notes" && (d[k] || ["phone", "email", "contactName"].includes(k)))
              .map((k) => (
                <div key={k}>
                  <dt>{fields[k]}</dt>
                  <dd>
                    {k.toLowerCase().includes("phone") ? displayPhone(d[k] || "Not provided") : d[k] || "Not provided"}
                  </dd>
                </div>
              ))}
            {d.websiteUrl && (
              <div>
                <dt>Website</dt>
                <dd>
                  <a href={d.websiteUrl} target="_blank" rel="noreferrer">
                    {d.websiteUrl}
                  </a>
                </dd>
              </div>
            )}
          </dl>
          <section>
            <h3>Outreach progress</h3>
            <p>
              {member.outcome || "No outcome recorded"} ·{" "}
              {member.callback ? "Callback " + formatEasternTime(member.callback) : "No callback scheduled"}
            </p>
          </section>
        </>
      )}
    </article>
  );
}

function ImportPanel({ active, onDone }: { active?: string; onDone: (id: string, message: string) => void }) {
  const [csv, setCsv] = useState(""),
    [name, setName] = useState(active || "Outreach contacts"),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<ReturnType<typeof parseProspectCsv>>();
  const generation = useRef(0);
  return (
    <form
      className="out-import"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          const response = await fetch("/api/dashboard/outreach/import", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ listName: name, csv }),
          });
          const r = await response.json();
          if (!response.ok) throw new Error(r.error || "Import failed.");
          onDone(
            r.listId,
            `${r.added} added · ${r.matched} already on list · ${r.skipped} skipped. ${r.issues
              .slice(0, 10)
              .map((i: { row: number; message: string }) => "Row " + i.row + ": " + i.message)
              .join(" ")}`,
          );
        } catch (e) {
          setError(e instanceof Error ? e.message : "Import failed.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>Import contacts</h2>
      <div className="out-fields">
        <label>
          List name
          <input required maxLength={160} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          CSV file
          <input
            required
            type="file"
            accept=".csv,text/csv"
            onChange={async (e) => {
              const n = ++generation.current,
                file = e.target.files?.[0];
              setPreview(undefined);
              setCsv("");
              setError("");
              if (!file) return;
              if (file.size > 2 * 1024 * 1024) {
                setError("Choose a CSV up to 2 MB.");
                return;
              }
              try {
                const text = await file.text();
                if (n !== generation.current) return;
                setCsv(text);
                setPreview(parseProspectCsv(text, { mode: "outreach" }));
                if (!name) setName(file.name.replace(/\.csv$/i, ""));
              } catch {
                if (n === generation.current) setError("Could not read the file.");
              }
            }}
          />
        </label>
      </div>
      {preview && (
        <div aria-live="polite">
          <p>
            {preview.rows.length} valid rows · {preview.errors.length} issues
          </p>
          {preview.rows.length > 0 && (
            <ul>
              {preview.rows.slice(0, 3).map((r) => (
                <li key={r.rowNumber}>
                  {title(r)} {r.phone || r.email}
                </li>
              ))}
            </ul>
          )}
          {preview.errors.slice(0, 10).map((i, n) => (
            <p key={n}>
              Row {i.row}: {i.message}
            </p>
          ))}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="out-primary" disabled={busy || !preview?.rows.length || !name.trim()}>
        {busy ? "Importing…" : "Import contacts"}
      </button>
    </form>
  );
}

export function Outreach({ data, cookie, detailOpen }: { data: Workspace; cookie: string; detailOpen: boolean }) {
  const router = useRouter();
  const [importing, setImporting] = useState(false),
    [receipt, setReceipt] = useState("");
  const [savedHref,setSavedHref]=useState("");
  const { active, selected, page, filter, q, report } = data;
  const { workspace } = useConversationViewport();
  const [callMode, setCallMode] = useState<"browser" | "phone" | null>(null);
  const [details, setDetails] = useState(false);
  const [pane, setPane] = useState(detailOpen && selected ? "thread" : "conversations");
  const appointment = report?.appointment;
  const dialog = useRef<HTMLDialogElement>(null);
  const detailsToggle = useRef<HTMLButtonElement>(null),
    detailsBack = useRef<HTMLButtonElement>(null),
    mobileThread = useRef<HTMLButtonElement>(null);
  const go = (num: number, id = "", queue = filter) => href(active?.id || "", num, id, q, queue);
  const selectedId = selected?.id;
  useEffect(() => {
    setPane(detailOpen && selectedId ? "thread" : "conversations");
    if (!window.matchMedia("(min-width: 1260px)").matches) setDetails(false);
    const item = workspace.current?.querySelector<HTMLElement>(".conversation-list-item.is-selected");
    if (item?.offsetParent) item.scrollIntoView({ block: "nearest" });
  }, [selectedId, detailOpen, active?.id, workspace]);
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 1260px)");
    const update = () => setDetails(wide.matches);
    update();
    wide.addEventListener("change", update);
    return () => wide.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    if (importing) dialog.current?.showModal();
  }, [importing]);
  useEffect(() => {
    if (savedHref || !receipt || receipt.includes("skipped")) return;
    const timer = window.setTimeout(() => setReceipt(""), 4000);
    return () => window.clearTimeout(timer);
  }, [receipt,savedHref]);
  useEffect(() => {
    if (active) {
      // A redirect to the next contact can remount this component. Recover only
      // the last internal link, scoped to the employee, workspace and list.
      const pendingKey=cookie+":saved:"+active.id;
      try{
        const stored=sessionStorage.getItem(pendingKey);
        if(stored){
          sessionStorage.removeItem(pendingKey);
          const {url,message,at}=JSON.parse(stored);
          if(Date.now()-at<30000 && typeof message==="string" && typeof url==="string" &&
             /^\/dashboard\/(sales\/|outreach\?list=|partners\?focus=)[a-z0-9?&=#-]+$/i.test(url)){
            setSavedHref(url);setReceipt(message);
          }
        }
      }catch{/* Storage can be unavailable. Keep the in-memory receipt. */}
      const resultKey = cookie + ":import:" + active.id;
      const message = sessionStorage.getItem(resultKey);
      if (message) {
        setSavedHref("");setReceipt(message);
        sessionStorage.removeItem(resultKey);
      }
    }
    if (active)
      document.cookie = `${cookie}=${active.id}.${page}.${selected?.id || ""}; Path=/dashboard/outreach; SameSite=Lax; Max-Age=2592000`;
  }, [active, selected, page, cookie, router]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        !importing &&
        !document.activeElement?.closest("form") &&
        !Array.from(document.querySelectorAll("audio")).some((a) => !a.paused)
      )
        router.refresh();
    }, 30000);
    return () => window.clearInterval(timer);
  }, [router, importing]);
  return (
    <section className="conversation-workspace outreach" aria-label="Outreach" ref={workspace}>
      <header className="conversation-page-header">
        <div>
          <h1>Outreach</h1>
          {report && (
            <p className="out-stats" role="group" aria-label="List activity">
              <span>{report.totals.attempted} attempted</span>
              <span>
                {report.totals.owners} {report.totals.owners === 1 ? "owner" : "owners"} reached
              </span>
              <span>
                {report.totals.due} {report.totals.due === 1 ? "callback" : "callbacks"} due
              </span>
              <span>
                {report.totals.booked} {report.totals.booked === 1 ? "meeting" : "meetings"} booked
              </span>
            </p>
          )}
        </div>
        <div className="conversation-header-actions">
          {active && <Performance lists={data.lists}/>}
          <button className="conversation-icon-button" aria-label="Refresh history" onClick={() => router.refresh()}>
            <RefreshCw size={17} />
          </button>
          {data.editable && (
            <button className="conversation-button is-primary" onClick={() => setImporting(true)}>
              <Upload size={16} />
              Import CSV
            </button>
          )}
        </div>
      </header>
      {importing && (
        <dialog ref={dialog} aria-label="Import contacts" onClose={() => setImporting(false)}>
          <button className="conversation-button" onClick={() => dialog.current?.close()}>
            Close import
          </button>
          <ImportPanel
            active={active?.name}
            onDone={(id, msg) => {
              sessionStorage.setItem(cookie + ":import:" + id, msg);
              window.location.assign(href(id));
            }}
          />
        </dialog>
      )}
      {receipt && (
        <div className="out-receipt">
          <span role="status">{receipt}</span>
          {savedHref&&<Link href={savedHref} onClick={()=>setReceipt("")}>{savedHref.startsWith("/dashboard/sales/")?"Open deal":savedHref.startsWith("/dashboard/partners?")?"Review agreement":receipt.startsWith("Appointment")?"Open booked contact":"Open saved contact"}</Link>}
          <button onClick={() => setReceipt("")}>Dismiss</button>
        </div>
      )}
      <nav className="conversation-mobile-panes" aria-label="Conversation panes">
        {(
          [
            ["conversations", "Contacts", UsersRound],
            ["thread", "Thread", MessagesSquare],
            ["details", "Details", UserRound],
          ] as const
        ).map(([value, label, Icon]) => (
          <button
            key={value}
            ref={value === "thread" ? mobileThread : undefined}
            disabled={!selected && value !== "conversations"}
            aria-current={pane === value ? "page" : undefined}
            onClick={() => setPane(value)}
          >
            <Icon size={16} />
            {label}
          </button>
        ))}
      </nav>
      <div className={"conversation-frame " + (details || !active ? "" : "is-details-closed")} data-mobile-pane={pane}>
        <aside className="conversation-list-pane" aria-label="Contacts">
          {active && (
            <>
              <label className="out-picker">
                Contact list
                <select value={active.id} onChange={(e) => router.push(href(e.target.value))}>
                  {data.lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.count})
                    </option>
                  ))}
                </select>
              </label>
              <nav aria-label="Filter contacts" className="out-filters">
                {(["all", "new", "callbacks", "replies", "completed"] as const).map((value) => (
                  <Link
                    key={value}
                    prefetch={false}
                    href={go(1, "", value)}
                    aria-current={filter === value ? "page" : undefined}
                  >
                    {value[0].toUpperCase() + value.slice(1)}
                  </Link>
                ))}
              </nav>
              <form className="conversation-search" action="/dashboard/outreach">
                <input type="hidden" name="list" value={active.id} />
                <input type="hidden" name="filter" value={filter} />
                <label>
                  <Search size={16} aria-hidden="true" />
                  <input
                    key={q}
                    type="search"
                    name="q"
                    aria-label="Search contact list"
                    placeholder="Search contacts"
                    defaultValue={q}
                    maxLength={120}
                  />
                </label>
                <button aria-label="Search">
                  <ArrowRight size={16} />
                </button>
                {q && <Link href={href(active.id, 1, "", "", filter)}>Clear</Link>}
              </form>
            </>
          )}
          <div className="conversation-list-heading">
            <h2>{filter === "all" ? "Contacts" : filter[0].toUpperCase() + filter.slice(1)}</h2>
            <span>{data.total}</span>
          </div>
          <div className="conversation-list-scroll" key={[active?.id, filter, page, q].join(":")}>
            {!data.members.length && (
              <p className="out-hint">
                {active
                  ? "No matching contacts."
                  : data.editable
                    ? "Import a CSV to add your first contacts."
                    : "No outreach contacts yet."}
              </p>
            )}
            {data.members.map((m) => (
              <Link
                key={m.id}
                scroll={false}
                prefetch={false}
                aria-current={selected?.id === m.id ? "true" : undefined}
                className={"conversation-list-item " + (selected?.id === m.id ? "is-selected" : "")}
                href={go(page, m.id)}
                onClick={() => {
                  // Let a pending list-to-thread navigation finish before showing its controls.
                  if (detailOpen && m.id === selected?.id) setPane("thread");
                }}
              >
                <span className="conversation-avatar" aria-hidden="true">
                  {title(m.details)[0]}
                </span>
                <div className="conversation-list-copy">
                  <div className="conversation-list-topline">
                    <h3>{title(m.details)}</h3>
                  </div>
                  <span className="conversation-list-business">
                    {m.details.contactName || displayPhone(m.details.phone || "") || m.details.email}
                  </span>
                  <span
                    className={
                      "conversation-state " +
                      (m.reply
                        ? "is-needs_reply"
                        : m.callback
                          ? "out-callback"
                          : m.outcome === "Meeting booked"
                            ? "is-done"
                            : "")
                    }
                  >
                    {m.reply
                      ? "New reply"
                      : m.callback
                        ? "Callback " + formatEasternTime(m.callback, { year: false })
                        : m.outcome || "New"}
                  </span>
                </div>
              </Link>
            ))}
          </div>
          {active && data.pages > 1 && (
            <nav className="conversation-pagination" aria-label="List pages">
              {page > 1 ? <Link href={go(page - 1)}>Previous</Link> : <span />} {page} / {data.pages}{" "}
              {page < data.pages ? <Link href={go(page + 1)}>Next</Link> : <span />}
            </nav>
          )}
        </aside>
        {active && selected && data.channels ? (
          <FollowUp
            key={selected.id}
            member={selected}
            channels={data.channels}
            editable={data.editable}
            details={details}
            detailsToggle={detailsToggle}
            toggleDetails={() => {
              setDetails(!details);
              if (!details) requestAnimationFrame(() => detailsBack.current?.focus());
            }}
            appointment={appointment}
            callMode={callMode}
            setCallMode={setCallMode}
            navigation={<nav className="out-step" aria-label="Move through contacts">
              {([-1, 1] as const).map(delta => {
                const target = data.members.find(m => m.position === selected.position + delta);
                const label = delta < 0 ? "Previous contact" : "Next contact";
                const Icon = delta < 0 ? ChevronLeft : ChevronRight;
                const position = selected.position + delta;
                return position < 0 || position >= data.total
                  ? <button key={delta} disabled aria-label={label}><Icon size={17}/></button>
                  : <Link key={delta} scroll={false} prefetch={false} aria-label={label} title={label}
                      href={target ? go(page, target.id) : go(page + delta) + "&view=" + (delta > 0 ? "first" : "last")}>
                      <Icon size={17}/>
                    </Link>;
              })}
            </nav>}
            onNext={(message,destination) => {
              const url=destination||href(active?.id||"",1,selected.id);
              setSavedHref(url);setReceipt(message);
              try{if(active)sessionStorage.setItem(cookie+":saved:"+active.id,JSON.stringify({url,message,at:Date.now()}));}catch{/* In-memory only. */}
              router.push(go(1) + "&next=1", { scroll: false });
            }}
          />
        ) : (
          <section className="conversation-thread-pane" aria-label="Conversation">
            <div className="conversation-empty is-thread">
              <MessagesSquare size={32} />
              <h2>Conversation history</h2>
              <p>
                {active && data.total
                  ? "No calls are due. Select a contact to see their history."
                  : "Calls, texts and replies appear here."}
              </p>
            </div>
          </section>
        )}
        <section className="conversation-details-pane" aria-label="Contact notes and details">
          <header className="conversation-details-heading">
            <h2>Contact details</h2>
            <button
              ref={detailsBack}
              className="conversation-icon-button"
              aria-label="Back to conversation"
              onClick={() => {
                setDetails(false);
                setPane("thread");
                requestAnimationFrame(() =>
                  (window.matchMedia("(max-width: 1024px)").matches ? mobileThread : detailsToggle).current?.focus(),
                );
              }}
            >
              <ArrowLeft size={18} />
            </button>
          </header>
          {selected && data.channels ? (
            <div key={selected.id}>
              <Contact member={selected} editable={data.editable} />
              <details open className="conversation-context-section conversation-disclosure">
                <summary>
                  Notes
                  <ChevronDown size={16} />
                </summary>
                {selected.details.notes && <p className="out-note">{selected.details.notes}</p>}
                {data.channels.notes
                  .filter((n) => n.note)
                  .map((n) => (
                    <div key={n.id} className="out-note">
                      <small>
                        {n.actor} · {formatEasternTime(n.at, { year: false })}
                      </small>
                      <p>{n.note}</p>
                    </div>
                  ))}
                {!selected.details.notes && !data.channels.notes.some((n) => n.note) && <p>No notes yet.</p>}
              </details>
              <details className="conversation-context-section conversation-disclosure" open={!!appointment}>
                <summary>
                  Appointment
                  <ChevronDown size={16} />
                </summary>
                {appointment ? (
                  <p>
                    {appointment.person} · {formatEasternTime(appointment.starts)} · {appointment.location} ·{" "}
                    {appointment.status}{" "}
                    <Link href={"/dashboard/calendar?view=day&date=" + businessDateKey(new Date(appointment.starts))}>
                      Open calendar
                    </Link>
                  </p>
                ) : (
                  <p>No appointment yet.</p>
                )}
              </details>
            </div>
          ) : (
            <p className="out-hint">Select a contact to see notes and details.</p>
          )}
        </section>
      </div>
    </section>
  );
}
