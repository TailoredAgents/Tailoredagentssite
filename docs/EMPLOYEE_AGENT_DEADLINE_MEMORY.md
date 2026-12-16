# Phase 3 · Hosted deadline and private writing preference · December 15, 2026

[Roadmap](EMPLOYEE_AGENT_PLAN.md) · [Acceptance](EMPLOYEE_AGENT_ACCEPTANCE.md) · [First responsibility](EMPLOYEE_AGENT_RESPONSIBILITIES.md)

## Decision

The hosted deadline exercise and the separate local memory exercise passed on fictional data. Keep Responses as the employee default. Continue Phase 3 with competing work, interruption and revocation during active checks, and the distinction between a completed action and an outstanding commitment.

## Hosted deadline · A8 and A11

[Build 34bf2c3](https://github.com/TailoredAgents/Tailoredagentssite/commit/34bf2c3dd068d299c47ff8a799af6adba466bdae) ran in an isolated Ohio Render web service and background worker with the existing free pilot database. The [browser exercise](../tests/assistant/hosted-follow.mjs) signed in a [fictional festival organizer](../tests/assistant/hosted-follow.json) and delegated background, direct, meeting, routine and conversation access. Mail was simulated. The model was live managed GPT-6.2 Sol with medium reasoning. The worker held the provider key.

- At 8:11:24 p.m. New York time the employee asked which final approvals for a tour program would still be missing at 8:13. The browser closed. Initial analysis finished at 8:11:41. The choir had signed off, while the orchestra had only supplied a tentative schedule. A fresh browser showed the waiting state, a pause control and zero notifications.
- At 8:13 the [disposable test build](../tests/assistant/hosted-build.mjs) exited after acquiring the scan lease. Render automatically relaunched the process. A heartbeat returned at 8:13:05. No manual restart, deadline change or early lease release occurred.
- The lease expired at 8:14:30. The next scan queued one automatic check at 8:14:31. At 8:14:49 the assistant correctly identified the outstanding orchestra approval with three citations. The result was **about 110 seconds late**. A new 390 × 844 Chromium session verified one active private reminder linking to the correct chat. No delivery attempt, duplicate check, SMS or push occurred.
- The response described the result as of the deadline. Evidence was unchanged, but the observation was later. The subsequent change shows both due and checked times and instructs the model to avoid unsupported claims about earlier conditions. The timestamp mapping passed locally. The revised language and display await another hosted run.

[Migration 0090](../db/migrations/0090_private_follow_up_notifications.sql) reuses the existing turn event and feed. Waiting, paused, cancelled and employee-initiated follow-up turns do not emit completion alerts. A completed deadline check produces a private reminder. An early automatic completion can produce a private completion. The pilot keeps external delivery disabled. Existing routine notification preferences continue to apply elsewhere.

The controller restricted the trial to the exact employee request and one automatic deadline turn on its thread. It reserved $2 above prior usage. A disposable sequence counted two scan attempts across restart. Both model sessions reached deleted and retrieval returned 404. Both Starter services were suspended after about six minutes of use plus shutdown. Runtime credentials were removed and the temporary controller IP rule was closed. The synthetic account was revoked, source text and prompts retired, budget closed, and zero scheduled checks or active grants remained. Usage and event records remain until pilot database expiry. No new database, sandbox or ongoing paid reservation was added. Estimated incremental compute was under one cent. Transfer, builds and invoices remain unverified.

## Writing preference · A9

The [live exercise](../lib/assistant/managed/style.integration.test.ts) used local PostgreSQL 16, two synthetic employee identities, two authenticated sessions for the same owner, separate worker processes and fresh managed sessions and conversations. Only the owner participated in live requests. The colleague and stale writes were tested locally. These were simulated device sessions on one machine.

1. The employee asked to remember a “Desk note” heading and two short bullets. A separately authenticated session summarized an unfamiliar library meeting with exactly that format.
2. A one-time request for a plain sentence produced one sentence. The stored text and revision stayed unchanged.
3. The employee replaced the preference with “Field log” and one paragraph. A new conversation followed the revision.
4. The employee asked to forget it. The database retained an archived revision with an empty body and a generic title. The identical summary request in another session used neither heading.

[Migration 0091](../db/migrations/0091_private_style_memory.sql) marks one active private style note per employee and workspace in the existing memory service. The [managed adapter](../lib/assistant/managed/style.ts) checks direct memory authority, isolates the marked note, stores only its ID and revision in the brief and verifies the current revision during publication. A change must use verbatim employee text and is rejected after third-party reads. The model decides whether the employee intends a permanent change. Forgetting clears the note. Prior chats and action history remain. This cohort avoids replaying earlier chat messages and therefore needs self-contained requests. Questions about business evidence still require citations. Editing preferences and performing business work together is outside this pilot.

The final regression run passed 99 checks across chat, communications, documents, push, private work, responsibility and style suites. Three opt-in live tests were skipped in that run. The separately executed live trials above used the hosted browser and the local style exercise.

## Usage

| Case | Input tokens | Output tokens | Estimated USD |
| --- | ---: | ---: | ---: |
| Hosted intake | 30,187 | 329 | 0.007394 |
| Hosted deadline | 30,233 | 352 | 0.007665 |
| Teach | 29,580 | 127 | 0.028077 |
| Recall | 29,832 | 234 | 0.006116 |
| Override | 29,853 | 226 | 0.006052 |
| Correct | 19,691 | 114 | 0.003424 |
| Apply revision | 29,846 | 238 | 0.006143 |
| Forget | 19,616 | 72 | 0.002857 |
| After forgetting | 29,798 | 260 | 0.006300 |

All nine sessions settled and returned 404 after deletion. Provider receipts reported two whole cents for teaching and zero whole cents for each other session. Conservative estimates include token costs. The hosted trial counted **$0.015059**, memory **$0.058969**, together **$0.074028**. Across all trials, **$3.639673 of $10** is counted ($0.639673 estimated plus three earlier unresolved $1 holds). **$6.360327 remains** pending invoice reconciliation. No new uncertain charges. Neither session deletion nor forgetting a private note establishes provider retention compliance.

## Runbook and limits

Both exercises are closed. Leave `TA_AGENT_FOLLOW_UP` and `TA_AGENT_STYLE_PILOT` unset on employee services. Never reinitialize a database to renew authorization. For an independently approved follow-up rehearsal use the [pilot controls](EMPLOYEE_AGENT_PILOT.md), the exact fictional fixture and the separate hosted build. Limit the isolated database to the two allowed turns and provision the isolated `follow_attempts` sequence. Supply the browser password and time-specific question in memory. Use browser operations `start`, `waiting <thread>` and `result <thread>`. Verify deletion, charges and retirement independently.

For a separately authorized memory exercise use an isolated database and the exact URL checked by the test. The style enrollment is a JSON array of workspace and employee IDs. Use only fictional accounts and a separate cohort from file and follow-up work. The test expects `TA_STYLE_DATABASE`, `TA_STYLE_MAX_USD=4` and one `TA_STYLE_TRIAL` per process in the order setup, teach, recall, override, correct, revised, forget and after. The controller pins seven request IDs. Each reservation is $1 with a 50-cent provider ceiling. Provider-free tests use only `TA_STYLE_TEST` and reset their separate disposable database schema.

Remaining boundaries include real devices, real Mail, attachment inspection, quiet hours and delivery preferences, mailbox loss during active reasoning, overlapping assignments, multi-turn preference edits, broader personal memory and human acceptance. Keep retention review and credential rotation open.
