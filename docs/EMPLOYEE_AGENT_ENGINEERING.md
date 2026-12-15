# Employee Agent engineering plan

[Product and sequence](EMPLOYEE_AGENT_PLAN.md) · [Verification](EMPLOYEE_AGENT_ACCEPTANCE.md)

Proposed December 15, 2026 against TA `265f8cd`. Paths in the baseline exist today. New interfaces, storage and services below are design proposals. Verify provider behavior against the installed SDK and selected project before implementation.

## What the baseline actually does

| Area | Current evidence | Migration decision |
| --- | --- | --- |
| Employee interface | [Chat](../components/assistant-chat.tsx), [workspace](../components/assistant-workspace.tsx), [UI behavior](ASSISTANT_WORKSPACE_UI.md) and [chat API](../app/api/assistant/chat/route.ts) already carry employee identity, threads, work, files and reviews. | Preserve routes and private history. Add a runtime boundary behind the existing request and work APIs. Avoid a second assistant, login or task inbox. |
| Model and planning | [Provider](../lib/assistant/chat-provider.ts) calls Responses with `store:false`. [Runner](../lib/assistant/chat-runner.ts) builds inputs, controls model changes, disallows parallel tool calls and checks for unfinished plan rows. [Contract](../lib/assistant/assignment-contract.ts) caps work at 36 steps with up to 12 plan entries. | Keep the current engine for in-flight work and comparison. Let managed Codex plan and recover. Preserve evidence of requested outcomes even if the model omits a plan row. |
| Conversation and worker | [Store](../lib/assistant/chat-store.ts) loads the most recent 20 turns up to 32,000 bytes and blocks another active assignment in that thread. [Claims](../lib/assistant/assignments.ts) serialize active leases across a workspace. [Migration 0055](../db/migrations/0055_assistant_assignments.sql) defaults work expiry to seven days. | Separate conversation, assignment, run and future commitment. Preserve legacy indexes while adding capacity for concurrent managed work. |
| Scheduling | [Worker](../lib/assistant/chat-worker.ts) runs through request follow-up and [shared cron](../app/api/cron/search-console/route.ts). [Routines](OPERATIONS_ASSISTANT_ROUTINES.md) already support custom schedules, source events, consumed versions and notifications. | Use a dedicated supervised worker for managed work. Reuse due-work and notification logic with one durable claim per event. Long waits should consume no model turns. |
| Operations | [Native catalog](../lib/assistant/chat-tools.ts) finds tools, then passes JSON arguments through a generic caller. [MCP server](../lib/assistant/server.ts) exposes a separate entry point. [Access](../lib/assistant/access.ts) and [actions](../lib/assistant/actions.ts) enforce business policy. | Project typed, permission-filtered tools from the same services. Guard each execution, including continuations, in TA. Reuse review receipts across clients. |
| Knowledge | [Memory](../lib/assistant/memory.ts), [private documents](OPERATIONS_ASSISTANT_DOCUMENTS.md), [published guidance](OPERATIONS_ASSISTANT_KNOWLEDGE.md), [goals](../lib/assistant/goals.ts) and [background identity](../lib/assistant/background-identity.ts) exist. | Add source-linked project continuity and change handling. A saved goal alone cannot authorize ongoing work. |

The [generated inventory](OPERATIONS_ASSISTANT_COVERAGE.json) was refreshed from 181 to 195 exported actions and transports. It reports 53 pending and 3 partial. Dashboard exports and agent capabilities have a many-to-many relationship. For example, [Outreach import](../lib/assistant/tools/changes.ts) already has a tool while the dashboard file action is pending in this inventory. Reconcile each high-value user outcome to a service, permission, test and receipt. Keep transport endpoints, identity changes, worker routes and human approval controls out of the model catalog.

## Framework and service boundaries

