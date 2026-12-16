# Phase 2 hosted private work · December 15, 2026

[Roadmap](EMPLOYEE_AGENT_PLAN.md) · [Acceptance](EMPLOYEE_AGENT_ACCEPTANCE.md) · [Earlier local results](EMPLOYEE_AGENT_PRIVATE.md)

## Decision

Proceed to Phase 3 on fictional data. The hosted worker recovered in the middle of publishing a file and draft, handled a correction from another browser and preserved a competing employee edit. Employee rollout remains closed. Responses continues to serve employees.

## Environment and evidence

[Build 2867367](https://github.com/TailoredAgents/Tailoredagentssite/commit/28673678ce1a7a5418af35aeb8d579575e4433fa) ran on an isolated Render Next.js service and a separate worker against the Ohio pilot PostgreSQL database. The worker alone had the provider key. Each browser signed in separately as the same fictional owner with its own direct grant. The [fixture](../tests/assistant/hosted-private.json) pins the fictional meeting, CRM lead and inbound email. Only [Mail transport](../tests/assistant/hosted-mail.ts) was simulated. It could not send. The [test build](../tests/assistant/hosted-build.mjs) added failure injection only to the disposable worker. No computer was provisioned.

Three live managed GPT-6.2 Sol sessions used medium reasoning. The controller limited the deployment to three synthetic prompts once each. It did not prescribe tool choices or supply solutions.

| Case | Observed behavior | Elapsed | Input / output tokens | Estimated USD |
| --- | --- | ---: | ---: | ---: |
| Restart | Closed the browser. Worker exited after inserting the encrypted PDF, before saving the reply. Neither result was committed. Render restarted the process. After lease expiry the worker published one pair, with five checked citations. | 122.6 s | 30,683 / 688 | 0.011250 |
| Revision | A fresh 390 × 844 Chromium session reopened the same conversation, checked the file and requested Saturday only. Both outputs changed, the prior PDF remained accessible, and the same private Inbox draft matched the latest reply. Four checked citations. | 35.7 s | 42,129 / 664 | 0.013222 |
| Employee edit | Held publication after the file insert. Another signed-in browser saved an employee edit in Inbox. The stale assignment failed with `work_rejected`. The attempted file rolled back. Two original versions and one employee-edited draft remained. | 36.5 s | 31,259 / 585 | 0.010992 |

The meeting superseded the old proposal. The original outputs covered Saturday and Sunday from 10 am to 3 pm, restricted access to the gallery and patio, kept the studio locked and required badge return. The correction retained those constraints. Checked downloaded bytes against saved hashes and compared the current reply with the Inbox editor. No message was sent. The first PDF repeated the title across a line break. The follow-up renderer change passed local checks for both single-line and wrapped repeats. The hosted file was not regenerated.

After revoking the originating grants, a fresh login with a new grant showed no private answers, citations, Inbox draft or file list entries. Both metadata and download routes returned 404 for both PDFs. Migration 0088 and the document source links apply to new managed outputs. Reads recheck original authority and source revisions. A manual edit on the same linked draft retains that restriction. Missing origins fail closed. Withdrawal cannot recall previously downloaded copies. Older artifacts were not backfilled.

## Ledger and retirement

One create intent and one settled usage record per case, including the rejected publication. Each provider receipt reported one whole cent. The token estimates total **$0.035464**. Of the **$10** authorization, **$3.500832** is counted across all trials ($0.500832 in estimates and three earlier unresolved $1 holds), leaving **$6.499168**. No new uncertain usage. Keep prior holds until invoice reconciliation. The two Starter services were active for roughly eight minutes each plus shutdown. Estimated incremental compute was under one cent. Build, transfer and invoice totals are unverified.

All three session deletions were independently checked by retrieval returning 404. This does not establish provider retention compliance. Both test services are suspended, runtime secrets removed and external database access closed. The controller retired the test login, grants, prompts, evidence, synthetic source text, draft, document bytes and chunks. Verified zero active grants, prompts, stored PDFs or drafts for the test owner. Usage and event records remain in the existing free pilot database, scheduled to expire January 14, 2027. The trial is closed.

## Reproduction boundaries

For a separately authorized rehearsal only, follow the [pilot controls](EMPLOYEE_AGENT_PILOT.md). Use a migrated isolated database with the pilot workspace and chat settings, a single temporary controller IP and verified TLS. Set `TA_PRIVATE_PILOT_HOST` to the internal host, supply `TA_PRIVATE_CONTROLLER_URL` externally and inject a random `TA_PRIVATE_BROWSER_PASSWORD` into the controller and browser. Use worker-only provider credentials. Keep the private binding, meeting cohort and synthetic identity consistent across the isolated services. Never run the test build in production.

- Run [controller](../tests/assistant/hosted-controller.mjs) operation `setup` once with a $3 sublimit (`TA_PRIVATE_MAX_USD=3`). Each assignment reserves $1 with a 50-cent provider ceiling. The trigger prevents replay.
- Run [browser](../tests/assistant/hosted-session.mjs) operation `start`, then `revise <thread>`, `inspect <thread>` and `inbox <thread>`. Check the worker restart, lease recovery, content, versions and receipts between assignments. Use controller `inspect` for the journal.
- Use controller `race` to hold the fourth publication while the second browser edits. This wrapper packages the operator steps used in the trial. Check final row counts and employee text. Confirm provider deletion before controller `withdraw`, then use browser `withdraw <thread> <first-file> <second-file>`.
- Suspend both services, remove credentials, check for drained connections, run controller `retire`, verify cleanup and remove the temporary database rule. Preserve usage records.

## Remaining acceptance

A phone-sized browser exercised independent sessions on one host. Physical devices, real Mail, general business record discovery, retention approval, isolated project credentials, full interruption coverage and employee acceptance remain open. Rotate the previously shared key before real use. Begin A8–A11 with durable responsibilities, authenticated wake-ups, pause and revocation. Reuse existing grants, routines, memory and worker records.
