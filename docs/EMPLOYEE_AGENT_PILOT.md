# Ask about this meeting

December 15, 2026 · Phase 0 comparison and Phase 1–4 pilot controls · Disabled by default

[Plan](EMPLOYEE_AGENT_PLAN.md) · [Architecture](EMPLOYEE_AGENT_ENGINEERING.md) · [Acceptance](EMPLOYEE_AGENT_ACCEPTANCE.md)

The [local live evaluation](EMPLOYEE_AGENT_LIVE.md) and [hosted results](EMPLOYEE_AGENT_HOSTED.md) supersede the simulation-only status below. The first mode remains available as a control. The second uses ordinary conversation in an explicitly configured fictional cohort.

## Private work extension

The [Phase 2 exercise and controls](EMPLOYEE_AGENT_PRIVATE.md) add an operator-only fictional binding for a CRM lead and one incoming thread. The ordinary single-meeting and multi-record pilots retain read-only behavior without that binding. Direct authority is required for the private extension. Do not configure the binding on production.

The [hosted private work runbook and costs](EMPLOYEE_AGENT_HOSTED_PRIVATE.md) cover the closed Phase 2 follow-up. Use migration 0088 for draft origins. Keep provider credentials on the isolated worker. The web service can present an active managed analysis without a Responses key. Leave all managed switches off in production.

The [Phase 3 responsibility pilot](EMPLOYEE_AGENT_RESPONSIBILITIES.md) adds a separate synthetic follow-up cohort. It requires migration 0089, explicit background access and the current worker. Leave `TA_AGENT_FOLLOW_UP` unset on employee services. The first five-request trial is closed.

The [deadline and memory runbook](EMPLOYEE_AGENT_DEADLINE_MEMORY.md) records the closed hosted follow-up trial with migration 0090 and the separate local writing preference trial with migration 0091. Keep both enrollments off in production. The current spending total supersedes the earlier trial snapshots.

The [concurrent work exercise](EMPLOYEE_AGENT_CONCURRENT_WORK.md) covers private deadline commitments, corrections, a limited calendar read and cancellation. The managed worker runs three polling loops except in one-step mode. Keep `TA_AGENT_CALENDAR` unset in production. This seven-session trial is closed.

## Follow-up recovery controls

For the [fictional recovery test](EMPLOYEE_AGENT_RECOVERY.md), the optional `attachments` field on each follow-up enrollment contains an array of `messageId`, `attachmentId` and lowercase SHA-256 over exact file bytes. With pins present, hash the JSON pair of message boundaries and flattened evidence lines for each allowed chronological prefix. Each boundary contains message ID, number of header and body lines and ordered file IDs. Each parsed line begins with `Attachment filename — `. Existing text-only enrollments keep their earlier hash format. Use the same pins on web and worker. Keep all enrollment settings absent from employee services.

The [test build](../tests/assistant/hosted-build.mjs) with `TA_RECOVERY_TRIAL=true` substitutes only the Mail transport on the two named disposable services. It requires the synthetic fixture and a private controller table. Use a trial-specific database intake limit, check each worker heartbeat and enforce the remaining cumulative allowance independently. The [browser exercise](../tests/assistant/hosted-recovery.mjs) uses fresh sessions for the owner, peer, reduced access, explicit resume and final phone-sized view. No test access is needed on production. Retire the controller and credentials after reconciling every session.

## Fictional prospect changes

Leave `TA_AGENT_PROSPECTS` unset on employee services. The [closed A12 trial](EMPLOYEE_AGENT_PROSPECTS.md) used an isolated local database. The optional setting is an array of workspace, employee, id and sha256 values. The digest covers JSON for the ordered array of the name and organization joined by “ — ” followed by nonempty description lines. Only approved fictional records belong here. Match web and worker settings. Use an exclusive pilot cohort with meeting access and Operations read and write scopes. No new database migration is needed.

For local regression, point `TA_NEXT_TEST` only at the loopback disposable test database specified in [the exercise](../lib/assistant/managed/prospects.integration.test.ts). It resets the test schema. Keep `TA_NEXT_TRIAL` absent for ordinary tests. The live trial had a $4 sublimit within the existing cumulative allowance, six permitted turn IDs and a separate database. Its sequence was setup, review, direct, ambiguous, race, identify, clarify and approve-clarification. The last operation checks an existing proposal. No renewed allowance is implied by rerunning setup.

For shutdown, stop new intake, cancel outstanding reviews, let the worker settle and delete sessions, then remove enrollment. Inspect running and uncertain receipts against the prospect and audit before any further action. Never replay an uncertain write with a new key.

## Fictional handoffs