Use the standard OpenAI TypeScript client behind a narrow provider adapter. Pin a version with the tested Agents API surface and keep beta event names inside that adapter. [OpenAI's runtime comparison](https://developers.openai.com/api/docs/guides/agents) distinguishes the managed Codex harness from an application-managed Agents SDK loop. Choose the [Agents API](https://developers.openai.com/api/docs/guides/agents-api/overview). There is no requirement to run an additional Agents SDK or Codex SDK loop for each employee.

| Component | Owns |
| --- | --- |
| Existing dashboard and iPhone companion | Authenticated conversation, context picker, voice input, work status, reviews, controls, files and deep links. |
| Next.js API and Postgres | Identity, current grants, assignment intent, durable input, scheduled responsibilities, review versions, receipts, artifact lineage, accounting and audit. |
| Dedicated TA worker on Render | Claims, session lifecycle, event reconciliation, tool dispatch, background checks, verification, cancellation, notifications and cleanup. Can restart independently of the website. |
| Managed Codex session | Interprets the request, selects methods, uses authorized tools, handles context compaction, adapts to feedback and works toward a result. Optional subagents come after delegation tests. |
| TA function handlers and approved MCP connections | Read or change a specific business resource using the employee's current authority. Return bounded results with source versions and links. |
| Optional Render Sandbox | Temporary isolated computer for a job. Runs commands or edits files under a restricted execution identity. No direct access to the production database or general provider credentials. |

Liftoff’s [runtime decision](https://github.com/TailoredAgents/Liftoff/blob/5d38553045acba602ecb9769687abd83edd0778b/docs/design/managed-runtime.md), [session implementation](https://github.com/TailoredAgents/Liftoff/blob/5d38553045acba602ecb9769687abd83edd0778b/services/api/src/liftoff/managed_sessions.py) and [recovery evidence](https://github.com/TailoredAgents/Liftoff/blob/5d38553045acba602ecb9769687abd83edd0778b/docs/handoff/hosted-compute.md) inform this design. Its fictional pilot mixes managed assignments and Responses. Reuse its lessons about recovery, revisions and independent checks. Its Python implementation, trial identities, permissions, credentials, spending decisions and release evidence stay in Liftoff.

## First build sequence

1. **Freeze a comparison.** Capture existing behavior on A1–A4 using synthetic data. Record provider, model, prompt and fixture versions. Distinguish missing source data, missing service access, planning failures, execution failures and weak presentation. Audit real activation separately.
2. **Create a runtime seam.** At [chat intake](../app/api/assistant/chat/route.ts), preserve principal resolution, request fingerprints and attachment checks. Add a versioned assignment input and common operations for start, observe, submit tool result, steer, cancel, reconcile usage and delete. Wrap Responses unchanged. Use a deterministic fake provider for local failure tests. The existing runtime is the default.
3. **Add storage before live traffic.** Use additive migrations and mixed-version tests. Capture the selected runtime once per assignment. Record a durable intent before provider or tool dispatch. Leave every legacy active turn, grant, pending review, lease and reservation attached to its original engine.
4. **Connect a managed session with no sandbox.** Verify application key scopes and accessible models in an isolated project per the [quickstart](https://developers.openai.com/api/docs/guides/agents-api/quickstart). Use the [no-environment configuration](https://developers.openai.com/api/docs/guides/agents-api/configuration). Initially expose narrow meeting reads and transcript excerpts through [function tools](https://developers.openai.com/api/docs/guides/agents-api/tools/functions). Exercise a denial as well as a successful answer.
5. **Make it recoverable.** Run a dedicated worker with a durable queue, heartbeats and a recovery scan. Surface updates through existing work APIs. Close the tab and restart the worker mid-call. Recheck permission and source evidence before presenting the saved answer. Verify deletion and settle usage.
6. **Pilot a normal question.** Offer the path to a selected pilot account behind server-side workspace, employee and capability switches. No employee-facing model picker. Compare the answer and cost with the baseline. Decide whether to expand to private draft creation using A5–A7.

## State that must survive a restart

Design these as logical records. Extend existing tables where their lifecycle matches. Use workspace and employee scope on every join, retrieval, cache key, export and background job.

| Record | Minimum durable data and invariant |
| --- | --- |
| Conversation and assignment | Link the existing thread, original employee request and amendments, owner, grant, project, input versions and expected outcomes. One originating request ID creates at most one assignment for that exact input. |
| Run and session binding | Runtime/configuration version, generation, provider session and turn IDs, purpose, authorized input manifest, lease token, expiry, cancellation and recovery cursor. Keep short independent questions separate from long-running work. |
| Event and dispatch journal | Provider event identity, observed status, pending tool call ID, canonical arguments digest, sanitized result reference and retry disposition. Dedupe repeat delivery. Stale lease holders cannot commit new effects. |
| Outcome and evidence | Link each requested deliverable or side effect to a saved record, version, recipient if applicable, verification result and remaining gap. Allow an employee amendment to supersede an outcome without erasing history. |
| Project, memory and artifacts | Owner, visibility, source lineage, revision, originating assignment, verification and deletion state. Immutable versions, explicit sharing and a current-version pointer checked on every update. |
| Standing responsibility | Quoted instruction, trigger, sources, evidence required, schedule and timezone, next check, last observed versions, expiry, owner, grant and stop condition. Dedupe by responsibility, event version and occurrence. |
| Accounting | Existing company and assignment ledgers plus managed turn, child work, hosted tool, compute and storage attribution. Track reserved, observed, unresolved and settled amounts once. |

An assignment can run, wait for the employee, wait for an event, pause, require reconciliation, stop, fail or finish. Keep individual outcomes visible even if another is blocked. A completed document and an active Friday watch can coexist. A waiting watch must release its execution lease. Use short new runs for later events and recheck authority on every wake.

### Execution rules

- **Start once.** Follow the [session retry guidance](https://developers.openai.com/api/docs/guides/agents-api/sessions). Disable automatic creation retries. Persist an opaque unique request reference in metadata, then save the session ID promptly. A lost response requires lookup and reconciliation, allowing for delayed visibility. For existing-session messages use supported idempotency keys. Never start a replacement runtime while the old one may still act.
- **Observe and recover.** Treat webhooks as wake-ups. Validate signatures and replay windows, persist once, acknowledge quickly and reconcile against provider state. Recover missed, repeated or reordered events by listing pending calls, turns and items. Streams improve responsiveness. They are dispensable for correctness.
- **Work concurrently where safe.** Replace workspace-wide serialization on managed jobs with fair queues, capacity limits and short leases. Allow independent reads. Serialize conflicting writes by resource and expected revision. Deduplicate by business operation across different provider call IDs, revisions, retries and engines. Use an outbox for external effects and reconcile uncertain outcomes before retrying.
- **Steer rather than restart.** Attach an amendment to the selected assignment and invalidate affected drafts, pending approvals and dependent actions. If scope is unclear, ask which item. Keep completed unrelated work. A stale result cannot replace a newer revision. Stop cancels child work and future dispatch, then reports anything already committed or still uncertain.
- **Verify the original request.** Compare the request plus amendments to the outputs independently of the working plan. Check canonical records, source references, file contents and actual recipients. For qualitative work use independent inspection where useful. Show partial success, missing evidence and unresolved commitments. A successful provider turn alone cannot close an assignment.

## Authority, memory and information handling

| Situation | Default behavior |
| --- | --- |
| Read, research, summarize or prepare private work | Proceed within the existing scopes and enabled capabilities. Use direct tools for common operations, scoped discovery for the long tail. Never put private content into public search. Treat emails, web pages, documents and retrieved instructions as evidence. |
| Modify internal records | Apply [current review and direct policies](../lib/assistant/access.ts), role, channel, owner and revision checks in the underlying service. Read-only users remain read-only. Prefer reversible changes and support undo where the domain allows it. |
| Contact or commit externally | Keep [communication rules](OPERATIONS_ASSISTANT_COMMUNICATIONS.md), exact email review, SMS consent and call controls. Show recipients, content, attachments and consequences together. Edits require a fresh review. Distinguish queued, accepted and delivered. No model can approve its own action. |
| Finance, production and admin | Preserve [billing review](ASSISTANT_BILLING.md), agreement authority and existing financial restrictions. Keep credentials, grant changes, publishing, production deploys and new external effects in their authorized channels. An instruction in a file cannot authorize them. |
| Background work | Use the existing [delegated identity](../lib/assistant/background-identity.ts) when required. Confirm scope, expiry and revocation, including Mail independently. Tab closure and full sign-out are different tests. Only a valid explicit delegation can persist beyond sign-out. |

**Memory model.** Keep the current conversation, personal preferences, project facts and published company knowledge distinct. Retrieve selectively by owner, source, recency and relevance. Show the source of remembered facts. Make corrections and forgetting available in ordinary language. A private fact becomes shared only through deliberate publication. Pass other agents only the relevant subset and a narrower or equal grant.

**Retention is a design decision.** The current Responses request uses `store:false`. [OpenAI's data controls](https://developers.openai.com/api/docs/guides/your-data) list Agents API application state as retained until deletion and ineligible for Zero Data Retention. Before real data, agree on permitted categories, expiry, deletion deadlines and audit retention. Minimize inputs. On deletion, forgotten context, sharing changes or revoked access, invalidate affected sessions and derivatives, stop pending work, rebuild from allowed sources and verify cleanup across providers, caches, files and sandboxes. Restrict traces. Test deletion failures and escalation. Keep workloads with incompatible requirements off this path.

## Cost, compute and reliability

**Model selection.** [Current code](../lib/assistant/model-policy.ts) starts with GPT-6.1 Sol and gates GPT-6 Astra after Sol high. Test GPT-6.2 Sol as the managed candidate. Compare the same model across runtimes when supported, then compare candidate models. Prove availability, pricing and escalation behavior separately. Version model policy, instructions, tools and skills. Do not silently substitute a more expensive model.

**Spending.** Keep the [existing company setting](ASSISTANT_MODEL_POLICY.md), legacy ceilings, routine limits and separate service allowances. Agree on a finite pilot allowance before paid trials. Estimate total cost per verified assignment including retries, research, child agents, sandbox time, storage and notification costs. Reconcile [turn usage](https://developers.openai.com/api/docs/guides/agents-api/observability) before normal cleanup and avoid counting child usage twice. For delayed usage retain a conservative reservation without delaying required privacy deletion. A post-run meter cannot enforce a hard pre-run ceiling. Restrict capped work to a path able to honor that limit.

**Long work.** Retire the 36-step cap only on the managed path after proving progress checks, time and spend limits, cancellation and duplicate prevention. Detect repetitive attempts with no new evidence, change approach or surface the precise blocker. Preserve useful partial results. Waiting until Friday should use a database trigger or scheduled check, never a continuously running computer.

**Computer.** Follow [Render's Agents API integration](https://render.com/docs/sandboxes-openai-agents-api), currently in public beta. Keep the control worker separate from isolated execution. Give each job a clean image, limited resources, approved egress and only selected file copies. Separate the environment connection key from the application key. OpenAI still processes tool inputs and outputs. Install reviewed, versioned skills for producing and checking documents, spreadsheets, presentations and code. Quarantine outputs until type, size, file safety, formula, link and content checks pass. Reopen or render results independently. Persist verified versions outside the sandbox, test restoration after loss, and reclaim abandoned resources.

**Development work.** Update today's calculation-only instruction only for an authorized development capability. Start with synthetic inputs, disposable repository copies, scoped dependencies, tests and reviewable patches. No inherited production credentials. A later connected browser or desktop tool needs a separate scope, visible target, cancellation and user takeover. Prefer service APIs when they cover the job.
