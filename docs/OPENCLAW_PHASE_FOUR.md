# Vision Phase 4 · Memory and follow-through

December 27, 2026 · [Delivery plan](OPENCLAW_DELIVERY_PLAN.md#phase-4--remember-and-follow-through) · [Employee guide](ASSISTANT_WORKSPACE_UI.md)

## Reply preferences

Use Settings → Reply preferences, or say “From now on, shorter.” Review the suggestion and choose **Save for me**. Ask “What are my reply preferences?” to inspect the current choices. “Forget that” opens the controls. **Forget reply preferences** removes the choices without deleting notes or chat history. A one-time request such as “Make it warmer this time” affects the current prompt only. Current CRM evidence takes priority over personal context. The first release covers length, tone and format in standard Vision conversations. Ordinary private notes, archived activity and current tasks retain their own controls.

**Prepare a team writing method** shows the full reusable text. Only fixed presentation choices enter the private Knowledge draft. No chat, example, name, source document or customer field is copied. Review the draft and audience in Knowledge before publishing. A saved preference alone never changes company guidance.

Apply [0102](../db/migrations/0102_vision_reply_style.sql) before rollout. On restore, keep traffic closed and follow the [private recovery procedure](OPENCLAW_PHASE_THREE.md#operations-and-recovery). Rotate `ASSISTANT_PRIVATE_EPOCH` outside the backup and omit or clear `assistant_style_access` along with `assistant_question_access` data. Verify old styles are inactive before reopening traffic. A database recovery that clears the unlogged table requires employees to save their preferences again. Forgotten choices leave only a revision to prevent stale updates.

Local [C07 and C16 tests](../lib/assistant/chat.integration.test.ts) cover cross-session use, one-time instructions, stale revisions, separation between employees, restore simulation, private method drafts and publication to the selected audience. These tests use synthetic data and scripted responses.

## Appointment watches

Open a completed lead brief, choose **Check for a booking** and set the date and local time. The employee is the sponsor. Enable recurring work first. Ordinary session access ends at sign-out or expiry. Use authorized background work for checks while signed out. Schedule before grant expiry. One watch per lead and sponsor can remain open, up to 30 per employee.

The [TA worker](../lib/assistant/booking-watch.ts) uses the existing five-minute scheduler and claims up to five due watches per cycle. A confirmed TA booking linked to the lead with a start time since watch creation ends the watch silently. It checks the calendar when due. A reply, suggested time and handoff do not establish a booking. External calendars are outside coverage. A missed check catches up at the next opportunity. Unavailable evidence leaves an uncertainty warning and a retry. Quiet hours use current employee settings and postpone a reminder until another calendar check. Skipped or ambiguous local due times are rejected.

Inspect the due time, check times, result and current lead in **My work → Appointment watches**. The single reminder is a private dashboard entry. There are no automatic texts, calls, emails, push alerts or AI charges. Mark done or cancel to close it. A transfer pauses the watch for the original sponsor to review. Revoked grants require new authorization. Pausing or cancelling never requires background access.

Apply migration 0103 before startup. Set `ASSISTANT_WATCHES_ENABLED=false` to suspend scheduling and new watches independently. Existing watches remain inspectable and cancellable. Retention removes closed watches 90 days after the due time. Reconcile overdue items before re-enabling. The [C10 simulation](../lib/assistant/chat.integration.test.ts) advances checks through three weeks including duplicate wakeups, delayed and failed checks, daylight saving, transfer, pause, revocation and confirmed booking.

## Project spaces and work checks

Use **My work → New project space**. A project owner or workspace administrator can sponsor one open space per project per sponsor. Choose an open project, up to 12 current teammates and a 7, 30 or 90 day expiry. Members see the sponsor, audience, shared decisions and pinned file versions. Nothing automatically enters a CRM record, chat or company guidance. Team members can share a decision and a standalone private file. The author or sponsor can withdraw the decision. A sponsor can remove members and close the space. Earlier decisions cannot be disclosed to new members by adding them later. Start a separate space for a different audience.

The [pilot](../lib/assistant/project-spaces.ts) lists up to 100 recent eligible projects and accepts up to 100 decisions per space. It hides files with expired, changed or removed access and rechecks the audience before returning bytes. A file committed to an active space or private exchange cannot be reused for a different audience. Removal ends future access. Previously received information and downloaded copies cannot be recalled. Close the space to retire the group. The next retention run removes expired and closed spaces.

Apply migration 0104. Set `ASSISTANT_PROJECT_SPACES_ENABLED=false` to pause project spaces. During restore omit or clear `assistant_space_access`, rotate the private epoch and confirm restored spaces are inaccessible before opening traffic. Inactive spaces must be created again by the sponsor.

For operational questions [verify_work_record](../lib/assistant/record-check.ts) uses the current employee’s access to check owned opportunities, callback holds, delivery milestones, service incidents and authorized referral statement arithmetic. A callback check cannot authorize contact. An amount does not authorize a payment. No additional model is invoked by this tool.

In the [fictional four-grant exercise](../lib/assistant/managed/company.integration.test.ts), the five input claims deliberately included four errors. The deterministic lookup matched all five stored results and blocked the financial read after revocation. A separate owned project check confirmed the planned state. These are controlled checks against scripted claims. A blinded solo versus specialist model study remains open. Keep the one optional reviewer and defer additional model specialists until that study shows a benefit.

## Communication receipts

Open **My work → Communication receipts** for up to 12 recent attempts under the current connection. The list shows channel, recorded time, a short receipt ID and status. **Check email status** uses the existing reviewed email status route. It retrieves provider evidence for the original request and updates the stored outcome. It cannot approve or submit a new message. An accepted message may still fail delivery. A phone request does not establish that the customer picked up.

In the originating conversation ask “Did that go through?” The [saved receipt lookup](../lib/assistant/contact-receipts.ts) checks the current employee, workspace, authorization and linked conversation. It asks for clarification if several attempts exist. It cannot verify an unlinked or prior connection’s attempt. When work is waiting on an uncertain send, use the existing review or My work to check status. Keep the original request ID and reconcile before taking any further action. The status panel does not change send permissions.

[Communications checks](../lib/assistant/communications.integration.test.ts) include exact approvals, edited drafts and changed attachments. A scripted provider lost one acknowledgment, reported acceptance and then delivery. A late pending result preserved the confirmed outcome. Only one simulated send occurred. [Consultation conflicts](../lib/assistant/managed/bookings.integration.test.ts) and [opt-out checks](../lib/assistant/managed/reviewed-reply.integration.test.ts) use the separate managed test route. The existing [text](../lib/sms/service.integration.test.ts) and [phone](../lib/voice/service.integration.test.ts) suites exercise their own consent, line and channel controls. This release adds no external executor. Payment, signature, software deployment and expanded booking permissions remain outside Vision’s new capabilities.

## Verification and rollback

December 27 checks used isolated PostgreSQL databases and test-only accounts. Set the test URLs described in the [Phase 1 runbook](OPENCLAW_PHASE_ONE.md#verification-and-limits). Run `node node_modules/vitest/vitest.mjs run lib/assistant --maxWorkers 1` to avoid exhausting locks in concurrent schema resets on the local fixture. Run the Inbox, SMS, voice and booking suites against their dedicated test databases. Stop the browser test server before building so generated route types remain stable.

- The assistant suite passed 264 tests. Ten managed computer tests were skipped because Docker was unavailable. The additional Inbox, SMS, voice and booking suites passed 200 tests. No live customer message, payment, appointment or provider submission was requested.
- All 12 distinct Playwright cases passed across desktop and phone emulation. The full run had one desktop timeout while a cancellation was in flight. The targeted desktop and phone rerun passed after the watch refresh guard and explicit response check. Three fictional logins covered space creation, decision publication, member removal and closure. No personal device or browser profile was involved.
- The Render releases for 4A, 4B and 4C applied migrations 0102–0104 in order. Both production addresses passed health and signed-out access checks after each release. The scheduled endpoint returned 200 twice in the first ten minutes after the watch release. That verifies the scheduler reached the app. The multi-week conditions were exercised locally.
- Preserve migrations, grants, original action receipts and watch revisions when reverting web code. Pause new watches and spaces independently if necessary. Keep the existing Inbox and channel reconciliation paths available. Never retry a send to resolve uncertainty. Restore the private authorization boundaries above before allowing traffic after a database restore.
- Live paid model comparisons, employee acceptance and real device or external delivery tests remain open. Responses continues to serve employees. Hosted Gateway rehearsal is the next planned phase.
