# Vision Phase 2 · Team handoffs

December 27, 2026 · [Delivery plan](OPENCLAW_DELIVERY_PLAN.md#phase-2--give-work-to-a-real-teammate) · [Employee guide](ASSISTANT_WORKSPACE_UI.md#vision-in-chat)

## Employee workflow

Use **Hand off to a teammate** on a completed lead brief. Choose the teammate by name and email, write a short next step, add optional team context and select a due time in Eastern time. The form starts blank. Only people with current write access can propose a handoff. A read-only employee can still follow their existing work.

In ordinary chat, try “Ask Jordan to check pricing for this lead by Friday at noon Eastern. Keep my notes private.” Vision can propose one standard task per turn. It can ask for an exact recipient, due time or CRM target. A confidential request needs a different channel. Cancel a proposal to change the wording. Use the brief form for a custom summary.

**Review handoff** prepares the proposal. Check the exact recipient, record, task, shared context, due time and CRM audience. **Approve and share handoff** publishes it even if direct actions are otherwise enabled. No customer message, booking, reassignment of sales ownership or mailbox delivery is part of this action. Everyone with access to the CRM handoff can read the shared fields and outcome.

**My work** shows incoming and outgoing handoffs independently of the assistant assignment list. Open the CRM handoff to act or follow the original chat link as the sender. On **Home**, only the recipient can accept and complete the work. A permitted colleague can read team context. The sender, recipient or an authorized administrator can cancel an open handoff with a reason. Completion and cancellation notes are visible to the CRM team. Recipients need dashboard access and editing permission. They can work without an assistant connection.

## Implementation and recovery

- [Migration 0100](../db/migrations/0100_vision_handoff_origins.sql) links the sender’s private thread and original proposal to the existing CRM ID. Ordinary employee chat still uses Responses. The [proposal service](../lib/assistant/team-proposals.ts) discards model-suggested wording and context in favor of bounded task descriptions. A brief submission accepts only the fields the employee explicitly entered. A private transcript, attachment, source excerpt or brief answer is never added automatically.
- [Review and publication](../lib/assistant/team-handoffs.ts) recheck authority, audience, source version, due time and active recipient. Changed source evidence, a stopped turn, an ambiguous recipient or a changed proposal prevents approval. Cancel a stale proposal and use the current record. Automatic wording and language checks have limits. The sender must check the final shared text.
- Approval locks the proposal and commits its receipt, CRM handoff, initial event and private link together. A replay with the same request ID and payload resumes the existing receipt. A conflicting request fails. After a dropped acknowledgement reopen the originating chat or review the existing entry before doing anything else.
- [CRM transitions](../lib/relationships/handoffs.ts) check role and expected revision. The sender’s chat reads one current status per proposal from CRM and the matching durable event under current access. Reopening the thread reconciles missed refreshes. Open handoffs refresh on focus and roughly every 30 seconds while idle. The result is a dashboard update. It does not require another model call or any outbound notification. Chat shows up to 100 linked proposals per thread. My work shows up to 100 handoffs with open work first.
- Set `ASSISTANT_HANDOFFS_ENABLED=false` on the web service to pause the new Vision requests, approvals and chat updates. Existing CRM records, My work and manual transitions remain available. Review pending proposals and queued turns before resuming. For rollback preserve the migration, action receipts, origins and CRM events. Reconcile by request ID. Never reissue a request to clear an uncertain status.

## Personal client boundary

The [in-process fixture](../tests/assistant/delegation-resource.ts) is the Phase 2C proof. It uses fictional employees and a preselected record, teammate and due time on a disposable local database. A correction or stop targets one job and expected revision. A proposed handoff still requires TA dashboard review. The authorized requester receives an opaque job receipt, status and, with control permission, revision. The recipient can finish in TA without pairing. The fixture has no public route, production pairing, real device, customer data or production Gateway access. Its temporary deduplication map lasts only for the test pairing. Durable external controls and identity checks remain part of Phase 5C.

## Verification

Local checks on December 27 passed type checking, app and worker lint, a production build, two migration runs and retention on disposable PostgreSQL. The assistant suite passed 252 tests with 10 skips in the separate managed computer-input suite because the Docker engine was unavailable. All 12 browser tests passed across desktop and phone emulation, including three separate member sessions per handoff test. The local OpenClaw Gateway rehearsal passed with a scripted provider. These checks used fictional data. No real employee received a test assignment.

Use the isolated databases in the [Phase 1 runbook](OPENCLAW_PHASE_ONE.md#verification-and-limits). Keep all accounts and records fictional.

- [Chat integration](../lib/assistant/chat.integration.test.ts) covers C01 and C08, duplicate proposals and approvals, wrong actor or hash, stale source, private wording, rejection, cancellation, missing access, manual completion while disabled and replay after missing the result.
- [Browser exercise](../tests/assistant/team-handoffs.spec.ts) uses independent sender, recipient and peer logins. Check the review before publication, shared context and role controls, completion on Home, one result on return and the phone viewport.
- [Controller tests](../lib/assistant/openclaw/store.integration.test.ts) cover C13 and C14 including concurrent desktop and client edits, targeted stop, scoped status, revocation and TA approval for a teammate without a paired assistant.
- Confirm the pushed revision on the existing Render web service, migration 0100, database readiness, authentication on the new read route and the signed-in My work controls. An authenticated production write requires a real business request. Keep live employee and model acceptance separate from release health.

Continue with 3A on fictional data. Hosted isolation, employee review of blinded live-model trials and actual device enrollment remain open.
