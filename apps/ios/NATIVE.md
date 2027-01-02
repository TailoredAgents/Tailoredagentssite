# Native iPhone workspace

## Entry and rollout

From build 4, the scene opens a persistent SwiftUI workspace. An authenticated user starts on Home. Otherwise Vision sign-in opens automatically, then the native shell appears after cookie and profile validation. The bottom controls are Home, Inbox, the raised V for Vision, Sales and More. Inbox → Mail opens the full mailbox. More → Open full Vision offers the dashboard fallback. Close a full view with ×. WebKit retains draft state in memory between visits within one session. Save before signing out or following a link that changes the page.

The native root uses SwiftUI and independent navigation stacks. The checked-in TA mark, Charcoal, Slate & Blue and System choices follow the approved January 1 Library concept. Text, status words and symbols supplement color. At accessibility text sizes the dock retains its accessibility labels while showing icons. Test large text, VoiceOver, keyboard, landscape and contrast on a phone before release.

## Identity and access

- Sign-in stays in the existing first-party dashboard. Native requests require one unexpired Secure, HttpOnly, host-specific Better Auth session cookie and the matching device-only Keychain value. No password, Mail cookie, OAuth grant or push secret is requested by the native screens. The request client uses the exact dashboard host, no shared cookies, no URL cache and no HTTP redirects. A stored credential cannot restore a missing WebKit session.
- The server resolves the active employee and workspace on every request. A changed cookie, a 401 or a failed profile refresh drops the native session. The optional device-owner lock covers the whole app at launch and after backgrounding. Mail retains its independent session. Signing out of Vision uses the dashboard sign-out endpoint and starts the existing push revocation flow.
- The mobile route is GET only, private and uncached. Deployment is a separate release. Without it, native identity can fall back to the existing session and Vision checks. The app hides finance links and offers full dashboard destinations for missing projections. No service or database migration, grant expansion, activation or fee is required by the source change.

| User scope | Home and writing | Communications and CRM | Commercial records |
| --- | --- | --- | --- |
| Signed out, expired or inactive | Return to sign-in | No native records | None |
| Viewer | Personal overview, no native submit or upload | Existing authorized reads, full views enforce viewer role | Only if the existing server grants access |
| Member | Assigned work and approved Vision connection | Mailbox, number, line and record checks remain in the underlying services | Existing explicit finance access only |
| Owner or admin | Personal overview plus team shortcut | Same channel and source checks | Navigation hint and transactional authorization |
| Any role | Name or job title never creates authority | Separate Mail account for full mailbox | Signing, pricing, payment and release remain in the existing approval flows |

## Feature and API coverage

| Area | Native implementation | Full view or remaining work |
| --- | --- | --- |
| Home | GET /api/mobile/v1 with profile and home views, personal follow-ups and project deadlines, sales tasks, appointments, bookings and Vision work reviews | Briefing summarizes available records locally. No automatic AI request. Counts describe bounded source lists. Team overview, capture and edits use the dashboard. |
| Vision | Chat and scoped voice, history, selected context, citations, files, guarded setup, assignment answers, resume, pause and stop through the existing chat and work endpoints | Advanced analysis, grant management, managed pilots and recurring work controls remain on the dashboard. |
| Private requests · next local candidate | Search, ask one eligible teammate, attach an offered private file version, open supported previews and answer in the same private thread through /api/assistant/deliverables | Use My Work on the dashboard to revoke sharing or download other file types. |
| Team handoffs · next local candidate | Incoming and outgoing summaries, deadlines, statuses, outcomes, original chat when available and explicit read acknowledgment in Activity through /api/assistant/work | Accept, complete or cancel on the authorized relationship record. Marking a notice read does not accept an assignment. |
| Draft review · next local candidate | Existing /api/assistant/reviews lookup, exact email envelope, generated file versions and verified preview. Confirmation, fresh review and current profile precede approval or cancellation. The server owns the final decision and delivery receipt. | Editing, managed replies, other action types, incomplete envelopes and delivery investigation use the existing dashboard. Build 7 still has preview only. |
| Communication receipts · next local candidate | My Work reads the latest 12 recorded attempts for the current Vision connection from GET /api/assistant/receipts. Filter by channel, search by reference or status, and open a pending email for fresh review. | The dashboard handles provider status checks. Refresh on the phone only reads stored outcomes. |
| Files | GET and POST /api/assistant/documents, explicit picker and upload, authenticated download by ID, protected temporary file and system share | Check processing and permissions in the source. No automatic upload retry. |
| Inbox | Mobile inbox view uses the authorized unified conversation service, server search and filters, page-local channels, latest thread history, attachment counts, voicemail labels, related leads and saved unsent draft previews | Full thread for reply, notes, attachment opening, voicemail playback and company callback. Inbox opens full Mail for mailbox operations. No native external send. |
| Sales | GET /api/intelligence active pages, unblocked completed qualifications at the saved threshold, evidence, freshness, hold and sales receipts. Aggregate acceptance and seven-day confirmed deliveries are distinct. Personal due leads and active deals use home. | Full record for assignments, prospect capture, all leads, booking and handoff review. No collection or delivery writes. |
| Calendar | Mobile day and week projections in Eastern date ranges, local device timestamps | Full calendar for conflicts and changes. |
| Meetings · next local candidate | Search, paged results, private or team visibility, review notes, saved AI summary, findings and transcript evidence via GET /api/meetings | Dashboard for consent-controlled recordings, full transcripts, editing and processing. |
| More | Search, first-page client, project, service, partner, agreement and finance summaries, account, lock and appearance | Full records for details. Smart Cards, sites, SEO, outreach, analytics, settings, activity and administration remain dashboard destinations. |
| Push | Existing generic notification, authenticated owner check and validated Vision destination remain in the companion | Disabled in unsigned builds. No physical APNs verification or native stack routing claim. |

