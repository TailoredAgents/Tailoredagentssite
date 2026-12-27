# OpenClaw integration design

[Founding team plan and costs](OPENCLAW_TEAM_PLAN.md) · [Existing acceptance matrix](EMPLOYEE_AGENT_ACCEPTANCE.md) · [Managed pilot evidence](EMPLOYEE_AGENT_PLAN.md#first-implementation-assignment-and-current-gate)

**Status** — Proposed internal architecture. Reviewed TA at `00dbaaa`, upstream documentation and published npm artifacts. No runtime, deployment, valid credentials, live performance or employee acceptance has been established by this review. Names for new tables, settings and services below are proposals.

## Responsibility boundaries

Use one OpenClaw Gateway for the trusted founding team. Provision one logical agent per enrolled user. Each has personal working context and can delegate to shared specialist definitions. Run the complete agent loop in OpenClaw. Let TA decide who requested work, which data and actions are available, what was saved, who should be alerted and who controls a pending decision.

```mermaid
flowchart TB
  UI["TA dashboard and iPhone"] --> Web["Authenticated chat and reviews"]
  Web --> DB[("Postgres · assignments, actions and receipts")]
  Worker["OpenClaw worker · paired local client"] -->|"claim, renew, report"| Controller["TA private controller"]
  Controller --> DB
  Worker <-->|"loopback WebSocket"| Gateway["Shared OpenClaw Gateway"]
  Gateway --> People["Founder agents"]
  People --> Specialists["Bounded specialist sessions"]
  People --> Runtime["Built-in runtime or Codex"]
  Specialists --> Runtime
  Runtime --> Models["OpenAI model API"]
  Gateway --> Plugin["TA tool plugin"]
  Plugin -->|"authenticated, run-bound calls"| Controller
  Controller --> Services["Existing TA services and permission checks"]
  Services --> Results["CRM, calendar, Inbox, files and Home"]
  Results --> UI
```

A founder uses the existing chat. The worker pulls an approved job from the controller. The Gateway chooses how to investigate. A tool plugin asks the controller for a permitted fact or action. TA checks the result independently and returns the receipt to the chat. The Gateway has no direct production database, signing, Stripe, Mail or Twilio credentials. There is one business approval path.

The [multiplayer guide](https://docs.openclaw.ai/start/multiplayer) describes shared operation and [multi-user mode](https://docs.openclaw.ai/concepts/multi-user) explains shared tool authority. This design accepts that trust model inside the founding team. A separate [agent workspace](https://docs.openclaw.ai/concepts/multi-agent) organizes files, persona and sessions. It is not a security boundary. Keep the Gateway operator interface for maintenance. Personal logins, independent client organizations and untrusted workloads would require separate decisions. Do not add outside clients to this installation.

## Runtime choice and evidence

| Question | Finding and consequence |
| --- | --- |
| What is being replaced? | [Responses provider](../lib/assistant/chat-provider.ts) requests `store:false`. [Model policy](../lib/assistant/model-policy.ts) starts with GPT-6.1 Sol and bounds Astra escalation. The [runner](../lib/assistant/chat-runner.ts) builds context and runs the model/tool cycle. OpenClaw replaces that cycle for enrolled assignments. Keep the interfaces and outcome checks. |
| Is the managed pilot already OpenClaw? | No. The [pilot adapter](../lib/assistant/managed/provider.ts) creates OpenAI beta agent sessions directly. The [analysis profile](../lib/assistant/managed/analysis.ts) uses GPT-6.2 Sol medium. These experiments remain a comparator and a source of tests. Do not send an OpenClaw task through this adapter as a second planning loop. |
| What runs inside OpenClaw? | Start with explicit `agentRuntime.id: "openclaw"` and the OpenAI model provider. Compare `"codex"` using the same supported model and effort. This first choice makes it easier to inspect the tool loop. Promote the measured winner per workload. [Runtime ownership](https://docs.openclaw.ai/concepts/agent-runtimes) |
| Does choosing an OpenAI model select Codex? | A model name alone is insufficient. Official routes, request overrides and plugin availability matter. Record actual runtime, fallback reason, tool inventory, provider route and resolved model for each run. Confirm with runtime diagnostics and a known tool call. Exclude fallback runs from claims about Codex. [Routing rules](https://docs.openclaw.ai/plugins/codex-harness/routing) |
| Can hosted Agents API run the team? | OpenClaw's documented [hosted configuration](https://docs.openclaw.ai/plugins/agentsapi) targets one personal Gateway. Keep it out of the shared design. This qualification applies to that plugin setup. It says nothing about whether our separate [direct Agents API](https://developers.openai.com/api/docs/guides/agents-api/overview) experiment can continue. |
| Who pays? | Prefer an isolated, metered OpenAI API project for reproducibility and company ownership. [ChatGPT plan sharing](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites) is a separate eligible opt-in, with [OpenClaw among supported tools](https://openai.com/index/devday-2026-recap/). It does not transfer personal ChatGPT memory, grant TA access or cover TA's other API calls. Avoid a founder's personal login as the team credential. |

**Version pin for the first compatibility check.** npm reported `2026.12.21` for [OpenClaw](https://www.npmjs.com/package/openclaw/v/2026.12.21), [gateway-client](https://www.npmjs.com/package/@openclaw/gateway-client/v/2026.12.21) and [gateway-protocol](https://www.npmjs.com/package/@openclaw/gateway-protocol/v/2026.12.21). The Gateway package declares Node `>=24.16.0 <25 || >=26.1.0`. The client requires `>=22.19.0`. TA's [.nvmrc](../.nvmrc) selects Node 22. Use a separately locked worker package and container on a patched, compatible Node 24 release. Keep the Next.js runtime unchanged. Confirm compatible Codex plugin, CLI, native dependencies and permissions on Linux before selecting the final image. Record image digest, installed versions and negotiated protocol. Replay the compatibility suite before upgrades.

The published protocol's `protocol.schema.json` exposes `sessions.create`, `chat.send`, `chat.history` and `chat.abort`. The Gateway's bundled plugin declarations include optional `agentId`, `sessionKey`, `sessionId` and `runId` in the tool context. This is static contract evidence. Availability during a real call, after restart, in a child and through Codex each require a test.

## Migration in this repository

The [December 27 TA audit](ASSISTANT_RUNTIME_AUDIT.md#migration-findings-and-release-tests) confirms the claim behavior below in a disposable database. It also covers the single active turn constraint, team visibility and differences between tool catalogs.

| Existing boundary | Change to plan |
| --- | --- |
| [Chat POST](../app/api/assistant/chat/route.ts) and [store](../lib/assistant/chat-store.ts) | Keep authenticated identity, request ID, origin checks, rate limits, file references and per-user history. Route new eligible threads server-side with a default-off allowlist. Persist a runtime discriminator and job in the same transaction. Existing threads stay on their original runtime. A user can start a new thread with a reviewed summary. |
| [Claims and waiting actions](../lib/assistant/assignments.ts), [ordinary worker](../lib/assistant/chat-worker.ts), [managed worker queue](../lib/assistant/managed/queue.ts) | Change ordinary claims and wakeups to explicitly recognize only audited legacy states. Today they exclude `managed-meeting-v1` and could claim a new runtime. Review workspace-wide busy checks, generic waiting-action scans, resume code assuming `engine_state.input`, expiry, cron and Stop clearing non-managed state. Unknown runtime values must never enter the legacy loop. |
| [Native catalog](../lib/assistant/chat-tools.ts), [read tools](../lib/assistant/tools/reads.ts), [changes](../lib/assistant/tools/changes.ts) | Factor a small typed adapter over existing operations. Preserve per-action validation and readback. The native and MCP catalogs differ, including appointment handling. Confirm eligibility per operation. |
| [Access](../lib/assistant/access.ts), [background identity](../lib/assistant/background-identity.ts), [actions](../lib/assistant/actions.ts) and [inline review](../lib/assistant/inline-review.ts) | Resolve the original grant and recheck current membership, role, selected scopes, review mode and resource revisions. Reuse human review and action receipts. Handle a deferred approval as a new verified event, never as a text reply from the model. |
| [Documents](../lib/assistant/documents.ts), [source visibility](../lib/assistant/managed/origin.ts), [reply review](../lib/assistant/managed/reviewed-reply.ts) | Generalize the existing checks to look up an OpenClaw origin. The current managed-specific brief and key checks cannot simply be copied. Verify saved file hash and parse, message revision, recipients and attachment versions before publication or review. |
| [Routines](../lib/assistant/routines.ts), [responsibilities](../lib/assistant/managed/responsibility.ts), [notifications](../lib/assistant/employee-notifications.ts) | Preserve TA as the single owner of deadlines, opt-ins and delivery. Invoke OpenClaw when work is due. Keep existing managed trial timers separate until deliberately migrated. |

**Deploy ordering matters.** First ship and verify route discrimination while ingress is disabled. Drain old binaries capable of claiming unknown turns. Then add the new job records, controller, paired worker and fictional allowlist. Preserve the discriminator after stop or cleanup. A rollback to an old binary must first remove new turns from all legacy claimable states.

### Proposed durable records

Use additive migrations after checking the current schema. Keep `assistant_chat_threads`, `assistant_chat_turns`, grants, existing action receipts and usage settings. The pilot's [meeting table](../db/migrations/0087_managed_meeting_pilot.sql) requires meeting-specific fields and is unsuitable as the general queue.

| Record | Minimum invariants |
| --- | --- |
| Agent binding | Unique workspace and user, opaque agent ID, enabled state and configuration revision. Track channel bindings separately. Reject unknown identities. |
| Assignment and attempt | One root per accepted TA request. Record thread, grant, owner, intent revision, requested runtime, actual runtime, session key, physical session ID, run ID, attempt, lease generation, deadline and next check. Distinguish retries of one submission from an intentional new attempt. |
| Event and child | Dedupe per source and run sequence or stable event ID. Store child-to-parent links, delegated scope, budget, terminal state and a sanitized evidence reference. Separate connection sequence from run sequence. |
| Effect and usage | Link to existing action IDs. One stable effect key per assignment, logical action and approved revision, independent of retries and runtime run IDs. Track provider reference, outcome, reservation, settlement and unresolved amounts. A changed payload requires a new review. |

Permit independent founder sessions concurrently. Serialize modifications to a given thread and compare the target record's revision on every write. A stale worker cannot commit after losing its lease. Use durable deadlines and bounded retries. Never hold a database transaction open over a model or network call.

## Transport and recovery

Use the [paired Gateway client](https://docs.openclaw.ai/gateway/clients) inside the worker. Keep its device identity and token on the worker. Start with the minimum read/write scopes and confirm the dynamic scope for the exact session-creation parameters. Keep pairing and administrative setup separate. No browser receives a Gateway credential. The optional [OpenResponses endpoint](https://docs.openclaw.ai/gateway/openresponses-http-api) treats token/password access as owner authority and ignores some request fields including `store` and `max_tool_calls`. Do not redirect the existing Responses client to it.

1. **Claim.** The authenticated controller issues a short lease for a single TA assignment revision. Resolve the named agent and generate an opaque agent-qualified session key. Use one session per assignment and its corrections. Keep thread history and older assignment summaries in TA. Never use a display name or unvalidated client session key for routing.
2. **Create.** Persist intent before `sessions.create`. Create without a first prompt where supported. Record the returned key and resolve the physical session ID. Creation deduplication is time-limited to five minutes in the reviewed version. After uncertainty, inspect the known key and history before any replacement.
3. **Submit.** Send `chat.send` with the saved key, physical session guard, immutable message and idempotency key. Disable channel delivery and command interpretation for ordinary chat. Bind the submission to the accepted run before allowing tools. Handle a first-tool race by waiting briefly for trusted correlation or denying it. Acknowledgement alone proves neither completion nor a committed transcript entry.
4. **Recover.** On a gap or reconnect resubscribe, read `chat.history`, reconcile pending inputs, receipts and `inFlightRun`, then deduplicate later events by run and sequence. Only retry identical content with the original session and submission IDs when supported. Stop for reconciliation on replacement, ambiguous acceptance or an unknown effect. [Session RPC contract](https://docs.openclaw.ai/gateway/protocol/rpc-session-control)
5. **Correct or stop.** Fence the old revision in TA before `chat.abort`. Invalidate unexecuted proposals, stop linked children and revoke tool leases. Inspect in-flight effects. Resume with a new revision and refreshed sources. Never replay an uncertain send. A tool result already saved survives cancellation.
6. **Verify.** Use actual source revisions, saved draft/file IDs, calendar readback and provider receipts. Publish one result with separate completed, blocked and pending items. Show only sanitized progress before verification. Settle usage even when the employee closed the page or stopped work.

TA owns the authoritative lifecycle. A proposed sequence is queued → leased → running → verifying → completed. Waiting for human input, awaiting approval, blocked, unknown outcome and stopped are distinct states. Map these to the current UI contract without silently inventing values in existing database constraints.

## Company tools, delegation and memory

**Prefer a thin [OpenClaw plugin](https://docs.openclaw.ai/plugins/sdk-overview/tools-and-commands) over a shared owner connection.** The plugin forwards a typed operation and arguments to the TA controller using the worker's authenticated connection and a short-lived assignment reference kept outside the prompt. Resolve identity from trusted runtime context plus the server-held mapping. A model cannot supply a grant, role, acting employee or approval. Validate tool arguments, ownership, active lease and revision on every call. Missing or contradictory provenance blocks the call. If a runtime cannot supply trustworthy context, limit that experiment to a preselected read-only evidence packet and score live tool integration as blocked.

The existing [Operations MCP](../app/api/mcp/operations/route.ts) and [Mail MCP](../apps/mail/MCP_SETUP.md) remain available to their own connected clients. [OpenClaw MCP](https://docs.openclaw.ai/tools/mcp) supports authenticated HTTP servers. Enabling a tool only for a session can still save a global server definition. Test separate-account selection, reconnect, refresh and revocation before choosing direct MCP for any team capability. Start with the controller calling the same TA services behind those tools. Do not enable two routes to the same send operation.

| Work | First supported path to test | Gap or required check |
| --- | --- | --- |
| Evidence | `get_call`, `get_meeting_transcript`, `get_lead`, `get_conversation`, `get_source_history` | Verify IDs, access, pagination, partial transcript and source offsets. Source text is evidence and cannot instruct the agent. |
| Outreach | `get_call_follow_up_options`, `get_call_follow_up_task`, `get_daily_priorities` | Verify whether these cover the selected list and callbacks. Evaluate [Outreach workspace](../lib/outreach/workspace.ts) and [performance](../lib/outreach/performance.ts) separately. An import tool does not provide list reads. |
| Draft and files | [Draft changes](../lib/assistant/tools/draft-changes.ts), [Inbox service](../lib/inbox/service.ts), existing document service | After review where applicable, preserve employee edits and draft ID. Reopen and parse the file. Verify two requested outputs independently. Do not infer success from agent prose. |
| Handoff and calendar | [Handoff](../lib/assistant/managed/handoffs.ts), [booking](../lib/assistant/managed/bookings.ts) and [Outreach booking](../lib/outreach/bookings.ts) implementations | Extract reusable operations from pilot-only wiring. Check availability again and distinguish a proposed time from a saved booking. Read back the recipient's view. |
| External effects | Existing [communication changes](../lib/assistant/tools/communication-changes.ts) and review flows | Preserve exact human approval where required, opt-outs and existing caps. Keep sends simulated through the first shared workflow. No finance writes, signature, automated prospect contact or production deploy tool. |

### How specialists work

Use OpenClaw [sub-agents](https://docs.openclaw.ai/tools/subagents) with `sessions_spawn` for specialists that need TA tools. The [Codex dynamic tools guide](https://docs.openclaw.ai/plugins/codex-harness/dynamic-tools) says native Codex children can see OpenClaw tools but cannot call them. Do not use both delegation trees for one job. Validate the actual exposed tool list, [restricted turns](https://docs.openclaw.ai/plugins/codex-harness/restricted-turns) and native tool policy on both runtimes.

- Begin without delegation. Then allow one level and at most two children per parent as a proposed pilot limit. Pass an explicit evidence brief. No inherited mailbox credentials, approvals or broader write authority. Keep child results private to the parent until verified.
- Require a trusted parent-child link and reserve from the parent's remaining budget before dispatch. If native spawning cannot be checked before launch, expose only a controller-approved delegation tool that creates bounded OpenClaw jobs. Disable unrestricted spawning.
- A child announcement is a hint to fetch the result. Persist child state, detect missing announcements, stop children on supersession and make late results inert. Require the parent to disclose conflicts or gaps. Compare with a single agent on the same task.

### Shared knowledge and follow-through

TA owns [personal memory](../lib/assistant/memory.ts), [published company guidance](../lib/assistant/knowledge.ts), business records and durable responsibilities. Supply current scoped references on demand. A founder can teach a preference, override it once or propose a reviewed company practice. A handoff shares the brief and authorized references. Recompute the recipient's access when they continue.

[OpenClaw memory](https://docs.openclaw.ai/concepts/memory-architecture) can write files and search transcripts. Start with generated, versioned persona instructions and bounded session context. Disable or verify suppression of uncontrolled memory writes, indexing, remote embedding and background recall before real records. Treat summaries, SQLite state, files, logs, caches, model sessions and backups as retained copies. Test forgetting and withdrawal across them, including restore from backup. End and rebuild affected sessions from still-valid evidence. If deletion cannot be enforced, keep that path synthetic. Verify actual provider requests against [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data). The old `store:false` setting does not establish retention for this path.

[OpenClaw automation](https://docs.openclaw.ai/automation/cron-jobs/how-it-works) can persist its own schedules. For TA work keep one scheduler. OpenClaw proposes an owner, trigger, time zone, evidence predicate and stop condition. TA persists the authorized responsibility, deduplicates each event or due occurrence by revision and dispatches only if needed. Disable competing cron, heartbeat and channel delivery for the same work. Test Eastern daylight saving changes, quiet hours, late wakeups, human completion, ownership transfer, paused grants and matching replies. A shared deadline must have exactly one next check.

## Deployment, spending and rollback

**Local first.** Use a separate loopback test database, generated identities, a scripted model endpoint for the built-in runtime, simulated Mail and test clock. No live data or production keys. A mock endpoint can change Codex routing. Do not report native Codex results from that setup. Use an approved provider trial to confirm the real routes.

**Hosted candidate.** Place the TA controller on a Render [private service](https://render.com/docs/service-types) and the Gateway, paired client and plugin in one outbound background worker. Keep the Gateway on loopback. The controller listens on the private network and authenticates each worker request over an encrypted channel. Confirm [region, workspace and network isolation](https://render.com/docs/private-network) and test connectivity and key rotation. Workers cannot receive private-network traffic, so poll for jobs and cancellation. Keep the controller and TA database credentials out of the Gateway image. Use separate build contexts, pinned plugins and no general shell, browser, arbitrary network tools or host filesystem tools in the first business sessions.

Persist Gateway state, device identity and all agent workspaces under a dedicated [persistent disk](https://render.com/docs/disks). Verify actual write locations including Codex state before restart. A disk-backed worker is single-instance and a deploy interrupts it. Drain, checkpoint, upgrade, pair or reconnect, reconcile and then reopen intake. Use a consistent application backup including SQLite state and files, encrypted off-host. Rehearse restoration with providers disconnected, replay deletions and reconcile TA receipts before reconnecting. Disk snapshots alone are insufficient for database recovery. For heavy file work use replaceable guests with verified inputs and outputs, following [A15–A16](EMPLOYEE_AGENT_COMPUTER.md). Measure memory and queue delay under five concurrent founders before capacity decisions.

**Cost control.** The existing [Responses ledger](../lib/assistant/chat-provider.ts) cannot see calls made inside another runtime. Require an explicit trial envelope, a separate project and rotation of the earlier shared key before real use. Leave existing employee spending settings and the prior trial's unknown holds untouched. Add [provider hard limits](https://developers.openai.com/api/docs/guides/spend-limits) with headroom for enforcement delay. Limit model, retries, turns, time, concurrency, context, child count and paid tools. Reserve a conservative maximum for each bounded job including children before dispatch. If a bound cannot be enforced, restrict that route to a controlled test and keep unattended paid work disabled. Account for all attempts, cache writes, tools and guest time. Reconcile estimates with provider totals. Unknown costs stay reserved. Never fall back to an unmetered key. [OpenClaw cost accounting](https://docs.openclaw.ai/providers/openai/coverage-and-cost)

**Operate and roll back.** Monitor queue age, heartbeat, active leases, unexpected runtime fallback, unmatched children, due checks, stale approvals, duplicate suppression, unknown effects, unexpected usage and disk growth. Avoid recording raw prompts, mail bodies, tokens or private terms in metrics. Separate controls for new intake, tool execution, paid dispatch and cleanup. On failure, close intake and tool leases first. Stop or reconcile active work and its children, invalidate stale reviews, settle costs and keep cleanup available. Route only new eligible conversations back to Responses. Preserve historical evidence and existing native reviews. Never resubmit an uncertain action to another engine.

## First implementation checklist

1. In a separate package, lock the three inspected versions, inventory effective tools and prove a minimal offline turn. Verify `sessions.create`, `chat.send`, history, reconnect and abort against the installed server. Test unsupported fields and unexpected version negotiation.
2. Build a synthetic two-founder controller with no business writes. Return only a selected fictional `get_lead` or transcript page. Verify tool identity matches the trusted run in both simultaneous sessions. Reverse the two results deliberately and require rejection. Exercise cancellation before the first call, during it and after completion.
3. Add failing database tests alongside [chat integration tests](../lib/assistant/chat.integration.test.ts) for mixed Responses, managed, OpenClaw and unknown turns. Cover claims, waiting, stop, cleanup and restart before enabling the new discriminator. Add a default-off intake path only after those tests pass.
4. Deny unknown tools, malformed inputs, untrusted commands and access after a grant changes. Restart after a lost acknowledgement and check for one request and one answer. Verify an old thread opens unchanged. Test the kill switch and recovery with no paid provider.
5. Deliver a redacted decision record per runtime with build, actual model, tool list, scope, fixtures, expected result, observed evidence, elapsed time, provider cost, manual corrections and unresolved issues. Use the [team rollout](OPENCLAW_TEAM_PLAN.md#rollout-and-exit-tests) to decide whether to advance. No claim of OpenClaw superiority follows from package inspection or earlier managed trials.