Leave `TA_AGENT_HANDOFFS` unset on employee services. The [handoff trial](EMPLOYEE_AGENT_HANDOFFS.md) extends the prospect cohort. The optional enrollment array binds the workspace UUID, sending employee ID, recipient ID, opaque ref UUID and exact name using the fields `workspace`, `employee`, `recipient`, `ref` and `name`. Recipients must have active editing access and fictional addresses. A changed or ineligible pinned member invalidates the roster. Use matching web and worker settings. No schema migration is needed.

The [local controller](../lib/assistant/managed/handoffs.integration.test.ts) uses port 55486. For regression set only `TA_HANDOFF_TEST` to its dedicated loopback `ta_handoff_test` URL. The test resets that disposable schema. Keep `TA_HANDOFF_TRIAL` absent during regression.

The closed live evaluation used `ta_handoff_live`, five fixed turn IDs and a $4 sublimit inside the cumulative allowance. For an independently authorized rehearsal use the controller's setup, worker and check modes with `TA_HANDOFF_DATABASE` and `TA_HANDOFF_MAX_USD`. Configure the local password-auth web service at `http://127.0.0.1:3162` with the [fictional fixture](../tests/assistant/prospect-fixture.ts), both recipient emails, the sender and the matching team roster. Start the [browser exercise](../tests/assistant/handoffs.mjs) after worker heartbeat. Limit the OpenAI credential to the worker and deletion checks. Reconcile pending work, remove the disposable database and clear the test settings after verification. Never reset a ledger to renew an allowance.

## Fictional consultation bookings

Leave `TA_AGENT_BOOKINGS` unset on employee services. The [A12 exercise](EMPLOYEE_AGENT_BOOKINGS.md) extends the fictional prospect pilot separately from handoffs. Use a single array entry per enrolled employee with `workspace`, `employee`, `profile`, `host`, `day` and a unique `ref` UUID. The profile must be published with the employee's login email and matching fictional display name. The date is YYYY-MM-DD in US Eastern time. Only an owner or admin may participate. Include `descriptionLength` for each prospect, measured in JavaScript string units before any calendar notes. Hash only the approved prefix with the existing name and organization line. The full record revision still protects changes.

The [test controller](../lib/assistant/managed/bookings.integration.test.ts) accepts `TA_BOOKING_TEST=postgresql://postgres@127.0.0.1:55486/ta_booking_test` for disposable regression only. This resets the test schema. Leave `TA_BOOKING_TRIAL` absent for offline tests.

The closed live exercise used the separate loopback `ta_booking_live` database with `TA_BOOKING_DATABASE`, `TA_BOOKING_MAX_USD=4`, a six-turn allowlist and the worker-only credential. For a separately authorized rehearsal check cumulative spend first. Run setup on an empty database, then review, move, race, conflict, direct and status in order as separate trial values on the same date. Stop on any mismatch. Use reconcile for existing work without starting another assignment. Verify receipts, deletions and independent records before retiring the isolated database. The $4 ceiling is a sublimit of the existing allowance. Do not reset it by recreating a ledger.

## Fictional reviewed replies

The [A13 exercise](EMPLOYEE_AGENT_COMMUNICATIONS.md) adds an optional `reviewRef` UUID to a single approved `TA_AGENT_PRIVATE_WORK` binding. Use a distinct reference from all lead, email and meeting IDs. Require direct permission for private work, conversations access and a separate email grant. The managed model has no send tool. Approval uses the existing email service. **Keep this setting off employee services.** The fixture replaces the gateway inside Vitest. A binding by itself does not simulate Mail.

Use the [isolated controller](../lib/assistant/managed/reviewed-reply.integration.test.ts) with `TA_REPLY_TEST=postgresql://postgres@127.0.0.1:55486/ta_reply_test` only for disposable offline testing. It resets that schema. Keep `TA_REPLY_TRIAL` unset. For the [browser checks](../tests/assistant/communications.spec.ts), use the reporting preview seed and the assistant communications Playwright config against a dedicated local reporting browser database.

The closed live exercise used the separate loopback `ta_reply_live` database on port 55486, `TA_REPLY_DATABASE`, `TA_REPLY_MAX_USD=4` and a dedicated worker key. For any separately authorized rehearsal check remaining allowance first. Run setup on an empty database and then file, review, revise, unknown, accepted and delivery as individual trial values. The harness simulates human approval and transport. Inspect each result and stop on a discrepancy. Reconcile checks existing sessions without creating a turn. Only after a settled, deleted initial file failure with no saved document can replace-file use one additional turn in the same ledger. Preserve all costs across attempts. Verify session cleanup and retire disposable resources.

