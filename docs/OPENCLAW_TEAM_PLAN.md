# The TA employee assistant

**Implementation update · December 27, 2026** — [Phase 0 passed with fictional data](OPENCLAW_PHASE_ZERO.md). [Phase 1](OPENCLAW_PHASE_ONE.md) adds a selected lead, citations and concurrent read-only work to the employee chat. Responses remains the default. OpenClaw and personal-client trials use fictional data.

**Product decision for implementation planning · December 27, 2026.** Keep one familiar Assistant in TA. Give each enrolled employee a private OpenClaw runtime. Let teammates share selected work through TA and bring the outcome back to the person who asked. Start with two fictional employees, a third person to verify visibility and one real workflow using synthetic records.

This replaces the [December 26 draft](https://github.com/TailoredAgents/Tailoredagentssite/blob/25e8776/docs/OPENCLAW_TEAM_PLAN.md). Its shared installation, infrastructure estimate and runtime comparison sequence are retired. This is a design decision. [Current employee chat](ASSISTANT_RUNTIME_AUDIT.md) still uses Responses. No pilot, paid usage, new grants or deployment is enabled here.

[Engineering design](OPENCLAW_ARCHITECTURE.md) · [Current interface](ASSISTANT_WORKSPACE_UI.md) · [Acceptance cases](EMPLOYEE_AGENT_ACCEPTANCE.md)

## What the team gets

**Open the record, ask for an outcome, keep working.** The assistant should be useful from a call, an email, a lead or a meeting without asking someone to copy context into a blank chat. People sign in to TA once. They never have to pick a model, switch to a specialist, run a command or learn how a Gateway works.

| In TA | Proposed behavior |
| --- | --- |
| Ask from a record | Open a private conversation with the selected record visible above the composer. Show company, location and source. Let the employee remove or change it. Opening chat prepares context and sends nothing. |
| Chat | A short question gets a direct answer. For longer work, show a compact, live assignment with the current outcome, owner and next decision. Leave the composer available. Keep tool calls and retries in Activity. |
| My work | Put decisions first. Separate work in progress, requests received, requests sent and completed results. The same item opens from the conversation and Home. Show the actual next check for a watch. |
| Home and relationship | A handoff appears once with sender, recipient, next action, due time, status and audience. Open the source, accept or return the outcome here even if the assistant is offline. |
| Files and Inbox | Open the actual saved file version and unsent draft. An edited draft stays intact. A changed attachment or recipient invalidates the old approval. |
| Phone | Keep the same conversation, approvals and work history. A discreet alert opens the right record after authentication. Preserve dictation and correction. Verify push and closed-app recovery separately. |

### Keep the right context in view

The active company or project stays visible in the conversation and on every share or action preview. If a person opens another customer, offer a separate conversation with that record selected. Never silently move a pending job to the most recently opened customer. A correction like “Dayton only” targets the referenced assignment. If two fit, ask which one. “What’s on my calendar?” can proceed independently.

An employee can pause or stop a specific assignment without interrupting other work. Explain what already happened and what still needs reconciliation. A progress message can change. A saved result has an identifiable version. A transfer to another person shows who actually accepted it.

### Keep routine work quick

Answer a simple question in place. Open a saved draft or file directly from the reply. Use the existing TA review once for a change that needs it. Show the acting account, exact contents, audience and consequence together. Avoid a second approval in a separate assistant console. If the request lacks a necessary detail, ask only for that detail and continue the independent work.

Let employees teach the assistant a reusable method. “Use this format for my discovery briefs” belongs to the employee. “Use it for the team” prepares a version for the company knowledge publication flow. Keep client examples, confidential notes and one-time exceptions out of the reusable method. Learning a procedure never authorizes a new action.

## Ask from a personal assistant

Give employees a dedicated work experience in the TA app and an optional way to delegate from a personal assistant. Both reach the same employee's work assistant, assignments and review queue. The [iPhone companion](../apps/ios/README.md) is a starting point for the work app. Employees can do everything directly in TA without owning a personal assistant or connecting a wearable.

> “Ask my work assistant to prepare tomorrow’s Northline briefing and draft a follow-up. Leave it unsent.”

1. Pass only the requested work and necessary identifiers. Keep the surrounding conversation, raw audio, device feed and personal memory outside TA. If “that” refers to ambiguous or mixed material, ask what to include first.
2. Continue the personal conversation once TA acknowledges the assignment. The work assistant finds its own authorized sources, delegates if useful and saves the result in TA. The employee can say “Dayton only” or open the same job in TA to correct it.
3. Return a discreet status such as “Your brief is ready in the work app.” Keep customer details, files and decisions inside the authenticated app by default. A customer message still requires the applicable TA authorization.
4. If another employee is involved, the sender's work assistant prepares the normal TA handoff. The recipient's work assistant can help them respond. Neither employee needs the other's personal assistant.

Design the [connection](OPENCLAW_ARCHITECTURE.md#personal-assistant-connection) alongside the assignment service. Once the foreground chat and background assignment work in stage 1, verify a simulated text request and status lookup. Add corrections and team scenarios as their TA capabilities pass. Test live voice and each paired device separately at stage 5. No live connection is enabled by this plan.

## The first whole assignment

Use Northline Freight and a similarly named unrelated prospect, a partial call transcript, a later email, a private negotiation note and a teammate with the same role as the recipient. All names and records in the demonstration are fictional.

> Alex, from a selected call: “Prepare the follow-up, ask Jeffrey to get discovery ready by Friday, and remind me if we still need a date.”

1. **Answer from evidence.** The call suggested two locations. A later reply confirms Dayton first. Show links to the supporting records, explain the gap and leave the calendar alone.
2. **Stay available.** While preparation runs, Alex asks about tomorrow's calendar and then says “Dayton only. Leave price open.” Answer the unrelated question and apply the correction only to the active brief and draft. A previous review becomes stale.
3. **Preview the audience.** Display the exact next step, due time, Jeffrey and the words “Visible to the CRM team.” The private note, private chat, unsent reply and any inaccessible sources stay out. A separate restricted question is a later capability. If the request is confidential, never substitute a team-visible handoff.
4. **Pass the work.** After the required review, TA creates one pending handoff. Jeffrey sees it on Home and can ask his own assistant for help using his permissions. Only Jeffrey can accept and complete it. Acceptance transfers responsibility for this next step. The deal owner and Alex's reminder stay unchanged.
5. **Close the loop.** Jeffrey records a factual outcome. Alex receives one update in the original conversation, even after both browsers close and a worker restarts. A returned discovery checklist completes the handoff. Only a confirmed booking closes the separate date watch. No customer receives a message.

A useful first demonstration ends after the read-only answer. The first **team release** ends with a verified return to Alex. It can run with a text brief, simulated communications and no automated reminder until the separate watch test passes.

## Who can see what

| Work | Audience and authority |
| --- | --- |
| Private assistance | One employee and their authorized assistant. Personal memory, drafts, files and connected tools stay scoped to their account. Infrastructure administration remains a privileged role. |
| CRM next step | The existing authorized CRM audience. Naming a recipient assigns accountability. It does not restrict readership to the two people involved. |
| Restricted request, later | Named participants only, with explicit access to each included version. Support questions and replies outside a CRM record. Show the sharing boundary before publication. |
| Company practice | The owner intentionally publishes a version of guidance for an audience. Private preferences and source conversations never become company practice automatically. |
| Project team, later | A membership-controlled record can collect shared milestones, questions and documents. Its assistant gets only the project’s approved resources, a named human sponsor and a stop condition. Add this when a recurring need outgrows handoffs. |

An assistant may surface a request and prepare help for its own user. A colleague cannot borrow the recipient's authority, send from their mailbox, use their computer or accept work on their behalf. Internal publication and external communication are separate decisions.

## One assistant per person, specialists on demand

Start with direct answers and one background lead for substantial work. The lead owns the deliverable. Add a reviewer first for conflicting evidence, calculations or important files. Add research and drafting help when measurements show better results. Each helper receives a limited brief, inherits the remaining time and budget, and returns evidence to the lead. The employee gets one reconciled answer with unresolved differences called out.

| Team need | Useful outcome to verify |
| --- | --- |
| Outreach and introductions | Today's callbacks with reasons, conflicting commitments and the next person to involve |
| Sales and delivery | Discovery brief, outstanding questions, private follow-up draft and an accountable next step |
| Engineering | A scoped prototype using samples, tests and a reviewable change set in a disposable environment |
| Finance | A read-only explanation of a discrepancy with source entries and explicitly unknown amounts |

These examples never assign permissions. Keep the chat fast for everyday work. Avoid a standing group of agents rereading the same inbox.

## Rollout and exit tests

The [delivery plan](OPENCLAW_DELIVERY_PLAN.md) tracks the work and evidence within these stages. Use the [conversation trials](ASSISTANT_CONVERSATION_STANDARD.md#conversation-trials) from the first chat prototype. An employee should be able to think aloud, ask an unrelated question and change an assignment without learning commands.

| Stage | Build in this order | Demonstration required |
| --- | --- | --- |
| 0 · Isolation | Protect existing jobs. Set up two separately bound local Gateways from one pinned build, a scripted model, test clock and fictional users. | Reject unknown jobs and deliberately crossed results. Stop one job, recover the other and open an old chat unchanged. A1, A3, A4, A20. |
| 1 · Useful chat | Start from a selected call, show sources, allow a second question during long work and accept a correction in the original conversation. | Correct record, truthful uncertainty, responsive second answer, no stale result after restart, no business writes. A2–A4, A7, A10. |
| 2 · Team handoff | Review and publish one team-safe next step using the existing CRM service. Surface it on Home and in My work. Return the outcome to chat. | Recipient accepts and completes. A third employee can read team material but cannot accept or see the private conversation. A missing acknowledgement produces no duplicate. A11, A12, A14, A17. |
| 3 · Private deliverables | Add versioned briefs, unsent replies, restricted exchanges and an optional independent reviewer. | Inspect the actual files. Reject superseded reviews, preserve human edits and deny a third employee every restricted view. Exercise child failure. A5–A7, A9, A13, A18. |
| 4 · Follow-through | Add opt-in watches, correction and forgetting, then narrowly scoped specialist tools. | Test rescheduling, irrelevant replies, permission loss, quiet hours and worker interruption. Exactly one authorized reminder when still due. A8–A11, A17. |
| 5 · Employee pilot | Run hosted fictional tests, then a separately approved internal cohort. Expand one integration at a time. | Prove recovery, offboarding, cost bounds, accessibility and signed-device behavior. Test computer and voice capabilities separately before enabling them. A15–A16, A19–A20. |

Use the [release scorecard](EMPLOYEE_AGENT_ACCEPTANCE.md#release-scorecard) throughout. On at least ten representative requests per capability, aim for nine usable results without engineering help. Compare against ordinary TA on fresh copies. Record time to a useful answer, verified completion, corrections, human minutes saved, cost and blocked cases. Any wrong-person disclosure, unapproved action, duplicate effect or false completion stops that rollout. Measure initial response and background completion separately.

## What it might cost

Use measured costs for the chosen design. Budget for the shared TA service plus each active employee's isolated compute, storage and backup, then model calls, retries, helpers, file work and delivery. A separate runtime per employee costs more to operate than a single shared process. One maintained build and automated provisioning keep the operational work repeatable.

Start locally without paid calls. Measure idle memory and two simultaneous assignments before sizing a hosted trial. Set a separate trial ceiling before live models. Real employee data requires reviewed retention, deletion, restore and credentials. Preserve existing allowances, controls and private trials. No migration stage by itself authorizes customer contact, signing, financial execution, deployment or client access.

## How to choose the runtime

Use OpenClaw's built-in runtime first. Keep Responses for existing conversations and as the control in evaluations. Do not assign the same request to two engines. Consider another execution backend only for a measured problem, such as a developer task that needs a different tool environment. Validate the employee outcome before adding another runtime to operate.
