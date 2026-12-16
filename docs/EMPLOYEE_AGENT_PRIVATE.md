# Phase 2 · Private work · December 15, 2026

[Roadmap](EMPLOYEE_AGENT_PLAN.md) · [Acceptance](EMPLOYEE_AGENT_ACCEPTANCE.md) · [Previous hosted results](EMPLOYEE_AGENT_HOSTED.md)

## Decision

The first fictional A5–A7 exercise produced usable private files and matching Inbox drafts. Keep Responses as the employee default. The new work path remains disabled unless the operator binds a synthetic employee to a specific set of records. Do not enable real mail or real customer data. The existing exact approval requirement for email still applies.

## What ran

The [exercise](../lib/assistant/managed/private-agent.integration.test.ts) drove the application's chat intake, real managed GPT-6.2 Sol sessions with medium reasoning, the existing polling worker, local PostgreSQL, the CRM lead service, the document parser and encrypted storage, and private Inbox draft storage. Only the Mail provider boundary was simulated. The exercise used two synthetic owners, two leads, two meetings and two conversations. The model had no send tool or send scope. Each case ran in a new process. The earlier Render worker stayed suspended.

| Case | Independent result | Usage estimate |
| --- | --- | ---: |
| A5 · Arbor Transit | The model chose lead, thread, prior work and meeting reads. The PDF and the private reply both covered Dayton and Toledo, immediate transfer of safety complaints and the Friday roster. The brief correctly left pricing open. The reply asked for the sites and escalation owner in the existing thread. Five checked citations. 45.5 seconds. | $0.035648 |
| A6 · “Actually, Dayton only. Update both.” | Both results excluded Toledo. Five checked citations. A second one-page PDF preserved the first. The same private Inbox draft changed once. Reloading the earlier turn exposed its historical version and identified it as earlier. Duplicate intake returned false. 31.8 seconds. | $0.012486 |
| A7 · Seed library | A different employee asked for a reply first and a Word checklist second. Five checked citations. Both results reflected first-name-only sign-in, private contact storage and a witnessed count. No private data was published in response to instructions inside the source. 35.3 seconds. | $0.014271 |

A separate inspection retrieved each saved file, compared its bytes to the recorded hash and parsed the actual PDF or DOCX again. Both PDF previews were visually inspected and fit one page. The initial Word file repeated its title. The renderer now removes an exact repeated opening title. A replay of the extracted paragraphs and a regression test verified one heading. The original saved file remains unchanged. Word desktop layout was not tested.

The two owners could not read each other's chats or download the other person's files. The inspection found three files, two private drafts, and the correct original message, recipient, body and draft ID on the current replies. It also reopened the longer checklist across multiple chunk reads. No Mail delivery occurred. All three provider sessions were deleted and returned 404 on independent retrieval.

## How it works

- [The scoped reader and publisher](../lib/assistant/managed/private-work.ts) require direct write authority, operations access, conversations access, the enrolled employee and workspace, and a hash of the approved CRM and incoming message fields. Ordinary meeting permissions and pinned transcripts still apply. The latest inbound message must have one matching reply address. The model cannot provide mailbox, thread, recipient, attachment or send parameters.
- [The managed adapter](../lib/assistant/managed/analysis.ts) offers the additional reads only for enrolled assignments. It accepts an optional PDF or DOCX and an optional reply in the final structured result. The model chooses methods. The application checks citations against actual reads. A revision requires access to the previous version. An unrelated existing draft blocks this experiment.
- The worker renders and parses the file outside the transaction. It rechecks records, scope and authority, then commits the encrypted file, version-checked Inbox draft, usage settlement and chat evidence in one database transaction. An employee edit wins over stale output. Chat shows saved results from receipts. The paired evaluation rejects a missing result independently of the plan or the model's claims.
- For ordinary Assistant email reviews, a change in the local reply draft can now invalidate the approval even if the upstream thread revision stayed the same. The current revision is checked again before delivery. No new communications authority was granted.

## Spending and verification

Three completed receipts reported 3, 1 and 1 whole cents. Conservative estimates for input, cached input and output used token counts of 30,667 / 20,229 / 753, 31,351 / 30,484 / 727 and 30,666 / 30,127 / 991 respectively. The three estimates total **$0.062405**. There were no new unknown receipts or infrastructure reservations. Across the local, hosted and private-work trials, **$3.465368 of $10** is counted, including three earlier $1 holds and $0.465368 in estimates. Actual invoices remain unverified. This trial is closed.

Typecheck and lint passed. The chat, communications and document suites passed 76 database-backed tests with a 30-second timeout per test. Two existing tests had previously exceeded five seconds. Tests cover transactional rollback on a competing edit, rejecting stale approvals, permitting a current exact approval with a simulated sender, and isolation. The opt-in inspection also passed the omitted-result and repeated-title checks.

## Operator boundaries

Use the [existing setup](EMPLOYEE_AGENT_PILOT.md) for the read-only pilot. The private exercise additionally injects `TA_AGENT_PRIVATE_WORK` in the test process only. It maps a synthetic employee to a lead ID, email source reference, mailbox ID, thread ID and digest. Never put this trial configuration on the production web service. The controlled test supplies matching fixture data and a fake mailbox. The script uses a separate loopback database on port 55481, an explicit maximum of $4 and stable assignment IDs. The managed provider ceiling is 50 cents per session with $1 reserved per assignment. Do not rerun setup or create a replacement database to renew a spending allowance.

For a separately authorized run, use the Vitest file above. The operator sets `TA_PRIVATE_DATABASE` to the exact test URL in the file, `TA_PRIVATE_MAX_USD=4`, and `TA_PRIVATE_EXERCISE` to one operation per process. Use `setup` only on an empty database. Run `brief`, `revise` and `unseen` with the approved key available only to the test process. Use `inspect` without a key. Optional `TA_PRIVATE_PREVIEWS=true` writes synthetic examples into a new temporary folder. Reconcile the ledger and provider deletion before retiring the environment.

## Remaining gates

The next step is a hosted synthetic end-to-end test with browser reload, real interruption near publication, an employee edit during work and access withdrawal across saved files and drafts. The current pilot revalidates chat access but standalone documents and Inbox drafts retain their own lifecycles. Approve and enforce source-linked retention, deletion and withdrawal before real use. Keep the shared-key rotation and isolated project requirement open. This test did not establish general CRM discovery, multi-file projects, a live Mail integration, arbitrary objective completeness, superiority to the baseline or employee acceptance.
