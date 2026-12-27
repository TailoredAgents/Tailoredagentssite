# What runs the TA employee assistant

**Source and local checks · December 27, 2026 · [TA 25e8776](https://github.com/TailoredAgents/Tailoredagentssite/commit/25e87767728c0277dc03e5d52d25a88ca5946274)**

TA already has the business systems an employee agent needs. Staff can assign a relationship next step, accept it on Home, finish it and look up the outcome. The missing experience is being able to keep chatting while an assignment runs, ask a specialist to check the work and get a verified result back in the original conversation. OpenClaw is a planned runtime. The TA checkout has no OpenClaw worker, plugin, package dependency or live integration evidence.

[Team experience](OPENCLAW_TEAM_PLAN.md) · [Proposed engineering design](OPENCLAW_ARCHITECTURE.md) · [Acceptance cases](EMPLOYEE_AGENT_ACCEPTANCE.md)

## Product map

The public site attracts inquiries for custom AI, automation, integrations and software. Websites and SEO are optional services. Inside the [employee dashboard](../app/dashboard), a lead can move through discovery, an opportunity, a proposal, a client project and ongoing service. The relationship ties together people, calls, correspondence, calendar entries, handoffs and deliverables. Commercial records, agreements, billing and reconciliation have additional controls. A record being visible in the dashboard does not establish permission to act on it.

| Area | Implementation and boundary |
| --- | --- |
| Application | [Next.js 16.4.6, React 19.3, TypeScript](../package.json) on [Node 22](../.nvmrc). Dashboard and server routes share [Better Auth](../lib/dashboard/auth.ts), workspace membership and [PostgreSQL](../lib/dashboard/db.ts). The [Render blueprint](../render.yaml) defines web, database and a five-minute cron. |
| Daily work | [Relationships](../lib/relationships), [Outreach](../lib/outreach), [Inbox](../lib/inbox), [meetings](../lib/meetings), [sales](../lib/sales), [calendar](../lib/booking) and [client success](../lib/client-success) own their domain records. Home and Assistant read across them. A meeting transcript, suggestion, accepted assignment and confirmed booking prove different things. |
| Other clients and services | [Mail](../apps/mail) is a separate SvelteKit / Cloudflare Worker and D1 application with its own connection. [iPhone](../apps/ios) is a companion client. Voice, messaging, push, Stripe and other providers retain separate configuration and activation gates. |
| Other AI work | [Meeting intelligence](MEETING_INTELLIGENCE.md), [lead intelligence](LEAD_INTELLIGENCE.md), [call analysis](CALL_RECORDINGS.md) and [SEO](SEO_MANAGER_SETUP.md) have distinct triggers and controls. Changing employee chat does not migrate these jobs or combine their allowances. |

## What happens when someone asks for work

Consider “Read this call, summarize the promise and draft a follow-up for me.”

1. **Identify the employee.** [Chat UI](../components/assistant-chat.tsx) posts to [the chat route](../app/api/assistant/chat/route.ts). The route checks origin, dashboard identity, session, payload and rate. [The store](../lib/assistant/chat-store.ts) resolves a native grant, checks thread ownership, saves the request ID and queues a turn. A repeated request ID must agree with the saved input. The route returns state and can launch work after responding. Active chat ordinarily polls every 2.5 seconds.
2. **Claim a step.** [The worker](../lib/assistant/chat-worker.ts) runs immediately where possible. The [scheduled endpoint](../app/api/cron/search-console/route.ts) also advances work. [Claims](../lib/assistant/assignments.ts) use a 90-second lease and allow one ordinary live step per workspace. This prevents some races but can delay an unrelated question from another employee. Normal assignments have a seven-day window.
3. **Build context.** [The runner](../lib/assistant/chat-runner.ts) supplies instructions, time, employee, mode and private notes. Recent history is bounded to 20 turns and 32,000 bytes. [Personal memory and older chats](../lib/assistant/memory.ts) use employee-scoped Postgres text search. A changed memory snapshot invalidates an unexecuted model response. [Published guidance](../lib/assistant/knowledge.ts) and [files](../lib/assistant/documents.ts) have their own audience, version and lifecycle rules.
4. **Reason and select tools.** TA calls [OpenAI Responses](../lib/assistant/chat-provider.ts) directly with `store:false` and disables parallel function calls in the ordinary loop. [Model policy](../lib/assistant/model-policy.ts) starts at `gpt-6.1-sol` low. It allows Sol medium or high, then `gpt-6-astra` high after a completed Sol-high request. The policy limits Astra to two requests and the runner allows four routing changes. Provider storage settings do not erase TA history or receipts.
5. **Obtain evidence.** The model can discover a schema with `find_business_tools` and call it with `use_business_tool`. For this request it could read `get_call`, `get_lead` and `get_conversation` under current permissions. TA validates inputs and executes the underlying service. Separate tools support file inspection, document creation, published knowledge, a work plan, clarification and optional web research or sandboxed calculation. Retrieved text is evidence, never authority.
6. **Act or wait.** Saving a draft and sending it are separate actions. [Access](../lib/assistant/access.ts) refreshes the grant and checks scopes, role and paused writes. [Actions](../lib/assistant/actions.ts) support proposal, approval, direct execution where permitted and receipts. The ordinary chat key includes the turn and parsed intent. Repeating that intent in a different turn requires separate protection. Email sending requires review even in direct mode. Unknown outcomes stop dependent work.
7. **Finish and recover.** TA saves intermediate state, activity and request usage. [Plans](../lib/assistant/assignment-contract.ts) can have 12 ordered items and the runner caps execution at 36 steps. A pending review, missing employee input or unfinished plan can suspend the job. An ordinary final answer with no outstanding plan can complete without an independent check of every claim. For a replacement, require evidence for each requested output, such as a reopened draft with the expected recipients and revision.

The company ledger reserves estimated usage before a call, reconciles returned usage and keeps uncertain requests reserved. Company settings can permit uncapped use. Assignment and routine ceilings can still apply. An external runtime needs its own metering and enforcement, including retries and child sessions.

## Three different interfaces

| Path | What it actually does |
| --- | --- |
| Default dashboard | TA drives the model and tool loop above. The user can choose read, review or direct access and opt into narrower channel or background capabilities. [Background identity](../lib/assistant/background-identity.ts) governs work beyond a browser session. [Routines](../lib/assistant/routines.ts) and [proactive jobs](../lib/assistant/proactive-worker.ts) are separate from ad hoc requests. |
| Managed experiment | A selected, enrolled [meeting](../lib/assistant/managed/meeting.ts) enters a separate [queue](../lib/assistant/managed/queue.ts). [OpenAI's SDK](../lib/assistant/managed/provider.ts) creates beta agent sessions. Simple questions use the default profile. [Analysis](../lib/assistant/managed/analysis.ts) uses `gpt-6.2-sol` medium with structured evidence. Both set `multi_agent.enabled` to false. Concurrent assignments are independent jobs. The [worker](../lib/assistant/managed/worker.ts) checkpoints, verifies and cleans up. Existing fictional handoff, booking, draft and deadline trials provide useful tests. Their results do not establish everyday availability. |
| Operations MCP | The [route](../app/api/mcp/operations/route.ts) and [server](../lib/assistant/server.ts) expose tools to authorized external clients over Model Context Protocol. The client supplies the reasoning loop. Operations supports discovery, reads, `prepare_*`, `execute_action` and receipt lookups. [Mail MCP](../apps/mail/MCP_SETUP.md) has independent grants. Neither connection grants all dashboard capabilities. |

### Measured tool inventory

Loading the registries at the audited commit gave **82 read definitions and 67 change definitions**. In a regular, all-scopes owner fixture the [native catalog](../lib/assistant/chat-tools.ts) exposed **139** of those 149 definitions. This measures discoverability before service checks. It excludes the separate model tools above and does not measure a live employee's permissions.

- [Reads](../lib/assistant/tools/reads.ts) include CRM, calls, meetings, calendar, tasks, handoffs, service work, reporting, finance, memories and goals. The [14 scopes](../lib/assistant/config.ts) do not replace domain checks.
- [Changes](../lib/assistant/tools/changes.ts) include creating records, saving drafts and managing follow-ups. The ten omitted native definitions comprise three Stripe operations, four card operations and three consultation operations without notification. The corresponding consultation variants **with** notification can still appear and queue a customer text. Do not substitute one for the other.
- [Relationship actions](../lib/assistant/tools/relationship-changes.ts) already include `request_relationship_handoff` and `update_relationship_handoff`. In ordinary chat these can follow direct mode. The separate [managed handoff](../lib/assistant/managed/handoffs.ts) uses fictional recipients and a reviewed publication path. One successful pilot cannot establish the review policy of the other path.

## Migration findings and release tests

| Priority | Finding at this commit | Test before rollout |
| --- | --- | --- |
| First | Ordinary claims exclude only `managed-meeting-v1`. A new runtime label alone leaves work eligible for the old worker. Resume, review wakeup, stop, expiry and the worker's “more” query also assume current state shapes. | Make engine ownership explicit and durable beyond cleanup. Exercise old, new, missing and unsupported values across every lifecycle path. Deny unsupported values, keep legacy work readable and drain incompatible processes before enabling intake. |
| First | A thread permits only one active turn, including paused and waiting states. Both the UI and [database index](../db/migrations/0055_assistant_assignments.sql) enforce that experience. | Keep short conversational turns separate from long assignments. Ask about the calendar while a report runs, correct just that report, then stop one job without blocking a teammate. Preserve existing turn constraints for old chats. |
| First | [CRM handoffs](../lib/relationships/handoffs.ts) assign accountability. Authorized team readers can see context and history. Only the recipient can accept and complete. | Show the publishing audience. Use team-safe summaries for CRM. Require a separate participant check for confidential questions, restricted attachments, search, previews, alerts and future recall. Verify with a third person of the same role. |
| Before writes | A model may report a result that a service has not confirmed. A retry in a fresh turn can produce a different action key. | Bind one durable business action to the assignment and approved content revision. Interrupt after saving, recover by receipt, reopen the result, and reject stale approvals and late child results. |
| Before automation | Routine triggers, reviewed action wakeups, delivery and cost controls live in TA. Another scheduler or independent sender can duplicate work. | Assign exactly one scheduler and sender per obligation. Revoke the grant while work sleeps, change the due time, restart and prove that one authorized alert or none occurs. Reconcile all charges. |

**How to test the existing handoff today.** Start with a fictional lead. The sender requests a next step, recipient and due time. Check `list_relationship_handoffs` for both people, `get_relationship_handoff` for history and `get_daily_priorities` for the separate handoffs collection. The recipient accepts at the latest revision and completes with a factual outcome. Check that the original sales owner remains unchanged. Repeat an old revision and confirm rejection. An assignment alone does not send a message, reserve a meeting or grant access to the sender's files.

## Evidence from this audit

On Node 22.19 with disposable loopback PostgreSQL databases, fictional identities and simulated providers, **129 tests passed and one live trial was skipped**. These are targeted tests, not a full regression run.

| Run | Files | Result |
| --- | --- | --- |
| Chat, controls and teamwork | [Chat](../lib/assistant/chat.integration.test.ts), [CRM handoffs](../lib/relationships/handoffs.integration.test.ts), [managed handoffs](../lib/assistant/managed/handoffs.integration.test.ts), [policy](../lib/assistant/model-policy.test.ts), [request boundaries](../lib/assistant/security.test.ts), [analysis](../lib/assistant/managed/analysis.test.ts), [outbound](../lib/assistant/outbound.test.ts) | 78 passed, live managed handoff skipped |
| Private work | [Documents](../lib/assistant/documents.integration.test.ts), [knowledge](../lib/assistant/knowledge.integration.test.ts), [communications](../lib/assistant/communications.integration.test.ts), [proactive work](../lib/assistant/proactive.integration.test.ts) | 51 passed |

A separate local probe inserted one synthetic queued turn at a time into the disposable chat database and called `claimAssignment(id)` without invoking any model or business action. The native worker claimed a legacy null state, an OpenClaw placeholder and an arbitrary unknown runtime. It left the managed marker alone. This confirms a migration hazard if a new queue shares that table. There was no OpenClaw job in production under test.

No production grants, hosted latency, provider delivery, spending, signed-device behavior or end-to-end OpenClaw outcome was evaluated. For the next experiment use [A1–A4, A10 and A20](EMPLOYEE_AGENT_ACCEPTANCE.md#acceptance-matrix) before adding any business writes.
