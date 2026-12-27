# OpenClaw for the founding team

**Planning decision against TA `00dbaaa`.** Make self-hosted OpenClaw the target for employee agent work. Keep the existing Tailored Agents dashboard and iPhone experience. Start with one shared installation, an assistant for each participating founder and OpenAI models. Responses still handles regular chat. No OpenClaw service is running as a result of this plan.

[Engineering design and research](OPENCLAW_ARCHITECTURE.md) · [Existing employee experience](EMPLOYEE_AGENT_PLAN.md) · [Acceptance cases A1–A20](EMPLOYEE_AGENT_ACCEPTANCE.md)

See the [current assistant audit](ASSISTANT_RUNTIME_AUDIT.md) for the working handoff services, local checks and migration constraints. A shared Gateway assumes one trusted group. Revisit that choice before adding confidential personal tools or independently controlled devices.

## What the team gets

Everyone works from the same company records and can pick up shared work. Each person can still say “my calls”, set a different writing style and get reminders on their own schedule. A teammate can see what happened, who agreed to do what and what needs a decision without reading a long conversation.

**The team shares information. Every action still has an owner.** Use one trusted team environment. Separate workspaces keep context organized. We do not need five servers, five company databases or a second employee login. The application should show the acting person and sending account before an external action. A founder seeing a deal does not imply that they intend to sign it, change someone else's preferences or send from another mailbox.

| In the existing Assistant | Proposed experience |
| --- | --- |
| Chat | One point of contact. Ask from a selected customer, conversation or meeting. See sources, correct the assignment and return from another device. No model or specialist picker required. |
| My work | Keep one review queue. Show the next step, who is responsible, what is waiting and when the agent will check again. Include pause, cancel and correction. |
| Shared work | Put an editable brief, source links, decisions and next owner on the existing relationship or handoff. Show it in Home where applicable. A teammate can ask their own assistant to continue. |
| Files and Inbox | Open the saved version or unsent draft directly. Keep earlier versions identifiable. Recheck changes before anyone approves delivery. |
| Activity | Show what the assistant used, actions actually taken and any remaining uncertainty. Keep retries, runtime, costs and technical diagnostics available separately. |

Existing records keep their current sharing settings. Use shared company knowledge for approved practices. If an existing record needs broader access, change it once through the normal account or sharing controls. This plan grants no access and bulk-imports no old employee mail, chats or personal memory.

## The first whole assignment

Use two fictional founders, one selected call, a team meeting with an incomplete transcript, a CRM lead and a simulated email thread. Include an unrelated business with a similar name. The first test should feel like a normal day in Outreach.

> Alex asks, “What did we agree to on this call? Check the last email, draft the follow-up, and get Jeffrey ready for discovery. Let me know tomorrow if we still need a date.”

1. Alex's agent checks the selected call, permitted correspondence and relationship. It links to the specific passage supporting each commitment. If the caller only suggested a date, the calendar stays unchanged.
2. The agent prepares a private Inbox reply and a team brief. It lists the unresolved question and proposes a handoff to Jeffrey. It offers the next review required by Alex's current settings. No prospect is contacted.
3. Alex says, “Actually, just the Dayton location. Leave price open.” Both proposed outputs change. Any prior review is stale. A concurrent human edit is preserved.
4. Once authorized, Jeffrey sees a single handoff on Home. His agent can read the shared record, answer “what do I need to ask?” and propose available times. Jeffrey accepts ownership through the existing workflow. Alex retains the watch unless explicitly transferred.
5. An inbound reply arrives. “Sounds good” leaves the watch open. A confirmed booking closes it once. If no date arrives by the agreed time, Alex gets one in-app reminder subject to his preferences. A worker restart must not repeat the handoff or reminder.

This is the **end-to-end target**. The first build stops after a verifiable read-only answer. Add each consequence after testing it separately. The existing [handoff](EMPLOYEE_AGENT_HANDOFFS.md), [booking](EMPLOYEE_AGENT_BOOKINGS.md) and [reviewed reply](EMPLOYEE_AGENT_COMMUNICATIONS.md) trials provide fixtures and result checks. They did not exercise OpenClaw.

