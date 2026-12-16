# Phase 4 · Reviewed prospect handoffs

December 15, 2026 · [Plan](EMPLOYEE_AGENT_PLAN.md) · [Acceptance](EMPLOYEE_AGENT_ACCEPTANCE.md) · [Pilot controls](EMPLOYEE_AGENT_PILOT.md)

## Employee experience

An enrolled sender can ask the Agent to hand a prospect task to a colleague. The Agent can use the meeting, prospect and teammate tools, ask a question or propose a handoff. The sender sees the prospect, recipient, task, shared context, deadline in Eastern time and a team visibility notice. This pilot requires exact sender approval even for a direct connection because the resulting record is team-visible. A new message supersedes an outstanding proposal in that conversation.

The approved request appears on Home and the relationship. The existing recipient controls handle acceptance and completion. The sender sees the current state in the original chat, which refreshes every 30 seconds while waiting for the recipient. The sender can also ask for a status update. No model runs while waiting. The pilot does not send reminders, change ownership, contact customers or book appointments.

## What was verified

The [browser trial](../tests/assistant/handoffs.mjs) used two separate Chromium contexts, the local Next application, disposable PostgreSQL, a separate TypeScript worker and five live managed GPT-6.2 Sol sessions. Data was fictional. The sender used a 390-pixel viewport and the recipient used a 1280-pixel viewport.

1. The model found two Taylors and requested clarification. The database held no handoff. After “Taylor Diaz, please” it retained the original date and selected Northline Bindery. It used the corrected inventory requirement from the meeting. A private commission marker and unrelated freight instructions stayed out of the proposed task and shared context.
2. The sender had direct authority. The share button still required exact review. The recipient saw the task on Home with a deadline of December 22, 2026 at 3:30 p.m. Eastern. The recipient's request for the sender's conversation returned 404.
3. Before acceptance, the sender's Agent reported pending. After the recipient accepted on Home, it reported acceptance and unconfirmed completion. After the recipient marked the work complete, it reported the recorded completion. The final status survived reload. The status tool omitted the completion note.
4. One approved action produced one handoff and three audit entries. The prospect's original owner and next step were unchanged. There were zero external notification deliveries.

The [local integration checks](../lib/assistant/managed/handoffs.integration.test.ts) also covered concurrent duplicate proposals and approvals, a wrong approval hash, recipient downgrade, grant revocation, unrelated teammate denial, out-of-date completion, cancellation and missing recipient evidence. An unrelated teammate could see the approved request in Team under existing relationship permissions and could not accept it. Only the assignee can accept and complete. Private chat and review data remain separate.

## Evidence and spending

| Live objective | Model-selected reads | Input / output tokens | Provider cents | Counted USD |
| --- | --- | ---: | ---: | ---: |
| Resolve the intended Taylor | Prospects, teammates, transcript search | 20,937 / 344 | 3 | 0.031147 |
| Prepare the clarified handoff | Prospects, teammates, meeting list, transcript search and full meeting | 31,866 / 460 | 0 | 0.009501 |
| Check pending work | Handoff status | 20,717 / 189 | 0 | 0.004615 |
| Distinguish acceptance from completion | Handoff status | 20,748 / 172 | 0 | 0.004491 |
| Verify recorded completion | Handoff status | 20,760 / 167 | 0 | 0.004452 |

All five sessions had one creation each and settled receipts. Independent retrieval returned 404 after deletion. Counting the larger of rounded provider cents and token estimate per session gives **$0.054206** for this exercise. Cumulative usage is **$3.963877 of $10**, including $3 in earlier unresolved holds. The remaining allowance is **$6.036123**. No new paid infrastructure was started. Invoice reconciliation remains separate.

## Boundaries

The [managed handoff tools](../lib/assistant/managed/handoffs.ts) expose configured fictional names and references. They return status, prospect, recipient, revision and due time for successful sender-owned handoffs from the same conversation and grant. They omit event notes and shared free text. Historical citations retain their original state while the first review card shows current status. The transaction rechecks authority, source versions and recipient eligibility and reuses the existing relationship service. Readback checks the stored fields, creation event and audit entry.

Approval is the privacy checkpoint for model-written text. A successful example cannot guarantee redaction on every future assignment. The status reports what the recipient recorded. It does not independently inspect their deliverable. Team membership changes can invalidate the pinned roster. General employee discovery, other relationship types, hosted business writes, real employee acceptance, key isolation and sensitive-data retention approval remain open.
