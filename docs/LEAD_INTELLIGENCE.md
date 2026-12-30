# Social Opportunities

## Local billing change

For a ten-source staffed trial, use [timed observations](SOCIAL_ROLLOUT.md#timed-observations) after migration 0123. The ordinary ongoing switch does not enforce a per-observation ceiling.

See [collection price reconciliation](SOCIAL_ROLLOUT.md#collection-price-reconciliation) for the receipt guard using migration 0120. Keep unresolved reservations and use the same accepted identity for price and dataset checks. Early matching price fields alone cannot establish a final charge. An explicit historical correction is a separate admin operation. No migration replays runs, revises history or activates monitoring.

## Source-level receipt review

See [Source receipts and continuation](SOCIAL_ROLLOUT.md#source-receipts-and-continuation) for migration 0117 and the measured six-group closeout. Quiet confirmations are manual, tied to a source and provider run, and leave the checkpoint unchanged. Older textless overlap is reported separately. The native receipt-only request has a 90-second timeout within the existing 210-second outer deadline. A medium-confidence label supports human review without relaxing outbound gates. No previous authorization is extended.

## Local six-group follow-up

See [Six-group validation](SOCIAL_ROLLOUT.md#six-group-validation) for migration 0116, exact identities, evidence, spending, stop conditions and the private review payload. The completed pair used 85 and 15 minutes. The local six-group option starts at 75 with age bands, verified requester evidence and a fresh check of the exact draft. SMS and automatic sending remain separate and disabled for the trial. Reporting can recheck one accepted run within its existing deadline. No new collection authority follows from a status check. Missing authored text leaves coverage incomplete even when a link preview exists.

## Accepted run timing

The December 30 pilot on `6f5a2a5` recorded a 22.181-second provider run and 288.205 seconds from claim through import. The first status read came before completion. A local change allows an acknowledged adaptive start still running on that read one more status GET after 12 seconds on the same lease. It reserves time for the existing 10.1-second billing check. The scheduling window for this case rises from 30 to 38 seconds. This window limits when the worker begins another step. A network call can finish later.

Verify the same provider ID, one start, one final price, one import and no other queued work delayed before wider rollout. A still-active run keeps its identity and reservation for a later worker pass. Never repeat the start to accelerate settlement. No shared cron frequency change is required.

## Requester refusals and staged comparison · December 30, 2026

Source changes for local review use the existing schema. See [the Pass 69 runbook](SOCIAL_ROLLOUT.md) for the separate comparison file. No core replacement, checkpoint rewrite or permission change is required.

A refusal stays with the original requester or the refusing comment and its identified speaker within that opportunity. The worker projects blocked targets from durable post and comment receipts, including comments outside the current AI context. The contract suppresses score and draft. The review view hides stale drafts. SMS and Grok check the selected speaker independently of the saved score. Different authenticated source IDs can distinguish a separate commenter. Names or ambiguous identities cannot prove that distinction. Novel text and a retracted resolution cannot clear an explicit refusal. No automatic reversal or override control exists. Require a separately verified, auditable reversal before reconsidering the requester. This guard does not infer identity across unrelated threads or platforms. Missing historical text without a stored flag cannot be reconstructed.

Direct opt-outs include requests to stop sending messages, leave the requester alone, stop reaching out and remove the requester from a contact list. Apply the same detector to the post and each comment. Quoted examples and questions alone cannot set a refusal. A repeat observation checks retained wording before replacement, including evidence previously marked false by an older detector. No bulk history rewrite runs. Check any earlier actionable reviews against the source before enabling delivery. These rules match explicit language and cannot establish permission by absence of a refusal.

Grok acceptance and confirmed delivery have separate timing samples. Only version-bound receipts dated between preparation and the current time count toward the delivery delay. There is no new receipt producer. Phone arrival and whether Alex has enough information to respond still require independent verification.

## Adaptive collection and salesperson handoff · December 29, 2026

This section describes source behavior after migrations 0106–0114. Older entries below record earlier releases. Start with [pilot preparation](SOCIAL_ROLLOUT.md) and [provider evidence](SOCIAL_PROVIDER_EVALUATION.md).

### What is blocked

At the December 29 review, [Apify](https://console.apify.com/billing/current-period) showed $19.22 in platform usage against $19 prepaid, a reached custom monthly limit and disabled actors. [Social Opportunities](https://www.tailoredagents.com/dashboard/intelligence) showed $5.24 against its own $50 limit and about $0.19 pending across lanes. The last visible import was December 11 despite worker activity and recent failed runs. The counters have different scopes. The dashboard alone cannot attribute pending costs to individual starts. The production database network policy blocked direct read-only verification and was left unchanged.

1. The account owner handles billing. Check the correct Apify account and actor availability. Never raise an app budget or grant new permissions as a recovery step.
2. In Health and Settings & activity, compare the run identity, creation receipt, charge, errors and history-check time with the provider. Never repeat a possibly paid start. An explicit rejected POST records zero and blocks new starts for administrator review. A timeout, ambiguous response or lost lease retains the reservation. A read error cannot cancel that reservation.
3. After one hour, read-only recovery checks a bounded, ordered actor history and exact group set. Adaptive matches also require the requested depth, whole-hour lookback and charge ceiling. A single match reattaches the provider run. Complete evidence of absence can release the hold only within 24 hours. Multiple matches, pruned or incomplete history and disputed invoices require operator reconciliation against the original account and receipts. Do not clear database rows to force a retry.
4. Read final cost from the authenticated run after the provider settling delay. Unknown prices stay held for repeat GETs on the same run. Failed runs still cost their reported amount. An overage records the actual charge and pauses processing. Admin recovery requires no outstanding collection reservations or active jobs and does not change the cap.

### Pilot controls

- No saved source is grandfathered. First select adaptive scheduling with processing paused. For each proposed pilot group confirm the exact canonical URL, public visibility, documented permission covering the collection method, individual participation rules, explicit paid approval, expiry and priority. Public visibility alone does not grant collection rights. Save the approval reference without secrets. A pause revokes that grant. An expired or revoked approval needs fresh evidence. A private result is excluded and disables the source. A missing privacy signal cannot authorize import.
- Start with one authorized source during staffed hours. Confirm account scope, price ceiling, permitted duration, the receiving teammate, sending number, saved priority, and whether internal SMS is authorized. Leave all other groups unapproved. The existing worker needs its server switch, keys and active workspace. Enable processing only after these checks. An already-enabled workspace may charge on the next eligible tick after source approval.
- Both fixed and adaptive schedules share an initial limit of **three distinct groups and six start attempts**. Switching modes never resets this. At the next due check the worker blocks further starts pending review. A workspace administrator records the evidence reference and explicitly approves continuation. Each additional group still needs independent authorization. Pause processing immediately to stop new spending. Read-only cost recovery can continue.
- Keep $1.50 per Eastern day, at most $50 per month, up to $0.25 reserved room for reviews, up to $0.50 for enabled SMS, and at most $0.50 per scan. These are ceilings and protected room. Actual collection holds vary with batch size and depth. Shared costs divided among groups are only a scheduling estimate. Never infer a provider price from unique post counts.

### How to read a scan

The existing cron leases one active run per workspace. Due groups rotate by due time and previous dispatch. Only compatible depth and whole-hour lookback share an adaptive request. The scheduler limits groups, potential rows and maximum charge together, shrinking batches when allowance is tight. Check the overdue count before adding sources. Saving up to 1,000 groups says nothing about attainable cadence. The fixed schedule is retained for compatibility.

The initial staffed interval is 9 AM to 6 PM Eastern daily. Fast starts at 10 minutes for ranked core groups and 15 for others, standard at 60 and slow at 180. Ten-minute core due times round down to the minute to absorb worker jitter. Coverage always uses the actual dispatch timestamp. The worker can check an acknowledged running adaptive job again after four seconds and wait briefly for its final charge. These are reads of the same run. If still running, the next worker must finish it. In the trailing week three useful matches can promote a group to 15 minutes. A recorded conversation or stronger sales outcome can promote it to 10. Off-hours intervals are 60, 180 or 360 minutes. Sustained low yield or high estimated cost can slow polling after six covered scans. Repeated empty reads back off without declaring the source quiet. Fast sources begin with extra depth. Recent peak rows and clipping raise depth from 8 through 16, 32, 64 and 100. A cleanly clipped group can come due within five minutes for a deeper scan. A provider cap or uncertain receipt cannot trigger that acceleration.

Adaptive starts request a 30-minute initial window. Subsequent windows use the last covered scan start minus two minutes, with five minutes of execution slack before rounding up to whole hours. Memo23 can return the full hour repeatedly. Local deduplication saves review cost but cannot undo provider charges. When the requested recovery window exceeds 48 hours including overlap and startup slack, the next eligible dispatch uses a fresh 30-minute monitoring window. It still requires active permission, pilot capacity, budget and no unresolved paid start. The old covered checkpoint stays in place. The new boundary is saved separately in the same transaction as the reservation. Each restart records the unverified interval from the old boundary to the new one on that group’s run receipt. Health shows a lifetime count and the latest interval. Later success establishes coverage only for the new window. Empty or incomplete attempts keep using that boundary until coverage or another gap. Future-dated checkpoints are withheld for review.

Each page commits its offsets, opportunity changes and counters together. Check [Apify pagination headers](https://docs.apify.com/api/v2/dataset-items-get) against unfiltered row counts and the stored total. A checkpoint moves only on the final page of a valid, uncapped import with positive attributable evidence and usable publication timestamps. Empty, skipped, unverified, malformed, capped, partial and failed windows retain their earlier checkpoint. Unattributable rows compromise the shared batch. A clean bounded import does not prove exhaustive Facebook recall. Compare against an independent authorized sample before expansion.

### Human response and measurement

One canonical Facebook post is reviewed once per evidence change. New substantive replies and meaningful same-ID text edits can trigger another review. When the evidence changes, the prior score, alert time and unchanged automated draft are cleared. Human-edited drafts remain. A superseded review cannot overwrite the newer snapshot. Uncertain costs stay reserved. A retry is allowed for genuinely new evidence. Reactions, case and whitespace changes alone do not justify another paid classification. An edit can also withdraw prior evidence or resolve a request. This depends on comments actually returned by the provider. Comments on older threads outside the requested window can be missed. Verified story times and trusted, directly linked comment times determine urgency. Vendor promotion, resolved requests, unverified events and events older than 30 minutes do not trigger urgent texts. A late comment needs its own evidence, time, link and draft. Acknowledged threads and threads with a prior SMS do not generate another automatic text. Check the queue for follow-ups.

#### Original post and comment revisions

Migration 0112 uses each stored original as its baseline. The next authorized observation checks the body even when the post has no comments. A changed post and reply in the same observation produce one new evidence version on the existing opportunity. The previous assessment, alert eligibility and local handoff eligibility retire immediately. Review uses the updated text. The salesperson must refresh an older revision before saving or linking a prospect. Previous charges and delivery receipts remain intact. No historical reclassification runs during migration.

An edit never resets the publication clock or supplies a missing date. The selected post or comment has a separate change discovery time. A fresh reply cannot refresh its parent. Direct resolutions and refusals suppress that request even if the model recommends a reply. A separately identified commenter can still qualify on their own evidence.

The collector uses scan start times for ordering. It ignores older results and conflicts with known authors. A newly worded reopening can trigger review immediately. When earlier wording returns, a single replay or duplicate page cannot establish a reopening. For an ordinary resolution, two distinct later scans must report the same earlier text, author ID and verified original publication time. A contrary observation resets the confirmation. An explicit refusal prevents this route back to the old wording. Verify ambiguous reopenings manually. The provider supplies no authoritative edit history, so even repeated observations can be cached.

The collector retains 16 prior normalized hashes per ID and inspects up to 200 returned replies, keeping 20 in review context. Long posts and comments retain the beginning and end within 8,000 and 1,500 characters respectively. Previously truncated text may receive one additional review when the end first becomes visible. An omitted middle section, an absent thread or a reply outside the sample can hide edits. Where an older reply has no retained text, a new observation establishes the baseline. An explicit closure can still trigger review.

Local verification on December 29 used fictional inputs and isolated PostgreSQL. The original-post regression left the previous score at 92 on the prior release. The updated importer removed eligibility before re-review and the closure guard scored the request zero. The suite also exercised simultaneous edits, an in-flight paid review, stale pages, explicit refusals and genuine reopenings. The migration rehearsal preserved an existing delivery receipt and an unsettled charge. These checks do not establish live provider edit coverage or external delivery.

The receiving salesperson opens the exact source, checks group rules, acknowledges the thread, edits the suggested reply and personally decides whether to comment. Record contact, a genuine business reply, booked time and meeting held separately. Attach a matching LinkedIn activity only after confirming it is the same discussion. Reuse the existing prospect for company, email or phone matches. A CRM link is a milestone. Distinct wins require a later CRM won conversion. No automated comments, DMs, invitations or prospect introduction sends are created here.

Health shows 7-day measured median and worst time, sample size and total within 15 minutes. Publication, discovery, review, provider acceptance and confirmed delivery are separate timestamps. Fast-group totals use current tier. Missing times are excluded. SMS has a five-attempt Eastern-day limit. Follow the waiting count and individual block reasons in the review queue. Any increase needs a separate capacity, permission and budget decision. Compare recorded spend across all lanes to distinct threads with a genuine reply and with a booking in the same seven-day period. Pending costs are separate. Zero outcomes leave unit cost undefined. These are period ratios, not attribution to a single cohort.

### Adaptive capacity and handoff

The capacity panel estimates the first sweep for authorized groups at their configured tiers and models the saved core count as an all-fast example. Before a core import the fallback illustration is 34 groups. In that historical example, five six-group holds at $0.448 and a final four-group hold at $0.302 sum to $2.542. The largest concurrent reservation in this serial example is $0.448. Each settles before the next. The combined maximum is neither an invoice nor a requirement for $2.542 of cash up front. With an otherwise unused $1.50 day and both protections in effect, $0.75 can initially go to collection. Fitting six batches inside 15 minutes leaves at most 150 seconds per batch on average before review and delivery. Worker availability, actual charges, busy groups and empty results can make that unattainable.

Use the adaptive subset of the latest 12 run receipts for measured cost, pending holds, attempted and covered groups, and elapsed dispatch-to-import time. Compare with the separate event clock metrics. Do not treat an inconclusive or empty sample as validation. See [pilot checks](SOCIAL_ROLLOUT.md) and [Grok Bot setup](SOCIAL_ROLLOUT.md#grok-bot-connection). Migration 0113 adds encrypted credentials and a separate attempt log. Saved settings do not enable delivery. An accepted HTTP request does not establish delivery or a salesperson’s acknowledgment.

### Local verification

Use fresh isolated databases named `ta_intelligence_test` and `ta_sales_intelligence_test` on loopback. The suites migrate and truncate their own fictional fixtures. Set `TEST_INTELLIGENCE_DATABASE_URL` and `TA_SALES_TEST_DATABASE_URL` only for these disposable databases. Run `node_modules/.bin/vitest.cmd run lib/intelligence`, `npm run typecheck`, `npm run lint`, `npm run vision:check` and the Next production build. Browser coverage uses `playwright.intelligence.config.ts` with the separate local reporting fixture, no worker credentials and no external sends. Keep live evidence separate from these checks.

## Five daily scan slots and group review — December 1, 2026

Austin requested **9 AM, 11 AM, 1 PM, 3 PM and 6 PM Eastern every day**. The saved daytime mode (interval value 30) now uses these five slots, replacing noon with 11 AM/1 PM and adding 6 PM. Fixed-interval modes are unchanged. Eastern DST is handled by named-zone conversion. The final slot can start during the 6 PM hour if the worker is delayed; overdue collection stops at 7 PM. Existing future due times are not force-reset, so deployment does not replay missed slots or immediately spend money. Morning collection retains the bounded overlapping overnight lookback. Settings explain that these are budget-dependent check times.

**Budget constraint:** $1.50/day and $50/month are unchanged, as are protection for AI review/SMS and the $0.50 collection reservation/provider cap. At the December 1, 1:40 PM Eastern live check, confirmed usage was $0.5471, with approximately $0.22 review protection and $0.40 SMS protection. Noon had been deferred because another $0.50 collection hold would not fit. Adding slots alone does not guarantee five completed scans. Any change to budget or collection sizing needs a separate decision; no extra paid test run was triggered.

**Group evidence:** Only one measured per-group scan exists (December 1, 9 AM; 60 new and 4 repeated across 11 groups). Historical AI decisions cover more imports than these new scan counters, so do not divide those outcomes by this single scan's new-post count. Cleaning Business Owners Networking Group returned 19 new posts and has 11 historically relevant assessments, including one 75+; Bookkeepers Helping Bookkeepers returned 20 new posts and has 9 historically relevant assessments but zero 75+. Small business owners/entrepreneurs returned 4 new posts and has 3 historically relevant assessments, including one 75+. No replies or converted prospects are recorded. Cleaning Business Owners' historical 75+ count includes the dismissed Qleno promotion and must not be treated as a good result.

Keep group depths unchanged for now. Collect several days of measured scans under the new promotion rule, review accepted/rejected examples and record real outreach outcomes before allocating more depth. Consider increasing depth only for groups repeatedly reaching the 20-row warning boundary with useful unique posts. Reduce depth for persistent repeats/low useful yield only after ruling out incomplete provider coverage. Zero rows from Claude for Law Firms, GoHighLevel Agency Owners and Property Management do not establish that those groups are quiet. Exact group costs are unavailable because the actor charges a shared run. A 3–7 day observation period is a practical review target, not a guarantee of sufficient data.

Local verification: all 99 Lead Intelligence tests passed, including the isolated database suite, five-slot winter/summer progression, DST transition cases, delayed 6 PM acceptance, overnight closure and unchanged fixed-interval modes. TypeScript, lint and production build passed. No migration or paid test scan is needed.

Live acceptance: **eb42f2f** was pushed to main; Render reported Deploy succeeded / Live after 2m 11s (December 1, 1:42 PM Eastern start). The authenticated Settings page displayed the selected five-slot schedule and unchanged 75 threshold. A page opened during deployment briefly showed the reload error screen; reloading after switchover restored the page and successful settings navigation. No settings overwrite was necessary because the existing daytime mode remains selected. Actual future scan execution remains subject to allowance/provider availability; five completed runs have not been observed.

## Vendor-promotion filtering — December 1, 2026

New qualifications must identify the selected speaker's post purpose and quote supporting source text before scoring. Distinguish actual business/employer needs, referrals and explicit delivery-partner requests from vendor promotions, generic discussion and unclear purpose. Educational sales pitches can describe real customer pain without the author needing our services. Company names alone do not prove promotion; no company blacklist or external profile lookup is added.

The server forces identified vendor promotions to irrelevant/zero priority with no suggested outreach. General-discussion and unclear-purpose assessments have a 69 priority ceiling, alongside existing confidence limits. Buying intent remains independent. Genuine administrative hiring and implied operational needs remain eligible without purchasing intent. A genuine commenter beneath an advertisement can qualify using that comment's own evidence. The review panel shows the purpose or identifies an older assessment without this check.

Historical assessments and delivery records are retained, not silently rescored or sent again. Austin identified Qleno's scheduling post as vendor marketing; its live review was saved as dismissed with that human explanation. Austin's saved threshold was observed at **75** on December 1; this change does not overwrite it. Allowances, cadence, 24/7 alert eligibility, recipient and daily alert cap remain unchanged.

Local verification: 138 targeted Intelligence/Twilio tests passed, including isolated PostgreSQL integration tests; desktop and phone Playwright workflows passed (2 tests); TypeScript, lint and production build passed. The first database attempt was blocked by a stopped local container, then passed after starting the existing isolated test database. No real test SMS, paid requalification or backlog replay was performed. Synthetic model outputs establish contract behavior, not measured classification accuracy. Review future accepted AND rejected samples for subtle advertising and over-rejection. No migration is needed.

Live acceptance: source **40bd3e3** was pushed to main and Render reported **Deploy succeeded / Live**, taking 2m 11s after the December 1, 1:13 PM Eastern deployment start. Reloading the authenticated production review displayed the new post-purpose explanation and legacy-assessment notice. Qleno's dismissed state and review note persisted. New live model classifications under this policy remain unobserved until ordinary scheduled processing; existing scores were not rerun.

## Agreed direction — November 29, 2026

Build inside the existing Next.js/PostgreSQL/Render CRM. Use `memo23/facebook-public-group-posts-scraper` on Apify. Austin approved a separate **$50/month pilot**; group URLs will be added later. No Facebook posting or direct messaging is automated. Notifications go to Austin, with the original Facebook link, suggested comment and CRM review link. Creating a prospect is an explicit staff action; it must not trigger the inbound-lead introduction agent.

## Implementation checklist

- [x] Workspace-scoped source settings, owner/admin activation and spending controls; no groups required to open the workspace.
- [x] Durable asynchronous Apify runs, bounded datasets, canonical post/comment IDs, duplicate suppression and visible import failures.
- [x] Structured AI qualification for custom AI, automation, software, integrations, websites and partnership opportunities. Preserve source evidence and unknown budgets; never invent project values or contact details.
- [x] Review queue with source context, editable suggested comment, open/copy actions, outreach/replied/dismissed states and feedback notes.
- [x] One-time SMS alerts through existing Twilio; bounded length, recipient/sender checks, uncertain-send protection and no automatic reposts or messages to prospects.
- [x] Explicit create/link prospect with original source and reviewed notes, duplicate prevention and existing workspace permissions.
- [x] Tests for access, normalization, repeat imports, costs, uncertain provider requests, status changes and prospect conversion; type/lint/build and desktop/mobile checks. Final release evidence below.
- [ ] Record deployment and activation separately. API key, real group selection and a reviewed live pilot remain necessary.

## Provider findings

The actor supports public groups without a Facebook login. Comments are optional and incomplete: inline comments are a curated subset; deeper retrieval costs more requests and still cannot establish complete coverage. Monitoring mode skips already-seen posts and therefore must not be treated as a reliable reply notification system. Initially staff marks outreach/replies; captured comments are context, not proof that the poster replied to us. Timestamp confidence is preserved; missing dates are not replaced with collection time.

Repeatedly encountered posts can incur the actor's additional-data charge even in monitoring mode. Advertised rates vary by Apify plan; use a run charge cap and inspect actual run charges before scaling. No guaranteed opportunity volume, project value or ROI is assumed.

Sources: [actor and output contract](https://apify.com/memo23/facebook-public-group-posts-scraper), [input schema](https://apify.com/memo23/facebook-public-group-posts-scraper/input-schema), [Apify run API and charge cap](https://docs.apify.com/api/v2/actors-runs-post).

## Everyday workflow

Open **Prospecting → Social Opportunities**. Find a page also recognizes “Opportunity Scraper” and “Lead Intelligence.”

1. **Public groups:** add a friendly name and a direct `https://www.facebook.com/groups/.../` URL. Up to 25 saved groups in this pilot. Pause an individual group whenever needed. No Facebook login or cookies are requested.
2. **Settings & activity:** an owner/admin chooses the focus, collection interval, allowance and one alert recipient. Default collection is every 6 hours and disabled. Choose Austin and his receiving mobile; the existing incoming-text alert recipient is offered as a starting value, but is not activated automatically.
3. **Opportunity queue:** read the original post and source quote, opportunity priority, separate solution-fit/buying-intent scores, suggested approach, discovery question and unknowns. Irrelevant posts are hidden from the open view but available under All. Scores are model judgments, not probabilities or verified sales opportunities.
4. Edit/copy the suggested comment and open the original Facebook post. Check the group's rules and send it yourself. Save the review as Contacted or Replied when that actually happens. Captured comments do not prove someone responded to us.
5. Create a prospect only when useful, or search/link an existing prospect. Confirm the person's identity; company, email and phone are optional. The source and saved notes stay with the opportunity, and new prospects also receive the post URL/text in their description. New records use `source=manual`, so the inbound introduction agent does not enroll them. Matching email/phone blocks accidental duplicate creation; names alone do not auto-merge people.

Staff can review and connect prospects; viewers can read. Only active workspace members can access records, and recipient details/settings controls are restricted to owners/admins. Linking a prospect never grants access across workspaces. Deleting/anonymizing a linked prospect removes its linked opportunity and alert content. Ordinary unconverted public-source records remain until explicitly removed through administration; this pilot does not silently discard review evidence.

## Spending and timing

The approved cap is **$50/month**, separate from Meeting Intelligence, SEO, website generation and ordinary CRM usage. It can be lowered, not raised above $50, in this pilot UI. Reservations use a shared locked workspace ledger and Eastern calendar months.

- **Apify:** reserve $0.50 before each run and pass `maxTotalChargeUsd=0.5`, a 300-second timeout and `restartOnError=false`. Reconcile only a final provider-reported `usageTotalUsd`. Missing/uncertain charges retain their reservation. Up to 20 recent posts per group and 500 dataset rows per run; imports page in batches of 100. Truncated output is not complete group coverage. Repeated collection can still incur charges despite database deduplication.
- **AI:** use the existing `gpt-6-luna` model with low reasoning, no tools and structured output. Bound source input to 50,000 UTF-8 bytes and output to 2,200 tokens. Reserve $0.01 per classification and reconcile valid token usage conservatively with the shared rate table in `lib/seo/config.ts`, ignoring cache discounts. Failed/unknown calls retain the reservation. Review rate-table changes when provider prices change; this ledger is an estimate, not an invoice.
- **SMS:** hold $0.50 per alert until a read-only Twilio Message lookup supplies its USD price. Replace the hold with that reported amount and release the remainder; this is not a $0.50 charge. At most 600 characters, 5 alerts/Eastern-calendar-day/workspace, **24/7 with no quiet hours**, one recipient and one alert per opportunity. A brief suggested comment and both complete links are included. Posts imported more than 24 hours ago remain available for review but don't generate late alerts. The score threshold defaults to 80. There is no automatic retry after an uncertain send.
- The allowance does not include Apify subscription charges, taxes, unrelated provider-account usage or ordinary hosting. Provider billing should be reviewed during the pilot. A reported cost above a reservation records the larger cost and pauses further work; software cannot retrospectively cap an external bill.

The existing authenticated reporting cron runs the worker. Each request can start/poll/import one collection, classify up to three posts concurrently, then attempt one alert. A completed classification batch requests another bounded cron iteration; paused or budget-blocked jobs do not spin. Collection, import, classification and SMS are separate stages, so this is not an instant/realtime Facebook feed. Expect several scheduler cycles on the first import, and longer when the queue is large. Start with a few groups and measure useful matches and latency before expanding.

## Deployment and activation checklist

The web application is on Render, not the Cloudflare Mail service. No Mail migration or grant change is needed.

1. Deploy the verified `main` revision. Existing `render.yaml` runs `npm ci && npm run db:migrate && npm run db:retention && npm run build`; migration **0078_lead_intelligence.sql** must apply successfully. For a manual release use the existing database backup/release procedure and `npm run db:migrate` before starting the new app. Do not put database URLs or tokens in this document.
2. Keep `LEAD_INTELLIGENCE_ENABLED=false` initially. Confirm `/api/health`, authenticated `/dashboard/intelligence`, and unauthenticated denial of `/api/intelligence`. Verify the new page can save a group/settings while collection is off.
3. Austin creates/signs in to his Apify account when ready and selects `memo23/facebook-public-group-posts-scraper`. Check the actor's actual account-specific pricing, per-run charge-limit behavior and collection permissions before the first paid run. Set **APIFY_API_TOKEN** privately in the Render **web service** environment. Do not paste it into chat, a group URL or Git.
4. Verify existing **OPENAI_API_KEY**, Twilio SMS configuration/sender, active workspace number and signed status callback. Confirm the shared **tailored-agents-search-console-sync** Render job is healthy and uses the existing `SEARCH_CONSOLE_SYNC_SECRET`. No new public webhook or scheduled-job credential is needed.
5. Set `LEAD_INTELLIGENCE_ENABLED=true` and redeploy the web service. This alone does not enable collection: the workspace toggle remains off.
6. Austin adds the desired public groups, reviews the $50 cap and focus, and saves **Collect and qualify posts automatically**. Start with 1–3 groups. Review results and source attribution before expanding. Group selection is intentionally deferred; none is seeded.
7. Review Austin's recipient/mobile and SMS draft format. Saving **Text me high-fit opportunities** authorizes this notification workflow; it does not message Facebook authors. No real test SMS was sent during implementation. For a deliberate test, agree its recipient/content first.
8. Observe a provider-backed run, final charge reconciliation, a qualified post, an approved alert with delivery callback, and an explicit prospect link. Record actual deployment revision, timestamp and acceptance here. Until then, the source is implemented and synthetically tested, not proven live collection.

## Troubleshooting and recovery

The Settings & activity screen shows recent run status, imported count, safe error codes and the Apify run link when its ID is known. A partial dataset can finish with `some_rows_rejected`; inspect the provider's output contract and group URL resolution rather than silently accepting unrelated rows. An individual AI failure is shown on its opportunity. `All opportunities` includes irrelevant and converted records. Check the score filter, five/day ceiling, source enabled state, recipient membership, blocked SMS preferences and allowance if an expected alert is missing.

If all collection is paused, verify both switches, enabled groups, key presence and cron health. Saving a token does not change workspace activation. Pausing prevents future claims; already-claimed network requests may finish.

`collection_start_unknown` means the provider may already have accepted/charged a POST. The active run intentionally blocks a fresh collection for that workspace. **Do not clear it and rerun blindly.** In Apify, inspect the actor run list around the saved timestamp and original group inputs. A technical administrator can reconnect the verified run/dataset IDs using a private SQL session, retaining the original spend row:

```sql
BEGIN;
SELECT id,status,provider_id,dataset_id,created_at
FROM intelligence_runs WHERE workspace_id='WORKSPACE_UUID' AND id='RUN_UUID' FOR UPDATE;
-- Only after identifying this exact provider run and its dataset:
UPDATE intelligence_runs SET provider_id='VERIFIED_APIFY_RUN_ID',
 dataset_id='VERIFIED_APIFY_DATASET_ID',status='running',lease_until=NULL,
 error_code=NULL,updated_at=now()
WHERE workspace_id='WORKSPACE_UUID' AND id='RUN_UUID' AND status='unknown';
COMMIT;
```

If no run can be located, leave it held until the provider outcome is resolved. After confirming no in-flight work, an administrator may mark that one run failed while keeping its reservation; any new run is a new paid attempt. Failed reads/imports can be resumed from the saved `item_offset` with the verified provider/dataset identity after fixing the underlying issue; unique source keys prevent duplicate opportunities. Do not reset the reservation or create replacement runs for a read failure.

`qualification_unknown`/`qualification_failed` retain source evidence and reserved cost. Check model configuration and response/evidence validation. An administrator may explicitly reset that specific opportunity to `pending` after review; the next attempt reserves new allowance. Do not bulk-reset every failed job.

A Twilio timeout/worker crash leaves `unknown`, not a resend. Signed callbacks can resolve it after checking account, SID, sender and recipient. Review the Twilio console for unresolved attempts. Never delete the alert row to force a replay. Settings changes do not retroactively send older alerts or duplicate a completed alert.

## Local verification — November 29

- All migrations applied to an isolated local PostgreSQL database. **33 targeted tests passed** across contract/provider/database and shared Twilio route tests, including permissions, safe URLs, Unicode bounds, evidence validation, atomic spending, concurrent workers, repeat imports, unknown-charge holds, explicit prospect creation/linking, anonymization and callback identity/monotonic delivery status.
- **2 Playwright tests passed**: desktop and phone, real local authenticated API/database saves, empty setup, groups, settings, review and prospect conversion. No horizontal overflow; scoped WCAG A/AA checks passed. A low-contrast hovered primary button and ambiguous form labels found during the pass were fixed.
- Final repository suite with the isolated Lead Intelligence database enabled: **980 passed, 788 skipped** (111 passed files, 30 skipped). Skipped integration/provider environments were not represented as passed.
- Production build, typecheck and lint passed. Local browser checks use the development server because the existing production OAuth origin helper correctly refuses plain HTTP origins; production build success is a separate check.
- No paid Apify run, OpenAI classification, real SMS, Facebook post/DM or prospect outreach was performed. Production groups, credentials, activation, actual provider cost and delivery acceptance remain open.

Reproduce the database suite only against the explicitly checked local `ta_intelligence_test` database via `TEST_INTELLIGENCE_DATABASE_URL`; `npx vitest run lib/intelligence lib/twilio/routes.test.ts`. Browser fixtures use isolated `ta_reporting_browser_test` on localhost port 55473; seed with `scripts/seed-reporting-preview.mjs`, then `npx playwright test --config playwright.intelligence.config.ts`. Keep production credentials out of both test environments.

## Broader business-needs qualification — November 29 follow-up

The classifier now looks beyond explicit requests for software: operational problems, specific repetitive hiring duties, growth bottlenecks, disconnected systems and partnership potential. A person does not have to mention AI, software, budget or buying intent to qualify. Hiring analysis considers described duties, not blanket employee replacement; vague titles, job seekers, physical work and unsupported assumptions about licensed judgment should not become strong automation opportunities.

Each new assessment separates **solution fit** from **buying intent**, with evidence confidence, what the person described, a tentative way we could help and one discovery question. Queue/SMS priority is solution fit capped at 59 for low confidence, 89 for medium and 100 for high. Buying intent does not reduce priority: a concrete, high-confidence invoice-entry problem can meet the default 80 alert threshold despite zero stated purchasing intent. Changing the threshold below 60 can allow low-confidence alerts; scores remain judgments requiring review.

Relevant evidence must be an exact quote from the selected original post or identified captured comment. Commenter needs remain attributed to that commenter, including the suggested prospect-name default. Missing identity, workflow exceptions and budgets stay uncertain. The classifier drafts a useful question; it cannot post, DM or create prospects itself.

Existing saved assessments stay readable as earlier combined-score reviews and are not automatically rerun or charged again. The new JSON fields use the existing storage; no new migration beyond the pilot's 0078 is needed. Collection switches, $50 allowance, per-request reservations, SMS limits and manual outreach remain unchanged.

Follow-up verification: **48 targeted tests passed** with the isolated PostgreSQL database, including high-fit/zero-intent alert eligibility, confidence caps, legacy compatibility, selected-speaker evidence and required new-provider output. The two desktop/phone Playwright flows, scoped accessibility checks, typecheck, lint and production build also passed. These use synthetic provider responses and validate the contract and pipeline, not real-model judgment. Real classification precision, noise and cost still need a reviewed pilot sample before expanding collection. No paid classification or actual alert was sent for this change.

## Later improvements

Use observed results before adding group performance/ROI reporting, configurable notification digests/hours, more sources (Upwork, Reddit or permitted local sources), or deeper comment ingestion. There is no automatic Facebook outreach, reliable reply watcher, third-party tenant provisioning or employee-assistant MCP tool for this queue in the pilot.

## Live connection and first pilot — November 29, 2026

Austin approved creating the restricted Apify token, storing it privately in Render, and selecting three researched pilot groups. Website source `c4b6e48` was live; environment deployment `dep-dc69s5eq1p3s73d8fb30` succeeded. The public health endpoint returned 200 and unauthenticated `/api/intelligence` returned 401.

- Dedicated token: **Tailored Agents Lead Intelligence**; expires **February 28, 2027 at 00:00 UTC** (February 27 at 7 PM Eastern). Renew before expiry through Apify settings and update Render privately. No credential is stored in this repository.
- Token scope: actor `k2EGGSGLdqsrWoS6q` only, Read/Run/List runs; access to default run storage enabled; restricted actor execution; full-permission actors disabled. No account-wide actor, task, schedule or storage grants. The first run worked with this scope.
- Render web-service environment now has `APIFY_API_TOKEN` and `LEAD_INTELLIGENCE_ENABLED=true`. Existing reporting cron runs every five minutes; no separate Apify schedule or task was created. CRM settings control the six-hour collection interval.
- Three active sources: [Bookkeepers Helping Bookkeepers](https://www.facebook.com/groups/1753756208440623/), [Property Management – AppFolio and Yardi Advice](https://www.facebook.com/groups/186607903519678/), and [Georgia Notaries Public](https://www.facebook.com/groups/203157863567531/). Research had observed anonymous group-feed access and relevant discussions; that does not establish ongoing coverage or endorse posting against group rules. Other shortlist groups remain unconfigured.
- Workspace collection enabled; $50/month allowance, priority threshold 80, Austin as sole SMS recipient at his previously approved number, maximum five/day between 9 AM and 6 PM Eastern. Focus explicitly includes indirect operational/hiring-task needs and improvements to existing systems. No Facebook posting/DMs are automated, and no prospects were created during setup.
- First actual run `4VOGeosC0GaImDGPR` succeeded in 20 seconds with **22 dataset results**, reported Apify cost **$0.088**. CRM imported **22 posts** and reconciled the initial $0.50 reservation to the provider charge. Input was three groups, 20 posts/group, chronological, two-day lookback, inline comments enabled, deep comments/replies disabled. Charge limit remained $0.50 with a 300-second timeout. Dataset output is not a claim of complete group coverage.
- Apify showed the Free plan with $5 account usage credit/limit; no subscription, payment method or upgrade was purchased. The CRM's $50 allowance does not add Apify credits. Actor pricing observed: $1.50/1,000 result events, $1/1,000 additional-data events and $0.008 minimum start event; evaluate account billing separately.

Live AI acceptance: all **22 posts were assessed**, with **5 relevant/possible conversations**, **17 irrelevant**, **0 pending** and **0 visible failures**. All opportunities retained both relevant and irrelevant reviews. One indirect client-statement/follow-up post received fit 38, buying intent 0, low confidence, an explicitly tentative workflow hypothesis and a discovery question; a website-feedback request received priority 55. This is a small live sample, not proof of broad classification precision or opportunity yield. The queue displayed about **$0.10** charged/reserved after classification.

No item met the 80-point alert threshold, so no real SMS was generated or delivered during this acceptance pass; end-to-end notification delivery remains unverified for this feature. No fake high score or dummy prospect was created to force a send. Review actual high-fit alert delivery when one qualifies. One manual worker trigger overlapped a scheduled Render run and Render canceled the older run; final import and all assessments completed, with no second Apify collection created. For future checks, prefer normal five-minute scheduler cycles and avoid manually triggering over an active run.

Remaining: review accepted and rejected posts after ordinary collection cycles, assess usefulness/source quality, verify a naturally qualifying SMS and explicit prospect conversion when appropriate, and renew the token before expiry. The capped pipeline is operational; no subscription or larger spend was approved by this setup.

### Expanded to all 11 shortlisted groups — November 29, 2026

At Austin's explicit request, added eight sources to the existing three through the production CRM. Verified **11 active groups**, with all eleven marked **Included** and no duplicate URLs. The added sources are:

- [Canton Business Club](https://www.facebook.com/groups/2539178402883849/)
- [Cleaning Business Owners Networking Group](https://www.facebook.com/groups/cleaningbusinessownersnetworkinggroup/)
- [Lawn Care Business Owners (with Mike Andes)](https://www.facebook.com/groups/landscapebusiness/)
- [Handyman Business Owners: Trade Talk & Business Growth](https://www.facebook.com/groups/525026358915707/)
- [GoHighLevel Agency Owners](https://www.facebook.com/groups/gohighlevelagencyowners/)
- [Cleaning Business Owners](https://www.facebook.com/groups/2331330603669878/)
- [Claude for Law Firms](https://www.facebook.com/groups/1298937975750503/)
- [Small business owners/entrepreneurs](https://www.facebook.com/groups/2815042615255352/)

Verified collection remains enabled every six hours, the monthly allowance remains $50, and SMS remains Austin-only at priority 80, maximum five/day, 9 AM–6 PM Eastern. No credentials, permissions, budget, cadence or application code changed. No extra collection was manually triggered. The next scheduled collection will attempt the expanded list; the completed 22-post run above covers only the original three groups.

Actual collection from the eight additions remains unverified. Prior research did not establish anonymous feed access for five shortlisted groups; inclusion is not evidence that Apify can retrieve them. Keep existing public-access boundaries. The unchanged $0.50 per-run charge limit and provider account credit can limit coverage before all groups are collected. Review per-source results and errors after ordinary scheduled collection before claiming coverage of all eleven.

### Faster opportunity detection — November 29 follow-up

Austin approved faster daytime collection with less repeat work. Migration **0079_intelligence_fast_collection.sql** permits the new schedule and records search-window/new/duplicate counts. Existing saved schedules are preserved until an owner selects **30 min daytime / 3 hours overnight** in Settings & activity. That option means every day, 9 AM–6 PM **America/New_York**, then three-hour overnight intervals, with a scan due at the next 9 AM opening. DST is handled using Eastern local time. Saving a changed interval makes collection due; it does not start overlapping paid runs. Actual starts follow the existing five-minute reporting cron and can be delayed by running imports, failures, provider credits or the budget.

- Search newest-first using the actor's `onlyPostsNewerThanHours` field. Each group uses its latest completed, warning-free run's start time as a checkpoint. The batch uses the oldest group checkpoint, adds a one-hour overlap, and rounds up to whole hours: minimum two hours, maximum 48. A new group or group without a clean checkpoint gets the initial 48-hour lookback. This reduces the repeated two-day scan; it is not zero-cost deduplication or complete Facebook coverage.
- Failed/unknown requests, rejected rows, a full dataset page, 20 returned rows for a group, or a provider charge near the $0.50 limit do not advance the checkpoint. The UI reports `collection coverage uncertain` and keeps the wider recovery window. Source order rotates so capped batches do not always start with the same group. A consistently busy or inaccessible source may still need manual tuning; outages beyond 48 hours are not fully backfilled.
- **Provider monitoring mode remains off deliberately.** Its documented seen-post memory has not been verified under our restricted token and direct-run setup, and can mark a post seen before CRM import succeeds. Our database checkpoints and overlapping windows remain authoritative. The actor also charges for recognizing duplicate posts even with monitoring enabled. [Actor input documentation](https://apify.com/memo23/facebook-public-group-posts-scraper/input-schema).
- Import deduplicates by workspace and canonical post key. Repeated rows update comment context without resetting the AI assessment, draft, review status or alert history. Recent runs now show new/already-seen counts; historical runs show no invented breakdown. Counts describe import results, not provider billing or perfect recovery from a crash between row import and counter update.
- AI work and eligible alerts prioritize fresh verified post timestamps, falling back to first-import time when dates are missing, unverified or in the future. There is no keyword gate. A steady stream of new posts can delay older backlog. Comments on an already-reviewed post do not automatically trigger another review or alert.
- Unchanged: $50/month shared allowance, $0.50 maximum per collection, 20 posts/group, bounded imports, owner/admin settings, Austin-only approved alerts, score 80+, five texts/day, 9 AM–6 PM Eastern, no automatic Facebook outreach. Thirty-minute scanning is a latency target plus provider/import/AI time, not a realtime guarantee or a guarantee the allowance lasts the month.

Release procedure: deploy main using the existing migration/build command, verify migration 0079, select the daytime schedule in the live workspace, then inspect the next normal scheduled run's input, cost and new/duplicate counts. Do not manually trigger over an active cron. Compare cost per new post, oldest/newest post times and coverage warnings over ordinary cycles before considering faster intervals or larger budgets. No extra paid test or dummy SMS is required to activate the requested schedule.

Local verification: 60 targeted tests passed, including the isolated PostgreSQL suite, Eastern/DST scheduling, new-source recovery, incomplete-run checkpoints and duplicate imports without repeated AI work. Desktop and phone Playwright checks passed (2), including saving/reloading the new schedule and accessibility checks. Production build, typecheck, lint and diff checks passed. Final full suite: **1,007 passed, 788 skipped** (113 passed files, 30 skipped). An initial full-suite failure exposed a test assuming immediate acquisition of a `SKIP LOCKED` row; the test now allows bounded normal worker passes and the final suite passed. Provider calls and SMS were mocked in local tests; skipped environments are not live acceptance.

Live activation: Render deployment **dep-dc6bcad9el5s73dgi2mg**, source **f7c9ab0**, showed **Deploy succeeded | Live**. Build logs confirmed migration 0079 applied November 29 at **6:33:22 PM Eastern**. The production CRM then saved **30 min daytime / 3 hours overnight**, with collection enabled, 11 active groups, $50 allowance, Austin-only SMS, threshold 80 and the existing five/day 9–6 Eastern limits. No manual collection or test SMS was triggered. The first run under the new policy, actual duplicate savings and real post-to-alert latency remain to be observed in ordinary scheduled operation; this record proves release and settings activation, not those outcomes.

### Discovery-first qualification — November 29 clarification

Austin subsequently lowered his live alert threshold to **65** and clarified that plausible needs must qualify before the poster knows to ask for AI or can describe an exact workflow. The prompt now treats employer requests for office/admin/reception help, business paperwork overload, repeated questions, capacity problems and similar implied needs as discovery opportunities. Broad admin hiring and document backlog with business context normally warrant **65–79+ fit and medium confidence**; missing task lists, tools, budget or buying intent must not force them below the alert threshold. Confidence concerns whether a useful business conversation is supported, not whether implementation requirements are already known. This supersedes the older prompt's instruction to treat a vague office-manager title as low-confidence/modest fit.

The agent still quotes the source, distinguishes employers from job seekers and vendors, and does not infer automation relevance from purely physical hiring or unrelated complaints alone. Potential solutions remain hypotheses with a useful opening question; it must not claim a whole employee can be replaced or invent duties, savings, budget or readiness to buy. Buying intent stays separate. Low-confidence genuinely speculative connections remain capped at 59, medium at 89. There is no deterministic hiring keyword gate and no guarantee that every useful post will be found or scored correctly.

This changes **new AI assessments**; existing reviewed/rejected posts are preserved, not silently reprocessed or charged again. SMS carries the original post link, suggested comment and CRM link. Austin decides whether to contact the person; no Facebook comments or DMs are sent automatically. The 65 threshold, Austin-only delivery, five/day ceiling, 9 AM–6 PM Eastern hours and $50 allowance remain in effect. The daily ceiling can suppress alerts for additional qualifying opportunities; they remain in the queue.

Local checks: **62 targeted tests passed**, including two synthetic medium-confidence, zero-buying-intent examples that qualify at a 65 threshold, retain the original post link, and send at most one mocked SMS. These prove pipeline eligibility and duplicate protection, not actual model classification accuracy. Prompt calibration needs review of real accepted/rejected posts during normal collection. No real test email, SMS or Facebook outreach was sent.

Live release: source **6c9a1cb**, Render deployment **dep-dc6bikt9el5s73dgoilg**, verified **Deploy succeeded | Live** on November 29. The existing workspace focus was also saved to explicitly include broad administrative hiring and document overload without detailed tasks or AI awareness. The live UI confirmed threshold 65, Austin-only alerts, 11 groups, the daytime schedule and $50 cap unchanged. Production build (including TypeScript) and lint passed. Existing assessments retain their original scoring; future provider judgment is not established by mocked tests.

### Around-the-clock alerts — November 29 follow-up

Austin requested **24/7 opportunity SMS alerts**. The Lead Intelligence worker no longer has a 9 AM–6 PM sending cutoff. This supersedes the quiet hours recorded in the historical acceptance notes above. Collection cadence is separate and remains 30 minutes during the day / three hours overnight. The five-alert Eastern-calendar-day ceiling, $50 shared monthly allowance, active source/member/sender checks, 24-hour import-age limit and once-per-opportunity protection remain. Existing eligible unsent records can be sent by the next ordinary worker pass, including at night; no manual test or Facebook outreach is needed.

Verified score calculation: `min(solutionFit, confidence ceiling)` for relevant expanded assessments (ceilings: low 59, medium 89, high 100). **Buying intent has no mathematical role** and is never averaged into the 65 threshold. Tests verify identical priority for buying intent 0, 10, 50 and 100 with fit 65 and medium confidence. Historical legacy assessments without separate fields retain their original values. The page now states explicitly that buying intent does not affect priority.

Targeted verification: **66 tests passed**, including overnight mocked sends, the five/day ceiling, zero-buying-intent eligibility, preserved links, and duplicate-send suppression. A concurrent-worker test exposed a stale selection snapshot after another sender committed; the worker now rechecks duplicate history and the daily count after acquiring locks, before reserving money or calling Twilio. No real test SMS was sent. Production delivery after activation is a separate check.

Live release: **a86bded** pushed to main; Render **dep-dc6bsbutlv9c73a8oh9g** verified **Deploy succeeded | Live** on November 29 (2m 1s). Production build including TypeScript and lint passed. The live CRM shows 24/7 alert delivery, Austin, threshold 65, and the separate buying-intent explanation. Actual handset delivery after this release was not observed during verification; normal worker processing remains responsible for eligible notifications.


### SMS cost reconciliation — November 29 follow-up

The earlier $0.53 to $1.53 increase was two $0.50 SMS reservations, not evidence of two $0.50 Twilio charges. Migration **0080_intelligence_sms_costs.sql** links alerts to their allowance entry and distinguishes recorded costs from pending holds. Historical SMS rows are linked only when both sides have one exact workspace/transaction-created timestamp match. Ambiguous or orphaned entries remain reserved for administrator review; never pair them by nearest timestamp or blindly delete a hold. Old collection/AI entries below their known initial reservation are classified as usage-confirmed; other historical amounts conservatively remain pending.

The reporting worker makes up to three read-only Twilio Message lookups per pass, with a 15-minute per-alert retry interval. It verifies message SID, account, sender and recipient, accepts only a valid USD price and a sent/final status, replaces the existing ledger amount atomically, and preserves its original Eastern accounting month. Null, foreign-currency, malformed, mismatched or unavailable prices keep the hold; failed checks are visible beside the alert. Repeated/concurrent runs do not resend texts or subtract costs twice. Lookup continues for paused workspaces; the server integration switch and Twilio credentials still must be available. Exceeding the monthly allowance pauses new paid work. There are no new credentials or paid test sends.

The allowance card separates recorded/usage-based costs from pending reservations. AI costs still use the configured token rate table (an estimate), while SMS/Apify use provider-reported amounts. Each priced alert shows its own confirmed dollar amount. Pending is not zero and not a confirmed charge. This ledger excludes account subscriptions, phone-number rental, unrelated usage and taxes; it is not an entire provider invoice.

References: [Twilio Message price and currency](https://www.twilio.com/docs/messaging/api/message-resource) and [Twilio pricing availability guidance](https://help.twilio.com/articles/46871410243099-Understanding-SMS-Message-Fees-Carrier-Fees-and-Phone-Number-Fees). Prices may appear after delivery. Deploy the normal Render web service; its build applies migration 0080. Keep the existing cron and allow its next pass to reconcile existing linked alerts, then verify the card and individual message prices. No settings need resaving. Do not send a test SMS to test accounting.

Local verification: 113 targeted tests passed (isolated PostgreSQL plus provider/unit/route tests), lint, TypeScript and production build passed. Checks cover historical matching, ambiguity retention, null/zero/malformed/non-USD prices, identity boundaries, retries, concurrency, original-month accounting and over-cap pausing. All provider sends in tests were mocked.


Live acceptance November 29: source **3470653** deployed via Render **dep-dc6cf560tbcc73f4vp7g**, observed **Deploy succeeded | Live** (2m 21s). The new authenticated CRM breakdown initially showed $0.52 recorded/usage-based plus $1.01 pending. The ordinary scheduled worker then reconciled both existing delivered alerts: financial-records-access and general-contractor opportunities each show **$0.0249 confirmed**, totaling **$0.0498**. The displayed total fell from **$1.53 to $0.58**, now **$0.57 recorded/usage-based + $0.01 pending** (rounded display). This verifies production price retrieval and release of historical SMS holds. No test text, email, Facebook outreach, manual cron trigger, credential or recipient change was performed. Unrelated next-env.d.ts changes were preserved.

## Spending and collection update - November 30, 2026

Austin approved $1.50 per Eastern calendar day for this project's collection, AI and SMS combined, retaining the existing monthly allowance. All new paid reservations check both limits under the same workspace row lock, including pending charges. Existing scans and price reconciliation can finish when the allowance is exhausted. These are limits on tracked usage/reservations, not an Apify invoice cap: subscription fees, taxes, unrelated use and unforeseen provider overcharges are separate. Today already exceeded the new daily allowance before this release, so new paid work waits for the next Eastern day.

Saved daytime mode (interval value 30, retained for compatibility) now means 9 AM, noon and 3 PM Eastern. Overdue starts cannot launch overnight; the morning scan covers overnight activity. Other explicitly selected fixed intervals retain their meaning, with the daily cap always enforced. The UI displays today's usage including reservations.

Completed bounded imports now advance the next search window even with skipped-row or coverage warnings. Failed/incomplete runs do not. A new group still requests the initial 48-hour window; subsequent scans overlap their last completed attempt by an hour. The 20-post/group and $0.50/run bounds remain, so this is forward monitoring, not a guarantee of exhaustive group history; coverage warnings remain visible. Duplicate posts are not reassessed or texted again.

Old uncertain starts are reconciled using read-only, paginated actor history after a one-hour settling period. Exact group-set matching can reconnect one original provider run. Complete history proving no matching run releases the unused hold and records collection_start_not_created; ambiguous, malformed or incomplete evidence stays held. No replacement start is sent by reconciliation.

Verification: isolated PostgreSQL concurrency tests cover the daily allowance shared across scraping/AI/SMS, Eastern-day accounting and the existing monthly cap. Scheduling tests cover the morning/day slots and DST. Simulated provider tests cover uncertain-start absence, matching and ambiguity. Deployment and live observation are recorded separately.

The actor input now sends the supported onlyPostsNewerThan string (for example, 4 hours), replacing the undocumented onlyPostsNewerThanHours field.

## Performance visibility and protected processing room — November 30, 2026

This update preserves the saved collection cadence, score threshold, recipient, $1.50/Eastern-day cap and $50/month pilot. It does not send test messages, rerun failed AI jobs, backfill historical posts, or contact Facebook authors.

### What changed

- **Performance & health** is readable by active workspace members, including viewers. It reports the last worker invocation, last collection scheduling check, next scheduled check, current allowance/configuration blocks, retained AI outcomes, and seven-day alert outcomes. A worker invocation is not proof every provider operation succeeded. A missing or older-than-15-minute invocation is flagged while enabled.
- Each opportunity explains why no SMS has been sent: pending/failed review, irrelevant, below the **saved** threshold, already handled, older than 24 hours since import, paused source, disabled/incomplete configuration, blocked recipient, five-alert daily ceiling, or insufficient allowance. “Eligible” is not “sent”; accepted is not delivered. This is a read-time snapshot, not a delivery promise.
- **AI rejected** and **Failed AI reviews** filters support sampling decisions without changing them or calling a provider.
- Migration **0081_intelligence_health.sql** adds per-run/per-group returned, new, duplicate, invalid and paused-source counters, plus worker/scheduling timestamps. Counters and the dataset cursor commit in the same transaction as imported opportunities, guarded by the run lease and cursor. A failed page rolls back together. Historical group scan counters are **not reconstructed**. Group AI outcomes are based on posts imported in the last seven days; their scope differs from measured scans that start with this release.
- Zero returned rows means **coverage unknown**, not a proven quiet group. Group caps, full dataset pages, invalid rows and provider cost caps remain warnings. Costs are displayed per shared run; no invented exact cost-per-group allocation. Duplicate imports still preserve saved qualification and team edits and avoid another AI review/SMS, although Apify can charge for fetching duplicates.
- Collection preserves the unused portion of **$0.25/day for AI review** and **$0.50/day for SMS when alerts are enabled**. AI also preserves unused SMS room. These are deductions from room available to new collection reservations, not new ledger charges or extra budget. Actual/reserved downstream spend reduces the remaining protection. Existing monthly limits and daily hard ceilings always apply. SMS retains its existing conservative $0.50 reservation, later reconciled to Twilio’s reported price. This may defer a scheduled scan even before total spend reaches $1.50.

### Release and verification

Source release `2a86c7f` was pushed to `main` and verified live on Render deployment `dep-dc70f1ijnfac7382ippg` November 30, 2026 around 6:35 PM Eastern. Render showed migration 0081 applied at 6:32:49 PM and the deployment succeeded in 2m 23s. An unchanged local `next-env.d.ts` development-path modification belongs to the existing checkout and is excluded from the release.

Local validation: 130 targeted tests passed (127 integration/provider/policy tests plus 3 alert-reason tests), including isolated PostgreSQL migration, workspace boundaries, concurrent reservations, group counters, empty-group ambiguity, rejected/failed filtering, rollback on accounting failure, no duplicate send, and read-only SMS price reconciliation. Providers are mocked: these tests send no real texts and perform no paid scraping or AI calls. Desktop and phone Playwright flows passed (2 tests), including automated accessibility checks and no horizontal overflow. TypeScript, lint, whitespace checks and the production build passed. The first browser run exposed an ambiguous select label; explicit accessible names fixed it and the repeat passed.

### Watch over the next few days

1. **December 1:** verify the worker timestamp advances, the next scheduled 9 AM/noon/3 PM Eastern scan actually starts when allowance permits, and imports/AI reviews progress. Check both shared-run cost and remaining reservations; a health page deployment alone does not verify a real scheduled run.
2. **December 1–3:** compare each group’s new/repeated returned rows, coverage warnings, relevant and above-threshold outcomes, failed reviews and SMS delivery. Sample both accepted and rejected posts. A false negative is relevant context the model missed, not simply a low buying-intent score.
3. Do not lower group cadence solely because a capped or incomplete run returned zero. Wait for multiple representative scans; rotate or reduce proven high-duplicate, low-yield groups first. Keep all changes within the existing caps.
4. After roughly a week, include actual comments posted, replies and converted prospects when deciding which groups deserve more collection budget. Team progress must be saved for those outcomes to appear.

No future monitoring automation was created by this release. Austin/team can inspect this view and bring back results; a separate scheduled review requires its own setup.

### Observed production acceptance — November 30, 6:35 PM Eastern

- Austin’s authenticated CRM loads Performance & health. The failed-review filter returns the one existing failure and its detail correctly says no SMS score is ready. No review, recipient, schedule or score setting was changed.
- The normal scheduled worker recorded its first heartbeat at **6:35 PM Eastern**, observed by refreshing the page. No manual worker trigger, new collection, AI retry or test SMS was used for acceptance.
- Current retained outcomes: **90 total, 13 relevant, 76 AI rejected, 1 failed**, no pending/working review. The saved priority threshold is **70**, not 65; this release preserved it. Two historical alerts show delivered across the seven-day period; zero alerts today.
- Displayed tracked spend: **$1.95 today / $1.50 cap**, **$2.93 this month / $50** ($2.9216 confirmed/usage-based and $0.01 pending). This daily overage was already displayed before this release. Paid work remains blocked; next collection check is **December 1, 9 AM Eastern**. No budget was increased to bypass it.
- All 11 groups remain included. Historical scan entries show 9:35 AM imported 2 new / 48 repeated and 9:01 AM imported 8 new / 41 repeated. New group counters correctly say not measured yet. Their first scheduled live import is still unverified and belongs to the next-days observation plan.
- Public HTTP checks: `/api/health` 200; unauthenticated `/api/intelligence` 401 with sign-in required. The live authenticated health page and database-backed counters load successfully.
