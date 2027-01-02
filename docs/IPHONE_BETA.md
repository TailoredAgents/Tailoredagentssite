# Tailored Agents iPhone beta checklist

January 2, 2027 · [Native coverage](../apps/ios/NATIVE.md) · [Companion build guide](../apps/ios/README.md)

## Build 8 · Voice, reviews and team work

**January 2, 2027 · Internal TestFlight delivery.** Apple marked 1.1.0 (8) Ready to Test. After assignment and refresh, the existing Tailored Agents Internal group showed build 8 as Testing for its two testers alongside builds 7, 6 and 3. No new invitations or public submission occurred. Use a fresh number and archive path for future uploads.

The [device build](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53253554840) and [11 simulator tests](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53253554742) passed on [9d5c967](https://github.com/TailoredAgents/Tailoredagentssite/commit/9d5c967). The signed Release archive used that source with the existing team, Xcode 26.3 and `TA_INTERNAL`. Local policy tests, device compilation, signature, entitlements and matching dSYM checks passed. Apple accepted the internal upload and warned that uploads starting April 2027 require the iOS 27 SDK or later. Provisioning profiles stayed unchanged.

### Phone checks

Update to 1.1.0 (8) in TestFlight. In Vision, tap the phone button in the upper right to start talking. The microphone in the composer still dictates a draft. Check interruption, permission denial, sign-out and response time on the phone. Voice agent availability depends on the [server capability](VISION_VOICE.md). This release did not change server configuration, access grants or push settings.

Use fictional data to check private requests, handoff status, communication receipts, meeting notes and the exact draft review screen. Verify the recipient, attachment version and review outcome without sending a real message. Simulator checks do not establish live delivery, microphone behavior or provider latency.

## Build 7 · One Vision workspace

**Internal TestFlight delivery · January 1, 2027.** Apple processed 1.1.0 (7) from [58c73fe](https://github.com/TailoredAgents/Tailoredagentssite/commit/58c73fe) as Ready to Test. After assignment and a refresh, the existing two-person Tailored Agents Internal group showed build 7 as Testing alongside builds 6 and 3. Update in TestFlight and check for the blue TA Home Screen icon. The internal portrait stays in the center dock only. Installation and live phone acceptance for build 7 remain open.

The Release archive used Xcode 26.3 and `TA_INTERNAL`. Local policies, signature, team, bundle, version, opaque icon, entitlements and matching dSYM checks passed. The upload used TestFlight Internal Only. Provisioning profiles stayed unchanged and push stayed disabled. Apple warned that uploads starting April 2027 require the iOS 27 SDK or later.

**Release dependency.** Confirm that the existing chat route supports `connectIfMissing` before signing. Older servers reject the operation. Never substitute the settings operation `connect`, which can replace background access. A successful read-only setup adds only the existing operations, personal, memory and routines read scopes. It does not authorize messaging, changes, meeting access or background work. A conflict triggers a read of the same conversation. If access remains unavailable, check the existing connection and pending work before changing anything.

**Why build 6 could appear disconnected.** A workspace login and a Dashboard assistant connection are different. A desktop-only connection does not cover the iPhone login. With no valid phone or shared connection, the server returns no connection and disables voice. Build 6 hid text entry and offered a web shortcut to the same assistant. Other causes include workspace configuration, role, a pause, insufficient allowance or a managed thread. Check the phone’s actual state before attributing an individual incident.

### Native coverage and remaining work

| Workflow | In the native candidate | Remaining dashboard path |
| --- | --- | --- |
| Chat and voice | New and existing chats, explicit read-only setup, protected drafts, interruptible spoken replies and dictation. Voice turns use the same history and cannot call tools. | Advanced access settings, allowance management and managed analysis. Voice waits for a complete response. |
| Context and files | Recent title search, thread history, selected meeting text, citation links, selected documents, upload, download and system share. | Older history, specialist analysis and source management. |
| My Work and requests | Plans, status, activity links, pause, stop, answer a clarification and confirm resume. | Private requests, team handoffs, delegated approvals and recurring work controls. |
| Review and action | Open the relevant review, inspect status and available email recipients, subject, text, attachment hashes and version. | Edit, verify exact sender and envelope, approve or reject in the existing review flow. A preview never approves an action. |
| Employee modules | Personal Home, team Inbox, Mail entry inside Inbox, Sales evidence and receipts, calendar, meeting and permitted record summaries. | Mailbox operations, communication delivery, bookings, detailed records and administration. Finance requires server authorization. |

Compare [native chat](../apps/ios/TailoredAgents/NativeVision.swift), [work and history](../apps/ios/TailoredAgents/VisionLibrary.swift), [access and replies](../apps/ios/TailoredAgents/VisionAccess.swift) and [contracts](../apps/ios/TailoredAgents/NativeContracts.swift) against [web chat](../components/assistant-chat.tsx), [inline reviews](../lib/assistant/inline-review.ts) and [the chat endpoint](../app/api/assistant/chat/route.ts). This snapshot supersedes older coverage notes for these flows. Next, verify exact review versions and recipients natively, then private requests and handoffs, then the remaining record and booking workflows. Preserve existing approval and role checks at each step.

### Verification record

The [native device build and policy tests](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53238097000) passed for 58c73fe. The unsigned Release IPA identifies com.tailoredagents.workspace 1.1.0 (7). Its compiled 120-pixel icon is opaque. The binary contains the create-only operation and excludes the earlier chat shortcut and debug dialogue flags.

[Server revision f2a469e](https://github.com/TailoredAgents/Tailoredagentssite/commit/f2a469e) passed ten local mobile tests and four focused tests on disposable PostgreSQL, including overlapping requests, paused access, changed membership, a concurrent shared connection, queued work and an enabled routine. The original setup path failed both new concurrency tests before the guard was added. Lint, typecheck, local production compilation and the [scripted Vision rehearsal](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53238431207) passed. All five services reported this revision live by 9:56 PM Eastern. Web health returned 200. A preview root request returned 502 during rollout and the follow-up returned its expected 404. No live connection was created during verification.

[All six simulator tests](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53238097021) passed on iPhone 17 Pro with iOS 26.5 at 58c73fe, including the concurrent connection, scripted two-turn interruption, fresh and existing chat, measured system speech output and fallback, Mail, owner sign-out and member relaunch. The earlier icon-only run missed the keyboard control, and dc82590 missed the sign-out confirmation. Both flows passed on the final candidate. Home, empty chat, existing chat and synthetic ring screenshots were inspected. The scripted test duration does not measure live speech latency. Signed installation, physical microphone and live account acceptance remain open.

At 9:58 PM Eastern, the normal 9:55 and 9:56 CRM imports had completed. All 52 scheduled groups remained in rotation with none more than five minutes overdue and no pending charges. Render showed no error-level entries between full cutover and that check.

### Phone acceptance

1. On the authorized signing Mac, verify the workspace listing and unused build number, archive from the verified source with `TA_INTERNAL_FLAGS=TA_INTERNAL` to a new path and retain the original build 6 archive. Use the existing internal distribution route only after release clearance.
2. Check the installed version and blue icon. Open Vision from the center. A valid connection should go straight to chat. A disconnected eligible employee should see **Connect Vision**. Cancel must leave access unchanged. Use a fictional employee for setup testing. Verify a shared or paused connection stays intact and no second setup is needed.
3. Confirm text entry and **Talk to Vision** in both a new and an existing ordinary chat. Check on-device permission prompts, ring response, pause, interruption, screen lock, sign-out and relaunch. Use the scripted fictional conversation for turn tests. Avoid live model calls or external sends during verification.
4. Switch from fictional owner to member and viewer. Verify no prior previews, protected drafts, audio or restricted modules appear. Check large type, VoiceOver, Mail return and recovery from a dropped response. Verify a paused task and a clarification against fictional work before accepting resumption on a phone.

**Archive record.** Build 7 is taken. The command below records the internal archive at 58c73fe with local signing settings. Server revisions f2a469e and b0dcf20 have the identical iOS tree and both web deployments reported success. The chat route supports `connectIfMissing` in both revisions. Use a fresh number and archive path for each future upload. Keep the neutral V in public releases.

```sh
xcodebuild -project apps/ios/TailoredAgents.xcodeproj -scheme TailoredAgents \
  -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$HOME/Library/Developer/Xcode/Archives/TailoredAgents-1.1.0-7.xcarchive" \
  TA_INTERNAL_FLAGS=TA_INTERNAL archive
```

## Build 6 · Conversation first

Build 6 replaces the build 5 chat layout. Vision opens a new conversation from the center dock, with the upper-left sidebar button linking to history, work, files and activity. The internal portrait appears only in the bottom bar. The public Release configuration keeps the plain V. Tap **Talk to Vision** for the full-screen ring. The regular keyboard, reviewed dictation, file selection, confirmed sends and read-aloud are independent of automatic voice.

**Evidence** [App source 8fafae4](https://github.com/TailoredAgents/Tailoredagentssite/commit/8fafae4) passed [device compilation and policy tests](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53229362374). The inspected unsigned Release IPA was version 1.1.0 build 6 for iOS 17+, without a profile, signature or debug dialogue fixture. [Five UI tests](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53229362356) passed on iPhone 17 Pro, iOS 26.5. They covered launch, Mail inside Inbox, account separation and relaunch, system speech mixer output, no-output fallback and scripted two-turn interruption. The fictional screenshots show the entry page, existing chat, standalone ring and Home. The ring screenshot uses a synthetic playback signal. The tests did not use a hardware microphone or measure model latency. The earlier simulator run at 2fe0b31 exposed an ambiguous history selector. The Intel fallback also timed out. Use the corrected source above.

### Internal TestFlight delivery · January 1, 2027

Apple processed 1.1.0 (6) as Ready to Test. After assignment, the existing Tailored Agents Internal group showed builds 6 and 3 as Testing for its two members. In TestFlight, update Tailored Agents and confirm 1.1.0 (6) before the phone checks below. Installation, microphone behavior, account eligibility and live latency remain unverified.

The signed archive used source `8fafae4`, Xcode 26.3, the existing workspace profile and `TA_INTERNAL`. Local policy tests, signature, entitlements, matching dSYM UUID and DWARF checks passed. The upload used TestFlight Internal Only. The installed profiles were unchanged. No invitations or public submission were made. Apple warned that uploads starting April 2027 require the iOS 27 SDK or later.

### Internal archive · Build 6 record

Build 6 is taken on the existing Tailored Agents workspace listing, Apple ID 6855269916. The command below records that archive. For future releases, verify an unused build number and a fresh archive path. Check out the verified source on the authorized signing Mac. Use the existing approved identity, team, matching profile and supported Xcode for that listing. The hosted unsigned package is compile evidence only. Do not reuse it as an archive. Stop if signing assets, the team or the listing do not match. Do not change provisioning or invite users.

```sh
xcodebuild -project apps/ios/TailoredAgents.xcodeproj -scheme TailoredAgents \
  -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$HOME/Library/Developer/Xcode/Archives/TailoredAgents-1.1.0-6.xcarchive" \
  TA_INTERNAL_FLAGS=TA_INTERNAL archive
```

Supply the existing local signing settings. Inspect the archive for `com.tailoredagents.workspace`, the verified team, version, entitlements, signature and the internal compilation condition. Use TestFlight Internal Only for the existing TA group after upload approval. Keep public builds free of the internal flag. No new employee or developer access is required.

### Voice availability and privacy

Build 6 checks for a separate conversation-only capability on the existing authenticated chat endpoint. Without it, use the keyboard, reviewed microphone draft or **Read reply** on a completed turn. Never substitute a normal typed send for an automatic voice turn. Regular chat can take actions with existing permissions after confirmation. A voice session requires an eligible account, existing budget, on-device speech support, explicit start and microphone and speech access.

A pause after speech submits text to the same thread. The transcript and answer become normal chat history. Responses play through system speech and listening resumes after playback. The microphone stops during the request and playback. Tap the ring to interrupt a reply and take the next turn. Pause or close to stop. Unconfirmed requests require a fresh server check. A request already received by the server may still complete. The ring uses measured microphone and mixer levels, with a state-driven animation while waiting. Reduce Motion freezes it. There is no background listening, audio upload, simultaneous listening over replies or streaming model audio.

### Phone checks

1. Cold launch and sign in to the TA workspace. Check Home, Inbox with Mail inside, Vision, Sales and More. Tap the center face. Verify black chat, starter prompts, history, a readable composer and no face in chat or the ring. Verify small-screen keyboard, VoiceOver, large text and Reduce Motion.
2. With fictional data, play a saved reply, interrupt, disconnect headphones and deny microphone access. Reading and typing should remain usable. Switch apps, lock, sign out, relaunch and switch owner to member. No audio should restart and no previous previews, drafts or ungranted controls should be visible. Repeat the role and Sales checks below.
3. With an isolated model fixture only, start voice and say “I’m preparing a handoff for Jeffrey. Give me one plain-English sentence confirming review the sample Tuesday at 2 Eastern and leave it unsent.” Then say “Move it to Thursday at 3 and shorten it.” Verify one thread, Jeffrey, the revised time and unsent status. Check that silence submits nothing, interruptions leave no old speech and no business record or outbound message is created. Time the gap from the end of speech to first audible reply. Live model testing and hardware acceptance remain separate.

### Server verification

[2892d0a](https://github.com/TailoredAgents/Tailoredagentssite/commit/2892d0a) adds the scoped voice operation. Nine local tests passed, including an authenticated fictional correction, cross-account denial, interruption before reply persistence, duplicate suppression and refusal of attempted function output. The provider, grant, scheduling and storage were simulated. The in-process turns took 6 ms and 4 ms in one run. These timings exclude device audio, network and model time. Local TypeScript, targeted Oxlint, the scripted OpenClaw probe and the production Next.js build with webpack passed.

All five existing Render services were live on that revision by 8:36 PM Eastern on January 1. Web health returned 200 and an anonymous chat read returned 401 with private no-store caching. [Hosted Vision rehearsal](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53229965212) passed. No permission change, migration or provider request was part of the release checks. Check an authorized eligible phone separately for the capability and real audio.

## Build 5 · Historical verification

Build 5 was an intermediate beta candidate. Build 4 remains a separate navigation-only option at [6270dd8](https://github.com/TailoredAgents/Tailoredagentssite/commit/6270dd8) with [device build](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53219872469) and [three simulator checks](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53219872421) passed. Both builds need owner signing before installation. The illustration is compiled only in Debug or with `TA_INTERNAL`. Default Release retains the plain V. The ring and audio controls work with either design.

**Verified source [3be6183](https://github.com/TailoredAgents/Tailoredagentssite/commit/3be6183).** The [device build and policy checks](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53223519277) passed. Inspection confirmed 1.1.0 (5), the workspace bundle, voice playback and the absence of a provisioning profile, signature and debug test controls. [Four simulator checks](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53223519282) passed on iPhone 17 Pro, iOS 26.5. They exercised native launch, navigation geometry, Mail return and form retention, role-based screens, background restoration, sign-out, speech interruption, system speech mixer output and fallback for missing audio. The public sign-in tests did not submit credentials. The signed-in navigation tests used fictional identities. The system speech check measured the mixer signal, without judging how it sounds. The synthetic two-turn policy check did not invoke a live assistant.

### On the signing Mac

After authorization, check the current train for an unused build number. With the existing signing identity, team and provisioning settings for `com.tailoredagents.workspace`, use the signed Release archive process that worked for build 3. Add `TA_INTERNAL_FLAGS=TA_INTERNAL` to the **internal** archive command for 1.1.0 (5). Pass this as an Xcode build setting. Run the following from the repository root with the existing local signing configuration.

```sh
xcodebuild -project apps/ios/TailoredAgents.xcodeproj -scheme TailoredAgents \
  -configuration Release -destination 'generic/platform=iOS' \
  -archivePath "$HOME/Library/Developer/Xcode/Archives/TailoredAgents-1.1.0-5.xcarchive" \
  TA_INTERNAL_FLAGS=TA_INTERNAL archive
```

Supply the Mac’s existing approved signing settings locally. Stop if unavailable or the archive path is already occupied. Do not enable provisioning updates. Inspect build settings for `TA_INTERNAL`, confirm the correct bundle, team, signature, UUIDs, entitlements and unused version. Follow the authorized internal distribution steps below for **build 5**. Use TestFlight Internal Only with the existing TA group, never Edith. Leave the flag unset in any public configuration.

### On the phone

1. Repeat the navigation and privacy checks below for build 5. Verify the center portrait has a visible forehead gem and the accessible Vision label. Open Vision and tap the larger artwork for a new conversation, or use the waveform in an existing chat.
2. Use fictional data only. Read an existing completed reply with **Read reply**. Listen for pauses. The ring should contract through silence, expand with sound and settle at completion. Tap the ring or **Stop speaking** to interrupt. No microphone permission is needed for playback. Repeat with Reduce Motion, VoiceOver, the keyboard up, a headset disconnect, app switch, lock and sign-out. No previous audio should resume.
3. Tap the microphone explicitly. Review the on-device transcript, add it to the draft or discard it. Check a denied permission and a failed audio route leave typing and reading available. Do not send a live request for testing. Test a two-turn exchange only against a separately authorized isolated fixture. With **Read new replies aloud** enabled, only the current request’s completed response may play. Verify stopping playback leaves the thread intact. Stopping a pending server request requires confirmation and cannot undo an action already underway.
4. Release excludes debug accounts and test samples. Simulator tests use a local amplitude-modulated signal for interruption and a fictional sentence for the device voice check. Hardware audio, the installed voice, successful real login, live model quality and production response time require separate observation.

### Voice boundary

Vision uses the existing on-device dictation tap, the same conversation IDs and explicit send confirmation. System speech buffers feed an in-memory player and an [output tap](https://developer.apple.com/documentation/avfaudio/avaudionode/). Input and playback levels use separate short-lived RMS envelopes with fast attack and slower release. Listening and speaking have measured energy. Thinking is state-driven. Reduce Motion freezes the ring. No audio upload, persistent audio or new model route was added.

EDITH’s continuous live conversation uses a separate real-time audio transport. Vision’s existing chat endpoint accepts text and returns turn state. For lower latency, a separately reviewed server change could stream updates for the caller’s own authorized turn with cancellation and reconnect by request ID. Keep the current session, grant checks and budgets. Continuous duplex voice would also need an approved audio transport and explicit consent. No such service is activated by this work.

## Build 4 handoff

Austin reported a physical installation after his internal invitation on January 1. The installed app opened the Vision and Mail tab bar, consistent with the older shell. The exact installed build was not read from the phone. The corrected build requires a new signed archive.

1. Use source `6270dd8` only for the navigation-only build on the authorized Mac. Check the current TestFlight train before archiving, and stop if 1.1.0 (4) has already been used. Open `apps/ios/TailoredAgents.xcodeproj`, scheme `TailoredAgents`, Release, Any iOS Device. Use the existing team for `com.tailoredagents.workspace`, Apple ID `6855269916`. Leave Edith, credentials, capabilities and push untouched.
2. Verify the signature, version, provisioning, dSYM UUIDs and SDK on the new archive. With separate upload authorization, choose **TestFlight Internal Only** in Organizer. After processing and compliance checks, verify build 4 is available to Austin’s existing group. No new invitations or public submission are needed for this check.
3. Save unsent work before updating. Confirm **Tailored Agents 1.1.0 (4)** in TestFlight. Stop if the phone would remove an existing installation. Build 3 retains the old launch experience.

## Austin’s build 4 check

1. Cold launch with a valid session, or complete Vision sign-in. Home should appear automatically with no Vision/Mail tab bar. Confirm the name and role. Stop on a wrong identity or unexpected data.
2. In an isolated fictional workspace, open Inbox → Mail, close with × and check that Inbox is retained. Tap the raised V for Vision history. Compare accepted overall with confirmed deliveries in seven days on Sales when available. Neither count means a conversation or booking. Open More → Team calendar.
3. Follow the role and sign-out checks below using separate fictional accounts. Report build, iOS version, first failing step and sanitized error text. Do not send, call, book, upload, approve or run a model. Keep customer records, codes and invitation links out of reports.

TestFlight has no built-in fictional mode. The simulator fixture requires a Debug build. If an isolated workspace is unavailable, limit demo testing to launch and the sign-in boundary. Do not create test records in production.

## Release evidence

- **Build reconciliation.** [Release commit d1a0c11](https://github.com/TailoredAgents/Tailoredagentssite/commit/d1a0c1167bb840e51feb89bc744df297a2fbaed7) records the upload. All 16 Swift files under `apps/ios` match the tested `196e7a3` sources. The [separate unsigned CI build](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53217039191) has the workspace ID, version 1.1.0 (3), iOS 17 minimum, native menu and iOS 18.5 SDK. It is distinct from the owner’s signed archive. No archive-to-commit attestation was available for an independent exact source check.

- **January 1, 2027 · TestFlight acceptance.** Apple completed the internal-only upload of Tailored Agents 1.1.0 (3). [TestFlight](https://appstoreconnect.apple.com/apps/6855269916/testflight) showed both builds as Internal and Ready to Test. Build 3 cleared compliance automatically and had no missing-symbol warning. Apple warned that uploads starting April 2027 require the iOS 27 SDK or later. Use build 3 for the native workspace. No tester invitation or public release occurred.
- **January 1, 2027 · Export compliance and native build 3.** The owner approved the declaration for both builds after review of Apple system cryptography and linked frameworks. App Store Connect showed internal build 2 as Ready to Test after the answer was saved. The [TestFlight build settings](../apps/ios/README.md#testflight-builds) include the declaration from 1.1.0 (3) onward. The signed Release archive passed signature verification, matching executable and dSYM UUIDs, and DWARF verification. Push was disabled. The local policy suite and both iPhone simulator tests passed, covering public sign-in screens and a fictional native workspace. Physical device acceptance remains open.
- **January 1, 2027 · Initial internal upload.** The account holder registered `com.tailoredagents.workspace` separately from Edith. The Tailored Agents record initially showed 1.1.0 (2) as Internal with Missing Compliance. The upload used the older companion from the Mac at `2b2c883`, before the native workspace was present locally. Apple reported missing symbols and an upcoming SDK requirement.
- **Local symbol verification.** A fresh unsigned Release archive of the updated native project had matching arm64 app and dSYM UUIDs. `xcrun dwarfdump --verify` passed. The [packaging check](../apps/ios/README.md#release-symbols) also passed locally. No replacement build was uploaded. Build 2 retains its original symbol warning.
- [Unsigned device package](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53198385877) and [both simulator tests](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53198385927) passed on source `196e7a3`. The release IPA is unsigned. The simulator used fictional data and public sign-in screens. Neither result grants a signing identity or makes the archive installable.
- The earlier unsigned packages used `com.tailoredagents.workspace`, version 1.1.0, build 2, minimum iOS 17. Confirm the signing team and preserve local work before replacing a personal installation.
- GitHub deployment 9012011222 reported success for tailored-agents-web at [aec2e3c](https://github.com/TailoredAgents/Tailoredagentssite/commit/aec2e3cc5aa084e10d021e523365bef9765538cf) at 21:00:56 UTC. That revision contains the identical mobile handler and projection from 5434c73. No new deployment is proposed.
- An anonymous HTTPS GET to `/api/mobile/v1?view=profile` on the www origin returned HTTP 401, JSON and `private, no-store`. This confirms the access boundary at the time of the check. It does not identify the deployed commit or establish signed-in data coverage.

## Smallest server step

1. Start with **no deployment**. If later releases change the handler, compare it with the verified projection in `5434c73`. Confirm that the target environment already runs the required CRM schema and first-party Mail sign-in. Use the regular web release owner’s schedule and leave Outreach, Social Opportunities, Vision workers, cron and provider settings alone.
2. On an approved isolated instance with fictional accounts, exercise the mobile profile, Home and Inbox. Verify the profile against the active membership. Compare scoped data with the same employee’s dashboard. Repeat after suspension, role change and logout. Confirm an unavailable section reports partial data. Inbox discovery and recurring calendar maintenance can run through the existing read services, so avoid production test records.
3. Only if the handler is missing or stale, propose the web service alone at a reviewed revision containing `app/api/mobile/v1/route.ts` and `lib/mobile/inbox.ts`. No new database migration, secret, provider, new grant, budget or worker is required by those files. Review any pending unrelated migrations or retention work before a release. Do not release a broad main snapshot for this check.
4. On failure, use the full Vision view. Withhold beta distribution and investigate the affected route. Coordinate any web rollback with the release owner so later unrelated changes remain intact.

## Session and isolation checks

Run `node node_modules/vitest/vitest.mjs run --no-cache lib/mobile` from the repository root. Eight tests passed locally. The session test uses the real dashboard sign-in, Mail plugin, Better Auth cookies, profile, Inbox projection and sign-out handlers in process. User storage, membership rows, conversation records and the Mail endpoint are fictional. It does not connect to PostgreSQL or a provider.

- The WebKit sign-in exchanges credentials with the existing dashboard. Native requests accept a single host-only, Secure, HttpOnly `__Secure-better-auth.session_token` for `www.tailoredagents.com` at path `/`. The native client requires matching device-only Keychain and current WebKit values. It never uses the Mail website’s cookie or a provider key.
- The server checks the session, Mail identity grant in Mail mode and current active workspace membership. The profile includes a finance navigation hint. Finance and agreements independently enforce access on the server. The existing Sales endpoint continues to authorize its own reads. Never infer grants from job titles.
- The native sign-out calls `POST /api/auth/sign-out` with the dashboard origin. In Mail mode the route attempts grant revocation and Better Auth ends the local dashboard session. The app clears the matching dashboard cookie and native state and starts the existing push revocation path. A Mail outage can delay remote cleanup. Standalone Mail retains separate sign-in. Never capture tokens or private records in device evidence.

## Apple identity gate

The initial access check below predates the account holder’s registration and signed uploads. The workspace now has its own TestFlight record. Do not repeat registration. Recheck signing access before any future archive.

The earlier check below records the Admin view before registration. The later account holder upload above supersedes the missing identifier and app record findings. Recheck the signing context and build number for each subsequent upload.

**January 1 read-only check.** The signed-in App Store Connect Admin had All Apps access under one provider. Its only visible record was Edith by Tailored Agents, iOS 1.0 in Prepare for Submission with active internal TestFlight builds. Its bundle differs from `com.tailoredagents.workspace`. Keep Edith and its beta groups separate. No workspace record appeared, and the new-app selector did not offer the workspace bundle. The form was canceled. This does not establish identifier availability or identify the team that signed the earlier personal installation.

Apple Developer could not find a matching team for this login. [App Store Connect access can differ from developer team membership](https://developer.apple.com/help/account/access/roles/). The intended Account Holder should check the membership and identifier below first. If missing, obtain approval before [registering the exact explicit ID](https://developer.apple.com/help/account/identifiers/register-an-app-id/) or [creating a separate app record](https://developer.apple.com/help/app-store-connect/create-an-app-record/add-a-new-app/) for TestFlight. No account changes, signing or upload occurred.

- [ ] In [Apple Developer](https://developer.apple.com/account/), read the selected membership’s legal team name, Team ID and active status. In Certificates, Identifiers & Profiles → Identifiers, find the exact explicit App ID. Compare its bundle and enabled capabilities with the intended app. Do not register or edit an identifier.
- [ ] In [App Store Connect](https://appstoreconnect.apple.com/apps), select the corresponding provider. Check Apps → intended app → App Information for its name, numeric Apple ID and [bundle ID](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/). Record the latest live version, highest build for the proposed version, distribution method, existing tester groups and automatic distribution settings. Check the current operator’s existing app access. If the listing is unrelated, missing or on another team, stop before signing.
- [ ] On the authorized Mac, verify an existing valid signing identity, private key availability and matching unexpired profile locally. Compare the team, application identifier, entitlements and device eligibility with the chosen route. Never request or export private keys, passwords, recovery codes or provisioning files into chat. Keep push disabled for the first beta unless the matching entitlement and APNs route are separately approved.

## Austin first

Obtain separate approval for signing and the chosen delivery action. Use only an existing authorized route.

1. For direct development installation, verify Austin’s phone is already eligible under the [development profile](https://developer.apple.com/help/account/provisioning-profiles/create-a-development-provisioning-profile/). Use the verified team, explicit identifier and existing profile in Xcode with manual signing. Keep automatic provisioning changes off. Build for that device from verified sources. Inspect the resulting signature, team, bundle, entitlements and embedded profile before installing using Xcode Devices and Simulators with Austin’s consent. Preserve the original installation and any unsent work. Stop if installation would require removing the old app, registering a new device or changing signing assets.
2. For TestFlight, first confirm Austin already has eligible [internal access](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/). Choose an unused build number for the verified release train and use a currently supported Xcode version. Archive Release for iOS with existing approved distribution assets. Inspect and validate the archive. Review automatic distribution before any [upload](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/). Only after upload authorization, wait for processing, resolve applicable compliance questions with the owner and select only the approved internal group. Austin installs through TestFlight. Do not submit an App Store release.
3. Alex is independent of Austin’s installation. If later approved, use a build eligible for external testing, an internal group followed by a private external group, approved reviewer instructions and fictional review access. Obtain [TestFlight App Review](https://developer.apple.com/help/app-store-connect/test-a-beta-version/invite-external-testers/) for the first external build. Only after approval and explicit invitation authorization, invite Alex by name and email. Keep public links off and do not grant App Store Connect or employee access.

## Physical acceptance with isolated data

Record device model, iOS, build, role, observed result and any defect. Build 4 checks remain unverified on physical hardware.

- [ ] Cold launch and sign-in to the fictional workspace open native Home automatically. The raised center VISION control opens native chat history directly. Tab switches preserve the intended thread.
- [ ] With a synthetic outreach member, compare assigned work and authorized thread previews. Confirm Finance, Agreements, hidden mailboxes, provider configuration and ungranted actions are absent. Test direct unauthorized reads. Repeat as a fictional owner with distinct records. Verify the owner sees only the intended additional permissions.
- [ ] Use isolated Sales fixtures with different accepted and confirmed counts. Verify accepted requests, confirmed deliveries over seven days, a reply and a booked meeting remain distinct. Verify blocked or unverified requesters never appear as qualified. No real collection, handoff, calls or texts.
- [ ] Sign out from an owner Inbox thread. Check the app switcher, terminate and reopen. The previous preview must be absent before and after signing in as the member. Verify the old session fails, the member sees no previous account draft, and revoking the active grant blocks further reads. Check the separate Mail session independently.
- [ ] Test offline launch, interrupted draft recovery with the original request ID, denied microphone, local dictation without sending, lock and unlock, VoiceOver, large text, photo and file selection and protected sharing. Use synthetic files only. Real APNs, paid models and customer communications require separate acceptance.
