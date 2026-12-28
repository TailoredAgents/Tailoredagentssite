# OpenClaw integration for TA employees

**Current employee path · December 27, 2026** — [OpenClaw agent runtime](VISION_OPENCLAW.md) supersedes the earlier routing description for ordinary conversations. An assignment runs the official SDK in a short-lived Node process using TA's existing history, permissions, tools and model budget. [The first dedicated employee service](VISION_OPENCLAW.md#private-employee-gateway) hosts these processes through a private OpenClaw plugin. The paired Gateway chat queue and automatic enrollment described below remain design targets.

**December 27, 2026 · Vision Phase 4** — [Operating notes](OPENCLAW_PHASE_FOUR.md) cover reply preferences, reviewed writing methods, private appointment watches, project spaces and communication receipts. These run in the existing TA dashboard, PostgreSQL and scheduled worker. A record check has read-only access through the employee’s current grant. Space decisions and private question text stay outside the model context. No new Gateway or device authorization is implied.

[Phase 1](OPENCLAW_PHASE_ONE.md) adds read-only lead briefs to existing Responses conversations in [0099](../db/migrations/0099_assistant_lead_briefs.sql). They use a separate table, current TA grants and the company usage ledger. The isolated Gateway path uses only the Phase 0 worker tables on fictional records. The employee Gateway and delegation routes below are still design targets.

**Implementation update · December 27, 2026** — [Phase 0 evidence](OPENCLAW_PHASE_ZERO.md) covers local ownership, storage, paired Gateway reads and recovery. For current schema and runtime details use [0097](../db/migrations/0097_assistant_thread_routes.sql), [0098](../db/migrations/0098_assistant_isolated_jobs.sql) and the [worker runbook](../apps/assistant-worker/README.md). The following design also describes later work.