## Fictional cross-team records

Use [A14 evidence](EMPLOYEE_AGENT_COMPANY.md) and the [isolated test](../lib/assistant/managed/company.integration.test.ts). Leave `TA_AGENT_COMPANY_RECORDS` unset on production services. A test entry pins workspace, employee, kind, id and SHA-256 of the permitted lines. Only example.test members with matching meeting enrollment can use it. Keep prospect, calendar, memory, follow-up and private-work cohorts separate. Existing finance permission is required for statements. Only an exact reviewed opportunity title change can be written.

Offline `TA_TEAM_TEST` uses the disposable loopback database ta_team_test on port 55486 and resets its public schema. Live opt-in uses a fresh ta_team_live on the same port, `TA_TEAM_DATABASE`, `TA_TEAM_MAX_USD=4` and `TA_TEAM_TRIAL` set to setup, callbacks, revision, incident and statement in separate invocations. Only run within the remaining approved allowance. Setup restricts the ledger to four IDs and sets the fictional company allowance to $4. Use reconcile to finish an interrupted run before starting another. Inspect the evidence and receipts, verify deletion and retire the database. Never put keys in commands, reports or tracked files.

## Hosted controller and retirement

[December 15 hosted evidence](EMPLOYEE_AGENT_HOSTED.md) records a closed, fictional trial. The controller is a separate executable with no HTTP entry point. It does not create a spend authorization. Reconcile prior estimates and all unresolved holds before reserving funds. Never recreate a database to reset a limit.

For an independently authorized rehearsal, use a fresh isolated Ohio database named `ta_agent_hosted_eval`, a `ta_pilot` user, one temporary controller IP, verified TLS and an internal worker connection. Set the controller's `TA_PILOT_DATABASE_ID`, `TA_PILOT_DATABASE_URL` (external URL with `sslmode=verify-full`), `TA_PILOT_MAX_USD=4` and an ephemeral auth secret only in memory. Run `node --conditions=react-server --import tsx scripts/hosted-agent-pilot.ts` with one operation below.

- `config` outputs only matching fictional configuration. Use `setup` once. It rejects populated public schemas. Add the worker's database URL, auth secret and project credential only on the isolated worker. Pin the reviewed commit, disable auto deploys and start `npm run agent:meetings`.
- Verify worker heartbeat and actual database polling connections. During a rolling update, wait for the previous poller to stop. The ready instance list alone can miss overlap.
- Use `queue <name>` once per case and wait for deletion and accounting before proceeding. The cases in order are `restart`, `correction`, `withdraw`, `remote`, `receipt` and `drained`. The final two are optional diagnostics. The four-dollar ceiling includes earlier reservations and measured amounts. Replaying an ID cannot create another assignment.
- For paused cases confirm session metadata and pending actions at the provider. Replace the worker for the restart, verify the original pending IDs and run `resume restart`. For the withdrawal cases `resume <name>` revokes the fictional grant and releases the poll atomically. Unreleased work expires. Check provider deletion separately. Preserve unknown usage at the full reservation.
- Run `inspect` after the first four cases and after subsequent withdrawals. Once every session is deleted, suspend the worker and run `retire` to revoke remaining grants and clear trial content while preserving usage and the operation journal. Remove worker secrets and the controller IP. Verify the service has stopped and the database no longer has worker connections.

## Multi-record evaluation

With `TA_AGENT_MEETING_ENABLED=true` and `TA_AGENT_ANALYSIS_ENABLED=true`, a selected test account can ask a normal chat question without picking a meeting, workflow or model. Give that account one entry per approved fictional source in `TA_AGENT_MEETINGS`, up to ten. Pin each transcript digest. Only include fictional titles. The web and worker must run the same release with matching configuration. Use a separate project and an isolated database. Never enable this cohort on ordinary employee accounts.

The server selects the authorized collection, revalidates each revision and gives GPT-6.2 Sol medium tools to list, search, read and calculate. The model can combine calls. Each displayed source must have been returned by a recorded read. The previous user requests in this thread provide correction context. Only the newest completed turn can be continued. A stopped, failed or out-of-date turn cannot be silently resumed. Start a new thread when the context limit is reached. The program retains answer text and evidence positions in the protected run, including any source text the model itself quotes in its answer. Access is rechecked before display.

For a no-cost browser run follow the database instructions below, set `TA_AGENT_ANALYSIS_BROWSER=true` and run `npm run test:assistant-chat:browser -- meeting-agent`. Unset that test variable before running the normal suite.

