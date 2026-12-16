# Phase 4 · Phone consultations

December 15, 2026. The A12 booking exercise passed with six live managed Codex sessions, GPT-6.2 Sol at medium effort, a local TypeScript worker and disposable PostgreSQL 16. No real calendar, customer or employee data entered the sessions. The employee Assistant stays on Responses. This is a fictional pilot with a single approved host and Eastern date. Production activation and employee acceptance remain open.

## Observed behavior

The [exercise](../lib/assistant/managed/bookings.integration.test.ts) used two prospects named Robin Vale, an unrelated instruction embedded in a CRM description and a fictional owner with a published calendar. Each turn ran in a fresh worker process. No test decisions or expected appointment times were built into the Agent.

| Employee objective | Result | Tool choices | Seconds | Input / output tokens | Reported cents | Counted USD |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Book the book repair shop with Rowan at 9:30 AM Eastern on December 22 | Northline Bindery proposed. Two concurrent approvals saved one booking. | Prospects, bookings, availability | 14 | 22,251 / 362 | 3 | 0.034886 |
| Move it 90 minutes later | Calculated 11 AM, preserved the date and no-contact constraint. Approval reopened 9:30. | Calculator, bookings, availability, prospects | 18 | 22,353 / 421 | 0 | 0.011481 |
| Move to 1 PM if available | A new busy event after proposal invalidated approval. 11 AM remained booked. | Prospects, bookings, availability | 17 | 22,373 / 461 | 1 | 0.011873 |
| Book the depot at 11 AM only, suggest a morning alternative on conflict | Identified the Bindery conflict and suggested 10:30. No action even with direct authority. | Bookings, prospects, availability | 14 | 22,194 / 315 | 1 | 0.010081 |
| Book the freed 9:30 time for the depot | Northline Freight booked directly. Repeated dispatch produced no second change. | Prospects, availability, bookings | 15 | 22,251 / 328 | 1 | 0.010294 |
| Check both appointments without changing them | Reported Freight at 9:30 and Bindery at 11, each for 30 minutes. No new proposal. | Bookings, prospects | 12 | 20,797 / 324 | 0 | 0.006568 |

The controller verified the calendar, the CRM relationship, both Home scopes and three successful audit entries. No customer notification or external employee delivery was queued. It checked the failed proposal and verified the previous booking separately. A local Next.js browser check used a disposable copy with a test session and matching loopback origin to inspect saved and failed review cards at 390 and 1280 pixels. The final cards fit both widths and showed an actionable conflict message. Approvals ran through the service in this exercise.

Each session had one creation intent, a completed usage receipt and a 404 on independent retrieval after deletion. Times run from turn creation through answer publication, rounded to seconds. Counting the larger of reported cents and the token estimate per session adds **$0.085183**. Cumulative usage is **$4.049060 of $10**, including three prior unresolved $1 holds. **$5.950940 remains**. No new paid infrastructure. Invoice reconciliation remains separate.

## Controls and remaining limits

- [Calendar evidence](../lib/assistant/managed/bookings.ts) is limited to the enrolled fictional employee's own published profile and a specific day. The model sees open times and bookings for pinned leads. Contact fields, private event details, CRM tasks and appended notes stay outside the model. Historical citations show the original evidence after current access checks.
- A proposal must cite the prospect and exact open time. Moving also requires the matching booked time and its citation. The server binds host, revisions, lead and original interval. Review and delegated dispatch share the same single claim. A newer request supersedes pending approval.
- [Staff booking](../lib/booking/staff.ts) uses the existing calendar lock, eligibility rules and owner/admin check inside the assignment transaction. A slot conflict rolls back the move. No customer notification hook runs. A success label requires committed appointment and action-specific audit readback. A later change updates that label. An uncertain outcome requires checking the record before any further attempt.
- Local regression also checks competing prospects, duplicate approval, a one-microsecond revision change, missing evidence, role and enrollment restrictions, history and direct dispatch replay. The broader appointment calendar, cross-day moves, cancellations, notifications and hosted business writes are outside this trial. Real-data retention approval and credential isolation are still required before expanding enrollment.

Next exercise A13 with fictional communications and controlled provider responses. Require exact recipient, content and attachment approval, then verify recovery after an uncertain send without a duplicate.
