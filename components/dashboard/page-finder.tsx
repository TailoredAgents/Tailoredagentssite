"use client";

import Link from "next/link";
import { ArrowUpRight, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

type Destination = { label: string; href: string; group: string };
const searchAliases: Record<string, string> = {
  "/dashboard": "overview my day today priorities follow-ups appointments deadlines",
  "/dashboard/leads": "inquiries referrals connections",
  "/dashboard/sales": "sales pipeline deals opportunities proposals",
  "/dashboard/outreach": "cold calling lists campaigns callbacks",
  "/dashboard/finance/agreements": "contracts signatures documents clients partners representatives recruiters signing paperwork compliance",
  "/dashboard/partners": "referral partners agreements statements",
  "/dashboard/intelligence": "opportunity scraper lead intelligence public groups",
  "/dashboard/meetings": "omi meetings and notes meeting inbox capture conversation quick capture recordings audio transcripts",
};

export function PageFinder({ destinations }: { destinations: Destination[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [query, setQuery] = useState("");
  const titleId = useId();
  function open() { previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; setQuery(""); dialog.current?.showModal(); search.current?.focus(); }
  function close() { dialog.current?.close(); }
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault(); if (dialog.current?.open) close(); else open();
      }
    }
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, []);
  const searchTerm = query.trim().toLowerCase();
  const results = destinations.filter(({ label, group, href }) =>
    `${label} ${group} ${searchAliases[href] ?? ""}`.toLowerCase().includes(searchTerm),
  );
  return <>
    <button ref={trigger} className="workspace-page-finder-trigger" type="button" onClick={open}><Search size={16} aria-hidden="true" /><span>Find a page</span><kbd>Ctrl K</kbd></button>
    <dialog className="workspace-page-finder" ref={dialog} aria-labelledby={titleId} onKeyDown={(event) => { if (event.key === "Escape") event.stopPropagation(); }} onClose={() => { const previous = previousFocus.current; if (previous?.isConnected && previous.getClientRects().length) previous.focus(); else trigger.current?.focus(); }} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <div className="workspace-finder-content"><header><h2 id={titleId}>Find a page</h2><button type="button" aria-label="Close page finder" onClick={close}><X size={20} aria-hidden="true" /></button></header>
        <label className="workspace-finder-search"><Search size={19} aria-hidden="true" /><input ref={search} type="search" aria-label="Search dashboard pages" placeholder="Inbox, sales, projects…" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "ArrowDown") { event.preventDefault(); dialog.current?.querySelector<HTMLAnchorElement>(".workspace-finder-results a")?.focus(); } }} /></label>
        <nav className="workspace-finder-results" aria-label="Matching dashboard pages">{results.map(item => <Link href={item.href} key={item.href} onClick={close}><span><strong>{item.label}</strong><small>{item.group}</small></span><ArrowUpRight size={17} aria-hidden="true" /></Link>)}{!results.length ? <p>No pages match “{query}”. Try a page name such as Clients.</p> : null}</nav>
        <footer>Search page names. Use Tab to browse and Enter to open.</footer>
      </div>
    </dialog>
  </>;
}
