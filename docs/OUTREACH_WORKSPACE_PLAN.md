# Outreach workspace implementation plan

## After a sales call

January 1, 2027 · Local implementation. Apply migration `0128_outreach_handoffs.sql` before serving this version. Existing appointments, conversations and attempts stay in place. There is no historical conversion or automatic send.

Open **Log outcome**. Use the buttons or **Ask Vision**. Vision opens a new tab with the selected record and any selected call attached. Your unfinished call note stays in Outreach. Include anything Vision needs in your request.

| What happened | In Outreach | Tell Vision |
| --- | --- | --- |
| Interested client | Choose **Client interested**. Add the note, optionally set the callback and choose **Save & next**. Open the deal from the receipt. | “They want a demo. Add this to my pipeline and remind me Tuesday at 2 Eastern.” |
| Agreed meeting | Choose **Book meeting** with the result, or **Book appointment** from the header. Select the exact host, date and time. Use **Reschedule** to move an upcoming meeting. | “They agreed to a phone call with Jeffrey next Tuesday at 11 Eastern. Check that time and book it. Then prepare the confirmation text.” |
| Referral partner | Choose **Partner interested**, save, and use **Review agreement** to check and submit the prefilled details to Finance. | “They want the referral agreement. Get their details ready for Finance.” Confirm the signer email before submitting. |
| Callback or decline | **Callback** requires a future Eastern time. Record a decline separately from **Do not contact**. Confirm the number for an opt-out. | “Call this person back on Thursday at 3 Eastern.” Or “They asked us to stop calling and texting this number.” |

A client result or client booking links a single active Sales opportunity to the list entry. The salesperson keeps the deal when a teammate hosts the meeting. Resolve conflicting identities and ownership in Sales first. A callback without a deal stays on the Outreach list. A callback on an owned deal also creates a Sales task. Changing it replaces only that open Outreach task.

The slot must still be open when the appointment is saved. The team calendar controls Jeffrey's slots. Austin also needs a fresh, verified private availability check. A failed move preserves the original. After confirmation, open the booked contact and review **SMS** or **Email**. The draft button appears in an empty composer with an available channel. Generated text stays tied to the reviewed record and appointment while editing. Clear it to return to ordinary saved drafts. Existing drafts are preserved.

Vision uses the employee's interactive native session with operations and conversation read access. Changes also require operations write access and an exact reviewed proposal. Scheduled routines and external connectors gain no new tools. Select the exact contact or call when names or recent calls are ambiguous. Vision checks the assignment, call line and current revision again. Check the receipt and refresh Outreach before retrying an uncertain result.

For an explicitly requested confirmation text, first approve the booking, then have Vision recheck the contact and prepare the text. Review the number and exact message separately. This requires the employee's existing SMS send permission and business line grant. An accepted message can still fail delivery. Check its status before retrying. Email uses the existing composer. [Finance reviews the program, terms and signing details](AGREEMENT_AUTOMATION.md#prospecting-to-agreement) and controls preparation, signature and release. A referral submission only puts the details in that queue.

### Release checks

- The scripted **Vision Outreach reconciles manual wrap-ups** case in `lib/assistant/chat.integration.test.ts` exercises a selected call while its transcript is pending and a second call has the same number. Repeating a saved deal, referral or exact booking returns the existing record. Repeating the same versioned confirmation from the same employee, line and recipient returns the original SMS receipt unless the send was rejected. A lost slot leaves the note in the reviewed proposal for a new time. This is synthetic coverage only. Alex's own walkthrough is pending.
- Run the guarded Sales, Vision chat, voice, SMS and Inbox integration suites on disposable databases. Use the pinned OpenClaw worker with scripted model replies. Test revision changes, cross-user denials, retries, line revocation and the exact text proposal.
- Run `playwright.outreach.config.ts` on the seeded reporting preview. Also run the next-step test with `OUTREACH_TEST_VISION=true` for local Next dev navigation to Vision. The production Assistant requires HTTPS.
- Coordinate cutover around active calls and check for pre-scope Social Opportunities imports before the next shared release. Verify migration receipt, web health and authorized dashboard access. Use fictional fixtures in isolation for writes. Live provider and customer acceptance remain unverified.

## Saving a result

Review the suggested outcome and quote in the wrap-up when available. With no recording, verified busy and no-answer prospect calls can still suggest No answer. A manual choice takes precedence. Wrong number and Do not contact require manual selection. Save the correct result even if notes have not arrived. Later analysis cannot change a saved outcome.