## One assistant per person, specialists on demand

| Starting focus | Example responsibility | Where to verify it |
| --- | --- | --- |
| Alex · Outreach | Review today's permitted callbacks and prepare contact notes | Call history, follow-up tasks and Outreach |
| Devon · Introductions | Identify missing details before a discovery handoff | Relationship and team calendar |
| Jeffrey · Sales and delivery | Prepare a meeting brief, surface conflicting promises and collect next steps | Meetings, deal and shared handoff |
| Austin · Engineering and sales | Compare a solution brief with open service issues | Projects, Services and source records |
| Conner · Finance | Explain a discrepancy and identify the source entries | Existing authorized statement view, read-only |

These are starting examples. Each person can change focus. Enroll by stable account ID. Names and focus labels never select permissions.

Start with a single agent doing the work. Add two reusable specialists when a task benefits from independent work. A researcher returns facts, dates and sources. A reviewer checks a draft against the evidence, identifies omissions and disputes unsupported claims. The requesting assistant decides what to report and verifies the actual saved result. Test an intentional disagreement and a failed specialist. Keep a specialist only if it improves correctness or saves meaningful human time at an acceptable cost.

Use the same pattern later for opportunity preparation, operational follow-through and finance analysis. An ongoing company responsibility has a named human sponsor, a next check and a stop condition. Avoid ten permanent agents polling the same inbox.

## Why this design

