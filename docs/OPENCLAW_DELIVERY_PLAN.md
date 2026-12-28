# Employee assistant implementation plan

**December 27, 2026 · Starting point [de406f9](https://github.com/TailoredAgents/Tailoredagentssite/commit/de406f9) · Vision Phase 5 · employee access and recovery.**

**Engine change after Phase 5.** [Vision now uses the OpenClaw agent loop](VISION_OPENCLAW.md) for ordinary employee chat, including the next message in an existing thread. The first employee has a [persistent Gateway and scoped specialist sessions](VISION_OPENCLAW.md#private-employee-gateway). Wider enrollment, native background delegation and end-user trials remain open. The old thread storage label and the OpenAI model API remain in use.

**Phase 5 evidence.** [Hosted and employee release evidence](OPENCLAW_PHASE_FIVE.md) covers the current work app, voice notes, hosted synthetic Gateways, guest recovery and fallback. The remaining gates include production-like isolation, independent host restore, metered trials and employee and device acceptance. [Phase 4](OPENCLAW_PHASE_FOUR.md) covers private preferences, appointment watches, project spaces, record checks and communication receipts. [Phase 3 operation and limits](OPENCLAW_PHASE_THREE.md) covers the saved PDF, unsent reply, private exchanges and independent check. Real Gateway intake stays closed until hosted isolation and live conversation acceptance pass.

This is the execution order for the [product plan](OPENCLAW_TEAM_PLAN.md) and [architecture](OPENCLAW_ARCHITECTURE.md). The [conversation standard](ASSISTANT_CONVERSATION_STANDARD.md) defines how it should feel. [A1–A20](EMPLOYEE_AGENT_ACCEPTANCE.md#acceptance-matrix) test outcomes. Use the same phase numbers throughout. A checked box records a demonstrated result at the stated level, never a prediction.

## Where we are

| Keep working throughout | Build next | Evidence still needed |
| --- | --- | --- |
| TA login, private history, Home, CRM handoffs, documents, Mail, reviews, scopes, notifications and existing limits | Independent employee runtimes, a responsive conversation, durable work behind it and authenticated return of results | Actual OpenClaw identity, tool behavior, recovery, privacy and measured conversation quality |
| Existing Responses threads and opted-in managed experiments | New enrolled threads and an isolated worker package from one maintained build | Parity for ordinary work and proof that old jobs cannot consume new work |
| Dashboard, phone companion and existing dictation | Work-first phone experience, live conversation, optional personal assistant pairing and hands-free access | Signed device, closed-app return, actual hardware, revocation and interruption tests |

The [TA audit](ASSISTANT_RUNTIME_AUDIT.md) confirmed existing behavior on fictional records, including a worker that can claim an unfamiliar runtime. Its test totals are historical baseline evidence. They count toward none of the new checkboxes.

## How to run the plan

1. Read the latest project status, this page, the relevant architecture section and the current code. Check main and local changes. Preserve work already in progress and follow the local Next.js guides. Recheck version-sensitive upstream behavior at implementation time.
2. Take the first unfinished item whose dependencies are ready. Start with a failing case. Build the smallest usable result, verify through the employee surface and underlying record, test the failure path and document the rollback. Keep changes focused on main.
3. Record the commit, fixture, actual environment, passes, skips, limits and next item in the [delivery log](#delivery-log) or link a dated evidence note there. Check the box only after its exit condition passes. Keep local, hosted, live-model, device and employee evidence separate.
4. If a paid trial, real account or device is unavailable, leave that check open and continue independent fixture work. Never imply a mock validates model judgment, live delivery or human preference. Preserve existing approval rules. This plan grants no access, spending or permission to send anything.

Use **one running example** through every phase. Two fictional employees, a third peer, a viewer and a second workspace deal with Northline Freight. A similar company exists. A partial call mentions two sites. A later email confirms Dayton first. Pricing is open. The sender has an unrelated private note. For the handoff test, start the recipient with no tasks or appointments. Confirm that the newly assigned request alone appears on Home. Add variations the implementer has not tuned against.

### What can proceed in parallel

During phase 0, collect the current conversation baseline on the same fictional tasks. Start with the [sample dialogue](ASSISTANT_CONVERSATION_STANDARD.md#what-good-sounds-like). Ask employees how they would actually phrase the request and which response they would want next. Mock the smallest useful chat view with a visible record, an available composer and one active assignment. Feed confusing moments into 1A–1C.

Protect old jobs first. The isolated Gateway experiment in 0C can run alongside 0B on a separate fixture. Require all of phase 0 before routing any new TA conversation. Then follow 1A–1C, 2A–2B, 3A–3C and 4A–4D for the core workflow. The A and C case numbers below indicate when to start testing each behavior. Revisit cases as tools arrive. A partial trial leaves the remaining checks open.

After 1B, prototype the optional personal client (1D), hosting (5A) and work app (5B) on fictional data. Personal corrections in 2C require both 1D and 2B. Real pairing in 5C depends on the tested text path and device controls. Run a small employee pilot of a capability as soon as its own checks, hosting rehearsal and applicable approvals pass. Keep unproven features off. Never hold a useful text release for a wearable.

## Phase 0 — Establish isolation and recovery

**Goal** — Two separately bound workers answer for the right employees, fail safely and leave existing users unaffected. A1, A3, A4, A20.

- [x] **0A · Protect today's assistant.** In [chat integration tests](../lib/assistant/chat.integration.test.ts) reproduce the [queue probe](ASSISTANT_RUNTIME_AUDIT.md#evidence-from-this-audit). Cover valid legacy null, known native state, managed work, a future route and an unknown route in one workspace. Trace [claims and reviews](../lib/assistant/assignments.ts), [ordinary worker](../lib/assistant/chat-worker.ts), [managed queue](../lib/assistant/managed/queue.ts), [stop and resume](../lib/assistant/chat-store.ts), cron, expiry and cleanup. Require positive ownership before dispatch. Test no provider call, charge or state change by the wrong worker. Show that an old paused turn resumes and an old approval still opens.
- [x] **0B · Store work independently.** Implement additive migrations for the [record invariants](OPENCLAW_ARCHITECTURE.md#migration-in-this-repository). Backfill only provable thread routes. Isolate new messages, jobs, revisions, attempts, children, usage and events from existing turn constraints. Keep one TA sign-in. Gate new threads by employee and capability. Prove upgrade on a populated fixture, conflicting request rejection, duplicate suppression, lease expiry, stale-worker exclusion and an intake-off restart. Do not reuse the managed meeting table.
- [x] **0C · Prove native OpenClaw.** Pin a compatible worker, client and protocol separately from Next.js. Boot two clean local Gateways, one per employee, against a scripted provider. Pair locally. Use one named read through the TA plugin. Record the negotiated capabilities and actual tool context. Swap results deliberately, cut the connection at acknowledgement, restart, revoke one grant, then stop one run. Require one authorized answer and none for the wrong user. Block dynamic tools if a trusted binding cannot be established.

**Verification** — Show a repeatable offline demonstration, legacy regression results and a kill switch. Disable intake and drain without deleting receipts. No production data or keys.

## Phase 1 — Make it easy to talk to

The checked items below describe the employee Responses path and the separate scripted Gateway and text trials. Live-model review remains open. See [what ships](OPENCLAW_PHASE_ONE.md#what-ships).

**Goal** — A person can think aloud, ask for work, interrupt, correct and move on naturally. A2–A4, A7, A10, A11. Start C02–C06 and the simulated text portion of C13.

- [x] **1A · One grounded conversation.** Bring a selected call or lead from TA into [chat](../components/assistant-chat.tsx) with an editable context label. Handle casual questions directly. Expose typed reads with current grants. Add transcript and email evidence incrementally. Show the relevant line, conflicting detail or missing source. Open each citation as the employee. Test a different company with the same name.
- [x] **1B · Keep talking while work runs.** Separate the foreground conversation from a background assignment. Stream safe updates, restore from durable history and keep the composer open. Include one compact work item with target, progress, correction and stop. During a long request ask for tomorrow's calendar, switch records and say “Actually, Dayton only.” The original job changes once. The calendar answer arrives independently. In a second run, start two assignments and stop one while the other finishes. Close the tab and return to one current result.
- [x] **1C · Test the conversation early.** Make the [dialogue tests](ASSISTANT_CONVERSATION_STANDARD.md#conversation-trials) repeatable on the existing and candidate paths. Instrument first useful response, unnecessary questions, interruption and corrections. Verify scripted behavior locally. When a model allowance is approved, compare anonymized answers on fictional records before broadening access. If it feels robotic or loses the thread, fix that before expanding the tool list.
- [x] **1D · Personal assistant text proof.** Once 1B works, test a synthetic external client against a separate [delegation resource](OPENCLAW_ARCHITECTURE.md#personal-assistant-connection). Submit one bounded request, resume by opaque receipt and return status only. Reject cross-account IDs, leaked context, forged approval and retry with changed content. This path is optional for employees. It cannot block ordinary TA collaboration.

- [ ] **Live acceptance before Gateway promotion.** Compare blinded fictional cases under an approved trial allowance with employee reviewers. Apply the [release criteria](ASSISTANT_CONVERSATION_STANDARD.md#how-to-judge-a-release).

**Verification** — Reopen the right conversation on a second browser with no repeated request. Keep the original Responses path for new non-enrolled conversations. Block promotion on poor live conversation results even if deterministic tests pass.

## Phase 2 — Give work to a real teammate

**Goal** — The sender can walk away. The recipient can finish from Home. The result reaches the original conversation. A10–A14, A17. Add C01, C08 and the cross-client parts of C13–C14.

- [x] **2A · Review and assign.** Use [existing handoff actions](../lib/assistant/tools/relationship-changes.ts) and [CRM service](../lib/relationships/handoffs.ts). Show recipient, due time, exact summary and team visibility before one TA review. Withhold private material and confidential requests. Save a stable request ID. Test duplicate submission, stale source, ambiguous names, refusal and cancellation. No customer contact.
- [x] **2B · Accept, complete and return.** Add incoming and outgoing views to My work. Surface handoffs independently of tasks and appointments. A peer can read permitted team context but cannot accept. Let the recipient finish manually with the Gateway offline. Consume the existing durable events, recheck both audiences and return a single result even after a dropped acknowledgement. Sales ownership stays unchanged.
- [x] **2C · Continue from another entry point (synthetic text only).** After 1D, map personal-client corrections and targeted stop to the same TA job and expected revision. Race phone and desktop changes. Reject old instructions. Route a colleague request through the normal TA review. Complete it for a recipient who has no paired personal assistant. The initiating client receives only an authorized update.

**Verification** — Demonstrate two employee logins and a third-person visibility check. Reconcile a missing update from business state without recreating the handoff. Disable assistant publication independently of manual CRM work.

## Phase 3 — Produce trustworthy work

**Goal** — Open an actual corrected deliverable or restricted exchange and see exactly who can use it. A5–A7, A9, A13, A15, A18. Repeat C03–C06 and C08 against saved work. Add C15.

- [x] **3A · Brief and unsent draft.** Save and reopen the actual [document](../lib/assistant/documents.ts) and [Inbox draft](../lib/assistant/tools/draft-changes.ts). Correct both with one instruction. Preserve human edits and prior versions. Independently verify references, recipients and content. Interrupt between the two saves. Report a partial result honestly and recover only the missing output.
- [x] **3B · Private collaboration.** Add participant-only questions, replies and selected file versions outside team-visible CRM fields. Check membership on list, detail, search, preview, download, notification, assistant retrieval and return. Revoke access during publication and after backup restore. Reject accidental widening of a private exchange into a team record.
- [x] **3C · Independent review.** Start with a single optional reviewer on supplied evidence. Compare against the lead alone on conflicting sources, wrong arithmetic and a changed file digest. Keep helpers read-only, track their costs and stop them on correction. Reject a stale sign-off. Add limited research or drafting help only after a measured improvement.

**Verification** — Human reviewers can open the right outputs in another session. A third peer cannot recover restricted content. Switch off helpers or sharing independently without losing saved work.

## Phase 4 — Remember and follow through

**Goal** — The assistant understands what matters over time and follows up only when useful. A8–A14, A17, A18. Add C07, C09, C10 and C16.

- [x] **4A · Memory with controls.** Start with explicit personal preferences, one-time overrides, correction, recall and forgetting. Separate current evidence, personal notes, task history, reusable methods and reviewed company guidance. Test a new session, another user, backup restore and a conflicting current record. Publish a method without its source conversation.
- [x] **4B · Responsibilities.** TA owns trigger, sponsor, timezone, next check, evidence, quiet hours and stop condition. For “remind me Friday if we still need a date,” distinguish an unrelated reply, suggested time, accepted handoff and actual booking. Simulate missed wakeup, duplicate events, daylight saving, owner transfer, pause, outage and revocation. Require one reminder or justified silence. Never equate an outage with completion.
- [x] **4C · Broader work and teams.** Exercise callbacks, opportunity preparation, project delivery, service incidents and read-only finance with distinct grants. Measure specialist quality against the solo path. The scripted record comparison is complete. Keep the blinded model comparison open before adding model specialists. For recurring shared work, pilot a membership-controlled project space with shared files, decisions, named sponsor and expiry. Remove a member mid-run. Retain the same personal chat and explicit sharing controls.
- [x] **4D · Consequential actions.** Test appointment conflicts, channel opt-outs, exact message approval, changed attachments, lost provider replies and delivery receipts with simulated providers. Include phone and SMS only under their own policy. No duplicate external paths. Keep financial execution, signing and production deployment outside this rollout.

**Verification** — Run a simulated multi-week work cycle. The employee can inspect and cancel each obligation. Disable triggers separately from cleanup, evidence and delivery reconciliation.

## Phase 5 — Put it in people's hands

**Goal** — Employees use the same assistant across devices, with optional voice and personal access, and can recover safely from failures. A15–A20 plus prior cases for every enabled feature. Add C11–C12 and repeat C01–C16 on the supported channels.

- [ ] **5A · Hosted rehearsal.** After 1B, capacity planning can begin with fictional data. Before employee use, demonstrate isolated storage, encrypted transport, key rotation, cost reservation, recovery after server replacement, deletion, independent restore, offboarding and rollback on the release build. Measure idle costs, latency and parallel load. Rehearse a full stop without replaying any action.
- [ ] **5B · Work app.** Prototype after 1B using the [iPhone companion](../apps/ios/README.md) as a starting point. Open to chat, with My work, exact reviews, source records and files one tap away. Keep one TA identity and conversation history. Verify dictation, signed build, locked-phone privacy, closed-app push, deep link, expired session, reconnect, accessibility and desktop continuity on physical hardware.
- [ ] **5C · Live voice and pairing.** Start with synthetic audio, then approved direct voice and the separate personal app connection. Verify turn-taking, background speech, interruptions, correction, duplicate audio, changing output route, disconnect and private return. Test a specific paired wearable with its actual supported controls. Record unsupported modes and retain phone/text fallback. A microphone demonstration cannot establish glasses support.
- [ ] **5D · Computers and connected tools.** Verify disposable cloud work on fictional files, isolated code tests and reviewed outputs. Lose the guest and recover inputs by revision. Use TA services first. Keep employee devices and personal browser profiles outside the runtime. Any required computer runs in its own isolated cloud environment. Verify no repeated submission, cross-owner state or deployment. Test communication providers individually only with separate approval.
- [ ] **5E · Employee use and cutover.** Start with one consenting read-only user, then two collaborators, then a working week across roles. Add capabilities separately after their trials. Record quality, adoption, saved time, corrections, ignored alerts and cost. Keep a tested fallback for new conversations. Inventory every retained legacy feature and link. Drain or reconcile jobs, test restore and keep older threads, files, reviews, receipts and external clients usable through any retirement.

**Verification** — Run the [full acceptance day](#full-acceptance-day). Record employee acceptance and exclusions by capability. An unavailable device, unsupported integration or unapproved live effect stays explicitly open. A core workplace release can proceed independently of optional endpoints.

## Full acceptance day

One person privately asks for a work brief through a paired device, continues talking and changes the scope. They see the same job in TA. A reviewer catches stale evidence. The corrected brief and unsent reply both open. A human edit survives. A restricted question stays private. A reviewed CRM next step reaches a second employee who has only the work app. They accept and complete it on Home while the sender is offline. A service restart loses a notification. The sender still sees one result in the correct conversation. The optional personal device gets a discreet status. The appointment watch stays open until a booking is confirmed. One quiet reminder is due only in the no-booking variation.

Repeat with intentionally crossed identities, a revoked source, unavailable wearable, interrupted computer, cancelled child and exhausted allowance. Prove no inappropriate audience, duplicate effect, false completion or unaccounted charge. Measure the result through actual records and employee feedback.

## Delivery log

**Current position · 5A–5E engineering checks and conditional rollout.** The [Phase 5 runbook](OPENCLAW_PHASE_FIVE.md) separates live web features, hosted scripted acceptance and remaining device and employee work. [Phase 3](OPENCLAW_PHASE_THREE.md) extends [team handoffs](OPENCLAW_PHASE_TWO.md) and [lead briefs](OPENCLAW_PHASE_ONE.md). [Phase 0](OPENCLAW_PHASE_ZERO.md) covers the isolated Gateway rehearsal. Production isolation, blinded model comparisons, additional helpers and production personal pairing remain open.

| Date | Item | Code | Demonstration |
| --- | --- | --- | --- |
| Dec 27, 2026 | 0A | `649cb55`, `5957a54` | Two failing queue probes fixed. Legacy claims, approvals, routine checks, managed wakeups and cleanup verified locally. |
| Dec 27, 2026 | 0B | `b8195f7`, `6eab66b` | Populated migration, two independent jobs, idempotency, corrections, stale leases, grant loss, disable and drain on disposable PostgreSQL. |
| Dec 27, 2026 | 0C | `9d4325c` | Windows and Linux paired Gateway tests passed. One authorized answer survived restart. No duplicate or crossed delivery. See [checks and exclusions](OPENCLAW_PHASE_ZERO.md#verification-and-limits). |
| Dec 27, 2026 | 1A–1B | `9bb257b` | [Vision employee path](OPENCLAW_PHASE_ONE.md) on Responses. Local PostgreSQL, source rechecks, interruption, idempotent revision, targeted stop, second browser, desktop and phone emulation. Continue at 2A. |
| Dec 27, 2026 | 1C–1D | `bffc365`, `9bb257b` | [Scripted evidence and limits](OPENCLAW_PHASE_ONE.md#verification-and-limits). Windows Gateways, ordinary Responses and synthetic delegation. 245 assistant tests passed and 10 skipped. Live-model review, hosted isolation and real pairing remain open. |
| Dec 27, 2026 | 1C–1D | `bffc365`, `60f789b` | [Scripted comparison and synthetic delegation](OPENCLAW_PHASE_ONE.md#verification-and-limits). Phase 1 deployed on Render at `60f789b`. Live-model scoring remains open. |
| Dec 27, 2026 | 2A–2C | `609c5aa`, `336df2f`, `304c279`, `a54ad96` | [Team results](OPENCLAW_PHASE_TWO.md#verification) on local PostgreSQL. 252 assistant tests passed, 10 unrelated skips. 12 browser tests passed on desktop and phone emulation. Synthetic client only. Next 3A. |
| Dec 27, 2026 | 3A–3C | `9468d8b`, `4975411`, `91c6ca9` | [Saved work and exchange checks](OPENCLAW_PHASE_THREE.md#verification) on disposable PostgreSQL. 258 assistant tests passed, 10 managed computer skips. 42 Inbox tests and 12 desktop and phone browser tests passed. Scripted providers and simulated restore. Live model quality remains open. Next 4A. |
| Dec 27, 2026 | 4A | `9af6d42` | [Reply preferences](OPENCLAW_PHASE_FOUR.md#reply-preferences). 71 local chat cases and desktop workflow passed. Render applied 0102 and served the commit. Signed-out requests denied. Live model quality remains open. Next 4B. |
| Dec 27, 2026 | 4B | `33b025d` | [Appointment watches](OPENCLAW_PHASE_FOUR.md#appointment-watches). Four targeted cases and one desktop workflow passed. Render applied 0103 and served the release. Both hosts denied anonymous reads. No production reminder issued. Next 4C. |
| Dec 27, 2026 | 4C | `9cc05bb` | [Project spaces](OPENCLAW_PHASE_FOUR.md#project-spaces-and-work-checks). Six targeted cases and a desktop workflow passed. Scripted comparison only. Render applied 0104 and served the commit. Both hosts denied anonymous reads. Next 4D. |
| Dec 27, 2026 | 4D | `c89c47a`, `b137304`, `1d44574` | [Receipt and regression checks](OPENCLAW_PHASE_FOUR.md#verification-and-rollback). 264 assistant tests passed, 10 managed computer skips. 200 channel and booking cases passed. All 12 browser cases passed across the full run and targeted rerun. Synthetic providers only. Next 5A. |
| Dec 27, 2026 | 5A | `c0decf1`, `dd16a3a` | [Hosted Linux rehearsal](OPENCLAW_PHASE_FIVE.md#5a--hosted-rehearsal). Two Gateway identities, encrypted transport, rotated credentials, SQLite restore, scripted cost contention, stop and cleanup passed. Independent production host and real metering remain open. |
| Dec 27, 2026 | 5B | `92d6ac1`, `f0701a9` | [Vision web launch and unsigned iPhone](OPENCLAW_PHASE_FIVE.md#5b--work-app). Desktop and phone browser trials, 52 Mac checks and the signed-out simulator check passed. Signed hardware and closed-app return remain open. |
| Dec 27, 2026 | 5C | `ab5df8c` | [Voice note recovery](OPENCLAW_PHASE_FIVE.md#5c--voice-and-private-return). Two synthetic browser tests passed. Real-time voice, a personal app and wearable trials remain open. |
| Dec 27, 2026 | 5D | `da56048` | [Hosted guest](OPENCLAW_PHASE_FIVE.md#5d--disposable-computation). Three disposable containers, changed file, reviewed private output, single save, source deletion and isolation passed. Production computer tools remain off. |
| Dec 27, 2026 | 5E | `281d256`, `0039d9d`, `73f1696` | [Fallback and inventory](OPENCLAW_PHASE_FIVE.md#5e--cutover-and-rollback). 267 local assistant tests passed, 10 skipped. All 12 chat browser cases and 14 hosted database and guest tests passed. The controlled employee trial and retirement decisions remain open. |

For every completed increment update the current position and append a dated line with the item ID, code revision, evidence link, tested environment, counts including skips, remaining limits and next task. Use [release criteria](EMPLOYEE_AGENT_ACCEPTANCE.md#release-scorecard) and the [run record](EMPLOYEE_AGENT_ACCEPTANCE.md#record-each-run). Keep secrets and private transcripts out of Git.

For code changes, run targeted Vitest cases with disposable databases, the applicable [Playwright workflows](../tests/assistant), type checking, lint and a production build as appropriate. Use [package scripts](../package.json). Existing managed evaluation scripts exercise a different engine. Build a distinct OpenClaw fixture runner before claiming equivalent results. On failure preserve the failing example, close the affected intake or tool path, and reconcile the original receipts before retrying.
