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
| Vision | GET and POST /api/assistant/chat, thread history, selected meeting text, existing citations, selected file IDs, local dictation, GET and POST /api/assistant/work for status, activity, pause and stop | Resume, advanced analysis, grants, managed pilots, routines and handoffs stay in full Vision. No new memory store. |
| Draft review | GET /api/assistant/reviews for owner-scoped review, stale flag, recipient, subject, message, attachment hashes and version | Final edit, recipient revalidation and approval stay in full Vision. Never treat a native preview as approval. |
| Files | GET and POST /api/assistant/documents, explicit picker and upload, authenticated download by ID, protected temporary file and system share | Check processing and permissions in the source. No automatic upload retry. |
| Inbox | Mobile inbox view uses the authorized unified conversation service, server search and filters, page-local channels, latest thread history, attachment counts, voicemail labels, related leads and saved unsent draft previews | Full thread for reply, notes, attachment opening, voicemail playback and company callback. Inbox opens full Mail for mailbox operations. No native external send. |
| Sales | GET /api/intelligence active pages, unblocked completed qualifications at the saved threshold, evidence, freshness, hold and sales receipts. Aggregate acceptance and seven-day confirmed deliveries are distinct. Personal due leads and active deals use home. | Full record for assignments, prospect capture, all leads, booking and handoff review. No collection or delivery writes. |
| Calendar and meetings | Mobile calendar day and week projections in Eastern date ranges, local device timestamps, GET /api/meetings for visible records | Full calendar for conflicts and changes. Full meeting for notes and consent-controlled recordings. No new recording workflow. |
| More | Search, first-page client, project, service, partner, agreement and finance summaries, account, lock and appearance | Full records for details. Smart Cards, sites, SEO, outreach, analytics, settings, activity and administration remain dashboard destinations. |
| Push | Existing generic notification, authenticated owner check and validated Vision destination remain in the companion | Disabled in unsigned builds. No physical APNs verification or native stack routing claim. |

Dashboard service reads can perform their existing maintenance, including Inbox discovery and recurring calendar slot preparation. Tests mock those services. No mobile path invokes prospecting controls or a new external communications service.

## Recovery and acceptance

Vision drafts are separated by workspace, employee and thread in device-only Keychain storage. The original thread, request ID, text and selected file IDs are persisted before a submission. An unknown result requires a source refresh. Only an exact replay can reuse that ID. A matching turn clears the pending draft. There is no offline send queue. Recheck the source after uncertain work or file changes. Native attachments are protected and temporary. Test device storage errors, network loss, logout and employee switches with isolated fictional employees.

Run the checked-in policy script, unsigned build and simulator commands in [the companion guide](README.md). The debug-only UI fixture starts at native Home. It checks dock geometry, Mail return, a fictional conversation and Vision history, Sales, role-based navigation, backgrounding and sign-out. Fixture mode rejects all native writes. The separate public sign-in test does not submit a login. For the adapter use `node node_modules/vitest/vitest.mjs run lib/mobile/route.test.ts`.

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