For a separately authorized live trial, [the operator script](../scripts/evaluate-managed.ts) requires the isolated loopback database `ta_agent_evaluation`, an explicit integer `TA_AGENT_EVAL_USD` between 2 and 10, and the worker key for paid steps only. Use `npm run agent:evaluate -- setup` once on a new database. Keep that database intact across restarts. Use `step <case>` to advance one checkpoint, `report` for the ledger and `inspect` for source and cross-owner assertions. Each named case consumes a dollar of trial capacity regardless of actual spending. One dollar stays unallocated. A case name maps to one durable turn. If a deleted session has unresolved usage, keep its full reservation. Only after inspecting the ledger can the operator acknowledge that hold via the comma-separated `TA_AGENT_HELD_CASES` for subsequent cases. No replacement is automatic. Do not rerun setup to renew an allowance. The December 15 local trial is closed.

## Single-meeting control

An authorized tester opens a new Assistant chat, checks **Ask about this meeting** next to the fictional meeting title and types “What did Lena promise?” The tester can close the tab, then open the saved thread from history or My work. The answer shows the selected transcript lines, a tentative interpretation, any known audio gap and an **Open meeting** link. Stop ends the local question and asks the worker to reconcile outstanding provider work. Start a new chat for another question.

Ordinary chats, historical threads, reviews, documents, routines and the iPhone client retain their existing behavior. A pilot thread accepts one question. It has no attachments, general business catalog, steering, subagents, computer, web, email or record changes. The model chooses the evidence. TA checks exact lines independently. A valid quote proves the text was present. It cannot establish speaker identity, factual accuracy, the interpretation or whether an omission was appropriate.

## Reproducible comparison