Dashboard service reads can perform their existing maintenance, including Inbox discovery and recurring calendar slot preparation. Tests mock those services. No mobile path invokes prospecting controls or a new external communications service.

## Recovery and acceptance

Vision drafts are separated by workspace, employee and thread in device-only Keychain storage. The original thread, request ID, text and selected file IDs are persisted before a submission. An unknown result requires a source refresh. Only an exact replay can reuse that ID. A matching turn clears the pending draft. There is no offline send queue. Recheck the source after uncertain work or file changes. Native attachments are protected and temporary. Test device storage errors, network loss, logout and employee switches with isolated fictional employees.

Run the checked-in policy script, unsigned build and simulator commands in [the companion guide](README.md). The debug-only UI fixture starts at native Home. It checks dock geometry, Mail return, a fictional conversation and Vision history, Sales, role-based navigation, backgrounding and sign-out. Fixture mode does not reach the network. The special access, private request and review fixtures accept only their expected requests in memory. The separate public sign-in test does not submit a login. For the adapter use `node node_modules/vitest/vitest.mjs run lib/mobile/route.test.ts`.

## Local communication receipts after build 7

Open **Vision → History, work and files → My Work → Communication receipts**. Visibility follows the server’s current workspace, employee, grant and channel checks. An empty response can mean no visible receipts or no channel access. The list shows the recorded time and action reference. Each outcome uses the server’s exact wording. Only a confirmed email or text delivery is highlighted in green. A requested call does not establish a connection.

The receipt page does not contact a provider or repeat an action. Dashboard email status checks can update work and resume Vision. A pending email opens the existing native review, which fetches the proposal again and requires its own confirmation. Leaving the page, backgrounding, locking or changing tabs discards the list. Refresh after changes on another device.

Local checks used the GET handler with fictional sessions, mocked grants and database results, plus Swift decoding and filtering tests. Run `testCommunicationReceiptsAndFreshReview` in Xcode to verify the entry point, reference search, opening the matching proposal and access loss on return. Check VoiceOver and large text on a phone.

## Local meeting reader after build 7

Open **More → Meetings and notes → View notes**. The app requests the signed-in profile and the selected meeting ID. The server checks active workspace membership, ownership or team visibility, deletion and expiry. An active viewer may read an eligible meeting. The app checks the returned ID, workspace, visibility and expiration before display. The detail is cleared on refresh, lock, departure from More or loss of foreground. It reloads on return. A change made elsewhere while the page stays open is checked on refresh. No recording, analysis, sharing or editing request is issued.

Review notes appear separately from saved AI output. Partial transcripts and unrecognized speech have visible warnings. Expand transcript evidence on a finding to inspect the saved excerpt. The existing response can include a full transcript. The native model discards that field and keeps the displayed content in memory only.

Local checks used fictional records, a mocked database with the real GET handler, Swift decoding and policy checks. The pending Xcode test `testMeetingNotesAndRevokedAccess` opens the fictional team meeting, checks notes and evidence, then simulates lost access on refresh. On a phone, check paging, text size, VoiceOver, switching tabs, locking, expiration and switching between employees. Verify shared access and another employee’s private meeting remain distinct.

## Local employee work candidate after build 7

Open **Vision → History, work and files → My Work**. Private requests and team handoffs are separate. A private question has two participants. It stays out of model history and the team CRM. A shared file is resolved by question ID and pinned to the offered revision and hash. The app never grants access to a teammate’s file library. A changed teammate, file or thread requires a new review. The visible thread is checked every 15 seconds and cleared if access disappears.

