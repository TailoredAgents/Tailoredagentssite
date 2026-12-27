# Tailored Agents product plan

Last reconciled: November 10, 2026, against source through `dd09c09`. See [current status and remaining gates](PROJECT_STATUS.md). Dated decisions retain historical context.

This document is the durable product and implementation plan for the Tailored Agents public site, internal CRM, employee assistant, meeting workflows, website/SEO services and future client Growth Hub. It records the intended sequence, boundaries, data model, security posture, and completion criteria so future work does not drift from the business goals.

[Jeffrey's handoff](../new%20jeffrey.md) is the current activation record for Meta leads, shared Sales email and the internal SEO manager. Its latest dated closeout and November 10 addendum supersede earlier budgets and setup assumptions in historical decisions below; roadmap phases do not by themselves establish live acceptance.

## Product direction

**Employee assistant · December 27, 2026** — The [OpenClaw plan](OPENCLAW_TEAM_PLAN.md) gives each enrolled employee a private runtime in the existing TA experience. A person can ask from a record, correct a background assignment and receive a teammate's outcome in the same conversation. TA owns shared records, audiences, approvals and delivery. Current employee access, spending and software behavior are unchanged.

**December 15, 2026 · Employee Agent proposal.** Give every employee one private place to delegate outcomes, correct ongoing work and leave standing responsibilities. Keep decisions and verified results connected to the records people already use. The [migration plan](EMPLOYEE_AGENT_PLAN.md) covers the intended experience and rollout. The current Assistant remains the baseline.

Tailored Agents leads with custom AI agents, business automation and connected software for businesses. Website development and SEO remain services, not prerequisites for automation. The Georgia-based business works across industries, with commercial insurance and freight/3PL as focused campaigns. Partnerships and revenue sharing begin with a conversation; terms remain private.

The internal operating system supports discovery, a reviewed solution proposal, delivery and agreed ongoing support. A website is optional. The future client Growth Hub remains separate from the internal employee dashboard; do not describe it as existing client access.

### Commercial service model

- Scope custom AI, integrations and software around the customer's workflow, identifying implementation, support and provider usage separately.
- Retain website/SEO packages and standardized-agent offers. Published amounts live in `lib/services.ts` and `lib/packages.ts`; a listed offer does not prove every capability is generally available.
- Preserve exact Website Builder approval. Direct assistant actions require explicit delegated scope; not every action universally waits for dashboard approval.
- Keep referral attribution separate from an agreed compensation contract. Do not invent revenue-share terms or a custom-project minimum.
- Internal SEO supports bounded, reviewed metadata improvements; broader publishing and client SEO require separate implementation and acceptance.

## Product principles

- Sell what exists. Conceptual interfaces must stay labeled as illustrative until the corresponding production capability is operational.
- Collect evidence before adding autonomy. Analytics, work history, and reviewed recommendations come before an SEO agent.
- Keep people accountable. Changes need an attributable authorization path: exact review where required, or explicitly granted direct-action scope. Passive monitoring remains non-mutating.
- Design for multiple clients without overbuilding the first release. Every business record belongs to a workspace, even while Tailored Agents is the only workspace.
- Treat access control as a data-layer concern. Every protected read and mutation must verify the session, workspace membership, role, and resource ownership.
- Minimize sensitive data. Store only what the product needs, return narrow data-transfer objects, and never expose provider credentials to the browser.
- Prefer explicit states over hidden automation. Users should see what ran, what changed, who approved it, and what needs attention.
- Protect the marketing site from application failures. Missing dashboard infrastructure must not take down public pages or inquiry delivery.

## Current state

### Implemented platform (live evidence is release-specific)

- A production Next.js 16.4 marketing website deployed on Render.
- Public pages for websites, SEO, automation, engineering, packages, pricing, work, company, and contact.
- Transparent starting prices and an interactive website/SEO package calculator.
- Project inquiry and free website-review forms stored in PostgreSQL, with live Resend notifications to Jeffrey and Austin.
- First-party page, acquisition, intent, form, and conversion events with an internal analytics dashboard.
- Read-only Google Search Console reporting, authorized October 21 with the first 90-day import completed by the automatic worker. Final acceptance still includes observing the next scheduled daily refresh.
- A Blueprint-managed persistent PostgreSQL database and private internal operations dashboard.
- Lead qualification and conversion plus client, contact, site, project, milestone, and project-record workflows.
- Shared Mail/dashboard credentials for owner-approved teammates; Jeffrey confirmed live sign-in on October 21.
- Readable, responsive internal dashboard screens and a daily-work overview showing open inquiries, follow-ups and project deadlines. Release evidence is in `DASHBOARD_USABILITY.md`.
- A separate Tailored Mail application under `apps/mail`, deployed independently to Cloudflare Workers.
- A shared Sales address with explicit team grants and verified Gmail send/reply/attachment storage. Teammates' own access and remaining production workflow checks are listed in the handoff.
- Free monitoring of the 14 registered public pages, using the existing scheduled reporting job. The first production scan and scheduled checks passed; the next complete daily scan remains an observation task.
- Conceptual Growth Hub and analytics visuals that are explicitly presented as illustrative.

### Not yet operational

- Client accounts or a client-facing Growth Hub.
- A public interactive product demo.
- A generally available standardized website-agent or operations-agent catalog; the public site describes a limited founding-client rollout without claiming that every listed capability is operational.
- Broader SEO publishing, city-ranking measurements and client-site SEO remain later work. The internal pilot, weekly Sol activation and first reviewed metadata publication passed in the November 1 handoff; initial setup is not still pending.

### Earlier source checkpoint — October 24 (superseded where noted)

The following extends the earlier operations/measurement summary. Implementation and recorded production acceptance remain distinct:

- Manual leads require phone or email; business/contact names are optional. Current deletion also removes explicitly linked CRM conversation history and queues media cleanup, preserving converted clients/projects and sales records; see `lib/operations/delete-lead.ts` and `delete-lead-history.ts`.
- The unified Inbox combines permitted email, SMS, calls and internal notes with assignment, reminders and private drafts. New conversation chooses a contact or lead, reuses authorized history and prefills missing channels. Migration **0019** supports separate recipient drafts.
- Browser calling, voicemail, connected-call recordings, transcripts, summaries and reviewed follow-up tasks are implemented. The owner has confirmed working SMS/calling and recording/analysis setup; the [recording guide](CALL_RECORDINGS.md) distinguishes that confirmation from independent live checks.
- AI email/SMS suggestions go into the editable composer; sending remains a separate human action. Source-backed client briefs support manual edits, call takeaways and fact extraction during message generation. Migration **0020** adds permission-scoped, 24-month memory. See [Inbox behavior](UNIFIED_INBOX.md).
- The private iPhone companion provides Mail and Dashboard tabs using the existing deployments; installation/sign-in and selected attachment checks have owner confirmation. It requires internet access. See [the iPhone guide](../apps/ios/README.md).

That checkpoint is historical. Current assistant, structured relationship and meeting capabilities and their remaining acceptance gates are summarized in [PROJECT_STATUS.md](PROJECT_STATUS.md). Client briefs alone do not authorize customer outreach or scheduling. Dated decisions below are historical context, not current activation instructions.


### October 21 agency operating-system expansion

The first agency-sales release is implemented in source, extending this application's existing database and contact/client/project records. It adds reviewed calling-list imports, source attribution, a visual pipeline, staff sales queues, manual/imported communication history, deliberate appointments/follow-ups, Factory mockup handoffs and repeat-safe sales conversion. No production/provider activation is inferred from the local implementation. See `AGENCY_OS_ROADMAP.md` for actual capability, security/retention boundaries and release gates. The owner prioritized this internal sales workflow before the client Growth Hub; SEO-agent architecture is planned alongside it. Published website/SEO package prices remain separate from individual $800 promotional opportunities.

## Intended users and access

### Internal owner

Full access to workspace settings, members, integrations, data exports, and sensitive operations.

### Internal administrator

Can manage leads, clients, sites, projects, reports, and reviewed recommendations. Cannot transfer ownership or perform restricted security operations.

### Internal member

Can work within assigned operational areas but cannot change workspace-wide security or billing settings.

### Client member

Future role. Can see only the client workspace and the reports, work items, approvals, and settings explicitly made available to that client.

### Demo visitor

Future public, read-only experience. It must use synthetic or deliberately sanitized data and must never share authentication, routes, data queries, or credentials with the private dashboard.

## Product information architecture

The private application lives under `/dashboard` and remains separate from public marketing navigation.

- Overview: current operating signals, recent activity, and items needing attention.
- Leads: inquiries, qualification status, follow-up ownership, and conversion outcome.
- Clients: business accounts, contacts, status, and associated projects.
- Sites: managed websites, domains, environments, health, and connected data sources.
- Projects: scoped work, milestones, deliverables, decisions, and handoffs.
- Analytics: traffic and conversion reporting after measurement is implemented.
- SEO: audits, issues, opportunities, and reviewed recommendations before agent automation.
- Activity: append-only record of important operational and security events.
- Settings: workspace, members, integrations, retention, and security configuration.

The future public demo should use a dedicated route such as `/demo/growth-hub` or `/demo/seo`. It should never be implemented by weakening authorization on `/dashboard`.

## Delivery roadmap

The owner approved an expanded internal operating system on October 21. Website sales now drives the implementation order: imported research, Devon's BatchDialer outreach, interested prospects, appointments/mockups, proposals, won sales, projects and recurring services. The [agency OS roadmap](AGENCY_OS_ROADMAP.md) defines the active release sequence and supersedes the earlier client-portal-first sequencing. Existing production evidence remains in the release-specific documents.

### Release 1 — Prospecting and sales foundation

Implemented in this source release; deployment and live acceptance are recorded separately. Migration0008 extends canonical businesses, existing contacts/clients, sales opportunities, source lists, communication history, explicit appointments/follow-ups, mockups and channel preferences. New private Sales, My day, Calling lists and Mockups screens share a redesigned responsive dashboard. Reviewed CSV imports preserve scores/research and exact identity links; repeat files/results are safe, ambiguous matches are reported and DNC/STOP restrictions survive missing opportunities. Deliberate won conversion reuses existing identities and creates an existing project. Promotional $800 opportunities remain separate from published prices. No new dialer, live mailbox connection, Twilio sending, payment collection or agent runtime is implied.

Exit criteria: populated migration preservation, workspace/role denial, import replay/opt-outs, real browser prospect-to-project workflow, desktop/phone accessibility, existing reporting/auth regressions and backup/restore checks pass; actual production acceptance is recorded after deployment.

### Release 2 — Unified communications

Narrow owner-approved Tailored Mail integration, conversation ownership and response workflow, Twilio SMS/voice activation, inbound routing, voicemail, controlled recordings and evidence-linked transcripts. Preserve BatchDialer for campaign calls. Prepare registration and policy through [communications setup](COMMUNICATIONS_SETUP.md) while the foundation is developed. Calls and messages require explicit authorized provider actions; generated drafts and saved manual notes do not send anything.

### Release 3 — Proposals and delivery

Versioned scopes/proposals, acceptance, accurate payment-provider references/status, deposits, onboarding, deliverable review, scope changes and support. Factory projects stay independent, connected through their real brief, source/preview links and QA state.

### Parallel SEO and internal AI architecture

Define per-client/site ownership, encrypted integrations, trustworthy evidence, human-operated SEO delivery, supported audits, versioned prompts/tools/evaluations, durable jobs, cost budgets, source-linked recommendations and exact reviewed change approval. The current Search Console/reporting implementation is internal-site scoped, not already a multi-client SEO platform. Do not publish automatically or add speculative tables before implementing their behavior. Research current providers and runtime/cost limits when the corresponding release begins.

### Release 4 — Recurring services and bounded SEO assistance

Track active service agreements, package inclusions, completed work, usage allowances, renewals/cancellations, recurring revenue and customer results. Keep subscriptions, earned sales and received payments distinct. Build the manual SEO evidence workflow before the bounded agent audits and drafts useful site changes for human review. Include per-client budgets, run history, pause controls and attributable approvals.

### Release 5 — Client Growth Hub and public demo

Add invitation-based, independently protected client access after internal workflows/isolation pass. Clients see only shared work, approved reports, comments/approvals and scoped exports. The public demo uses an isolated synthetic source and cannot query private records. Preserve internal notes, mail visibility, provider credentials and unapproved drafts.

## Initial domain model

### Identity and tenancy

- `user`: Better Auth identity record.
- `session`: Better Auth database session.
- `account`: Better Auth provider account record.
- `verification`: single-use authentication verification records.
- `rateLimit`: shared authentication rate-limit records.
- `workspaces`: internal or client tenant boundary.
- `workspace_memberships`: user, workspace, role, and membership status.

### Operations

- `leads`: inquiry and qualification lifecycle.
- `clients`: client business records and lifecycle state.
- `contacts`: contacts belonging to a client.
- `sites`: websites, domains, and environment state.
- `projects`: scoped engagements and delivery status.
- `project_milestones`: project checkpoints and completion state.
- `project_records`: project deliverables, decisions, and internal notes.
- `lead_notes`: attributed internal lead follow-up notes.
- `request_rate_limits`: shared, short-lived public-form abuse controls.
- `audit_logs`: append-only security and business activity.

### Measurement and integrations

- `analytics_events`: implemented first-party events with session-scoped attribution and retention.
- `daily_metrics`: deferred until observed volume or ingestion workload justifies maintained aggregates; current bounded reports query indexed events directly.
- `integration_connections`: implemented encrypted Search Console connection metadata and health state.
- `integration_sync_runs`: implemented ingestion range, trigger, freshness, row count, and failure history.
- `search_console_metrics`: implemented finalized daily property, query, and page performance with 18-month retention.

### SEO and agent work

- `crawl_runs`, `crawl_pages`, and `seo_issues`.
- `search_queries`, `keyword_targets`, and `competitors`.
- `recommendations`, `content_briefs`, and `content_revisions`.
- `agent_definitions`, `agent_runs`, `agent_steps`, and `approvals`.

The first migration creates the identity, tenancy, initial lead/site, and audit foundation. The second migration adds the Phase 2 operational records, shared inquiry controls, delivery states, and retention metadata. The third migration adds the first-party event stream and its 25-month retention contract. The fourth adds encrypted Search Console connections, bounded sync history, and finalized metrics with explicit retention. The fifth migration adds connection generations, resumable jobs, per-date coverage, worker health and verified inquiry attribution while preserving existing reports and encrypted credentials. Later-phase tables should be added with their behavior and retention rules, not speculatively.

## Security and privacy baseline

- Authentication is owner-approved; there is no public account registration.
- In production mail mode, Mail verifies its existing scrypt password hashes through a private authenticated connection. Website sessions store a separate encrypted identity grant, never a password copy. Legacy password mode uses Better Auth hashes only for its separately provisioned credentials.
- Sessions are stored in PostgreSQL and delivered through secure HTTP-only cookies.
- Dashboard access rechecks the live Mail grant and active workspace membership on every protected request. Password resets, disabled accounts and removed dashboard approval revoke grants; an identity-service outage fails closed. In legacy mode the allowlist is rechecked.
- Authorization must be repeated in every protected data-access function and mutation.
- The browser never receives database URLs, Resend keys, auth secrets, provider tokens, or full database rows.
- First-party analytics uses a session-scoped random identifier, honors DNT/GPC, and does not persist raw IP addresses, user-agent strings, form contents, or full referrer URLs with events.
- All client-supplied fields, route parameters, and integration payloads must be validated on the server.
- Important mutations must write an audit record in the same transaction where practical.
- Provider credentials must be encrypted at rest before integration work begins.
- Production client data must not be placed on an expiring free database.
- Backup, restore, retention, and deletion procedures must be tested before client records become operationally critical.

## Deployment model

- The public website and dashboard use the existing Render Node web service.
- PostgreSQL is a separate managed resource connected through `DATABASE_URL`.
- Migrations run before the production build and record applied filenames in `schema_migrations`.
- If `DATABASE_URL` or authentication values are absent, migration is skipped, public routes remain healthy, auth APIs return an unavailable response, and the sign-in page explains that setup is incomplete.
- The Render Blueprint provisions the owner-approved `0.1c-256mb` PostgreSQL plan in Ohio and injects its private connection string as `DATABASE_URL`.
- Public database access is disabled in the Blueprint; administrative access should use an explicitly reviewed temporary rule if it is ever required.
- Before storing real lead or client data, use a persistent paid database with recovery support and document a logical-backup schedule.
- Long-running crawls, scheduled syncs, and agent runs should eventually move to a background worker or workflow service instead of blocking web requests.

## Environment contract

Public site:

- `NEXT_PUBLIC_SITE_URL`
- `RESEND_API_KEY`
- `CONTACT_FROM_EMAIL`
- `CONTACT_TO_EMAIL`
- `TRUSTED_PROXY_IPS` when explicitly required by the hosting topology

Dashboard foundation:

- `DATABASE_URL`: server-only PostgreSQL connection string.
- `BETTER_AUTH_SECRET`: at least 32 high-entropy characters.
- `BETTER_AUTH_URL`: canonical application origin.
- `DASHBOARD_AUTH_MODE`: `mail` in production; `password` for isolated previews or deliberate legacy recovery.
- `MAIL_AUTH_URL` / `MAIL_AUTH_SECRET`: trusted Mail identity endpoint and matching private Worker `DASHBOARD_AUTH_SECRET`.
- `DASHBOARD_ALLOWED_EMAILS`: internal allowlist, required only in password mode.
- `DASHBOARD_INITIAL_PASSWORD`: initial owner credential, required only in password mode.

Search Console:

- `GOOGLE_SEARCH_CONSOLE_CLIENT_ID`: server-only Web application OAuth client ID.
- `GOOGLE_SEARCH_CONSOLE_CLIENT_SECRET`: server-only OAuth client secret.
- `SEARCH_CONSOLE_SYNC_SECRET`: generated high-entropy secret shared only between the web service and Render cron trigger.

Future integrations must use server-only environment variables or encrypted database records. Do not introduce `NEXT_PUBLIC_` credentials.

## Decisions that are intentionally deferred

- The final client billing and subscription system.
- Whether client workspaces require SSO or MFA beyond the internal password flow.
- The primary analytics stack beyond first-party conversion events and authorized Google integrations.
- The crawler/runtime used for large SEO scans.
- Broader agent orchestration beyond the implemented internal SEO worker. OpenAI/Sol is configured for the current bounded release, with live pilot approval still pending.
- Unattended public-wording publication. The implemented metadata publisher requires owner/admin review; broader automatic publishing remains deferred.
- A separate backend service. The Next.js backend-for-frontend remains sufficient until background workload, scaling, or organizational boundaries justify separation.

## Decision log

### October 24, 2026 — Finish shared Sales and cap the internal SEO release at $10

The approved current release uses existing Google reporting and website scans, with **at most $10/month for SEO AI/data** and **up to $5 of that allowance for the real model pilot**. Free monitoring and paid AI have separate controls. Evaluate Sol for regular planning/review against Astra before activation; paid work remains paused until the dedicated project/key, reviewed facts and quality checks are complete. Reuse the existing Render job; DataForSEO and city-ranking measurements stay off. Hosting, unrelated call analysis and taxes are separate. Owner/admin approval is required for public titles/descriptions and matching social metadata. New articles, broader repairs, Business Profile and client-site SEO are deferred. The [setup guide](SEO_MANAGER_SETUP.md) is the current technical reference.

Shared Sales setup is complete: Jeffrey owns the address, Jeffrey/Austin/Devon have explicit read/send grants, Austin has Mail management access and Devon has regular dashboard approval. The [handoff](../new%20jeffrey.md) records verified delivery and the remaining team checks.

### October 22, 2026 — An ongoing SEO manager for Tailored Agents

The owner clarified that the SEO AI agent must manage Tailored Agents' SEO continuously: observe performance, maintain a strategy, choose work, carry out improvements, verify changes and measure outcomes across repeated runs. The dashboard is its oversight interface. An audit/recommendation tool alone does not fulfill the goal. Start with tailoredagents.com and the existing internal reporting foundation; multi-client reporting and a client portal are later extensions. The earlier advisory-only agent scope describes an intermediate stage, not the final product. Define the exact standing execution permissions, deployment/rollback tools, factual-content review, budgets and evaluation windows before activating live automated changes. The active scope is recorded in `AGENCY_OS_ROADMAP.md` under the SEO manager track.

This earlier direction sought the strongest practical quality for national and local customers under a broader spending ceiling. Its budget and provider assumptions were replaced by the October 24 decision above. The five configured Georgia service areas are Woodstock, Canton, Marietta, Acworth and Roswell; the pending factual review must confirm the business context, and none is an automatic office-location claim.

### October 15, 2026 — Sequence the product around evidence

Build the backend and internal dashboard first, internal operations second, analytics third, the client/demo experience fourth, the manual SEO workspace fifth, and the SEO agent last.

### October 15, 2026 — Keep the agent approval based

The initial SEO agent will audit and propose work. It will not publish changes automatically.

### October 15, 2026 — Use one application deployment initially

The marketing site and dashboard remain in the existing Next.js service, with protected routes and a server-only data layer. A separate worker will be introduced only when scheduled or long-running work requires it.

### October 15, 2026 — Use PostgreSQL as the system of record

PostgreSQL provides durable relational constraints, transactions, workspace isolation, reporting support, and a viable path from internal operations to client and agent workloads.

### October 15, 2026 — Do not silently provision a paid database

The initial release contained the database schema, migrations, and deployment contract without creating a paid resource. The free Render database is not acceptable for real business records because it expires and lacks managed recovery.

### October 16, 2026 — Provision the approved database through the Blueprint

The owner approved Render's smallest persistent PostgreSQL plan. The Blueprint now creates `tailored-agents-db`, restricts it to private-network access, and injects its connection string directly into the web service so database configuration cannot drift between resources.

### October 16, 2026 — Make inquiry storage independent of email delivery

Public inquiries are stored transactionally before the application attempts a Resend notification. This lets Tailored Agents begin collecting and managing leads while email setup is pending, keeps delivery failure visible, and prevents provider availability from discarding a valid inquiry. Public inquiry content defaults to 24-month retention; non-won expired inquiries are anonymized and audit events expire after 36 months.

### October 18, 2026 — Make dashboard login independent of email delivery

The private dashboard uses an allowlisted email and password backed by Better Auth database sessions. The first approved identity creates the owner account with a password stored privately in Render and hashed in PostgreSQL. Resend remains optional for public-inquiry notifications and no longer blocks dashboard access.

### October 18, 2026 — Own the initial measurement layer

Phase 3 begins with a small first-party event stream instead of immediately adding another analytics vendor. Session-scoped identifiers, normalized attribution, explicit conversion events, bounded retention, and a private reporting view create useful historical data without advertising profiles or persistent analytics cookies. Search Console remains the next external source; GA4 is optional rather than assumed.

### October 18, 2026 — Connect search evidence read-only

The Search Console integration uses the narrow read-only scope, exact production-property matching, single-use OAuth state, encrypted offline credentials, finalized Google data, and idempotent daily imports with recorded coverage and interruption recovery. The existing Render cron checks pending work every five minutes after schedule review. Its first check after 10:17 UTC queues a daily refresh; manual refresh queues the same durable work. Missing days and the latest ten completed days are checked. Imported query and page evidence is retained for 18 months. GA4 remains deferred because the first-party event stream already owns conversion measurement.

### October 18, 2026 — Expand client relationships through modular agents

Websites and managed SEO remain the primary acquisition offer. Suitable clients can then add standardized website intelligence or business-operations agents through the same long-term relationship and, eventually, the same Growth Hub. Founding-client prices make the first repeatable agents accessible without treating Tailored Agents as a discount provider. Standard configurations use $0 setup and recurring fees; custom integrations and advanced systems remain separately scoped. Public messaging must distinguish the limited founding rollout from generally available or fully implemented capabilities.

## Maintaining this plan

- Update the current-state section whenever a capability becomes operational.
- Mark phase status and exit criteria in the same pull request or commit that changes them.
- Add material architecture, security, pricing, or product-scope decisions to the decision log.
- Do not mark a future feature complete because a visual mockup exists.
- When implementation and this document disagree, resolve the discrepancy rather than allowing both versions to persist.

### October 20, 2026 — Reporting readiness release

Jeffrey approved the expanded readiness plan after the audit found a hostname mismatch and fragile imports. This supersedes the earlier activation-only restriction for this workstream. Scope remains internal reports for Tailored Agents; public design, email, CRM expansion, client portals, SEO agents, GA4 and MFA remain separate. The preview uses isolated demonstration data. Production is not declared complete until the documented live acceptance passes.

### October 21, 2026 — website address

Jeffrey chose `https://www.tailoredagents.com` as the canonical website address and requested completion and testing directly on `main`. Keep Render’s existing apex-to-www direction. Align website metadata, login, Google callback and the existing background job with www; retain the Google Domain property `sc-domain:tailoredagents.com` and preserve historical reports and mail configuration. Deployed on October 21; all 16 public canonical pages and the next five-minute scheduled idle worker check passed. Local checks include 63 automated tests, 10 browser tests and a database restoration drill. Actual Google authorization/import, individual account access, production credential/backup verification and a live inquiry remain open. See `SEARCH_CONSOLE_READINESS.md` for evidence and remaining checks.


### October 21, 2026 — Share Mail credentials with the dashboard

Jeffrey requested the same sign-in credentials for both apps. Mail remains the password authority, with owner-controlled dashboard approval and separate website roles. Additive Mail migration 0036 and website migration 0007 store approval and revocable identity grants. Existing roles, reports and Google credentials are preserved. The website checks grants on each protected request, and password resets/account disabling revoke access. Each site keeps its own cookie; this release does not provide automatic cross-site sign-in or MFA. Google setup is now being completed by Jeffrey with his selected personal account. Real Google authorization, imports and the next daily refresh remain required.

### October21,2026 — Prioritize the agency's website-sales workflow

The owner's new operating-system brief supersedes the earlier portal-first sequence and handoff restrictions for this workstream. Extend the existing application, reuse business/contact/client identities, preserve BatchDialer and the separate Factory, and build prospecting/sales first, communications next, then delivery/recurring services. Plan the bounded SEO/AI architecture in parallel. Human approval controls important decisions and external actions. The detailed active sequence is `AGENCY_OS_ROADMAP.md`.
