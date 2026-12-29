# Social Opportunities provider review

December 29, 2026. Reviewed public schemas, listed Starter event rates and the December 1-11 historical run counts. Tested fictional rows offline. No paid comparison, permission change, account adjustment or candidate activation. Dami Studio remains outside the worker.

## What the provider actually counts

| Ordinary Apify run | Memo23 | Dami Studio |
| --- | --- | --- |
| Start | $0.008 | $0.002 |
| Returned post | $0.0015 | $0.00069 |
| Other events | $0.001 per additional data event | $0.00019 per paid filter exclusion, about $0.00025 per full comment, $0.0038 per Server Actor request |
| Cutoff | Integer hours, minimum one, or date string | ISO timestamps or relative minutes for both edges |
| Depth | `maxItems` per group | `maxPostsPerGroup` and a separate `resultsLimit` for the run |
| References | [Rates](https://apify.com/memo23/facebook-public-group-posts-scraper/pricing), [schema](https://apify.com/memo23/facebook-public-group-posts-scraper/input-schema), [output](https://apify.com/memo23/facebook-public-group-posts-scraper) | [Rates](https://apify.com/dami_studio/facebook-groups-scraper/pricing), [schema](https://apify.com/dami_studio/facebook-groups-scraper/input-schema), [output](https://apify.com/dami_studio/facebook-groups-scraper) |

The [historical usage report](https://console.apify.com/billing/historical-usage) and [actor runs](https://console.apify.com/actors/runs) require account access. The project's earlier review counted 11 matching starts, 637 returns and 3,314 additional events. At the listed Memo23 rates those events reconstruct $4.3575 before AI or SMS. The 617 distinct posts would understate the provider bill if substituted for the returned rows. The historical evidence does not establish which feature incurred each extra event.

The same starts and returns would price at $0.46153 under the restricted candidate input. That is an arithmetic comparison only. It assumes equal coverage and excludes optional extras. Dami's description says date exclusions and inline comments are free, and the request event applies only to the Server Actor interface. Its full comment price has more precision in the description than on the pricing page. The adapter disables full threads, paid filters and provider-managed tracking. Record actual event charges on the approved build before relying on any savings.

## Coverage and recovery

- Memo23 adaptive requests use `onlyPostsNewerThanHours`. A ten-minute cadence can repeatedly return a whole hour. Keep the precise checkpoint locally and measure actual duplicate cost. Retain the actor's normal trailing-page behavior until a recall comparison is approved. A setting for the trailing pages governs how quickly the actor stops paging and does not prove completeness. A run can contain many groups and still give no usable evidence about one of them.
- Confirm public visibility and documented collection authorization separately. [Meta's position on automated access](https://about.fb.com/news/2021/04/how-we-combat-scraping/) requires prior permission. Reject private, ambiguous and out-of-scope groups. Treat a change in privacy, a stale time window, an invalid row, a charge or depth stop, or missing page evidence as a reason to withhold a checkpoint.
- [Start API](https://docs.apify.com/api/v2/actors-runs-post) options include a hard run ceiling and bounded wait. A 402 can reflect allowance, concurrent capacity or another plan restriction. A 403 calls for permission review. A 429 requires backoff. None authorize a higher limit or broader token. Check [the current billing cycle](https://console.apify.com/billing/current-period) separately from the app's own daily and monthly reservations.
- Lost, malformed and ambiguous start responses keep their hold. After one hour, reconcile via actor history, ordered contiguous pages and the stored group list within five minutes of creation. Adaptive recovery also checks depth, cutoff hours, input options and the actual run ceiling. Conflicting or incomplete evidence keeps the hold. When more than 24 hours have passed, absence alone requires manual reconciliation because history may have expired. Preserve run, dataset, workspace and spend IDs when investigating. Never repeat a paid start as a probe.
- [Run detail](https://docs.apify.com/api/v2/actor-run-get) documents that completion costs can be preliminary. Verify the authenticated terminal run after at least ten seconds and compare `usageTotalUsd` and event counts with the provider ledger. A failed GET does not prove the original POST was rejected.

## Candidate acceptance criteria

1. Keep the current restricted token unchanged. Confirm approval for the actor, specific public sources, budget, API method, retention and build before any paid test. The offline helper in `lib/intelligence/dami.ts` generates no requests. It requires separate public and permission evidence per source, a bounded window and a ceiling sufficient to cover the listed worst-case post count.
2. In an approved test compare identical time windows and independent manual samples. Capture terminal run receipts, event types, build, raw dataset item count, every page and per-group stopping evidence. Keep diagnostic markers visible. An unfiltered dataset can include `_sample`, `_uncharged` and `ok: false` rows. Even `SUCCEEDED` may include `TIME_LIMIT`, `STOPPED_EARLY` or partial coverage. `NO_RESULTS` alone cannot prove a quiet group.
3. Enable group metadata to verify privacy. Bind `inputUrl`, `facebookUrl`, `groupId`, permalink and post ID before using a row. Compare UTC time with the Unix second. Reject inconsistent identifiers, cross-thread links and out-of-window rows. The candidate includes inline comment dates and links but does not document Memo23's verified story signal. Keep both row and comment clocks unverified for urgent alerts. Never treat a row's `charged` marker as a payment receipt.
4. Require independent verification even on a clean sample. Compare missed requests, duplicate rates, missing or delayed comments, incomplete groups, publication delays and execution cost. Report genuine conversations and booked meetings against settled costs. An empty or incomplete result must not become evidence that a group is low value. The offline adapter cannot advance production checkpoints or send alerts.

Replay using `node_modules/.bin/vitest.cmd run lib/intelligence/dami.test.ts lib/intelligence/provider.test.ts lib/intelligence/collection-recovery.test.ts` on Windows. All provider calls in these tests use fictional fixtures or a stubbed transport.
