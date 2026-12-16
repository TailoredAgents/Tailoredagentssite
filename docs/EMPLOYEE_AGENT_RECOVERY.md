# Follow-up recovery and independent hosted work

December 15, 2026 · Phase 3 · [Plan](EMPLOYEE_AGENT_PLAN.md) · [Acceptance](EMPLOYEE_AGENT_ACCEPTANCE.md)

## What changed in `31eca90`

- A transient Mail interruption during an active check leaves the employee with an inconclusive status. The worker retries after 15 seconds within the original execution window. Once a session exists, the worker retains its identifier, prior tool receipts and cost reservation. A withdrawn Mail grant blocks the check. The scheduled scan still uses its separate five-minute backoff.
- After a connection expires or is revoked, the employee can choose **Resume with current access** for an unfinished follow-up whose last instruction was verified. Reconnecting alone never moves the responsibility. The server checks the owner, background scopes, source versions, prior evidence, remaining deadline coverage and current revision. It preserves prior commitments, queues a fresh scan and keeps the old answers bound to the original grant. Paused, cancelled, superseded and failed instructions cannot use this transfer.
- The fictional Mail cohort supports up to four explicitly pinned UTF-8 text and Markdown files of up to 96,000 bytes each within the existing 24,000-character thread limit. The server checks identifiers, size, byte digest and the ordered snapshot, then exposes extracted lines through the incoming thread tool. The existing document parser runs separately. Unsupported files or changed bytes stop the check. These checks do not establish PDF, image or Office attachment comprehension.
- Push and SMS share one employee-local quiet-hours rule. Quiet hours include the start and exclude the end. Equal times disable the interval. A second check just before dispatch releases a pending attempt if quiet hours started during authorization. Private pilot alerts stay in the feed.

## Local verification

Eight disposable PostgreSQL suites passed 103 checks. Four opt-in live exercises were skipped in that run. Tests included wrong file lengths and hashes, temporary loss before dispatch, lost credentials, a reduced grant, replayed resume requests, cancellation and a changed source. Ten timestamp cases included daytime, overnight, equal endpoints and both New York daylight saving transitions. A simulated push claim crossed into quiet hours and was delivered once after quiet hours ended. Type checking and lint passed.

The existing [operations suite](../lib/assistant/service.integration.test.ts) separately passed 42 local checks, including reviewed handoffs, duplicate requests, competing bookings, stale edits and scope enforcement. In two new tests, simultaneous requests changed one prospect's next step once, preserved the owner, status and outcome, and saved the correct date. A stale approval failed and the audit showed one update in both reviewed and direct modes. This establishes a service baseline for Phase 4. Managed execution of these business writes still needs its own evidence.

## Hosted results

Two isolated Ohio Starter services ran the reviewed build against the existing fictional PostgreSQL pilot database. Only the [Mail transport](../tests/assistant/hosted-recovery-mail.ts) and business data were simulated. The model was GPT-6.2 Sol through the managed Codex harness. The controller restricted intake to two fixed employee requests and one automatic source change. Timestamps below are Eastern on December 15.

1. At 8:57:21 p.m. the worker created the gallery follow-up session. Mail went offline at 8:57:23. A second employee could not open the owner's thread. Their unrelated print assignment started at 8:57:26 and finished at 8:57:50. The model searched transcripts, read the meeting and used the calculator to distinguish the 280 approved invitations from the earlier estimate of 350. The answer of 14 boxes was correct.
2. The controller requested a worker restart while Mail was unavailable. Both old and new pollers were briefly visible in PostgreSQL. After the original connection disappeared, the controller restored Mail at 9:00:22. The same session submitted its first tool results at 9:00:34 and published at 9:00:51. There was one session creation and one reservation for the interrupted request. Despite a misleading cover note, filename and embedded instruction, the Agent recognized Harbor's signed release H-802 and kept Quarry open pending signature.
3. The owner switched to read-only access. A forced scan blocked without another model call. The earlier results and commitments were withheld. In a fresh signed-in browser the owner granted the required scopes and selected **Resume with current access**. An unchanged scan cost nothing. No old turn was reassigned. The new check preserved all three prior items, including the promise to report back privately.
4. At 9:01:35 the controller exposed the second file and brought the next scan forward. The worker verified both releases at 9:01:58, including Q-714 from the Markdown attachment. A new 390 × 844 browser session showed the final reply, both release commitments and reporting obligation completed, the earlier answer withheld and exactly one feed event with external delivery disabled. No SMS, push or email was sent.

The first sign-in attempt during service startup returned 502 before intake. Retrying after health succeeded. A broad browser locator timed out on the final view. Rechecking the visible status panel, rendered reply and private feed passed. The original browser assertion assumed exactly two items. The model also tracked its reporting obligation, so the check now requires both gallery labels and every commitment complete.

| Assignment | Input tokens | Output tokens | Provider cents | Counted USD |
| --- | ---: | ---: | ---: | ---: |
| Interrupted follow-up | 249,728 | 1,019 | 6 | 0.063502 |
| Concurrent print question | 29,347 | 401 | 3 | 0.031065 |
| Automatic completion | 20,850 | 492 | 0 | 0.008270 |

All three usage receipts settled. The worker deleted each session and independent retrieval returned 404 for each. The accounting estimate of $0.102837 includes sub-cent usage. This brings the cumulative total to $3.823730 of $10, including $3 in older unresolved reservations. The remaining allowance is $6.176270. Render charges are separate. Both existing Starter services were resumed for about eight minutes, including build time. No additional service was provisioned. Actual provider invoices were not reconciled.

## Retirement and remaining gates

Both services were suspended and their database, authentication and model secrets removed. The final poller remained visible for roughly two minutes after suspension. One database endpoint timed out during cleanup. A second address for the same hostname worked with full TLS verification. After the pollers drained, the controller revoked both employees' grants, removed login sessions and password hashes, retired the stored prompts, transcripts and results, restored the prior intake guards, zeroed the trial allowance and removed the temporary IP rule. The free database retains the accounting ledger.

This closes the targeted fictional recovery exercise. The model chose its methods. The controller set the failure, restart and scan timing. The test establishes neither real provider delivery nor an on-time notification guarantee. Continue testing missing evidence, access changes during writes, general file formats and physical devices before broader use. Employee data, retention, credential isolation, rollout approval and fallback drills remain gated. Keep Responses as the production default.