Saving **Partner interested**, **Partner next step agreed** or a referral booking puts that entry in [Partners](AGREEMENT_AUTOMATION.md#prospecting-to-agreement). Internal tests and declines do not add prospects. See **Prospecting → Partners** to confirm the details. Historical outcomes are not imported automatically.

## Reviewing an eligible recording

Open **Recording & analysis → Transcript, summary & follow-ups**. If the [Phase 2 pilot](CALL_RECORDINGS.md#timed-transcript-pilot) has processed this call, expand **Timed transcript**. Select a passage to play it with half a second of lead-in. The highlighted passage follows playback. Caller means the employee side of the line. Recipient can include multiple people or an automated system. Check the audio before relying on the text. Existing recordings keep their normal playback, notes and full transcript.

## My performance — December 17, 2026

Open **Outreach → Performance**. On phones, open **Contacts** and tap the chart icon. The report starts with your calls today across all lists. Choose This week (Monday onward) or Date range, then a list if desired. Dates use Eastern time. Select any metric for its records. Refresh for new results. Closing the report keeps the current contact and your work in place.

- Use your own login. After hanging up, check the linked call and save the result. Use **Book & next** to tie a meeting to that call. If you reload, **Log outcome** offers recent calls without saved outcomes for the selected number from the past 24 hours. Select the correct call when there are several. Choose **Manual outcome** for work outside the dialer.
- For staff who make buying decisions, choose **Decision-maker** under **Spoke with**. On a decline or opt-out, record who answered when known. Correct this classification in the report using the dropdown on the call. The change is audited and preserves the original disposition, notes and contact blocks.
- Mark test calls **Internal test** during wrap-up. The report excludes them from the funnel. Use a separate test list since the existing list header tracks shared list activity.
- Dials require confirmed prospect-side activity. Missing provider evidence goes under **Unverified attempts**. Connected time can include voicemail. A human conversation requires both a connection and a linked human outcome. Unlogged calls remain visible under **Needs outcome**. The report shows active bookings made in the period separately from conversion on calls made in the period. Cancellations can change prior conversion rates.
- **Callbacks on time** uses the first verified follow-up dial to the same entry and number against the due time. Review the underlying commitments for overdue, upcoming, replaced and late calls. The saved callback is still your reminder. Save a new result after following up.
- New tracking begins with migration 0092 and the corresponding application deployment. Older list totals and timelines remain available. Reports support up to 366 days and 10,000 events per selection.

See the [Performance and call coaching plan](OUTREACH_COACHING_PLAN.md) for the [first-session checklist](OUTREACH_COACHING_PLAN.md#first-calling-session-with-todays-product), metric definitions and planned recording reviews.

## Working a list — December 16, 2026

Open **Prospecting → Outreach** to work a cold list. **Sales → Deal pipeline → Import deals** is for creating opportunities and matching dialer results.

1. Import a CSV or select a list. Search within **All**, **New**, **Callbacks**, **Replies** or **Completed**. Callbacks include both due and future calls. Completed shows worked contacts with no pending callback or new reply.
2. Select a contact. On a wide screen, the contact list, timeline and details are visible together. Collapse Details for more room. On phones, use **Contacts**, **Thread** and **Details**. Previous and next arrows follow the displayed list order, including page boundaries. They never dial or save an outcome. Save changes before switching contacts.
3. **Call** opens ready for a number check. The business line is shown below the number. If the line has a verified callback number, **My phone** rings it first. Answer and press 1 to connect. For **Browser audio**, connect the phone once and then choose **Call now**. The selected method carries over while you work the list. Changing a method or opening a contact never starts a call. Replies open in SMS. Email-only contacts open in Email.
4. When an Outreach call ends with that contact open, **Log outcome** opens for review. You can also open it manually. Select an outcome, enter any callback or notes and choose **Save & next** to continue within the current search and filter. Ending a call alone never records an outcome.
5. After **Reached owner** or **Reached staff**, choose **Book meeting**, review the handoff and confirm with **Book & next**. The appointment and wrap-up save together. To book separately, use **Book appointment** in the thread header.

The timeline stays empty until the first event. New calls, texts and internal notes appear at the bottom. Expand **Recording & analysis** for available call recordings. **Note** saves a team-only note without changing assignment or counting a contact attempt.

**SMS** uses the selected number. Text drafts stay separate by number while the contact is open. **Email** loads available sending mailboxes on demand. Check the sender and recipient, save a private draft or explicitly send from the existing Inbox composer. Saved drafts are scoped to the mailbox, employee and list entry. The server rechecks the address, workspace, permission and email suppression before a new send. An entry marked Do not contact cannot start an Outreach email. Review mail replies and delivery in Inbox. Email sends do not automatically log a call outcome.

Local verification on December 16 used isolated lists and simulated phone and mail services. Fourteen desktop and phone browser checks passed across contact import, editing, navigation, dialing, wrap-up, callbacks, booking, text drafts and email. The checks included switching contact numbers without mixing drafts and verifying navigation placed no calls. Production device setup, delivery and recording availability still require a live check.

## Original implementation plan

December 1, 2026. Status: phases 1–4 implemented in source. Production acceptance remains. The dashboard feature is called **Outreach**. Campaign names come from the team's lists.

Build one workspace where Alex can work through local businesses on the Tailored Agents line and book a meeting for Austin or Jeffrey. Keep the list, contact, conversation and next action together. Use the [Stonegate Partner Outreach workspace](https://github.com/TailoredAgents/StonegateOS/blob/11465873cff0c71312857b34c407586ad8618d03/apps/site/src/app/team/components/OutboundSection.tsx) as the reference for the list and conversation layout, and [Wholesale's call wrap-up](https://github.com/TailoredAgents/Wholesale/blob/032ae5a37d7d0e1d0f957ad5f0237bb83263ec4b/apps/web/src/app/os/prospecting/prospecting-wrap-up-state.ts) for outcomes and appointment handoff.

## 1. Build the database and shared importer

Migration 0082 stores cold list members separately because historical list membership requires a sales opportunity. Unmatched identities stay in Outreach. CSV intake and the Operations MCP tool `import_outreach_list` share one transaction service.

Original scope: inspect the constraints on `crm_lists` and `crm_list_members`. Reuse compatible CRM business and contact records. Add the storage needed for list membership, assignment, attempts, outcomes and callbacks. Keep outreach progress separate from sales opportunity stages. Preserve historical lists and existing customer data.

Implement one import service for the CSV upload and the Operations MCP tool. Reuse parsing and normalization from `lib/sales/import.ts`. The existing prospect importer opens sales opportunities and expects a business name. Outreach should accept partial contact details, support additional contacts, and create or link an opportunity only at a qualified handoff. Map names, roles, phone numbers, email, address, website and notes when supplied. Return added, matched and skipped counts with row-specific conflicts.

**Finish line:** Import the same sample list through CSV and MCP. Confirm that both reach the same records, two owners sharing a switchboard remain distinct, and loading the list triggers zero introductory texts, inbound-lead alerts or website plans.

## 2. Build the dashboard workspace

Add **Outreach** under **Sales & prospects** at `/dashboard/outreach`. Build campaign selection, import preview, a selectable business list and a contact detail pane. Show contact methods, address, last outcome and next action. Support adding a newly identified owner or alternate number. Remember the caller's place. On a phone, use separate list and detail views that retain the same selection.

**Finish line:** An employee can open a populated list from navigation, select a business, add its owner's direct number and resume at that business after a refresh. Test desktop and phone widths, empty lists and records with missing fields.

## 3. Connect communications and follow-up

Connect the selected record to the existing Inbox conversation, SMS composer, Twilio call composer and employee-phone callback. Use the existing line grants, blocked numbers, opt-outs and recording policies. Link each attempt to the actual contact and number. Display replies, recordings, transcripts, summaries and processing status from the existing communication records.

Implement outcome persistence and **Save & next**. Support no answer, voicemail, reached staff, reached owner, not interested, wrong number and do not contact. Scope wrong-number results to that number and honor suppression across applicable lists. Persist Eastern callbacks with the owner and note. Order actionable rows by replies and due callbacks before fresh records. Keep completed rows searchable. Handle two callers, repeated saves and duplicate provider callbacks without losing notes or double-counting attempts.

**Finish line:** A simulated call and incoming reply appear in both Outreach and Inbox. A saved callback survives refresh and comes due in order. Late transcription preserves the caller's note. This is the first usable calling release.

## 4. Integrate booking and reporting

Use the existing team-calendar availability and conflict checks in `lib/booking` to book an on-site visit or phone appointment for Austin or Jeffrey. Save the assignee, time, location, relationship and handoff note together. Link the appointment back to the conversation. Preserve entered details if a slot becomes unavailable. Summarize distinct businesses attempted, owners reached, callbacks due and meetings booked.

**Finish line:** A booking appears once on the assigned teammate's calendar with the address, context and conversation. Two requests for the same slot produce one booking. Retried saves leave the booking and campaign counts consistent.

## 5. Test and release

Run migration and importer checks against an isolated database. Exercise call, reply, voicemail, callback, opt-out, booking conflict, access boundaries, duplicate provider events and delayed analysis with synthetic records. Verify existing Inbox and calendar behavior. Run relevant integration and UI tests, type checking, lint and the production build.

Commit verified changes to main, push, check the deployment and open the authenticated production route. Verify Alex's existing workspace and phone permissions. Coordinate a live call and text to an agreed team number before real prospect outreach. Record what passed locally, what was observed live and any remaining limitation.

**Finish line:** An employee with Alex's access can import a list, call a business, save the owner's number, schedule a callback and book a visit. Jeffrey can open the appointment and its conversation. The production walkthrough completes with the existing phone configuration.
