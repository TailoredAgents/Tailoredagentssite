# Outreach workspace implementation plan

## Working a list — December 15, 2026

Open **Prospecting → Outreach** to work a cold list. **Sales → Deal pipeline → Import deals** is for creating opportunities and matching dialer results.

1. Import a CSV or select a list. Search within **All**, **New**, **Callbacks**, **Replies** or **Completed**. Callbacks include both due and future calls. Completed shows worked contacts with no pending callback or new reply.
2. Select a contact. On phones, switch between **Contacts**, **Thread** and **Details**. On desktop, toggle Details to make room for history. The newest activity is at the bottom. Expand **Recording & analysis** for available call recordings.
3. Check the number before using **Call** or **SMS**. **Note** saves a team-only note without counting a contact attempt or changing assignment.
4. When an Outreach call ends with that contact open, **Log outcome** opens for review. You can also open it manually. Select an outcome, enter any callback or notes and choose **Save & next** to continue within the current search and filter. Ending a call alone never records an outcome.
5. After **Reached owner** or **Reached staff**, choose **Book meeting**, review the handoff and confirm with **Book & next**. The appointment and wrap-up save together. To book separately, use **Book appointment** in the thread header.

Local desktop and phone checks used isolated lists and simulated phone service. They do not establish production delivery or recording availability.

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
