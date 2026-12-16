# Phase 3 · Concurrent assignments, commitments and revocation · December 15, 2026

[Roadmap](EMPLOYEE_AGENT_PLAN.md) · [Acceptance](EMPLOYEE_AGENT_ACCEPTANCE.md) · [Previous trial](EMPLOYEE_AGENT_DEADLINE_MEMORY.md)

## Decision

The controlled A9–A11 exercise passed with live managed GPT-6.2 Sol at medium effort, a local worker and a disposable PostgreSQL 16 database. It used two fictional owners in one workspace. The calendar read used the existing booking service. The Mail transport was simulated. No real customer, outgoing message, sandbox or hosted trial service was involved. Keep Responses as the employee default.

## What the employee can do in the pilot

Open a new chat for a separate request. Within a running managed analysis, **Update instructions** submits a correction against that exact request. The interrupted turn remains identifiable in the conversation. If a replacement cannot be authorized or funded, the original keeps running. An older correction cannot displace a newer request. Private writing-preference changes keep their existing controls.

A follow-up can show several commitments, each with its own state. Completing one leaves the rest visible. The assistant keeps its original deadline while new evidence arrives. A deadline can end monitoring with items still open. Only the reporting employee can request cancellation. A new completion needs an exact employee excerpt or an actual verified citation. The model judges whether the evidence supports the conclusion. A quote match alone cannot establish meaning.

## Live results

Each row used a separate managed session in the [operator exercise](../lib/assistant/managed/parallel.integration.test.ts). The harness deliberately held the original report at the provider boundary with its worker lease active. It then let independent worker steps run concurrently. This verifies progress during an occupied lease. It does not measure the natural duration of a long report or throughput under load.

| Assignment | Independent observation | Time to turn status | Input / output tokens | Estimated USD |
| --- | --- | ---: | ---: | ---: |
| Original operations report | Superseded while active. Cancel requested, no source output submitted, no report published. | 19.7 s | 9,623 / 49 | 0.024548 |
| Calendar in another conversation | Correctly returned the lighting rehearsal at the Blue Annex, 1:15–2:00 p.m. Eastern, already ended. | 13.6 s | 29,371 / 393 | 0.007904 |
| Second employee | Recorded texting Tessa and waiting for her decision as two separate open commitments. Her acknowledgement was insufficient. Access to the other employee’s calendar thread was denied. | 13.5 s | 20,445 / 318 | 0.029921 |
| Correction to original report | The new instruction requested only location and equipment. One sentence correctly selected the revised west room and the group’s own tripods. | 15.9 s | 29,284 / 216 | 0.005893 |
| Employee reports having texted | Only texting changed to done. The decision stayed open and the December 18, 4 p.m. New York deadline remained intact. | 13.3 s | 20,532 / 313 | 0.005872 |
| Incoming decision | A new fictional email explicitly approved the rooftop garden. Both commitments became done and the next scan was cleared. | 11.0 s | 20,550 / 236 | 0.005143 |
| Mid-run grant revocation | Revocation while the provider requested evidence triggered cancellation. No source output or answer was saved. Earlier calendar citations were withheld. | 4.7 s | 9,619 / 84 | 0.001939 |

The test advanced the scan clock for the incoming decision. The final check included seven distinct sessions, one create intent each, seven settled usage records, seven successful deletion checks by retrieval returning 404, zero scheduled checks and zero notification deliveries. Whole-cent provider readings were 2, 0, 2, 0, 0, 0 and 0 respectively. Estimated additional spend **$0.081220**. Across trials **$3.720893 of $10** is counted, comprising $0.720893 in estimates and three earlier $1 holds. **$6.279107** remains before invoice reconciliation. No new holds or paid infrastructure.

## Implementation and checks

- [Worker](../scripts/run-meeting-agent.ts) runs three independent polling loops. The one-step command remains serial. Managed leases exclude the same thread and preserve workspace exclusivity for the existing Responses worker. Claims and shared spending reservations remain transactional.
- [Intake](../lib/assistant/chat-store.ts) locks the conversation, checks the exact parent, grant, runtime and source, and commits interruption and replacement together. Existing provider sessions continue through reconciliation, cost settlement and deletion. A superseded result cannot pass the active-turn check.
- [Calendar](../lib/assistant/managed/calendar.ts) uses the current employee’s authorized entry lookup, a scoped digest and a minimal projection of title, UTC time range and location. Unapproved calendar entries, contact details and internal notes stay out of model context.
- [Commitments](../lib/assistant/managed/commitments.ts) are versioned with the verified turn. Prior items cannot be silently dropped. The receipt holds labels and states. Source quotes are checked against the current employee message or cited record lines. A revoked grant or a stale version prevents publication.
- The local regression run passed 101 checks across eight suites. Four opt-in live exercises were skipped in that run. The seven live sessions above ran separately. The [Playwright exercise](../tests/assistant/meeting-agent.spec.ts) passed on desktop and phone-sized Chromium with a simulated provider. It tested updating a queued request, preserving prior context, stopping the replacement and reopening after worker restarts. Type checking and lint passed.

## Operator boundaries and next checks

The $5 sublimit for this exercise is closed. For an independently authorized rehearsal only, use the exact local URL in the exercise, `TA_PARALLEL_DATABASE`, `TA_PARALLEL_MAX_USD=5` and one `TA_PARALLEL_TRIAL` operation per process. The order is setup, compete, text, decision and revoke. Use reconcile only for outstanding work. The controller restricts intake to six pinned requests and one changed-source wake. Keep each $1 reservation until settled and reconcile ambiguous usage. Do not reset an experiment to renew funds. For provider-free regression use only `TA_PARALLEL_TEST` with its separate disposable database. It resets its schema.

Leave `TA_AGENT_CALENDAR` unset on employee services. Its test setting is an array of workspace, employee, entry ID and SHA-256 bindings for fictional calendar blocks. Never treat the subset as a complete calendar or availability check. Keep all managed cohorts, real data and delivery disabled pending the existing rollout gates.

Next verify hosted overlapping work and controlled reauthorization after revocation. Work through mailbox loss during a live check, attachment inspection and material reminders with quiet hours and daylight saving changes. General calendar discovery, simultaneous business writes, real devices, sensitive-data retention and employee acceptance remain open.