Source baseline is TA `22a1552` and the current Responses runner. Both paths use GPT-6.1 Sol low with scripted provider replies and the same [fictional fixture](../tests/assistant/meeting-fixture.ts). The managed prompt and schema are [version 1](../lib/assistant/managed/provider.ts). OpenAI TypeScript client 7.74.1 targets the [Agents API](https://developers.openai.com/api/docs/guides/agents-api/overview). This exercise tests integration, recovery and permissions. It gives no evidence of live answer quality, latency, model availability or actual prices.

| Case | Local evidence | Still open |
| --- | --- | --- |
| A1 | [Inventory](OPERATIONS_ASSISTANT_COVERAGE.json) checks 195 exports and transports. 53 remain pending and three partial. Dashboard sign-in, current native grant, `meetings:read`, active membership and [meeting access](../lib/meetings/access.ts) gate the scoped tool. The ledger and [worker journal](../lib/assistant/managed/queue.ts) supply receipts. | Hosted key scopes, employee background access, project limits, retention and a broader role matrix. |
| A2 | [Integration cases](../lib/assistant/chat.integration.test.ts) exercise real database reads. The scripted baseline discovers and calls `get_meeting_transcript`. Managed uses one `read_transcript` function. Exact lines distinguish the quote from a training suggestion. Two possible speakers trigger a clarification, incomplete audio is flagged and fabricated text fails. | Repeat without scripted answers on unseen tasks and have employees judge usefulness. |
| A3 | [Browser test](../tests/assistant/meeting-agent.spec.ts) closes the tab and runs four separate worker processes. Integration tests lose the create reply and tool acknowledgement, expire a lease, repeat a pending call, reorder items, retry deletion and preserve ambiguous charges. | [Hosted replacement](EMPLOYEE_AGENT_HOSTED.md) passed during pending reads. Abrupt termination during creation or submission and invoice comparison remain open. |
| A4 | A second employee cannot open the private thread. Revocation prevents tool disclosure or final evidence. The other employee can still finish an independent question about a same-title meeting. Changing the source revision hides the saved excerpts on reload. | Verify physical devices, additional roles, separate workspaces and production notification surfaces. |

The deterministic baseline records three requests of 100 input and 20 output tokens each. The simulated managed session records 100 input and 20 output tokens total. The expected ledger values are 1,350 and 450 millionths of a dollar. These deliberately different fake counts check arithmetic only. They cannot support a savings claim.

On December 15 the final focused rerun passed 48 chat integration tests and eight desktop and mobile browser cases. Both browser pilot jobs had a completed answer, one settled ledger entry and a deleted simulated session. The broader regression run passed 1,103 tests with 810 environment-dependent skips before the heartbeat check was added. The production build, post-build typecheck, lint and inventory check passed. This initial local run used simulated provider sessions. See the separate live results above.

For local reproduction use isolated, disposable PostgreSQL databases on loopback. The chat integration suite drops its test schema. Never point it at a shared database. The browser suite uses the preview seed and simulated provider preload.

1. Set `ASSISTANT_CHAT_TEST_DATABASE_URL` to a fresh local database named `ta_assistant_chat_test`. Run `npx vitest run lib/assistant/chat.integration.test.ts`.
2. Set both `TEST_DATABASE_URL` and `REPORTING_TEST_DATABASE_URL` to the same separate local `ta_reporting_browser_test` database. Run `node scripts/seed-reporting-preview.mjs` and `npm run test:assistant-chat:browser`.
3. Run `node scripts/assistant/coverage.mjs --check`, lint, a production build and typecheck after the browser server exits.

## Activation and rollback

Keep hosted intake off until the isolated project, hosted worker, trial allowance and storage policy are approved. [Managed sessions retain state](https://developers.openai.com/api/docs/guides/your-data). A supplied question and the selected transcript leave TA. Use a fictional account, fictional questions and synthetic records only. The allowlist pins the transcript hash. It cannot classify the content of a typed question.

1. Apply [0087](../db/migrations/0087_managed_meeting_pilot.sql) and deploy the updated website and all legacy workers before enabling intake. Confirm no old worker can claim the new runtime. Keep the existing chat configuration and the normal company allowance.
2. Set `TA_AGENT_MEETINGS` on the web and worker to the same JSON array. Each entry has `workspace` (UUID), `employee` (user ID), `meeting` (UUID) and `sha256` (lowercase SHA-256 of the exact UTF-8 transcript). Use one entry per employee. Set the meeting to review with at most 12,000 characters. Only the first matching entry appears in chat. Select meeting read access in Assistant settings.
3. Provision a supervised Node 22+ worker from the same revision with the same database, dashboard authority and assistant settings. Set the worker-only `TA_AGENT_OPENAI_KEY` to an isolated project key. Verify session create, list by metadata, retrieve, events, turn/item list, delete, model and spending-control support. Start `npm run agent:meetings`. The worker announces every 15 seconds. Intake requires a heartbeat within 90 seconds. `-- --once` polls one checkpoint for a controlled drill.
4. Turn on `TA_AGENT_MEETING_ENABLED=true` on the web for new pilot questions. Start with one approved fictional record. Confirm a matching tool receipt and a deleted provider session before expanding. The worker uses a 90-second lease per step and bounded SDK requests with automatic retries disabled. An expired lease can be reclaimed. No web request or browser tab runs the job.
5. Disable new intake by turning off `TA_AGENT_MEETING_ENABLED`. Keep the worker, key and allowlist available to drain existing work. For an emergency stop set `TA_AGENT_MEETING_STOP=true` on web and worker. The worker must remain online for cancellation, accounting and deletion. Removing permission also prevents further transcript disclosure. Never roll back to a worker unaware of managed turns until those turns have drained.

## Reconciliation

TA reserves $1 from the existing company ledger per question and requests a 50-cent provider session limit. This leaves headroom for delayed metering. It does not guarantee a final invoice ceiling. TA records the larger of its token estimate and provider-reported whole cents. Missing usage leaves the reservation in place. Review discrepancies before authorizing further trials.

Check the following read-only query during a trial. Do not log questions, meeting bodies, responses or credentials.

```sql
SELECT r.turn_id, r.stage, r.session_id, r.provider_turn, r.call_id,
       r.updated_at, r.next_check, t.status, q.status AS accounting, q.amount_micros
FROM assistant_meeting_runs r
JOIN assistant_chat_turns t ON t.id = r.turn_id
JOIN assistant_chat_requests q ON q.turn_id = r.turn_id
WHERE r.stage <> 'deleted' OR q.status = 'reserved'
ORDER BY r.updated_at;
```

The worker writes intent before creating a session. On an uncertain response it searches [session metadata](https://developers.openai.com/api/docs/guides/agents-api/sessions) for the original `ta_request` UUID. It never automatically creates a replacement. The [pending action](https://developers.openai.com/api/docs/guides/agents-api/tools/functions) and prior output determine whether a tool result still needs submission. A ten-minute deadline stops business work. Unresolved recovery after an additional fifteen minutes, multiple matches or an unexpected identity can require manual review. Check the project for matching sessions, cancel outstanding work, reconcile usage once against the original ledger entry and verify deletion. Preserve uncertain reservations until resolved. Investigate any `review` row or a terminal run with reserved usage. Avoid reissuing the employee request during reconciliation.

In single-meeting mode the queue stores source revision, digest, line positions and operational events. It never persists transcript excerpts in the chat reply, model receipt or journal. The employee question and thread title follow ordinary chat retention. Rendering fetches the evidence again through the current authorized meeting service. Previously viewed text on an already open device cannot be recalled.
