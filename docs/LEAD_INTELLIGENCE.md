# Lead Intelligence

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

Open **Sales & prospects → Lead Intelligence**. The page finder also includes it.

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
- **SMS:** reserve $0.50 per alert, retaining that conservative amount because this adapter does not reconcile carrier billing. At most 600 characters, 5 alerts/day/workspace, **9 AM–6 PM Eastern**, one recipient and one alert per opportunity. A brief suggested comment and both complete links are included. Posts imported more than 24 hours ago remain available for review but don't generate late alerts. The score threshold defaults to 80. There is no automatic retry after an uncertain send.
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

The Settings & activity screen shows recent run status, imported count, safe error codes and the Apify run link when its ID is known. A partial dataset can finish with `some_rows_rejected`; inspect the provider's output contract and group URL resolution rather than silently accepting unrelated rows. An individual AI failure is shown on its opportunity. `All opportunities` includes irrelevant and converted records. Check the score filter, 9–6 Eastern window, five/day ceiling, source enabled state, recipient membership, blocked SMS preferences and allowance if an expected alert is missing.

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
