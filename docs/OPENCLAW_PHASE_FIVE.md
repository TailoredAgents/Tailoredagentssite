# Vision Phase 5 · Employee access and recovery

December 27, 2026 · [Delivery plan](OPENCLAW_DELIVERY_PLAN.md) · [Employee guide](ASSISTANT_WORKSPACE_UI.md) · [Acceptance matrix](EMPLOYEE_AGENT_ACCEPTANCE.md)

[Open Vision](https://www.tailoredagents.com/vision). Employees keep their existing TA login, thread ownership, model, spending settings and review requirements. Responses remains the employee route. The real Gateway rehearsal uses fictional employees and a scripted inference service on disposable GitHub-hosted infrastructure. This release adds no paid worker, Apple credential, personal device connection or general computer tool.

## 5A · Hosted rehearsal

Run [Vision rehearsal](../.github/workflows/vision-rehearsal.yml) on main. [Worker setup](../apps/assistant-worker/README.md) describes the pinned Node and OpenClaw builds. No production database, provider key or employee session belongs in the job. Linux uses two unprivileged worker IDs, a third controller, private state directories, pinned WSS and HTTPS loopback connections. The worker plugin reads one preselected fictional lead. The two workers have separate TLS credentials. This is a shared VM with OS identity checks. Dedicated network boundaries, a production service account and remote encrypted persistent volumes still need testing.

The first run correctly refused a Docker bridge address. The test database now listens on loopback and the existing database restriction remains enforced. A second failure exposed that the pinned Gateway stores active history in the agent SQLite database. The legacy sessions directory cannot restore current conversations.

The replacement test stops one Gateway, removes local auth profile rows from its **fictional** stopped database, uses SQLite to create a separate compact copy, destroys the working directory and checks integrity in a clean home. It replaces the certificate, Gateway token and client identity. The controller reads both conversations with the model offline, rejects crossed results and a revoked employee, then aborts a held request. Cleanup checks that both directories and the snapshot disappear. Never use this fixture's destructive steps as a production backup procedure. Restoring a separate host from an independent backup, revoking every old key and reapplying deletions and grant changes remain open.

[Hosted run on ab5df8c](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/52201377280/job/161423716410) passed 13 database and guest tests and exercised two OpenClaw 2026.12.22 processes. Both were ready in 16.668 seconds. The two concurrent scripted answers took 3.853 seconds together. Recovery took 10.218 seconds. No inference calls occurred in the 1.502-second idle probe. Three remaining operations reconciled at zero provider cost under emergency stop. These single observations measure the test harness. They do not estimate provisioned idle cost, typical latency or sustained capacity.

The [controller](../lib/assistant/openclaw/store.ts) reserves bounded fictional amounts across a workspace before dispatch. The sixth of six contenders cannot acquire the five available reservations. Missing receipts stay held across emergency stop. An exact settlement can repeat without reuse of the original prompt. Conflicting or excessive settlements fail. Rehearse actual provider limits, measured spend and ambiguous charges in a separately approved metered environment before employee intake.

## 5B · Work app

The [entry point](../app/vision/page.tsx) reconstructs one thread, action or supported tab destination, carries it through the existing sign-in flow and leaves final authorization to TA. No message content, authorization token or arbitrary redirect belongs in a link. The [web manifest](../public/vision.webmanifest) adds shortcuts for My work and Files. There is no offline cache of private responses. Signed-in employees can inspect cited lead records directly, review the exact change and return to an unsent draft. Reconnect checks saved state with a read. An expired session closes the chat view and offers sign-in.

The [iPhone companion](../apps/ios/README.md) version 1.1 opens Vision first. Mail remains a separate tab. Dashboard home remains in Page options. The default build keeps native push disabled. [The hosted Mac build](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/52200645262/job/161421402531) passed 52 policy checks and produced an unsigned device archive. Installing an earlier version does not update it automatically. The [iPhone workflow](../.github/workflows/vision-iphone.yml) produces a fresh unsigned package. [Simulator acceptance](../.github/workflows/vision-simulator.yml) uses the ARM Mac pool. [Release build 2](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/52202264776) produced version 1.1.0 with the existing bundle identifier, iOS 17 minimum and the Vision launch URL. The Intel simulator process stopped during startup before test execution. The retained package from the successful ARM run passed independent archive, version and launch URL checks. The [signed-out simulator check](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/52201026287/job/161422604410) passed on the same iPhone sources. The test opens Vision first, waits for the public sign-in screens, switches tabs, preserves a fictional unsent email field and checks the menu. No login was submitted. This does not verify a signed installation or APNs.

## 5C · Voice and private return

Recording starts only after an explicit tap and permission. Leaving the page, changing audio devices, losing the track, cancelling or losing access interrupts capture. A pending microphone grant cannot restart it. Hidden playback pauses. The employee can preview, explicitly transcribe, correct names and remove background speech before using the text in the composer. Sending requires another action. A lost transcript response leads to a status read for the original request. A different thread gets its own recorder.

The [browser test](../tests/assistant/communications.spec.ts) uses synthetic audio and a scripted transcript. It checks a device-change signal, cancellation, a lost acknowledgement, one upload, a correction and zero chat sends. The [personal client fixture](../tests/assistant/delegation-resource.ts) remains in-process and text-only. It has no access to medical data, personal history, microphone or glasses. C11 and C12 still require real turn-taking, bystander rejection, interruption before and after publication, private output route changes and explicit wearable pairing. Keep text available if a route or capability is unsupported.

## 5D · Disposable computation

[Guest recovery](EMPLOYEE_AGENT_COMPUTER.md) exercises fixed code inside disposable, network-disabled Linux containers. A forced loss, lease replacement and changed source version produce independently checked totals of 21 and 26. A repeated save returns one private derived CSV. The reopened file hash and source revision match. Altered output, unrelated users, removed sources and stopped turns fail. The guest receives no mount, dashboard login or service key. No deployment or external message occurs. A15 and A16 still need a production-grade sandbox, verified complex workbooks and exports, retirement accounting and separately authorized integrations. Never connect a personal desktop or browser profile.

## 5E · Cutover and rollback

The [read-only inventory](../scripts/vision-inventory.sql) runs inside the existing Render migration process. [Reporting](../scripts/vision-inventory.mjs) emits only six booleans. A two-second timeout or unavailable result is unknown. Set VISION_INVENTORY_ENABLED=false to disable the check. It makes no routing decision and no new network access is required. Keep live results in private release records. Run it again before any retirement. Check provider receipts and downstream obligations separately.

| Signal | What to preserve or inspect |
| --- | --- |
| preserveHistory | Responses and meeting history, saved files, document sources and their existing access rules |
| inspectRoutes | Quarantined threads. Investigate ownership without reassigning a conversation |
| activeWork | Queued, held and paused work, briefs, file versions, reviews, routines, ongoing responsibilities and watches |
| reconcile | Ambiguous turns, changes, provider and transcription holds and unconfirmed alerts. Inspect original receipts before acting |
| gatewayPresent | Existing worker enrollment, owned threads and open jobs |
| gatewayUnsettled | Unsettled reservations, missing effect receipts or undelivered outcomes |

Retain the original chat and thread links, My work reviews and goals, activity and receipts, Dashboard Home, CRM assignments, Inbox drafts, documents and published knowledge, shared spaces, settings, routine links, notification preferences and existing Operations clients. Keep all existing grant, revocation, retention and approval rules. Do not rewrite old thread routes. A clear snapshot cannot prove historical acceptance or authorize cleanup.

For rollback, stop new intake first. Leave read access and reconciliation available. Freeze actions with ambiguous receipts. Preserve pending human reviews, private documents and prior versions. New ordinary conversations continue through Responses. Under emergency stop, fence the affected worker, stop children and reconcile known receipts separately. Use a forward revert of the affected code on main if necessary. Retain database migrations. Keep the /vision sign-in destination for installed clients and return to the prior web workspace if the native client is unavailable.

### Employee trial record

Start only after the applicable hosted safety and conversation checks pass. Obtain consent for one read-only participant, then two collaborators, then a working week across roles. Each person can decline or withdraw. Do not change existing permissions or use participation to infer authority. Keep records in a private approved location outside this public repository. Use the [release scorecard](EMPLOYEE_AGENT_ACCEPTANCE.md#release-scorecard) and [full acceptance day](OPENCLAW_DELIVERY_PLAN.md#full-acceptance-day).

Record one row per capability and day with consent status, role, platform, build, case IDs, baseline and candidate time, usable outcomes, corrections, ignored alerts, interruptions, confirmed costs, outstanding holds, human preference and any exclusion. Count returning users separately from enrolled users. Record time saved only against a comparable completed task. Stop expansion immediately on disclosure, duplicate effect, incorrect completion or unreconciled cost. No employee has been enrolled by this release.

## Verification and exclusions

- [Hosted Linux release run](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/52201924840) on `73f1696` passed 14 database and guest cases, including the new fallback inventory. The second timed run observed a 20.374-second startup, a 9.212-second concurrent pair and a 19.757-second restore. Both scripted runs used a simulated provider.
- Local PostgreSQL regression on that revision passed 267 tests, with ten opt-in tests skipped. The hosted run exercised the computer case. The remaining live or separately authorized managed trials were not run. A date mismatch surfaced after UTC midnight. Guidance publication, eligibility and turn checks now agree on UTC. The added test verifies both sides of midnight with different database time zones and rejects future entries.
- Type checking, lint, worker syntax checks and a production build passed. The full local chat suite passed all 12 desktop and mobile browser cases. Two additional fake-microphone tests passed. The checks cover synthetic login, edited briefs in a second session, team completion, cited file download, recovery, unsent drafts, keyboard access and automated contrast and accessibility rules. They do not establish physical screen-reader or hardware behavior.
- Render served the web app and the later voice changes from main. Both production domains passed health, launch destinations, manifest, icon, sign-in and anonymous access checks after the fallback release. Deployment observed the read-only inventory without opening the database to external clients. No production employee record was opened for acceptance.
- Next, test an independent host restore under production-like isolation and billing controls. Use a signed iPhone for A19 and the controlled employee trial only after the applicable gates pass. Keep provider and personal-device trials separate.
