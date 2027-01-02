# Employee assistant release and remaining activation

November 10, 2026. Recommendations 1–5 are implemented in the repository and locally verified. Production activation is partial: independent sign-out-surviving access and enhanced email require the separately deployed Mail service. Native push requires Apple enrollment/signing/device acceptance. Do not mark those gates complete based on the website deploy.

## January 1, 2027 · iPhone conversation capability

The iPhone client requires an explicit start and sends one transcript at a time to the existing authenticated chat route. Voice uses the same thread history, grant, shared chat rate limit, model ledger and allowance. Audio stays on the phone. The server accepts no attachments or action options on a voice turn, omits tools and refuses unexpected function output. The reply is saved in chat. Action requests require a separate regular chat submission. No new grant, migration, provider, model or budget is required.

Deploy the chat handler and runner together. Older clients ignore the optional capability and clients on an older server keep typing, dictation and read-aloud. Keep the same request identifier when checking a lost response. An interrupted request may already have reached the provider. Preserve receipts. For rollback, withdraw the capability first and let the existing worker settle in-flight turns.

The local mobile suite covers a fictional authenticated two-turn correction with simulated storage, grant and provider responses. Check the [iPhone acceptance list](IPHONE_BETA.md) separately for signed-device audio, role isolation and latency. No live conversation or model acceptance follows from the fixture.

## Shipped code

| Area | Commit | Evidence and current limit |
| --- | --- | --- |
| Work feed and opted-in employee SMS | `a0d779d` | Private feed, verified number, quiet hours, capped/coalesced alerts, signed provider receipts; Austin receipt/link verified below; other employees still need opt-in/acceptance |
| Background delegation | `967e84b` | Explicit scoped 30-day authority, revocation and Mail authentication; website flag stays off pending partner's Mail release |
| Durable assignments | `2cb6b61`, `8a31ca0` | Saved plans/checkpoints, input and exact review, pause/resume/stop, assignment ceilings within shared allowance |
| iPhone push preparation | `714274e` | Server/device binding, token rotation and SMS fallback tests; new Swift has not been built/tested on macOS or a signed device |
| Documents | `cbd33f8` | Bounded uploads, private extraction, citations, downloadable PDF/DOCX/CSV/XLSX; source access/deletion invalidation |
| Company knowledge | `9fb910d` | Versioned drafts, deliberate publication, permissioned retrieval, correction/withdrawal |
| Proactive work | `99a8502` | Opt-in templates, current-source checks, quiet notifications, deduplicated bounded runs |
| Chat communication | `768a08b` | Reply/reply-all, generated attachments, edit/reapproval, receipt checks, short editable voice dictation |

The collaborator's `ac9a8c3` workspace redesign is preserved. The current company spending mode is uncapped by Austin's explicit selection in Settings → Models & usage; API usage is still billed. Migration 0062 preserves existing limits by default and does not opt companies in. Explicit legacy assignment and routine limits still apply. See [model and spending policy](ASSISTANT_MODEL_POLICY.md). Website Builder, SEO, meetings and carrier charges remain separate. External applications and custom client system/workflow programming remain deferred.

## Initial live observations — before the later model release

- Render web service `srv-db6hod8473hc739q2uo0` was observed live at `99a850270cb334cbfb45fc16747c92e218c3e998` during the initial audit. Website migrations through 0060 were installed; the document routine-source column was present.
- The production database contained a $25 allowance, no assistant usage rows, no assignments and no routines at that audit. No customer content or secret values were read for the audit.
- OpenAI, CRM Mail, Twilio and shared cron credentials were present. Twilio SMS was enabled. Independent background and APNs flags were unset, meaning those features were not activated. Ordinary notification SMS remained available only after each employee's own phone verification and opt-in.
- Render cron `crn-dbaggnjncjis73dgadhg` was at `99a8502`, scheduled every five minutes. Its scheduled 7:25 PM Eastern run succeeded. It invokes the shared reporting route that advances assistant work; that success alone did not previously prove the assistant subworker succeeded. This release adds explicit assistant log counts and propagates assistant failure to the scheduled job's outcome.
- Austin's live Assistant settings loaded with the shared allowance, existing reviewed access, employee phone verification and the explicit notice that native push is not activated. No preferences, permissions or real messages were changed during this check.
- After the communication push, the live website displayed **Voice note** in Chat. Public health returned HTTP 200; the new private dictation and review routes returned HTTP 401 with `private, no-store` without authentication. These are deployment/authentication smoke checks, not paid-provider or Mail delivery acceptance.
- The connected Operations plugin requested reauthentication. Cloudflare CLI and browser were signed out; Austin confirmed only his partner has the login. No Cloudflare release/version or real provider delivery is claimed.

## Final website verification

The implementation release `f8c142ab26a844fa925452ca6ecafa34395fe6c1` completed Render deployment `dep-dbprgqtg1s2s7395nfd0`; the deployment log recorded the service live at **November 10, 2026, 7:38:26 PM Eastern**. A read-only query in that exact running instance confirmed migration `0061_assistant_dictation.sql`, the dictation table, the unchanged 25,000,000-microdollar ($25) company allowance, an empty assistant queue and no employee SMS preference records. Public health returned 200; unauthenticated review/dictation requests returned 401 with private/no-store caching.

The recovery cron also deployed `f8c142a` in `dep-dbprgrdg1s2s7395ngf0` and retained its five-minute schedule. Its scheduled 7:40 PM Eastern run logged `Assistant: 0 checked; 0 need review.` at 7:40:31 PM and finished successfully at 7:40:34 PM. This confirms the current worker can perform an idle cycle; it does not substitute for a real employee assignment or SMS delivery test. The connected Desktop Commander inventory contained only a Windows device; no macOS/Xcode build environment was available. Cloudflare CLI remained unauthenticated. These observations close the website deployment check, not the separate Mail, employee alert or signed-device gates.

