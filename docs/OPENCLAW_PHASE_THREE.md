# Vision Phase 3 · Saved work, private questions and review

December 27, 2026 · [Delivery plan](OPENCLAW_DELIVERY_PLAN.md#phase-3--produce-trustworthy-work) · [Employee steps](ASSISTANT_WORKSPACE_UI.md#brief--reply)

## Brief and unsent reply

Open **Brief & reply** on a completed lead brief. Choose an accessible CRM-linked email thread. Its latest message must be inbound with one reply address matching the lead and sender. Start a fresh brief if the evidence or thread changes. Vision checks up to 30 recent linked email sources and displays up to 30 work versions. A preview needs an active dashboard grant with conversation access and permission to make reviewed changes. A second read-only session for the same employee can inspect current work.

- [Evidence checks](../lib/assistant/work-evidence.ts) bind the mailbox, thread, recipient, subject and reply target in TA. The model supplies text and verbatim citations. At least one citation has to match the selected incoming message. A matching quote alone cannot establish that every claim is true. Check the preview before saving.
- [Save and resume](../lib/assistant/work-versions.ts) checks the chosen version, saves a private one-page PDF, then saves a separate unsent Inbox draft. The stored file and draft must match their receipts. Both retain access checks for contributing conversations. Each revision preserves previous text and creates its own file when saved. Inbox holds the current draft.
- After a disconnect reopen the same card. **Finish missing draft** only retries the second save. A conflicting draft, changed source or changed file blocks completion. Keep the human edit and reconcile the current version in Inbox. No step here sends mail, approves a send or automatically replaces an unrelated draft.
- **Run independent check** starts one separate, read-only [model request](../lib/assistant/work-model.ts) using selected evidence, the latest instruction and saved text. Simple arithmetic and pricing checks supplement the reviewer. Stop, correction or changed evidence invalidates a pending result. Verify issues in the card or ask about this work in the originating conversation. An incomplete check leaves the work unverified.
- Preparation and review reserve the existing monthly allowance separately. Each has a single request per version. An unresolved provider charge stays reserved. Reconcile the original request with usage records before any new paid attempt. No automatic redispatch, research helper or computer access is involved.

## Private questions

Use **My work → Ask privately** for a question and replies between two active employees. **Your turn** appears in the dashboard. Chat receives only a count and a link. There is no external notification. [Private exchange checks](../lib/assistant/private-questions.ts) apply on search, open, reply, preview and download. The list includes up to 50 recent matching exchanges. A team handoff remains a separate, team-visible action.

Choose an optional private standalone file that you own. The exchange pins its revision and content hash. Files derived from Inbox, other documents, routines or private knowledge retain their existing restrictions. The recipient gains no library access. Withdrawal closes the exchange for both participants and prevents future downloads. It cannot recall copies already downloaded.

## Operations and recovery

Apply [migration 0101](../db/migrations/0101_vision_work_and_questions.sql) before starting the new web revision. Keep the schema and existing receipts on rollback. Retention removes expired exchanges and work versions after 90 days. Documents and Inbox drafts follow their own retention rules.

| Web service setting | Effect |
|---|---|
| `ASSISTANT_WORK_ENABLED=false` | Pause preparation, paired saves and independent checks. Retain read access under current permissions. |
| `ASSISTANT_REVIEWER_ENABLED=false` | Pause the reviewer independently. Saved work remains available. |
| `ASSISTANT_PRIVATE_QUESTIONS_ENABLED=false` | Hide exchanges and block new questions, replies and file reads. Existing files remain in the owner’s library. |

Before a database restore, disable private questions on all instances and keep the restored service isolated. Set `ASSISTANT_PRIVATE_EPOCH` to a fresh value outside the backup on every instance. Exclude data for `assistant_question_access` from logical restores or clear its rows before reopening access. Verify that a restored exchange cannot be opened or downloaded. Only then re-enable questions. The unlogged authorization table also loses its contents on physical recovery or an unclean database restart. Ask senders to create fresh exchanges. Never rebuild access from old rows.

## Verification

Use the [isolated test setup](OPENCLAW_PHASE_ONE.md#verification-and-limits) and fictional accounts. Local checks on December 27 passed type checking, app and worker lint, a production build, migration replay and retention. The assistant suite passed 258 tests. The 10 managed computer tests were skipped because Docker was unavailable. All 42 Inbox tests and 12 desktop and phone browser tests passed.

- [Assistant integration](../lib/assistant/chat.integration.test.ts) exercises real PostgreSQL writes and PDF generation with scripted Mail and model responses. It covers interruption between saves, duplicate recovery, corrections, reopening with read-only access, human edits, changed recipients, secondary source withdrawal, file changes, stale reviews, cost limits and timeouts. A scripted reviewer missed two issues that the pricing and arithmetic checks caught. This does not measure live model quality.
- Private exchange tests cover a third account, participant role downgrade, withdrawal during download and simulated restoration of older rows with missing or outdated authorization. A production restore was outside the exercise.
- [Browser coverage](../tests/assistant/team-handoffs.spec.ts) uses isolated logins on desktop and phone emulation. It exercises the work card with scripted responses and the private question path with a real local database. No personal browser session, production mailbox, employee record or paid model call was used.
- Production verification checks the deployed commit, migration output, public health and authentication boundaries. Signed-in production acceptance, live model comparisons, hosted OpenClaw isolation and personal device pairing remain open. Employee chat continues on the existing Responses route.