An explicit confirmation saves a device-only pending record for the employee and workspace. Refresh checks the server for the exact original ID. A retry requires a fresh check, unchanged audience and explicit confirmation with the same ID and content. Dismissing recovery only clears local tracking. If a result is unclear, inspect the thread first. No automatic resend runs at launch.

Incoming and outgoing handoffs use the server’s employee feed. Its summaries omit the revision needed for a transition. Keep acceptance and completion on the relationship record until a versioned mobile contract is available. Marking a notice read affects only that employee’s Activity entry.

Local acceptance used an isolated PostgreSQL database, simulated identities, actual route handlers and compiled Swift payloads. Duplicate question and reply submissions produced one record each. A third employee could not open the private file or conversation. A viewer lost access. The read acknowledgment did not advance the handoff. The local view action probe checked lost responses and audience loss. Run the iOS UI tests and check protected previews, app lock, account changes and accessibility before release. No real employee messages, customer communications or model calls were used.

## Local email review candidate after build 7

Open **Review draft** from a waiting conversation, My Work or an activity link. Check the sender, To, Cc, Bcc, message, attachments and version. Standard emails and replies require an explicit acknowledgment and a separate decision. Approval sends externally and may resume existing work. A proposal change, pause, expired permission, role change or missing confirmation blocks the decision. A missing response requires a fresh read. The same session suppresses duplicate decisions across screens. The server locks the existing proposal and checks the version on every decision. Provider acceptance does not establish delivery.

Local checks used fictional records, a disposable PostgreSQL database, a simulated Mail provider and the existing review handlers. The Swift contract and policy tests ran on Linux. A temporary test passed real handler responses to the Swift decision code and submitted its JSON to the existing handler. The new simulator case covers a lost response and rejection from My Work. Xcode compilation, the UI test, protected document preview, interruption and phone acceptance remain open. No build number, backend behavior, distribution setting or live access changed.

## January 1 progress

- Both approved design files were located in ChatGPT Library. The HTML Home design and PDF reference screens were inspected. No fictional client data was copied into live accounts.
- [First unsigned build](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53189664138) at 309b1a7 passed Apple compilation, IPA integrity, 52 existing policy checks and new navigation and request checks. [Simulator attempt](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53189664126) was cancelled before the runner executed steps.
- 5434c73 adds the iPhone projection. Seven fictional route tests, focused TypeScript and Oxlint checks passed locally. 2999792 adds native controls and the macOS 26 simulator selection.
- [Updated unsigned build](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53196145389) at 2999792 passed the policy suite including cookie domain isolation, ambiguous credentials, exact draft replay and suppressed opportunities. Xcode 16.4 built the Release device target. Local inspection of the downloaded IPA verified ZIP integrity, bundle and build settings, disabled push, no signing profile, the TA mark, native endpoint strings and absence of the fictional fixture names. Regenerating the Xcode project produced no tracked differences.
- 22d8f1d adds the optional standard Intel runner on manual dispatch. Run the simulator workflow with the Intel input selected if the ARM pool is delayed. The build-for-testing step precedes the simulator boot check and UI test execution.
- The [first ARM UI run](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53196145632) failed the native flow without an assertion in quiet mode. The [Intel fallback](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53196740118) reached its time limit. 196e7a3 isolated the fictional run from web loading, added explicit identifiers and enabled assertion reporting.
- **Native launch 97500ee** — [Device package and policies](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53218633901) and [three UI checks](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53218633948) passed on an iPhone 17 Pro simulator for build 4. The first preview exposed a UIKit appearance override issue. The follow-up applies the saved palette to the container. Austin’s earlier installation remains unchanged until the signed update.
- **Verified source 196e7a3** — [Device build and policy checks](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53198385877) passed. The retrieved unsigned 615,924-byte IPA passed local archive and resource inspection. [Both UI tests](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53198385927) passed on a hosted ARM iPhone 17 Pro simulator with iOS 26.5 and Xcode 26.6. They checked the original public sign-in pages and the fictional five-tab flow from Page options. This confirms navigation only for the exercised paths. No authenticated account, device, delivery, model or provider acceptance follows.
- The two older local unsigned packages and the generator agree on com.tailoredagents.workspace, version 1.1.0 build 2 and iOS 17 minimum. Neither archive includes a provisioning profile or code signature. These files cannot establish the live listing, Apple team, distribution method, entitlement set or next build number. Check those against the developer account before any signed build. No account, certificate or profile changes were made.
- Authenticated employee acceptance, physical device permissions and lock testing, live providers, paid model calls, real delivery and physical build 4 checks remain open. No publication or backend rollout is part of this check.
