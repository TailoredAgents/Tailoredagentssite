# From Assistant to Agent

**Current direction** — The [employee assistant plan](OPENCLAW_TEAM_PLAN.md) supersedes the runtime choice and next implementation order below. Evaluate a private OpenClaw Gateway per enrolled employee and share work through TA. Keep the employee experience and acceptance cases. The original managed pilot plan and dated results remain available for comparison.

**Proposed December 15, 2026 · Tailored Agents internal product**

Baseline [265f8cd](https://github.com/TailoredAgents/Tailoredagentssite/commit/265f8cd91730672f168ba645d37b57b34b22ae7f). The first [live managed evaluation](EMPLOYEE_AGENT_LIVE.md) used fictional records and fresh worker processes. Both pilot switches remain off by default. The current Assistant continues to serve employees. The [hosted fictional trial](EMPLOYEE_AGENT_HOSTED.md) demonstrated a real worker replacement, correction and withdrawal. Real-data approval and employee acceptance remain open.

[Engineering decisions](EMPLOYEE_AGENT_ENGINEERING.md) · [Acceptance and rollout](EMPLOYEE_AGENT_ACCEPTANCE.md) · [Current release evidence](OPERATIONS_ASSISTANT_RELEASE.md)

## The product promise

Give each employee one private Agent. Tell it what you want accomplished, leave, and come back to finished work, a specific decision it needs from you, or an honest explanation of what remains. Correct it in the same conversation. Give it responsibility for something over time and expect it to follow through.

The employee owns the objective. The Agent chooses how to investigate, plan, use tools, check and revise its work. Tailored Agents owns access, business rules, durable records and evidence. A person should never have to choose between Codex, a model, a computer, a routine or a specialist to ask for help.

**Start with one sourced answer that survives a restart.** For the first employee release, prove that one person can walk away from an entire assignment. Expand only as the Agent demonstrates dependable follow-through across different jobs and devices.

## What a good day looks like

| Employee | What they might actually ask | A finished result |
| --- | --- | --- |
| Devon | “Go through yesterday’s callbacks. Who needs me first? Get me ready for the calls.” | A ranked list with reasons, last contact and useful opening notes. Already handled replies disappear. Ambiguous identities remain separate. |
| Jeffrey | “Get the freight pilot ready from yesterday’s call. Keep track of anything we owe them.” | A sourced brief, an unsent reply, the agreed next steps and the outstanding dependency. Changing the scope updates the affected work. |
| Austin | “Compare the intake options, build a small proof of concept with sample data and show me what breaks.” | A reproducible prototype in an isolated workspace, test results, limitations and a change set ready for review. Production stays untouched. |
| Conner | “Explain this month’s change in client revenue and flag anything I should look into.” | A reconciled workbook with source references, missing data and exceptions. Financial records and private agreements stay within the employee's existing authority. |

These are examples for evaluation, never hard-coded employee profiles or automatic permissions. Anyone with the appropriate access can ask for any of this work.

## The first complete assignment

> “Use my call with Lena and her last email to prepare a one-page pilot brief and draft my reply. She promised sample invoices. Remind me Friday morning if they haven't arrived.”

Use fictional Northline Freight records. Start with a meeting, two similarly named contacts, a stale CRM note, an email narrowing the scope and an unrelated attachment. Keep the employee's wording free-form.

1. Resolve the relationship using the selected record, participants and recent correspondence. Ask one short question only if the evidence still points to different people.
2. Compare the call with the later email. Link each material commitment to its source. Mark unknown pricing or timing explicitly.
3. Save an editable private brief and a reply draft attached to the right conversation. Reopen both, check the contents and give the employee direct links. No message goes out.
4. Record the conditional reminder with its sources, condition, timezone and end date. Show the actual check time. Count it as scheduled only after the worker can find it.
5. Close the tab, restart a worker, and ask about the calendar while the assignment continues. Later say “Only Dayton for now. Update both.” Revise the same deliverables, preserve the previous versions and leave one reminder.
6. If the promised documents arrive, check their contents and relevance, end the reminder and flag the old draft as stale. If only half arrive, report what's missing. With no samples by Friday, alert the employee once. If the mailbox is unavailable, say the check was inconclusive.

This is the first end-to-end release target. It exercises judgment, private context, real outputs, interruption, corrections, time and verification. It is one example among many. The solution must also work when the request arrives in a different order or concerns a different business.

## What changes for the employee

- **One place to ask.** Rename Assistant to **Agent** when the first useful pilot is available. Preserve existing URLs, conversations, voice notes, attachments and the old search term. Open directly to chat with one composer. Hide technical setup during ordinary work.
- **Ask from anywhere.** Add **Ask Agent** to a meeting, conversation and task first. Show a removable reference to the selected record. Extend to prospects, opportunities, projects, services, files and financial views after the relevant access tests pass.
- **Keep working while it works.** Show a plain-language update when something meaningful changes. Let the employee correct, pause or stop work, ask another question, or come back from a different device. Keep technical activity and costs available on demand.
- **Show results where people work.** Open a draft in Inbox, a task in Home, a deal in the pipeline and a workbook in Files. Keep one review queue. Home surfaces decisions and overdue commitments without duplicating everything in Agent.
- **Simplify My work.** Prioritize “Needs you”, “Working”, “Watching” and “Finished”. Show the owner, what changed, what happens next and the next check time. Let people change a standing instruction conversationally and inspect, pause or revoke it.
- **Make memory understandable.** “Remember my proposal style”, “just this once”, “what are you watching?” and “forget that” must work. Keep personal preferences separate from approved company guidance. Share a specific result or hand off a responsibility without sharing a private conversation.
- **Teach by example.** “Do my future handoffs like this one” should let a person save an editable preference with an example. Offer to promote a useful practice to a reviewed team skill. Future work should adapt to exceptions, and a personal correction should never silently rewrite everyone’s procedure.
- **Understand when the job changes.** “I already texted her” can satisfy the task to send a text. It leaves the separate obligation to get her answer open. “Only tell me when she picks a date” should narrow the watch and quiet unrelated activity.

## Delivery order

Each row is a milestone with a working demonstration. Ship small changes on `main` behind disabled-by-default controls. Use the [test cases](EMPLOYEE_AGENT_ACCEPTANCE.md) as the exit criteria. The Agent may choose a different sequence of actions for every assignment.

| Milestone | Build and prove | Ready to advance when |
| --- | --- | --- |
| **0 · Establish the baseline** | Inventory the current tools, permissions, provider access, existing jobs, spending rules and production gaps. Run the same fictional assignments against today's Assistant. | We can show what works, where it stalls and what a successful result costs. See A1–A2. |
| **1 · Managed Codex in ordinary chat** | Add a TypeScript Agents API adapter alongside Responses. Persist managed sessions, events and costs. Start with a read-only meeting question and no computer. | Close the browser, restart the worker and recover a sourced answer once. A second employee cannot see the first employee’s work. A2–A4. |
| **2 · Delegate useful work** | Bring over business reads, private drafts and files. Verify outcomes independently. Add record context, inline results and corrections. | Lena’s brief and reply survive reload, a conflicting source and an edit. The same flow works for an unrelated request. A5–A7. |
| **3 · Remember and follow through** | Add scoped project continuity, personal instructions, open commitments, conditional checks, quiet hours, reminders and service recovery. Support independent questions during long work. | Both Friday branches and the partial or unavailable branches pass through real worker restarts. The employee can inspect and revoke the responsibility. A8–A11. **First complete handoff.** |
| **4 · Act across the business** | Reuse authorized record updates, reversible actions, calendars, handoffs, communication reviews and receipts. Extend the tool catalog by employee need. | The right record changes once. A stale approval, revoked grant or unknown delivery never becomes a silent retry. A12–A14. |
| **5 · Give it a computer when useful** | Add isolated Render execution, scoped research, file production and inspection, reproducible analysis and revision history. | The Agent produces usable, checked files from unfamiliar inputs and recovers after losing its computer. A15–A16. |
| **6 · Own larger projects** | Support related assignments over weeks, employee handoffs, concurrent independent work, bounded delegation and isolated development tasks. | A second employee can continue shared work with the correct context. A delegated analyst and a coding task provide verifiable results without broader authority. A17–A18. |
| **7 · Make it the everyday default** | Complete mobile, dictation and notification journeys, evaluate real employee work, expand by capability and retire superseded paths. | Each enabled capability passes the release scorecard, fallback drill and employee acceptance. A19–A20. |

**Critical path.** Start with 0 → 1 → 2 → 3. Build the verification and permissions pieces into the first use case. Begin the Mail capability check, worker deployment design and sandbox feasibility review during 0. After 2, computer experiments on synthetic files can proceed independently of communication approvals. A blocked provider should delay only the affected capability. Usability and mobile checks belong in every milestone.

## How the eight phases fit together

The architecture follows the [December 15 Liftoff review](EMPLOYEE_AGENT_LIVE.md#what-transfers-from-liftoff). The phases describe what TA can safely offer. They do not specify the model's sequence of actions.

- **0–1 · Learn from actual work.** Start with a fresh objective, verify facts and decisions independently, keep failed attempts visible and test a change of mind. Use GPT-6.2 Sol as the executive candidate. Compare a stronger model only on problems where it could improve a measured outcome. Preserve the existing model default during the trial.
- **2 · Ground the answer and editable work.** Keep one conversation with multiple independent assignments. Give the model the permitted tool catalog, relevant personal instructions, shared guidance and links to authorized records. Bind replies to the intended work and its source versions. Enable private drafts and evidence-backed revisions before external actions. Let the Agent choose the methods.
- **3 · Own a responsibility.** Record the accountable employee, goal, deadline and timezone, source permissions, dependencies, wake event, next check and measurable completion conditions. Sleep between events. One durable claim per source version can trigger reassessment. Conversational changes supersede old instructions and invalidate affected drafts. Pause, redirect, revoke and cancel must reach queued work and any delegated children. Notify only for material decisions, blockers, changes or completion.
- **4 · Operate as a company.** Every tool checks the current employee, workspace and resource. Role descriptions can guide relevance but never grant authority. Keep personal memory and private projects separate from explicitly published company knowledge. A handoff shares an approved brief and accessible sources with one new accountable owner. Verify recipient access and acceptance before transferring responsibility. Preserve communication, financial and consequential-action controls across native tools and MCP.
- **5 · Use a computer when useful.** Allow the model to request isolated Render compute for browsing, software, analysis, Office or PDF work. Version editable sources and exports outside the machine. Verify bytes, render documents and slides, recalculate sheets and run software tests before claiming quality. Recover on a fresh guest from verified inputs. Add live viewing, human takeover and private authentication with input masking and a clear return of control.
- **6 · Delegate and revise.** Give native specialists limited evidence, authority and budget. Let the parent reconcile disagreements and verify results. Support corrections to a specific version, non-destructive recovery and shared project work without exposing unrelated conversations.
- **7 · Work anywhere.** Carry the same authenticated assignment, evidence and controls between browser, phone, real-time voice and an explicitly paired local computer. Test interruption, natural corrections, private sign-in and revocation. Complete hardening and employee acceptance before changing ordinary routing.

## What to connect, in order

| Priority | Workspace | Practical capability and remaining work |
| --- | --- | --- |
| First | Meetings & notes, Inbox, calendar, Home | Resolve participants, read the latest conversation and transcript, see meetings and outstanding tasks, prepare private drafts, verify a reminder. Handle partial transcripts, no mailbox access and changed records. |
| First | Leads & prospects, Deal pipeline, Files and company knowledge | Tie evidence to the correct relationship. Reuse discovery and solution briefs, distinguish a prospect from an opportunity, compare revisions and create a checked private deliverable. |
| Next | Social Opportunities and Outreach | Review relevant posts, trace sources, deduplicate against existing contacts, prioritize callbacks and prepare call notes. Preserve the distinction between cold lists and deals. Use existing outcome and booking services for authorized actions. No automatic posting or bulk sending. |
| Next | Clients, Projects and Services | Follow milestones, detect missing decisions, prepare handoffs, track incidents and surface delayed commitments. Respect the actual owner and existing client follow-up rules. |
| Next | Partners, billing and agreements | Give permitted employees sourced analysis and draft preparation. Reuse the existing financial review paths. Keep payments, signing, refunds, disbursements and public sharing outside ordinary delegated work. |
| Extended | Research, reports, slides, analysis and development | Supply a computer, workbook and document tools, permitted web research, code execution, tests and reviewable diffs. Add external integrations only for demonstrated needs. Keep deployment and live client access separate. |
| Extended | Shared responsibilities and devices | Pass on a scoped brief, sources, deadlines and explicit ownership. Verify iPhone resume, attachments and deep links. Evaluate browser or paired-device control only for gaps that reliable service connections cannot cover. |

## Default decisions

These are the original managed-pilot decisions. The current team runtime proposal is in the [OpenClaw design](OPENCLAW_ARCHITECTURE.md).

1. Keep Next.js, React, TypeScript, PostgreSQL and the current employee accounts. Use the **OpenAI Agents API with managed Codex** as the target runtime. Keep Responses available during migration. Start without a sandbox. Add Render Sandboxes when a task benefits from computation or file editing.
2. Give each employee a consistent private identity across many scoped sessions. Give each assignment its own durable record. The database holds commitments, trusted receipts and artifact versions. A model session can be replaced.
3. Let the Agent choose methods. Make the few hard rules apply at the point of data access, spending or action. Preserve existing read, review and direct modes. An approved internal update should stay easy. Anything requiring exact human review still receives it.
4. Test GPT-6.2 Sol against the current configuration before changing defaults. Preserve existing cost commitments and gated escalation. Remove arbitrary workflow restrictions incrementally once the new path proves it can manage time, costs and repetition.
5. Use internal employee work as the first proving ground. A customer-facing agent would need separate tenancy, onboarding, contracts, support, isolation testing and economics. Keep customer rollout outside this migration.

## First implementation assignment and current gate

The [first controlled evaluation](EMPLOYEE_AGENT_LIVE.md) exercised meeting questions, independent tool selection, verified sources, a change of objective and recovery in the existing chat stack. The original Assistant also reached the correct initial dispatch decision. One managed correction failed despite accurate quotes. Keep the default unchanged.

The [hosted trial](EMPLOYEE_AGENT_HOSTED.md) demonstrated recovery during pending calls. The [first Phase 2 exercise](EMPLOYEE_AGENT_PRIVATE.md) produced and revised a private PDF and an unsent Inbox reply and handled an unrelated Word checklist. The managed model was live. Mail was fictional and the worker ran locally.

The [hosted private trial](EMPLOYEE_AGENT_HOSTED_PRIVATE.md) passed the synthetic publication, competing edit, independent browser and access withdrawal checks. Keep real data and employee rollout gated separately.

The [first Phase 3 responsibility](EMPLOYEE_AGENT_RESPONSIBILITIES.md) demonstrated a changed deadline, partial evidence, irrelevant instructions in an incoming email and early closure across fresh worker processes. The deadline, outage and cancellation paths have local database checks. The [hosted deadline and local memory trials](EMPLOYEE_AGENT_DEADLINE_MEMORY.md) then verified a single private reminder after a real process exit and a writing preference across replacement sessions. Delivery was delayed by lease recovery. The [local live concurrency trial](EMPLOYEE_AGENT_CONCURRENT_WORK.md) verified independent managed work during an occupied lease, redirection, split commitments and revocation before evidence release.

The [hosted recovery pilot](EMPLOYEE_AGENT_RECOVERY.md) passed the targeted Phase 3 checks for independent work, worker replacement during a Mail outage, pinned text attachments and explicit reauthorization. Local clock tests covered quiet hours and daylight saving transitions. Advance to Phase 4 for fictional assignments. Keep employee release gated on broader A8–A11 coverage, real integrations, retention and acceptance.

The [first A12 exercise](EMPLOYEE_AGENT_PROSPECTS.md) verified a narrow prospect update with live managed reasoning and local services. The Agent selected between similar records, asked for clarification, retained a date and respected a competing edit. Home, relationship and audit readback agreed. The [reviewed handoff exercise](EMPLOYEE_AGENT_HANDOFFS.md) verified a team-visible request, recipient access controls and progress checks with five live sessions. Local tests covered duplicate suppression, cancellation and changed permissions. The [A12 booking trial](EMPLOYEE_AGENT_BOOKINGS.md) verified reviewed and delegated scheduling, a conversational move, conflicts, stale approval and consistent readback with six live sessions. The [A13 reply exercise](EMPLOYEE_AGENT_COMMUNICATIONS.md) verified a reviewed attachment, conversational replacement and status recovery after a simulated timeout. No real messages were sent. The [A14 cross-team trial](EMPLOYEE_AGENT_COMPANY.md) passed four fictional assignments with separate grants and local workers. Keep actual communication, ledger and agreement execution behind their existing controls. Phase 5 began with [local input recovery](EMPLOYEE_AGENT_COMPUTER.md). Next verify managed file production and isolated Render replacement against A15–A16. Hosted execution and employee acceptance of business changes remain open.

Track the remaining Phase 1 gaps separately. Live coverage of a pending-call restart does not establish every interruption in A3 or every disclosure surface in A4. Reconcile open reservations and verify the storage, withdrawal and deletion policy before any employee-data cohort. See the [acceptance scorecard](EMPLOYEE_AGENT_ACCEPTANCE.md#release-scorecard).