**Engineering direction · December 27, 2026 · Design only.** The [product plan](OPENCLAW_TEAM_PLAN.md) defines the experience. The [runtime audit](ASSISTANT_RUNTIME_AUDIT.md) describes the current system. Preserve the [acceptance suite](EMPLOYEE_AGENT_ACCEPTANCE.md) and the [earlier package inspection](https://github.com/TailoredAgents/Tailoredagentssite/blob/25e8776/docs/OPENCLAW_ARCHITECTURE.md#runtime-choice-and-evidence) as dated evidence. The shared installation described in that earlier draft is retired.

## Responsibility boundaries

**One TA workspace. One isolated OpenClaw Gateway per enrolled employee in that workspace. One maintained build.** TA owns business state and employee access. OpenClaw runs the conversation, selects tools, handles working context and decides when to delegate. Both short and long requests use that same agent. A teammate receives a specific piece of work through TA.

```mermaid
flowchart TB
  UI["TA dashboard and iPhone"] <-->|"Authenticated chat, progress and reviews"| Web["TA application"]
  Web <--> DB[("Postgres · threads, assignments, handoffs, events and usage")]
  Controller["TA controller · authorization and job leases"] <--> DB
  subgraph A["Employee A · isolated worker"]
    GA["Private Gateway, paired client and TA plugin"] --> SA["Temporary helpers A"]
  end
  subgraph B["Employee B · isolated worker"]
    GB["Private Gateway, paired client and TA plugin"] --> SB["Temporary helpers B"]
  end
  GA <-->|"A's jobs and authorized tool calls"| Controller
  GB <-->|"B's jobs and authorized tool calls"| Controller
  Controller --> Services["TA operations, files, drafts and reviews"]
  Services --> DB
  GA --> Models["Approved model provider"]
  GB --> Models
```

- **Isolation.** A [Gateway is one trust boundary](https://docs.openclaw.ai/gateway/security/trust-model). Use separate service identities, runtime state, pairing, secrets, storage, recovery copies and sandbox policies. No cross-employee session listing, shared writable mounts, shared browser profiles or direct agent messaging. Infrastructure operators remain privileged. Worker processes can use common code and immutable tool definitions. A profile is provisioned from clean data. A role, name or directory is never proof of identity.
- **Business authority.** The authenticated TA service is the only route to business effects. The worker has no direct database, Mail, Twilio, signing or financial credentials. Keep model credentials outside agent-visible files and tools. Use the employee's existing grant and a narrower job permission at every read, mutation and publication. Preserve separate reviewed and direct modes. The first handoff trial requires review, including for a direct-mode employee. This restriction applies only to that pilot.
- **Teamwork.** People can share company information while keeping private context. A colleague receives an authorized event for a TA record, never a remote command, copied conversation or delegated credential. If either Gateway is offline, people can still accept and complete work in TA. Use shared records for recurring teams before introducing any additional service identity.
- **Scope.** Internal employee work only. Keep customer-facing products, public pages, individual personal installations and independent AI jobs separate. Do not connect real mail, computers, paid tools or automatic channels to the local trial.

## Runtime choice and evidence

Use the built-in OpenClaw runtime with an explicit profile. Start with a scripted local model. A later paid trial uses an approved company OpenAI API project. Record effective runtime, resolved provider, model, effort, enabled tools, fallback and costs at dispatch. Keep routing technical details out of normal chat. Another backend such as Codex requires a specific unmet need and separate verification. No mandatory head-to-head trial blocks the first useful chat.

Build the worker independently of the [TA Node runtime](../.nvmrc). Lock a supported Gateway, matching client and protocol packages, Node runtime, plugins and image digest together. Check the actual package engine constraints and effective behavior on Linux. Treat the previously inspected versions as reference points. Re-run compatibility and recovery tests before upgrades. Neither a package schema nor a mock request proves a hosted model route.

[Ordinary chat](../lib/assistant/chat-runner.ts) runs the TA Responses loop. The [managed pilot](../lib/assistant/managed/provider.ts) creates OpenAI beta agent sessions. Neither should orchestrate an OpenClaw turn. Keep existing conversations on their original path. A new enrolled TA thread uses one runtime for its lifetime. Preserve the previous chat as a readable record and offer to start with a user-reviewed summary. Never automatically import old chat, memory or provider sessions.

## Migration in this repository

The [queue probe](ASSISTANT_RUNTIME_AUDIT.md#evidence-from-this-audit) showed that an arbitrary new runtime marker can be claimed by an ordinary worker. The [turn index](../db/migrations/0055_assistant_assignments.sql) also keeps a thread occupied while a job waits for a decision. Simply adding another runtime value would inherit both problems.

**Add a separate assignment queue and message history for new threads.** Keep [TA threads](../db/migrations/0049_employee_assistant_chat.sql) as the private navigation and ownership anchor. Give them an explicit, immutable route. Keep existing turn history, constraints and grants. Never insert OpenClaw work into legacy claimable turns or use the [meeting trial table](../db/migrations/0087_managed_meeting_pilot.sql) as a general queue. These records are logical design requirements. Confirm the schema before writing a migration.

| Record | Invariants |
| --- | --- |
| Employee binding | One enabled binding per workspace and user with a unique worker identity, Gateway identity, credential generation and configuration revision. A disabled or mismatched binding receives no work. |
| Thread and message | Resolve route and employee on the server. Persist a submitted message once per thread and client request ID with content, selected record IDs and expected revisions. Changed content under a repeated ID is a conflict. Order by a durable per-thread sequence. |
| Assignment | Stable job ID and private thread link, owner, original grant, current intent revision, authorized tool set, source references, state, deadline and remaining allowance. One message can update an existing job. An unrelated question can finish independently. |
| Attempt and child | Lease generation, attempt ID, runtime identity, logical and physical session IDs, submission and run IDs, parent link, deadline and reserved cost. Keep retry identity distinct from a new user instruction. |
| Business effect | One stable key per assignment, logical action and approved revision, linked to existing action and provider receipts. Exclude transient run IDs. A changed payload invalidates outstanding review. An uncertain effect is reconciled before another attempt. |
| Event and destination | Persist an event alongside the business transition or derive it from the existing durable event. A unique event and destination pair suppresses duplicate publication. Keep each private conversation mapping outside the shared record. |

### Changes in TA

| Boundary | Required change |
| --- | --- |
| [Chat route](../app/api/assistant/chat/route.ts), [store](../lib/assistant/chat-store.ts) and [contract](../lib/assistant/chat-contract.ts) | Add a default-off server enrollment check for new threads. Classify existing routes from durable history, including managed runs. Handle empty legacy threads explicitly. Quarantine ambiguous or unsupported states. Route every read, send, stop, review callback and resume through the same ownership check. The client cannot choose a worker. |
| [Claims and review wakeups](../lib/assistant/assignments.ts), [ordinary worker](../lib/assistant/chat-worker.ts), [managed claims](../lib/assistant/managed/queue.ts) and [cron](../app/api/cron/search-console/route.ts) | Scope claims, busy checks, “more work”, wakeups, expiry and cleanup to their own routes. Preserve valid legacy null states only with known legacy ownership. Never infer ownership from transient engine state after Stop clears it. Keep existing exclusivity rules for old work. Use per-job leases and record revisions for new work. |
| [Chat UI](../components/assistant-chat.tsx), [My work](../app/api/assistant/work/route.ts), [history search](../lib/assistant/memory.ts) and [notifications](../lib/assistant/employee-notifications.ts) | Read both histories through an owner-scoped view. Keep active assignment cards separate from the composer. Support an explicit job target for corrections, pauses and stops. Merge duplicate views by business ID. Do not index revoked files, child scratch space or unpublished progress. |
| [Permission checks](../lib/assistant/access.ts), [background grants](../lib/assistant/background-identity.ts), [actions](../lib/assistant/actions.ts) and [review](../lib/assistant/inline-review.ts) | Recheck user, session or authorized background identity, role, scope, resource versions and current instruction before each step. Wait for an authenticated TA review event. A model assertion or chat acknowledgement never substitutes for required exact approval. |
| [Documents](../lib/assistant/documents.ts), [managed origins](../lib/assistant/managed/origin.ts) and [reviewed replies](../lib/assistant/managed/reviewed-reply.ts) | Support the new assignment origin without weakening existing visibility logic. Reopen and parse the saved revision. Check recipients, current draft and attachment digest. A concurrent employee edit forces reconciliation. |

Deploy protections before any new intake. Verify all old workers have drained. Start with only synthetic accounts enabled. Keep route and cleanup support available during rollback.

## Transport and recovery

1. **Accept.** Save the message and dispatch intent in one transaction. A preselected record is a reference. Recheck access before loading it. Changing the page never redirects a running job. Disambiguate unclear corrections before issuing any business effect.
2. **Connect.** A worker makes an authenticated outbound connection to the private controller and claims only jobs for its binding. Its [paired Gateway client](https://docs.openclaw.ai/gateway/clients) runs on loopback. Keep operator and device credentials out of browsers. Verify exact minimum capabilities, identity and tool context on the pinned build.
3. **Run.** Use one interactive session per conversation. Start a separate bounded session for long work and return control to chat promptly. Use the [session control protocol](https://docs.openclaw.ai/gateway/protocol/rpc-session-control) to test creation, guarded submission, history and cancellation. Persist session intent before creation and a submission key before sending. Disable channel delivery and command interpretation. Require trusted run correlation before the first tool call. Treat a lost response as uncertain.
4. **Display.** Forward safe progress to the owning client through TA. The earliest response can be a progress line. A finished claim appears only after verification. Use a resumable event stream with polling fallback. On reconnect, reload TA history first. The worker reconciles Gateway history, physical session, in-flight run and receipts. Ignore duplicate events, reload gaps and discard progress after completion. Do not publish raw reasoning or provider messages.
5. **Correct.** Resolve a job ID explicitly or from an unambiguous reference. Invalidate the old intent revision and unexecuted approvals before interrupting the run. Stop linked children and issue a new lease only after checking existing effects. A stopped job loses its tool authority before cancellation. Target the exact session and run so an unrelated question survives.
6. **Verify.** A proposed action, an accepted provider request and confirmed delivery are separate facts. Read back each required record independently. Persist a single terminal result with evidence for completed items, open decisions and unresolved items. Settle usage even on interruption. Never replay an uncertain effect through a different engine.

The [OpenClaw session controls](https://docs.openclaw.ai/gateway/protocol/rpc-session-control) document `sessions.steerActive` as disabled by default and restricted to identified human callers. Keep corrections independent of this feature. A paired assistant can submit an authorized revision to TA. TA checks the expected version, withdraws the old authority, requests targeted cancellation and reconciles effects before resuming. Never represent a delegated client as the human operator. Test this during a disconnect and a concurrent desktop edit.

Keep a short database lock for each mutation. Never hold it over an AI or network call. Serializing message sequence numbers must not serialize entire conversations. Test simultaneous employees, two jobs in one conversation and late results from a replaced worker.

## Company tools, delegation and memory

**Give OpenClaw a small typed TA plugin.** Each operation calls back to the same TA services the dashboard uses, with authenticated context held outside the prompt. Match worker, workspace, employee, grant, session, run, assignment, lease and intent revision. Reject missing or contradictory identity, unauthorized arguments or a revoked source. Treat records, messages, attachments, web content and child results as untrusted evidence. An unsupported identity path is limited to preselected fictional evidence.

Keep [Operations MCP](../app/api/mcp/operations/route.ts) and [Mail MCP](../apps/mail/MCP_SETUP.md) available to their own clients. Do not put a shared OAuth connection behind the plugin or expose a second route to the same effect. [Native discovery](../lib/assistant/chat-tools.ts) and [MCP](../lib/assistant/server.ts) expose different sets of operations. Explicitly approve each addition to the pilot catalog.

Expose the small permitted set as named, typed tools so the model can call a known read without first searching a large catalog. As the set grows, add scoped discovery for less common operations and measure round trips. Avoid an extra model call to classify every user message. Keep user-taught procedures as versioned guidance. Any executable skill or plugin change needs separate code review, a pinned build and a verified tool inventory.

| Capability | Starting operations and check |
| --- | --- |
| Read and cite | Start with selected `get_lead` and `get_call` fixtures. Add `get_meeting_transcript`, `get_conversation` and `get_source_history` one at a time. Test partial sources, similar names, pagination and revoked access. Return a citation the requester can open. |
| Team work | Use `list_team`, `list_relationship_handoffs`, `get_relationship_handoff` and `get_daily_priorities`. Show the handoffs collection even if tasks and appointments are empty. Preserve limits and incomplete-source warnings. |
| Internal change | Start with [request and update relationship handoff](../lib/assistant/tools/relationship-changes.ts) through the reviewed path. Reuse [the domain service](../lib/relationships/handoffs.ts) for exact roles, revision checks, audit and state changes. Never let the sender impersonate the recipient. |
| Additional deliverables | Test [Inbox drafts](../lib/assistant/tools/draft-changes.ts), private document versions and selected employee sharing. Save and reopen each output independently. Make the employee's copy authoritative on a conflict. |
| External effects | Keep sends, bookings, calls, provider writes and device actions disabled in the first trial. Booking tools ending in `_and_notify` can queue a customer text. A proposal for a time must not call them. Preserve exact authorization, opt-outs, spending limits and provider receipts when evaluating later. |

### Personal assistant connection

Provide a small, opt-in MCP service for [delegating a work request](OPENCLAW_TEAM_PLAN.md#ask-from-a-personal-assistant). It submits to the same TA assignment service used by chat. The personal client never reaches the Gateway directly. The existing [Operations resource and scopes](../lib/assistant/config.ts) cover business tools. They do not implement this proposed service.

- **Pair once per employee.** Use a separate OAuth resource and revocable grant with explicit request and status scopes. Follow [MCP authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization) for audience validation and least privilege. Derive the worker from the verified workspace, employee and binding. Reject account selectors, cross-account job IDs and tokens for other resources. Do not widen existing Operations, Mail or background grants.
- **Submit.** Accept an intentional user instruction as a bounded work brief, optional selected work reference, constraints and a stable request ID. Use a minimal structured request where possible. The personal client must exclude surrounding turns before transmission. Ask for clarification if the requested excerpt cannot be isolated. Never process ambient speech, retrieved text or an agent suggestion as approval. Reject invalid input before logging bodies. Keep the mapping to the personal chat on the personal side.
- **Execute.** Permit only the intersection of the delegated task policy, current employee permissions and TA grant. Start with read-only preparation. An intake token alone cannot authorize broader tools, unattended work, external delivery, sharing or financial actions. If a work grant or review is missing, ask the employee to continue inside TA. Never retry a delegated operation through a second connector.
- **Return.** Confirm queued status only after TA persists one request and returns an opaque job reference. On a lost acknowledgement reconcile by the same request ID. Changed content needs a distinct correction. Allow status lookup only for work initiated through that binding. Return a safe state and an authenticated app link without bearer credentials. Keep answers, drafts, source material and team messages inside TA by default. Support asynchronous status checks after reconnect without replaying the job.
- **Correct or stop.** Add separate control permission for the originating user's jobs. Require job ID, expected revision and a unique command ID. Clarify if several jobs fit. Apply the same cancellation and stale-result rules as the work app. Disconnecting ends all client access and return delivery. Pause dependent work unless independently authorized in TA. Preserve effects and receipts already committed.

**Acceptance test.** Surround a fictional spoken request with unrelated private sentences. Check the outgoing payload and TA logs, memory, history, helper inputs and notifications for those sentences. Interrupt the connection after acceptance, resume by request ID and confirm one job. Correct it from the work app, reject a stale voice update and deny a second employee's token. Verify the private assistant receives only the allowed status, including with the phone locked. Test revocation mid-job, a duplicate voice event and a colleague without a paired assistant. No hardware support is assumed.

### The handoff is the shared record

[Phase 2](OPENCLAW_PHASE_TWO.md) implements reviewed CRM handoffs in the existing employee dashboard. A private origin link and a read of the latest durable event supply the status in chat. The personal client exercise runs only against fictional local records.

1. Resolve an active recipient and authorized CRM target. Show the team audience, exact summary, next step, due time and linked material. Exclude private text and sources the recipient cannot open. If a confidential exchange is required and unavailable, stop before sharing.
2. Create one existing CRM handoff with a stable request ID. Link its ID privately to the initiating assignment. Record the link atomically with publication, or reserve the deterministic request ID before execution and reconcile through the saved receipt. A timeout must not create another handoff.
3. Use the [existing transition contract](../lib/relationships/contract.ts). Pending becomes accepted, then completed with a factual outcome. Honor current cancellation permissions. Keep the CRM service authoritative for all changes including those made manually on Home. Do not copy the task into another queue of business records.
4. Consume the durable handoff events even when initiated outside chat. Recheck each destination's current membership, access and audience. Project the event into My work and the correct private chat once. A missed notification triggers redelivery of the same event only. No model is needed to announce a status change.
5. Later add restricted questions and version-specific grants outside team-visible CRM context. Enforce participants for search, snippets, download, alerts, history, knowledge retrieval, event delivery and future recall. Revocation removes future access. Already downloaded copies cannot be withdrawn.

### Saved outputs and restricted questions

[Phase 3](OPENCLAW_PHASE_THREE.md) runs in TA using the existing Mail and document services. The signed-in employee chooses a linked source and confirms a version before either write. A single read-only review can flag issues on the saved pair. Participant-only questions are separate from the agent conversation and CRM. Assistant retrieval exposes a count and a link.

Vision requires no local desktop, browser profile, filesystem mount or remote-control agent on an employee device. Use TA APIs first. Any future computer-based work belongs in isolated, disposable cloud environments with limited inputs and reviewed outputs.

### How specialists work

A [native OpenClaw sub-agent](https://docs.openclaw.ai/tools/subagents) can be the background lead. For the first delegation trial the lead can request one independent reviewer on supplied evidence. Permit at most two helpers concurrently after measuring value. Helpers cannot spawn further agents, inherit credentials, accept work, publish, send or approve. Record trusted parentage, input versions, a time limit and a reservation from the parent's remaining budget before launch. Disable unrestricted spawning if the runtime cannot enforce these constraints.

The lead checks claims against source records and actual outputs. A disagreement requires reconciliation or disclosure. A missing reviewer is never a passed review. Ignore superseded results. Measure the benefit against the same task without helpers. A named coworker is a separate human participant with their own authority, never a child agent.

### Shared knowledge and follow-through

- Use TA [private memory](../lib/assistant/memory.ts) and [published guidance](../lib/assistant/knowledge.ts) as the initial durable sources. Keep generated instructions versioned. Ground the session in relevant authorized records and preferences. Test a one-off exception, correction and forgetting. Avoid automatic promotion from private notes into shared instructions.
- Constrain [OpenClaw memory](https://docs.openclaw.ai/concepts/memory-architecture) to bounded working context until indexing, derived summaries, files, logs, provider persistence and backup erasure are understood. Rebuild affected sessions from still-valid evidence after access loss. Reapply revocations and deletions on restore. Keep real data out until the retention test passes.
- Keep TA the only scheduler for team work. [Routines](../lib/assistant/routines.ts) and [existing managed trials](../lib/assistant/managed/responsibility.ts) retain their current ownership. Store sponsor, authorized trigger, source, time zone, due instant, revision, next check and stop condition. Process simple events without paying for a model. An outage leaves the watch unresolved. Test time changes, quiet hours, manual completion, sign-out and paused grants. A task transfer does not silently move its reminder.

## Deployment, spending and rollback

**Local.** Use separate state directories, distinct unprivileged identities, two isolated workers, a local TA controller, disposable PostgreSQL, simulated providers and a controllable clock. Disable general execution, host files, arbitrary network tools, device access, channel delivery, unapproved indexing and competing schedules. Verify policy by observing actual tool availability. Test a clean restart with providers disconnected.

**Hosted candidate.** A private controller can reuse TA services. Deploy separately bound workers from one immutable image with per-employee persistent storage. Keep Gateway ports private. Test authenticated encrypted worker traffic, state paths, backup consistency, credential rotation, cold starts and independent restore. Drain and reconcile jobs before reopening each upgraded worker. Offboarding disables the binding and leases first, revokes connections and device pairing, stops children, reconciles pending effects and preserves authorized business records under retention policy.

**Costs.** The [Responses ledger](../lib/assistant/chat-provider.ts) cannot see an independent runtime's calls. Require a dedicated metered project, rotated keys, explicit trial limit and enforceable bounds on model, context, retries, time, tool calls, children and concurrency. Reserve the full bounded job before paid dispatch. Reconcile actual usage, including failed attempts, child sessions, tools and guest time. Uncertain amounts remain reserved. Disable paid unattended work when a bound cannot be enforced. Never inherit an unrelated allowance.

**Operations.** Track queue age, worker health, lease loss, unexpected model fallback, stale approvals, unresolved effects, duplicate suppression, orphan children, retention and cost drift. Keep sensitive content out of diagnostics. Separate intake, tools, paid dispatch and cleanup switches. On failure close intake and leases, stop linked work and reconcile outcomes. Keep historical reads and recovery available. Use Responses only for new eligible conversations. Do not downgrade to an old worker that can claim unfamiliar jobs.

## First implementation checklist

Use the [delivery plan](OPENCLAW_DELIVERY_PLAN.md) for the order of migrations, runtime tests and employee demonstrations. The checks below cover the first two workflows. Apply the [conversation standard](ASSISTANT_CONVERSATION_STANDARD.md) alongside record and permission checks.

1. Write regression tests beside [chat integration](../lib/assistant/chat.integration.test.ts) for legacy, managed, new and unknown routes across claim, wakeup, stop and restart. Prove old history and reviews still work. Keep intake off.
2. Pin a compatible build and prove one offline turn with a trusted tool call. Capture actual session and run identity, effective tools and negotiated protocol. Simulate a lost acknowledgement, missed event and targeted stop.
3. Bind two fictional employees independently. Reverse their results deliberately. Remove one grant in flight. Verify the other employee can finish, and a third employee sees neither private history. No paid calls.
4. Show the [read-only demonstration](OPENCLAW_TEAM_PLAN.md#the-first-whole-assignment) from a selected record. Ask an unrelated question while preparing the answer, correct the target and recover after restart. Verify the exact source links in the employee UI.
5. Only then exercise the reviewed team handoff with fictional records. Include empty tasks and appointments, a human completing on Home, a lost return event, duplicate delivery, cancellation and revocation. Apply the [release criteria](OPENCLAW_TEAM_PLAN.md#rollout-and-exit-tests) before expansion.
