# Vision as a private employee assistant

January 1, 2027 · Backend review and local acceptance on TA main over `8b5a899`. This compares code paths with the Liftoff OpenClaw Lab checkout at `940ddde`. No personal EDITH records or live customer accounts were used.

## Ask in a new chat

Try **What are you working on for me?** or **Show my Vision priorities**. Follow the chat link to answer a question or resume paused work. Follow a receipt to inspect a proposed change. **Show my recent Vision work** checks the past seven days for stopped or failed requests and finished work with a plan or action. Each answer is a snapshot. Ask again to refresh.

[The worker](../lib/assistant/chat-runner.ts) handles those exact text questions without model inference. Other phrasing can use the native [get_my_work tool](../lib/assistant/employee-work.ts) through OpenClaw. Only ordinary interactive Vision chats on the current employee connection qualify. A new connection can still see the employee’s own goals and authorized sales deadlines. It cannot take over work on a previous connection.

- Up to eight assignments, with unresolved outcomes first in open work. The answer gives a count when it omits rows. For each assignment it shows one relevant action receipt when available, prioritizing uncertain and running actions. Review the original chat for other actions.
- Up to four active dated personal goals and four owned open sales appointments or follow-ups through seven days ahead, including overdue items. Dates use Eastern time. Sales requires conversation access here and respects current assignment and line access. Use the existing daily priorities view for team handoffs, incidents and broader business work.
- A saved progress count is self-reported. A completed chat can still have an unconfirmed external outcome. Check the actual channel receipt for delivery. A status check grants no permission to approve, resume, retry, send or contact anyone.
- No new worker, database, migration, notification destination or provider. No app UI change. No shared brief. No routine, public connector, sales OAuth or viewer access to this tool. It returns no prompt bodies, notes, document contents, action inputs or provider payloads. Titles remain private, untrusted data.

## What to build next

EDITH’s single-owner design combines ranked evidence in `executive.py` and `priorities.py`, controllable assignments in `assignments.py` and bounded ongoing checks in `follow_through.py` under `liftoff/lab_openclaw`. Vision needs comparable continuity with separate authority for each employee. The following are source findings and proposed acceptance checks.

| Priority | Existing TA capability | Gap and test for the next increment |
| --- | --- | --- |
| 1 · Owned work | [Assignments](../lib/assistant/assignments.ts) persist checkpoints, pauses, questions, exact review and limits. This change joins the current state across chats. | Offer an explicit transfer after a reconnect. Prove the old grant stays dead, the new owner is the same employee and no uncertain step runs twice. |
| 1 · Proactive follow-through | [Routines](../lib/assistant/routines.ts), [proactive checks](../lib/assistant/proactive-worker.ts) and [notifications](../lib/assistant/notification-worker.ts) already schedule bounded work. | First add an opt-in private reminder for aging decisions using the same status rules. Two ticks should yield one reminder. Resolve, pause, revoke or reassign before delivery and expect none. |
| 2 · Memory and context | [Memory](../lib/assistant/memory.ts), history and [goals](../lib/assistant/goals.ts) persist private context. | Rank fresh commitments over stale summaries. Correct or forget a preference and confirm the old instruction never drives a later task. |
| 2 · Business tools | [Reads](../lib/assistant/tools/reads.ts) and [changes](../lib/assistant/tools/changes.ts) include authorized CRM, calendar, communication and Outreach operations. | Connect an owned deadline to its permitted source and next draft. Remove mailbox or calendar access between steps and require fresh evidence before continuing. |
| 3 · Team coordination | [Handoffs](../lib/assistant/team-handoffs.ts) and [specialists](../lib/assistant/openclaw/specialists.ts) support scoped collaboration. | Track a dependency through acceptance, reassignment and completion. Only the assignee can finish it. Keep private messages and source attachments out of shared records. |
| Every stage · Authority and isolation | [Access](../lib/assistant/access.ts), [grants](../lib/assistant/oauth.ts) and [receipts](../lib/assistant/actions.ts) enforce roles and review boundaries. | Test another employee, workspace, viewer, routine, revoked grant and stale recipient on every new path. Require current review for consequential actions. Never infer delivery from a successful tool return. |

## Verification and release

Use the guarded local `ta_assistant_chat_test` database and run `vitest run lib/assistant/chat.integration.test.ts -t "Private work check-in"` with the existing worker dependencies. The suite recreates that disposable schema. It exercises actual chat turns, the worker and the native tool dispatch using fictional accounts and scripted provider responses. Run the full chat suite, typecheck, focused lint and `npm run vision:check` before integration. Coordinate with native app and backend owners before pushing. Production health, deployment and real employee experience require separate verification.
