# Ask about this meeting

December 15, 2026 · Phase 0 comparison and Phase 1 local pilot · Disabled by default

[Plan](EMPLOYEE_AGENT_PLAN.md) · [Architecture](EMPLOYEE_AGENT_ENGINEERING.md) · [Acceptance](EMPLOYEE_AGENT_ACCEPTANCE.md)

## Employee experience

An authorized tester opens a new Assistant chat, checks **Ask about this meeting** next to the fictional meeting title and types “What did Lena promise?” The tester can close the tab, then open the saved thread from history or My work. The answer shows the selected transcript lines, a tentative interpretation, any known audio gap and an **Open meeting** link. Stop ends the local question and asks the worker to reconcile outstanding provider work. Start a new chat for another question.

Ordinary chats, historical threads, reviews, documents, routines and the iPhone client retain their existing behavior. A pilot thread accepts one question. It has no attachments, general business catalog, steering, subagents, computer, web, email or record changes. The model chooses the evidence. TA checks exact lines independently. A valid quote proves the text was present. It cannot establish speaker identity, factual accuracy, the interpretation or whether an omission was appropriate.

## Reproducible comparison

Source baseline is TA `22a1552` and the current Responses runner. Both paths use GPT-6.1 Sol low with scripted provider replies and the same [fictional fixture](../tests/assistant/meeting-fixture.ts). The managed prompt and schema are [version 1](../lib/assistant/managed/provider.ts). OpenAI TypeScript client 7.74.1 targets the [Agents API](https://developers.openai.com/api/docs/guides/agents-api/overview). This exercise tests integration, recovery and permissions. It gives no evidence of live answer quality, latency, model availability or actual prices.

| Case | Local evidence | Still open |
| --- | --- | --- |
| A1 | [Inventory](OPERATIONS_ASSISTANT_COVERAGE.json) checks 195 exports and transports. 53 remain pending and three partial. Dashboard sign-in, current native grant, `meetings:read`, active membership and [meeting access](../lib/meetings/access.ts) gate the scoped tool. The ledger and [worker journal](../lib/assistant/managed/queue.ts) supply receipts. | Hosted key scopes, employee background access, project limits, retention and a broader role matrix. |
| A2 | [Integration cases](../lib/assistant/chat.integration.test.ts) exercise real database reads. The scripted baseline discovers and calls `get_meeting_transcript`. Managed uses one `read_transcript` function. Exact lines distinguish the quote from a training suggestion. Two possible speakers trigger a clarification, incomplete audio is flagged and fabricated text fails. | Repeat without scripted answers on unseen tasks and have employees judge usefulness. |
| A3 | [Browser test](../tests/assistant/meeting-agent.spec.ts) closes the tab and runs four separate worker processes. Integration tests lose the create reply and tool acknowledgement, expire a lease, repeat a pending call, reorder items, retry deletion and preserve ambiguous charges. | Repeat against the hosted project, kill a live worker mid-request and compare the final provider invoice. |
| A4 | A second employee cannot open the private thread. Revocation prevents tool disclosure or final evidence. The other employee can still finish an independent question about a same-title meeting. Changing the source revision hides the saved excerpts on reload. | Verify physical devices, additional roles, separate workspaces and production notification surfaces. |

The deterministic baseline records three requests of 100 input and 20 output tokens each. The simulated managed session records 100 input and 20 output tokens total. The expected ledger values are 1,350 and 450 millionths of a dollar. These deliberately different fake counts check arithmetic only. They cannot support a savings claim.

On December 15 the final focused rerun passed 48 chat integration tests and eight desktop and mobile browser cases. Both browser pilot jobs had a completed answer, one settled ledger entry and a deleted simulated session. The broader regression run passed 1,103 tests with 810 environment-dependent skips before the heartbeat check was added. The production build, post-build typecheck, lint and inventory check passed. No hosted session was created.

For local reproduction use isolated, disposable PostgreSQL databases on loopback. The chat integration suite drops its test schema. Never point it at a shared database. The browser suite uses the preview seed and simulated provider preload.

1. Set `ASSISTANT_CHAT_TEST_DATABASE_URL` to a fresh local database named `ta_assistant_chat_test`. Run `npx vitest run lib/assistant/chat.integration.test.ts`.
2. Set both `TEST_DATABASE_URL` and `REPORTING_TEST_DATABASE_URL` to the same separate local `ta_reporting_browser_test` database. Run `node scripts/seed-reporting-preview.mjs` and `npm run test:assistant-chat:browser`.
3. Run `node scripts/assistant/coverage.mjs --check`, lint, a production build and typecheck after the browser server exits.

## Activation and rollback

Keep the hosted switch off until the isolated project, application key, finite trial allowance and storage policy are approved. [Managed sessions retain state](https://developers.openai.com/api/docs/guides/your-data). A supplied question and the selected transcript leave TA. Use a fictional account, fictional questions and synthetic records only. The allowlist pins the transcript hash. It cannot classify the content of a typed question.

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

The queue stores source revision, digest, line positions and operational events. It never persists transcript excerpts in the chat reply, model receipt or journal. The employee question and thread title follow ordinary chat retention. Rendering fetches the evidence again through the current authorized meeting service. Previously viewed text on an already open device cannot be recalled.
