# Phase 0 — Employee isolation and recovery

**December 27, 2026 · Local evidence on fictional data.** New work is still closed to employees. Existing chat uses Responses or the separately enabled meeting pilot. No migration was applied to a shared database. No app release, new grant for a real user, customer action or paid call was performed.

[Delivery log](OPENCLAW_DELIVERY_PLAN.md#delivery-log) · [Architecture](OPENCLAW_ARCHITECTURE.md) · [Worker setup](../apps/assistant-worker/README.md) · [Pre-change audit](ASSISTANT_RUNTIME_AUDIT.md)

## 0A — Preserve existing work

Before the fix, two new tests failed. The ordinary worker claimed a queued turn marked `openclaw`, and a foreign lease blocked a legitimate native turn. The [chat tests](../lib/assistant/chat.integration.test.ts) now cover both cases, unknown and malformed checkpoints, expiry, review wakeup, pause, resume, stop, provider calls and charges. The [scheduled follow-up test](../lib/assistant/managed/responsibility.integration.test.ts) also checks a mismatched checkpoint before claiming a scan.

[Migration 0097](../db/migrations/0097_assistant_thread_routes.sql) gives each thread an immutable workspace, employee and runtime route. A native checkpoint must have a recognizable input, instructions and step, or an accepted legacy null. A managed checkpoint must agree with its meeting journal. Mixed, empty and unsupported histories are retained in quarantine. When a turn still has a grant, its workspace and employee must agree. Current route and checkpoint checks cover both queues, their busy checks, completion, billing, approval continuations and cleanup.

**Rollout precaution.** Schedule the migration with old intake paused and old workers drained. Stop older binaries from writing managed threads during the transition. Back up the database and inspect the counts below before opening normal work again. Check time and lock impact on a representative copy. The additive migrations introduce views used by the new code, so migrate before starting it.

```sql
SELECT runtime_route, count(*) FROM assistant_chat_threads GROUP BY runtime_route;
SELECT t.status, h.runtime_route, count(*)
FROM assistant_chat_turns t JOIN assistant_chat_threads h ON h.id=t.thread_id
LEFT JOIN assistant_owned_turns o ON o.id=t.id
WHERE o.id IS NULL GROUP BY t.status, h.runtime_route;
```

Investigate exceptions by thread ID, original history, grants, action receipts and meeting journals. Never erase the checkpoint or replay an ambiguous request to release a lock. Existing approval and stopped-meeting cleanup must be checked before wider rollout.

## 0B — Isolate assignments

[Migration 0098](../db/migrations/0098_assistant_isolated_jobs.sql) adds worker bindings, private thread mappings, ordered messages, job revisions, attempts, child references, usage reservations, effects, events and delivery destinations. No bindings are seeded. [The controller](../lib/assistant/openclaw/store.ts) only accepts the specific loopback test database, fictional employee accounts and enabled bindings with a selected-record capability. It refuses production mode. No application route calls it.

[Database trials](../lib/assistant/openclaw/store.integration.test.ts) upgrade populated history, race duplicate submissions, reject conflicting retries and wrong owners, advance independent jobs in the same conversation, invalidate old revisions and workers, stop children, and drain admitted work with intake off. An expired lease before submission can be reclaimed. Uncertain admission is held for reconciliation. One terminal event and private destination commit together. The fixture reserves zero and cannot authorize spend. Child execution, business writes, real billing reconciliation, retention and provider delivery are future work.

### Starting point for conversation testing

The synthetic comparison starts a Northline Freight brief, then asks about the calendar. Existing TA returns `busy` for the second submission in that thread. The isolated store admits two jobs with separate claims. This measures scheduling only. The following is the proposed Phase 1 interaction, pending an actual chat implementation, employee wording and blind review.

```text
Northline Freight  /  Dayton                       Change record

You     Put together a brief for tomorrow.
        Northline brief · Checking the call and email     Stop

You     What's next on my calendar?
Agent   Cedar Labs at 11. You have 25 minutes.

        Actually, make that brief Dayton only…            Send
```

In 1A verify the selected record and evidence first. In 1B demonstrate a responsive composer and a targeted correction. Compare first useful answer, unnecessary questions and verified outcomes against the existing conversation under [C02–C06](ASSISTANT_CONVERSATION_STANDARD.md#conversation-trials). No employees were contacted for this rehearsal.

## 0C — Prove the integration

The [smoke test](../apps/assistant-worker/rehearsal.mjs) uses the [pinned package](../apps/assistant-worker/package.json) on Node 24.24.0. Gateway, official client and protocol packages are 2026.12.22. Both local Gateway processes negotiate protocol 4 and operator read and write scopes with independent device keys. Each must advertise `sessions.create`, `chat.send`, `chat.history` and `chat.abort`. The profile uses the built-in runtime with the scripted loopback model `fictional/assistant` and no paid fallback.

The first tool inventory exposed discovery helpers by default. Disabling Tool Search and Code Mode made the direct schema visible. The final inventory contained only [ta_selected_lead](../apps/assistant-worker/plugin/index.mjs). The plugin received the main agent ID, session key, physical session ID, run ID and call ID. The observed run ID matched the stored submission ID. The controller checks worker binding, live TA permission, lease, revision and session identifiers before releasing the selected fictional value. A change in these guarantees must block dynamic tools until reverified.

| Scenario | Observed outcome |
| --- | --- |
| Two paired employees and a third unenrolled employee | Separate selected reads returned Dayton and Toledo. Swapping complete worker results or individual session and run IDs failed. The third employee could not submit. |
| Lose acknowledgement | The controller discarded the acknowledgement at the client boundary and reconnected. History recovered the answer without a second send. This simulates the application losing the receipt after admission. |
| Restart with model disabled | Restarted one Gateway on the same state, with intake closed. Recovered the original answer. No extra scripted inference call. |
| Revoke and stop | Revoking the second grant blocked both read and publication. Disabling that worker twice was safe. A subsequent job for the first worker was stopped by exact session and run during a pending provider response. Late completion failed. |
| Final records | Exactly one authorized private delivery for the first employee. Three zero-cost attempt reservations, no legacy model requests. |
| Linux identity isolation | Under Ubuntu on WSL, the controller and two Gateways used distinct unprivileged UIDs. Each worker was denied access to its sibling's and the controller's private configuration. Windows used separate processes under one OS account. |

## Verification and limits

The final run of `vitest run lib/assistant --maxWorkers 3` on the provisioned local fixtures reported **237 passed and 10 skipped**. The [assistant browser suite](../playwright.assistant-chat.config.ts) passed **8 of 8** across desktop and phone layouts. Browser checks cover existing chat, approvals, documents, keyboard use and the managed meeting worker. The two direct Gateway rehearsals are separate from those counts.

- TA on Node 22.19.0 and disposable PostgreSQL 17.12. The assistant Vitest run included the new isolated-store trials. Nine live or separately activated checks and one Docker test were excluded from the final run. Parallel schema resets exhausted PostgreSQL's default lock allocation in an earlier attempt. The final disposable runs used `max_locks_per_transaction=512`.
- The Docker computer-recovery probe timed out before confirming guest recovery. The Docker server version check also timed out. This capability remains unverified. It is separate from the two native Gateway tests.
- Browser checks use the seeded reporting preview, desktop Chromium and phone emulation. A fresh empty browser database failed until the seed was applied. Next dev logged destination stream errors during browser navigation. No physical device, production load or hosted acceptance was tested.
- Type checking, app lint, worker lint and Next production build passed. Windows and Linux Gateway rehearsals passed on fictional data. The Linux dependency installation required retrying two registry downloads and checking their bytes against the lockfile. Production images and hosted service provisioning remain open.

## Stop and recovery

1. Leave employee intake disconnected. Inside the local harness close `TA_OPENCLAW_FIXTURE_INTAKE` to refuse new work and claims while verified in-flight results drain. Use `TA_OPENCLAW_FIXTURE_STOP=true` to deny tool reads, new dispatch and publication immediately.
2. For a durable stop call `disableWorker` through the trusted fixture controller. This disables the binding, increments its generation and stops queued and running jobs and their children. Call `stopWork` before cancelling a specific live session. Verify the Gateway abort separately. Preserve existing receipts, unresolved usage and uncertain submissions.
3. On a regression leave the additive tables intact, pause the affected path and retain the ownership protections. Reconcile original records before retrying. Never move existing work to another engine mid-request. Confirm the old history, approval, routine and meeting cleanup checks before resuming.

Use the [worker runbook](../apps/assistant-worker/README.md) to repeat the rehearsal. Keep [A1, A3, A4 and A20](EMPLOYEE_AGENT_ACCEPTANCE.md#acceptance-matrix) open for real hosted and employee evidence.
