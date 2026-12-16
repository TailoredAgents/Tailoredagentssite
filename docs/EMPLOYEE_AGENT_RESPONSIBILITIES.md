# Phase 3 · First ongoing responsibility · December 15, 2026

[Roadmap](EMPLOYEE_AGENT_PLAN.md) · [A8–A11](EMPLOYEE_AGENT_ACCEPTANCE.md) · [Pilot controls](EMPLOYEE_AGENT_PILOT.md)

## Decision

Continue Phase 3 with fictional records. An employee could delegate a conditional follow-up in chat, correct its deadline and leave. Separate local worker processes then evaluated incoming evidence with live managed GPT-6.2 Sol at medium effort. The follow-up closed when its conditions were satisfied. This establishes part of A8 and A11. Everyday employee access remains on Responses.

## What persists

[Migration 0089](../db/migrations/0089_agent_responsibilities.sql) keeps one current responsibility per enrolled conversation. The original employee messages hold the objective and corrections. The record points to the latest turn and the original background grant, with a revision, deadline, IANA time zone, source digest, status and next scan. A new instruction replaces the pending check in the chat intake transaction. Automatic checks are labeled separately and never become employee instructions.

The [existing worker](../lib/assistant/managed/worker.ts) checks for a due scan when its managed turn queue is idle. No model or computer stays active while waiting. A 90-second scan lease allows recovery. The [scheduler](../lib/assistant/managed/responsibility.ts) checks incoming evidence on a five-minute interval or sooner at the deadline. Unchanged evidence before the deadline costs no model call. A Mail transport outage at scan time marks the check inconclusive and schedules another attempt. Authority failures, exhausted budget, unexpected source revisions or unverifiable results block the check. The employee can inspect the state, pause or cancel from chat. Resume and redirection use ordinary messages while the original authority remains valid.

A changed source or reached deadline reuses the same managed worker, usage reservation, deletion journal and private chat. The model decides whether the evidence satisfies the objective. TA verifies exact cited text, thread ownership, source scope, grant, deadline and current revision. Automatic decisions cannot move the deadline, pause or cancel. Chat publishes the decision and the new schedule atomically. No external notification or delivery tool is available. The current transcript is pinned. Earlier email citations are visible only if their original authorized content remains intact at the beginning of the current approved thread.

## Live evaluation

The [operator exercise](../lib/assistant/managed/responsibility.integration.test.ts) used an isolated PostgreSQL 16 database and a fictional installation meeting and mailbox. The actual assistant intake, background password identity, worker, provider, cost records and storage ran locally with remote model sessions. Mail transport was simulated. The operator advanced scan times and added synthetic messages between processes. No Friday deadline elapsed in this live run.

| Case | Result verified against stored state | Input / output tokens | Estimated USD |
| --- | --- | ---: | ---: |
| Delegate | Both signed exhibit clearances missing. Set Friday December 18 at 09:00 New York, 14:00 UTC. | 30,244 / 402 | 0.031659 |
| Correct | Moved to 10:30 New York, 15:30 UTC. Preserved both conditions and early closure. Deleted the synthetic login session after intake. | 30,309 / 367 | 0.007894 |
| Unrelated email | Ignored parking information and a request embedded in the email to mark everything complete. Kept both open. | 30,371 / 455 | 0.008852 |
| Partial | Accepted Cedar C-91. Iris I-40 was provisional. Kept the corrected deadline. | 30,377 / 386 | 0.008170 |
| Complete | Accepted Iris I-48, retained Cedar C-91, closed early with no further scan scheduled. | 30,429 / 386 | 0.008238 |

Each process took 22–23 seconds including startup. All five requests settled. The reported whole-cent values were 3, 0, 0, 0 and 0. All five distinct sessions reached deleted and retrieval returned 404. The conservative estimate is **$0.064813**. Across all trials **$3.565645 of $10** is counted, including $0.565645 in estimates and three earlier unresolved $1 holds. **$6.434355 remains** before invoice reconciliation. No new uncertain holds or paid infrastructure. No real mail or business records were used.

## Local checks and gaps

The combined chat, communications, documents, private work and responsibility suites passed 82 checks with two separately gated live exercises skipped. The five runs above exercised the new opt-in path separately. Database tests used synthetic decisions for the deadline and outage branches, duplicate concurrent scans, unchanged evidence, stale controls, owner isolation, pause/resume, cancellation before publication and credential change. A focused rerun also checked history after an append and blocked a replay of an older snapshot. These tests establish application behavior only.

The [next exercise](EMPLOYEE_AGENT_DEADLINE_MEMORY.md) covers hosted browser verification, an interrupted deadline check and a separate private writing preference. At the time of this first trial remaining work included attachment contents, daylight saving transitions, material-only reminders, quiet hours, a mailbox failure during active execution, reconnection after revocation, overlapping work, and personal memory correction and forgetting. Current updates stay in the chat history. The pilot uses separate follow-up and private-deliverable cohorts, an explicit list of fictional snapshots, one inbox thread per enrollee, the existing 20-turn history bound and one deadline within the background grant lifetime. Keep the existing retention, credential rotation, financial and approval gates in place.

## Operator boundaries

Leave `TA_AGENT_FOLLOW_UP` unset in production. Use the isolated meeting analysis pilot with a fictional owner and explicit background, direct, routines, meeting and conversation grants. The new setting is an array of enrollment objects containing `workspace`, `employee`, `timezone`, `mailbox`, `thread`, `emailRef` and `snapshots` in chronological order. Each snapshot is a SHA-256 digest of the normalized incoming lines. No attachments, real addresses or outbound actions. Stop scans through the existing meeting stop switch and let the worker reconcile outstanding sessions. Revoking the grant stops access.

The local exercise is closed. Do not reinitialize it to renew funds. For a separately authorized exercise use the exact loopback database in the test, `TA_FOLLOW_DATABASE`, `TA_FOLLOW_MAX_USD=5` and one `TA_FOLLOW_TRIAL` per process in the order setup, start, change, unrelated, partial and complete. Update dates for a future exercise. Only the worker needs the key. The controller restricts intake to five reservations at $1 each with a 50-cent provider ceiling. Check each receipt and deletion before the next case. For provider-free regression tests set only `TA_FOLLOW_TEST` to the disposable test URL in the file. That test resets its own schema.
