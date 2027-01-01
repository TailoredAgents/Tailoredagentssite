# Tailored Agents iPhone beta checklist

January 1, 2027 · [Native coverage](../apps/ios/NATIVE.md) · [Companion build guide](../apps/ios/README.md)

## Release evidence

- [Unsigned device package](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53198385877) and [both simulator tests](https://github.com/TailoredAgents/Tailoredagentssite/actions/runs/53198385927) passed on source `196e7a3`. The release IPA is unsigned. The simulator used fictional data and public sign-in screens. Neither result grants a signing identity or makes the archive installable.
- The checked-in bundle is `com.tailoredagents.workspace`, version 1.1.0, build 2, minimum iOS 17. Both older local packages were unsigned too. The earlier personal installation and the reported live Apple app are separate evidence. Confirm their relationship before choosing an update path.
- GitHub deployment 9012011222 reported success for tailored-agents-web at [aec2e3c](https://github.com/TailoredAgents/Tailoredagentssite/commit/aec2e3cc5aa084e10d021e523365bef9765538cf) at 21:00:56 UTC. That revision contains the identical mobile handler and projection from 5434c73. No new deployment is proposed.
- An anonymous HTTPS GET to `/api/mobile/v1?view=profile` on the www origin returned HTTP 401, JSON and `private, no-store`. This confirms the access boundary at the time of the check. It does not identify the deployed commit or establish signed-in data coverage.

## Smallest server step

1. Start with **no deployment**. If later releases change the handler, compare it with the verified projection in `5434c73`. Confirm that the target environment already runs the required CRM schema and first-party Mail sign-in. Use the regular web release owner’s schedule and leave Outreach, Social Opportunities, Vision workers, cron and provider settings alone.
2. On an approved isolated instance with fictional accounts, exercise the mobile profile, Home and Inbox. Verify the profile against the active membership. Compare scoped data with the same employee’s dashboard. Repeat after suspension, role change and logout. Confirm an unavailable section reports partial data. Inbox discovery and recurring calendar maintenance can run through the existing read services, so avoid production test records.
3. Only if the handler is missing or stale, propose the web service alone at a reviewed revision containing `app/api/mobile/v1/route.ts` and `lib/mobile/inbox.ts`. No new database migration, secret, provider, new grant, budget or worker is required by those files. Review any pending unrelated migrations or retention work before a release. Do not release a broad main snapshot for this check.
4. On failure, exit to the existing companion. Withhold beta distribution and investigate the affected route. Coordinate any web rollback with the release owner so later unrelated changes remain intact.

## Session and isolation checks

Run `node node_modules/vitest/vitest.mjs run --no-cache lib/mobile` from the repository root. Eight tests passed locally. The session test uses the real dashboard sign-in, Mail plugin, Better Auth cookies, profile, Inbox projection and sign-out handlers in process. User storage, membership rows, conversation records and the Mail endpoint are fictional. It does not connect to PostgreSQL or a provider.

- The WebKit sign-in exchanges credentials with the existing dashboard. Native requests accept a single host-only, Secure, HttpOnly `__Secure-better-auth.session_token` for `www.tailoredagents.com` at path `/`. The native client requires matching device-only Keychain and current WebKit values. It never uses the Mail website’s cookie or a provider key.
- The server checks the session, Mail identity grant in Mail mode and current active workspace membership. The profile includes a finance navigation hint. Finance and agreements independently enforce access on the server. The existing Sales endpoint continues to authorize its own reads. Never infer grants from job titles.
- The native sign-out calls `POST /api/auth/sign-out` with the dashboard origin. In Mail mode the route attempts grant revocation and Better Auth ends the local dashboard session. The app clears the matching dashboard cookie and native state and starts the existing push revocation path. A Mail outage can delay remote cleanup. Standalone Mail retains separate sign-in. Never capture tokens or private records in device evidence.

## Apple identity gate

- [ ] In [Apple Developer](https://developer.apple.com/account/), read the selected membership’s legal team name, Team ID and active status. In Certificates, Identifiers & Profiles → Identifiers, find the exact explicit App ID. Compare its bundle and enabled capabilities with the intended app. Do not register or edit an identifier.
- [ ] In [App Store Connect](https://appstoreconnect.apple.com/apps), select the corresponding provider. Check Apps → intended app → App Information for its name, numeric Apple ID and [bundle ID](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/). Record the latest live version, highest build for the proposed version, distribution method, existing tester groups and automatic distribution settings. Check the current operator’s existing app access. If the listing is unrelated, missing or on another team, stop before signing.
- [ ] On the authorized Mac, verify an existing valid signing identity, private key availability and matching unexpired profile locally. Compare the team, application identifier, entitlements and device eligibility with the chosen route. Never request or export private keys, passwords, recovery codes or provisioning files into chat. Keep push disabled for the first beta unless the matching entitlement and APNs route are separately approved.

## Austin first

Obtain separate approval for signing and the chosen delivery action. Use only an existing authorized route.

1. For direct development installation, verify Austin’s phone is already eligible under the [development profile](https://developer.apple.com/help/account/provisioning-profiles/create-a-development-provisioning-profile/). Use the verified team, explicit identifier and existing profile in Xcode with manual signing. Keep automatic provisioning changes off. Build for that device from verified sources. Inspect the resulting signature, team, bundle, entitlements and embedded profile before installing using Xcode Devices and Simulators with Austin’s consent. Preserve the original installation and any unsent work. Stop if installation would require removing the old app, registering a new device or changing signing assets.
2. For TestFlight, first confirm Austin already has eligible [internal access](https://developer.apple.com/help/app-store-connect/test-a-beta-version/add-internal-testers/). Choose an unused build number for the verified release train and use a currently supported Xcode version. Archive Release for iOS with existing approved distribution assets. Inspect and validate the archive. Review automatic distribution before any [upload](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/). Only after upload authorization, wait for processing, resolve applicable compliance questions with the owner and select only the approved internal group. Austin installs through TestFlight. Do not submit an App Store release.
3. Alex is independent of Austin’s installation. If later approved, use a build eligible for external testing, an internal group followed by a private external group, approved reviewer instructions and fictional review access. Obtain [TestFlight App Review](https://developer.apple.com/help/app-store-connect/test-a-beta-version/invite-external-testers/) for the first external build. Only after approval and explicit invitation authorization, invite Alex by name and email. Keep public links off and do not grant App Store Connect or employee access.

## Physical acceptance with isolated data

Record device model, iOS, build, role, observed result and any defect. All items below remain unverified on physical hardware.

- [ ] Cold launch opens the existing Vision companion. Sign in to the fictional workspace. Page options → Native workspace opens Home. The raised center VISION control opens native chat history directly. Tab switches preserve the intended thread.
- [ ] With a synthetic outreach member, compare assigned work and authorized thread previews. Confirm Finance, Agreements, hidden mailboxes, provider configuration and ungranted actions are absent. Test direct unauthorized reads. Repeat as a fictional owner with distinct records. Verify the owner sees only the intended additional permissions.
- [ ] Use isolated Sales fixtures with different accepted and confirmed counts. Verify accepted requests, confirmed deliveries over seven days, a reply and a booked meeting remain distinct. Verify blocked or unverified requesters never appear as qualified. No real collection, handoff, calls or texts.
- [ ] Sign out from an owner Inbox thread. Check the app switcher, terminate and reopen. The previous preview must be absent before and after signing in as the member. Verify the old session fails, the member sees no previous account draft, and revoking the active grant blocks further reads. Check the separate Mail session independently.
- [ ] Test offline launch, interrupted draft recovery with the original request ID, denied microphone, local dictation without sending, lock and unlock, VoiceOver, large text, photo and file selection and protected sharing. Use synthetic files only. Real APNs, paid models and customer communications require separate acceptance.