## Later model release and spending activation — November 10

`99166c8e00374b68daba395be6f63b874c6d9d96` completed Render deployment `dep-dbprnkks728c738oi440`, recorded live at **7:53:29 PM Eastern**. Authenticated Chat/Settings checks confirmed Models & usage and Austin's saved **No monthly assistant spending cap** after reload. The stored earlier $25 value is not an active cap in that mode. Dashboard review mode and the separate ChatGPT direct-action grant were not changed. This supersedes the earlier $25 observations, not their historical accuracy.

Local model-release checks: 49 focused model/chat/dictation database tests and six desktop/phone journeys passed; full website suite 833 passed/645 environment-dependent skipped, with focused database cases run separately. TypeScript, lint, build and capability inventory passed. These are recorded release results, not a new test run during documentation reconciliation. Synthetic provider coverage does not prove production Astra availability, escalation quality or typical latency. The later harmless live chat/SMS acceptance below does not establish those wider model claims.

## Partner handoff: Mail

From a clean checkout of current `main`, with the partner's existing Cloudflare account that owns `tailored-mail-production`:

```sh
git pull --ff-only origin main
cd apps/mail
npm ci
npx wrangler login
npx wrangler whoami
# Verify account/binding, then export privately using MCP_SETUP.md before applying.
npx wrangler d1 migrations list DB --env production --remote
npx wrangler d1 migrations apply DB --env production --remote
npm run check
npm test
npm run deploy:production
```

Confirm the selected account owns the existing production Worker/database and complete a private production D1 backup using [MCP_SETUP.md](../apps/mail/MCP_SETUP.md) before applying migrations. Never commit the export or credentials. Migration `0039_assistant_background_grants.sql` is additive. Preserve all existing secrets, domains, mailbox grants and sender configuration. Record the resulting Worker version and UTC deployment time. A successful Git push does not deploy this separate Mail Worker.

After the Mail release, verify version-2 compose capabilities using an authenticated permitted mailbox, then a designated employee-to-employee reply-all with a generated file and exact approval. Verify visible recipients, reply headers, file hash and provider receipt; an uncertain outcome must be checked without resending. Do not use a customer as a test destination.

Then enable `ASSISTANT_BACKGROUND_ENABLED=true` on the Render website. Each employee selects their own capabilities and explicitly authorizes 30-day background access. Verify a bounded assignment after sign-out, then pause/revoke and confirm further reads/actions stop. The server flag alone does not opt anyone in.

## Employee rollout

### Live SMS acceptance — November 10, 2026

Austin authorized one verification text and one generic employee assistant alert to his own mobile. The normal Settings flow verified the number using the code he supplied. With completion alerts temporarily enabled, a harmless Chat request completed at **8:07:19 PM Eastern** with `Notification test complete.` The production My work feed reported the notification **delivered**. Austin confirmed both physical receipt and that the SMS link opened his Assistant page. No customer was contacted and no business record was changed by the test request.

After the test, SMS and completion preferences were saved back to their original off state; the phone remains verified. Ongoing alerts require the employee's own opt-in. This closes the real delivery/link check for Austin. Quiet-hours/STOP behavior remains covered by automated checks, not a claim of live carrier testing. It does not close independent background execution, Mail deployment, other employees' rollout or native iPhone push acceptance.

1. Open Dashboard → Assistant → Settings. Confirm reviewed/direct mode and choose only needed capabilities. Models & usage controls company-wide spending; Austin selected uncapped mode, not a per-employee allowance.
2. Verify the employee's own mobile number and explicitly opt into attention/review alerts; completion texts are optional. Check a designated employee alert, its authenticated deep link, delivery receipt, quiet hours and STOP behavior. Austin's real delivery/link check passed as recorded above; other employees must verify their own destinations and preferences.
3. In Chat, upload a private source, ask for a cited brief and download it. In Files, deliberately publish selected guidance only if it should be shared. Confirm another employee cannot see private uploads/chats.
4. In My work, enable only wanted routines with the displayed schedule, scope, per-run/daily limit and notification preference. Templates default paused; no routine was enabled for Austin, Devon or Jeffrey by this release.
5. Review a proposed email inline and test short voice dictation on the actual employee devices. Browser acceptance used synthetic providers and desktop/phone Chromium. Safari/WKWebView microphone behavior still needs physical-device validation.

## Native push gate

The free Apple account remains supported by the normal app build with push disabled. Follow [iPhone push activation](../apps/ios/README.md#optional-assistant-push-not-activated) after paid enrollment: macOS build/policy tests, correct entitlement/APNs environment, signed device receipt and account-bound navigation, sign-out/rotation and fallback checks. SMS remains the practical channel meanwhile. No Apple purchase or automatic enrollment was performed.

## Earlier implementation verification and recovery

Website regression: 826 passed, 638 environment-dependent cases skipped. Separately configured database suites exercised the permission, cost, document, communication, notification and recovery contracts described in the milestone guides. Mail: all 438 tests passed, Svelte check found no errors/warnings and production build passed. Ten desktop/phone journeys passed. The final monitoring correction adds two scheduler cases and verifies uncertain work is reported; all 42 focused chat/scheduler cases pass. Website build, typecheck, lint and capability inventory pass.

Turn off individual feature flags to stop new work. Pause/revoke employee grants rather than deleting receipts. Preserve uncertain model charges/sends and reconcile their existing identifiers; never replay with a new key. Do not roll back applied migrations or force-push shared history. Remaining external activation gates are intentional and must stay visible in the plan.