| Choice | Decision and trade-off |
| --- | --- |
| Full OpenClaw | It runs the conversations, chooses tools, maintains working context and delegates. We operate the service, test upgrades and recover state. A simple switch of model URL would leave most of the custom loop in place. |
| OpenAI | Use a dedicated API project for measurable trials. Compare the built-in OpenClaw runtime and native Codex on the same model. A ChatGPT Business subscription is optional. [OpenClaw authentication](https://docs.openclaw.ai/providers/openai/authentication) |
| ChatGPT Business | [Personal dots](https://help.openai.com/en/articles/20001530-getting-started-with-your-dot) and [workspace agents](https://help.openai.com/en/articles/20001143-chatgpt-workspace-agents-for-enterprise-and-business) are a lower-maintenance alternative if the team prefers to work inside ChatGPT. Avoid introducing a second place to track commitments during this pilot. |
| Existing TA software | Keep authenticated access, shared business truth, reviews, schedules, delivery, financial controls and verified results in one place. Reuse the current Assistant as the comparison and fallback. |
| OpenClaw Enterprise | Revisit for multiple independent companies or stronger administrative separation. A trusted founding team fits [one shared Gateway](https://docs.openclaw.ai/start/multiplayer). This decision covers internal work only. |

## Rollout and exit tests

Each stage ends with a working demonstration. A failed stage leaves prior paths usable.

| Stage | Deliverable | Evidence needed to advance |
| --- | --- | --- |
| 0 · Local feasibility | Pin the runtime, isolate worker routing, pair the local client, route two synthetic accounts to their own agents and simulate provider responses. | No production credentials. Prove run identity, tool restrictions, duplicate suppression, interruption and cleanup. A1, A3, A4, A20. |
| 1 · Read-only | Answer from a selected call or meeting, latest thread and lead. Compare the two OpenClaw runtimes with Responses. | Inspect source links, unresolved conflicts, missing permissions, cost, actual runtime and recovery. A2–A4, A7. |
| 2 · Useful output | Save the brief and draft, correct both and propose a handoff. | Reopen actual results in a fresh session. Interrupt publication, race a human edit and verify stale approval fails. A5–A7. |
| 3 · Shared follow-through | Complete the two-founder example, including acceptance and a watch. Use simulated communications. | One next owner, reminder and verified schedule. Test revised deadline, relevant and irrelevant responses, quiet hours, permission loss and recovery. A8–A14, A17. |
| 4 · Specialists and files | Delegate independent reads and review. Add disposable compute only for work that needs it. | Reconcile conflicting conclusions, child failure and budget. Inspect actual exports after losing the computer. A15, A16, A18. |
| 5 · Everyday use | Run hosted fictional tests, then a small approved founder cohort on desktop and phone. Expand by demonstrated capability. | Verify stop, restore and rollback. Measure repeat use, corrections, minutes saved and cost. Test the signed iPhone app separately. A19–A20 and prior applicable gates. |

Keep the [release scorecard](EMPLOYEE_AGENT_ACCEPTANCE.md#release-scorecard). For each capability compare at least ten distinct requests on fresh copies of the same data. Target at least nine usable results without engineering help. Report failures and blocked cases individually. No duplicate effects, unapproved actions, unsupported completion claims or disclosure outside the intended audience. A fast routine read can keep its existing path if OpenClaw is slower. Leave the old code and historical threads available until replacement, recovery and rollback have been demonstrated.

## What it might cost

Illustrative USD per month. No purchases or limits are implied. [Render prices](https://render.com/pricing) and [OpenAI model rates](https://developers.openai.com/api/docs/models/gpt-6.2-sol) can change. Measure total tokens across every model call, including delegation and retries.

| Item | Assumption | Estimate |
| --- | --- | ---: |
| Gateway worker | One 1 CPU, 2 GB instance | $25 |
| TA controller | One 0.5 CPU, 512 MB private service | $7 |
| Persistent disk | 5 GB example at $0.25 per GB | $1.25 |
| Model example | Five people × 10 jobs × 22 workdays. Each job totals 20,000 ordinary input tokens and 2,000 output tokens at $2 and $10 per million respectively. | $66 |
| **Example total** | **1,100 jobs at $0.06 plus $33.25 infrastructure** | **$99.25** |

At five times those tokens per job the same illustration becomes **$363.25**. This assumes standard short-context pricing without cache adjustments. It excludes additional hosting capacity, backups, plan fees, transfer, paid search, compute, message delivery, current TA services and operator time. A bigger instance may be necessary. Measure idle load, simultaneous tasks and disk growth before choosing a plan. Five monthly [ChatGPT Business Standard seats](https://help.openai.com/en/articles/8792828-chatgpt-business-overview) would be $125 before extra usage with different capabilities and limits. Seats do not pay for our existing API calls.

## How to choose the runtime

First compare what employees get today with the proposed product. Then isolate the effect of changing the agent software. Use fresh sessions and identical source revisions, allowed tools, deadlines and business checks. Rotate the order and have a teammate review the saved results without seeing which runtime prepared them.

| Trial | Purpose | What changes |
| --- | --- | --- |
| Current dashboard | Record the actual user baseline | Keep the current model policy, tool discovery and review rules. |
| OpenClaw built-in | Establish the simpler team deployment | Request GPT-6.2 Sol medium if supported and record the actual runtime. |
| OpenClaw with native Codex | Measure the effect of the execution software | Match the built-in trial's model, effort and permissions. Flag unmatched tools or fallback separately. |
| Winning configuration plus specialists | Test the value of delegation | Repeat the disputed-evidence and document tasks with one researcher and one reviewer. Include the cost of rejected work. |

Reuse the direct managed pilot as an extra comparison only on equivalent fixtures. Never rank it from historical results against different inputs. For each job record success, missing facts, manual fixes, elapsed time, user touches and total cost. If both OpenClaw variants clear the same quality threshold, prefer the one that requires fewer corrections, then lower cost per verified outcome, then shorter waits. Retain the simpler built-in runtime on a tie. If neither qualifies, leave that workflow on the current Assistant and report why.

**Next decision after local feasibility** — Review the runtime evidence and a fixed trial allowance before paid comparisons. Confirm retention, deletion and a dedicated project key before company records enter the pilot. No budget carries over from the earlier experiments. Do not activate automatic sending, signing, posting, payouts, deployments or client access as part of this migration.
