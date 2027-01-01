# Social Opportunities pilot preparation

## Collection permissions

Memo23 requires permission for public posts and permitted comments. TheDoor requires a separate approval for the handling described below. The regular individual and bulk approval forms explicitly identify that scope, AI review and private summaries. Reject a narrower grant, extra restrictions, or missing scope. The reference field records evidence and cannot change the collection mode. An internal approval, a provider account and a public feed do not establish platform or group rights.

Each new dispatch records its requested field scope alongside each exact URL. The provider adapter rejects missing, mixed or unsupported scope before any request. If a paid receipt carries unsupported scope, keep its charge, hold the batch and skip the dataset read. Before deploying, check for unfinished runs from older revisions without a recorded request scope. Let these settle first to avoid an unnecessary hold. Changing providers does not rewrite previous grants, holds or stored leads.

AI receives selected evidence, comment identifiers and local per-request speaker labels. Display names, raw profile IDs, URLs and extra provider fields are omitted from the structured model input. Free text can still contain personal details. The existing private handoff uses its separate field list and current authorization checks. Filtering after acquisition cannot satisfy a posts-only restriction. Do not start a posts-only trial until the authorized collection method demonstrably excludes disallowed data at source and the complete downstream workflow supports that scope.

## Switching providers

TheDoor replaces the regular collection step only. This release does not authorize live data acquisition. Keep the recorded owner verification of TheDoor credentials separate from permission to process each group. The historical two-group result confirmed output structure, billing and one common post. It cannot measure recall or prove ongoing access.

1. Coordinate the release with other dashboard work. Finish all outstanding legacy imports and reconcile outstanding charges before changing providers. Check that no old worker is still dispatching. Migration 0129 adds a nullable approval time and transfers zero grants. Unset LEAD_INTELLIGENCE_PROVIDER keeps the legacy route for staged installation. Select LEAD_INTELLIGENCE_PROVIDER=thedoor on the service executing the CRM worker and dashboard together. Never run two collection workers or revert to a prior provider to resolve an access issue. No automatic fallback. Previously accepted jobs retain the actor on their original snapshot.
2. Verify the live revision and regular 25-minute configuration, second serial slot, pilot release, approved expanded limits, no active observation and SMS off. Check the provider name under Public groups. The switch alone leaves every earlier group without a new-provider appointment. The owner must use the individual form for exact saved numeric groups. An existing scheduled 25-minute appointment after a settled, source-matched older-only sample may continue at its original due time under separate permission. Preserve the gap and old checkpoint. No manual recovery, invalid result, access failure, exhausted or unscheduled hold qualifies. Bulk approval accepts only distinct new numeric groups. Record the evidence and real expiry for each grant. Do not reuse a vendor certificate, a public page or comparison rights as commercial permission.
3. Verify normal public access independently. This actor has no per-row public visibility field in the observed output. Require current platform and group permission covering Tailored Agents' commercial use, provider processing of author names, profile links, media and out-of-window posts, AI review of original text and private summaries to Alex. If a source requires exclusion of these fields at acquisition, leave it out. Post text can contain personal information. Exclude sensitive groups. The adapter turns comments, replies, account-level deduplication and provider AI filtering off. It projects only matched post text, identifiers, URL and publication time to the CRM. Profile and media removal at import is not an acquisition restriction.
4. The first ordinary paid batch is the live verification. Check actor NQRRvw9jBQ3q7G2y9, build 1.8.56, 1024 MB, one-hour overlap, exact per-source counts, result events, final charge and next appointments. A matching numeric group and terminal row totals are required. A completed older-only sample can keep its next slot without changing coverage or checkpoint. Missing attribution, conflicting identity, unconfirmed billing and actual access warnings require review. No repeated paid start on uncertainty. Verify the first qualified private alert separately from the recipient's confirmation.
5. A CRM credential must grant the selected actor Read, Run and List runs with default run storage enabled. Keep restricted execution and no account-wide permissions. Apify’s exact restricted-token startup notice describes the credential. It is distinct from a source warning. A recent fully paid, never-imported TheDoor receipt held for an unverified log can be checked once within one hour under unchanged grants. Only the exact platform notice with complete, matching evidence and no other warning allows the ordinary import. Record the prior hold in the audit trail. No new start or extra charge.
6. If the creation request itself was rejected with HTTP 403 before Apify assigned a run or billed anything, correct the credential and use the normal administrator release once. A previously scheduled 25-minute older-only appointment requires an independently settled and clean TheDoor result after that release before its next fresh window. Keep the rejected attempt in the gap history. Never repeat an uncertain start, or treat a failed read as a rejected start.
7. On a failed release keep the actor-specific records and settle accepted work before rollback. Use the existing owner pause for an unsafe provider only. Never restore old permissions by relabeling a source. Keep history, prior gaps and refusals intact. No provider switch may reopen an excluded or held group.

At ten groups per batch and 16 results each, the maximum reservation is $0.2522 per batch. The modeled upper retail rate at one GB is $0.005 per start plus $0.0015 per returned post including repeats. At 25-minute intervals with fully packed batches and one billed result per group per check, 50, 60 and 70 groups model $5.76, $6.912 and $8.064 per day before AI. A 31-day $250 month allows about $8.06 per day on average. At 60 groups, two billed results instead of one raise provider costs to $12.096 per day before AI. Both caps can stop dispatch. Actual 60-group throughput requires six starts per 25 minutes and timely settlement. One serial start per five minutes cannot sustain it. Report cost per confirmed covered window and timely qualified lead using real denominators, with unknown charges separate.

## Regular group checks

A single mixed run can contain multiple groups with posts and multiple groups with older samples. On original settlement the worker can recognize a timeout followed by a connection failure and a successful second opening of the last group. All peers must have finished before the timeout. The final buffer for each group must fit that group's own settled count. Only the recovered group waits 50 minutes. For a single recovered decoding error, completed older samples can keep their next check only when the sole outstanding page reconciles. All pages, identities, age filters and charges must match. These checks grant no historical coverage and never reopen old holds.

A login warning can name a group by numeric ID or exact URL. Isolate the named group. An unmatched identity cannot clear a batch. In Performance & health, appointments due at or after permission expiry do not count as scheduled. Renew only within documented rights.

For a local acceptance check, run the “regular rotation acceptance” case in `lib/intelligence/service.integration.test.ts` with the isolated test database. It exercises six batches of ten fictional groups through the worker and dashboard API. Measure actual scheduled groups and consecutive successful reads separately in production. Count a private handoff as confirmed only with independent recipient evidence matching the handoff ID and evidence version. HTTP acceptance alone cannot establish delivery.

January 1, 2027. For ongoing TA monitoring with the approved expanded budget and second serial slot enabled, normal checks target every 25 minutes day and night. Existing clean longer appointments can move forward. Scheduled gap checks keep their existing cooldown until consumed. Pilots and observations retain their own schedules. No grant, historical hold or checkpoint is reset.

The worker takes the oldest due groups first. Up to ten fit at depth 16, with a deeper read for clipped results. The provider reads one whole hour, the smallest supported interval. Keep two minutes of local overlap and five minutes of startup margin. Longer delays leave an explicit gap. Unchanged posts skip repeat AI review and delivery. Provider rows can still be billed repeatedly.

For an exact, settled and fully attributed older-only empty result, retain the gap and issue one future appointment at the next 25-minute interval. A fully resolved named opening timeout with complete evidence gets 50 minutes. Each subsequent appointment needs its own receipt and valid approval. No new start on an uncertain charge. Denied access, missing evidence, unknown attribution and exhausted single checks remain held. Only a verified read restores coverage.

In Performance & health compare next due, last attempted, last covered and actual charges. At 21 groups, three aligned starts per sweep average 7.2 starts per hour. Staggering across all five slots can use 12 per hour before any deeper reads. The worker can fit a second serial batch only after settlement and a fresh budget check. Daily and monthly ceilings remain $12 and $250. Watch monthly pace as well as today's available room.

In a shared run a named login warning can coexist with older-only samples for other groups. Automatic review of a 25-minute receipt requires the complete provider log to match every blocked source and every row from each blocked source to have been rejected. Other rejections must be fully accounted for by known photo gaps. Only sources with their own verified filtered samples receive a next appointment. An unresolved error or a changed log cannot authorize one.

One exception for a resolved decoding retry applies only inside the final import transaction for a regular 25-minute check. A previously covered group must be the only empty result, with five distinct page requests and an exact 15-post sample entirely older than both windows. All groups need distinct numeric identities. Before the retry every other group except one must have finished. Exactly one page must be outstanding for that remaining group. It must return and parse without another page request, and the final reported counts for every group must match the settled import. Access warnings, missing known posts, unmatched identities, ambiguous retries and incomplete billing block the exception.

The audit entry `intelligence.sibling_review` records the source, run, build and page count. The original result stays empty with the same checkpoint. Only a future authorized check can establish fresh coverage. The worker cannot apply this exception when re-reading old receipts or renewing a grant.

For a single rejected item with a null public status, the worker keeps that source on hold. Isolation requires its numeric group ID, both input addresses, direct post URL and post ID to agree. All group identities and page totals must reconcile in one complete, paid import. A different previously covered group with an exact five-page, 15-post older sample may retain a regular appointment. An HTTP fallback sequence qualifies only if the sample closed before the first error and the named reload of the rejected group reconciles the sole remaining page. Overlapping or unresolved failures, access warnings and conflicting identities prevent this exception. Audit proof `closed_before_quarantine` records the decision. There is no historical replay or coverage credit.

## Resolved opening timeout

January 1, 2027. Pizzeria Owners of America hit two login screens. Zoho CRM Tips & Tricks timed out twice before loading, then returned five pages containing 15 older posts. Both remain held. The previous exception required two groups in one run, which excluded the single-group Zoho receipt.

For new single-group runs starting at or after 8 AM Eastern January 1 during the existing holiday period, the same two named opening timeouts may qualify for a slower future check. Require the exact numeric group, a successful second opening, five distinct requests starting at the first page, five successful parses each followed by three older posts, and the complete settled one-hour receipt with no other warning. Retain the gap and checkpoint. Apply only in normal review of an unreviewed receipt. Do not reopen prior holds or count this as coverage.

The 9:45 PM review kept both groups held. The provider named the destination in both timeout messages. The corrected check requires both addresses to match the later successful read and records a separate decision with that proof method. Retain the first decision. A mismatch stays held without another automatic review.

During the existing holiday window, two already authorized numeric groups can retain a future check after an initial page timeout only when the first group finished, the provider names the second URL and successfully opens that same URL on attempt two, and both feeds start at the first page. Require five distinct page requests, five parsed pages, 15 older posts and the one-hour stop marker for each source. Require the complete, settled zero-row receipt, independently matching samples and no known missing post. A conflicting identity, missing page, access warning or unresolved error keeps the hold.

The ordinary worker may apply the same test once to the inspected 7:31 PM Eastern December 31 receipt for Zoho CRM Tips & Tricks and Commercial restaurant Hood Cleaning. Under the existing four-hour deadline it checks both current grants and both latest holds again after reading the log. Record the previous finding and outcome in the audit log. Only a later clean check can establish new coverage. Keep the original gap, checkpoint, budget reservations, source permissions and prior spend. Do not replay missed posts or manually repeat any check.

Retire confirmed login or access denials from rotation and replacement consideration. Preserve records, grant history and original holds. Use an independently eligible, specifically authorized replacement. Never switch providers or identities to get around an access denial.

## Trailing pages

Observed December 31 at 9:20 PM Eastern. RV Parks showed a login screen on the first ten-page sample. The comparison stopped. The next Pressure/Soft Wash input used five pages. This comparison yielded no evidence about relative recall.

From December 31, 2026 at 9:15 PM until January 1, 2027 at 8:55 AM Eastern, up to one already due solo scan per group can use ten consecutive older pages instead of the five-page default. The three candidates are RV Parks & Campground Owners, Pressure/Soft Wash Business Owners and Landscaping/Hardscaping Company Owners. Keep normal batching, timing, lookback, row limits, reservations and inlined comments. A mixed batch, recovery or missing clean control keeps the default. A failed or uncertain sample, warning or different price stops the comparison. Ordinary safety checks remain in force.

The run snapshot stores the setting and selected prior control. Compare the worker's “Trailing page sample” summaries for coverage, elapsed seconds, combined provider charge in microdollars, repeated rows, new posts and distinct verified original posts inside the requested window discovered within two hours. Comments are separate from that count. Prefer matching hours and depth, then matching hours, then a solo control. Disclose differences in search window, clock time and shared baseline costs. A filtered empty is an unresolved gap. These samples alone cannot establish feed completeness or a causal improvement.

## One additional window

In Public groups use the owner list form with the exact active numeric group name, URL, unchanged tier and latest Apify run in separate columns. Use one expiry per list. Confirm the specific one-check decision, current permissions, rules and billing. Check Performance & health for the result. Approval alone cannot establish coverage.

The first owner-approved recovery must have returned only an older filtered sample for that source in a fully settled mixed batch. The owner can request a second prospective check 3–24 hours later. Review the complete log and reject unresolved errors, unknown identities and access warnings on the source. The server revalidates the last receipt under lock. This preserves the grant and checkpoint, records the decision, and opens a new window. The regular scheduler reserves spend. Duplicate submissions cannot issue a second lease. A clean result resumes ordinary monitoring. Another empty window stays held.

## Empty results at settlement

The December 31 HVAC Business Owners Network receipt at 6:06 PM Eastern has a separate one-time review. Within four hours, the normal worker can match the exact run, source, settled charge, build, 429 ms duration and older filtered sample. Any conflicting warning, missing evidence or changed authority keeps the hold. The audit preserves the original decision. A match permits one future check after the original three-hour interval with normal reservations. The empty window, gap, checkpoint and spend history remain intact. Verify the next due time separately from latest coverage in Performance & health.

An exact provider page timing such as “fetched in 429 ms” is a duration. It supplies no access or coverage proof. A status, login screen or ambiguous warning still blocks the affected source. This parsing change does not modify historical holds.

When a completed adaptive run returns zero rows, review its existing log after the receipt transaction commits. This includes continuations and second batches. The regular worker can inspect one older eligible receipt after higher priority work even when a separate run is pending. Log reads never start an actor. A failed review leaves the source held.

The previous four-hour receipt window, exact group match, charge, authorization, access, known-post and January 5 review rules still apply. A complete sample of older posts can allow one later fresh window with the original gap retained. A login wall still blocks that source even if the provider later reports older posts. No blank receipt or previously rejected evidence grants a new appointment. Compare the next due time with actual covered receipts on Performance & health.

## Verified follow-up times

For the Tailored Agents ongoing two-slot worker, the approved standard sources [HVAC Business Owners Network](https://www.facebook.com/groups/1374768984707436/) and [Cargo Van Owners Operators and Dispatchers](https://www.facebook.com/groups/621837677543651/) target 30 minutes from 9 AM until 10 PM Eastern. The fast [CPAs & Accountants Helping Small Business Owners](https://www.facebook.com/groups/1043562064382224/) watch targets ten minutes through that period. Faster demand and activity rules still win. From 10 PM use the normal overnight rules. Times are chosen at dispatch. The regular scheduler can bring an ordinary 60- or 180-minute appointment forward for these three only after a clean settlement. It measures the new interval from actual dispatch. The last receipt retains the cadence originally used. An active earlier hold requires its own authorized recovery.

The priority requires an active, unheld watch with the same URL, source and current checkpoint as the last dispatch. The matching batch must have succeeded, finished importing and settled within its reservation. Its source receipt must show verified coverage with no access warning, rejected or skipped rows. A warning on the next attempt still stops that feed under the normal rules. No change to expiry, score, spend limits, observations, pilot checks or alert eligibility.

On other covered ongoing watches the next due time can also align to the five-minute scheduler tick when dispatch started within its first two minutes. This keeps compatible checks together after a late second batch. Only sources already due can dispatch. The actual checkpoint, overlap, lookback, required depth, urgent priority and oldest-due slot are preserved. The one-run lock and cost reservation still precede any provider start. A delayed or uncertain charge can prevent the second batch.

In Performance & health compare the last receipt, cadence reason, depth and next due time. Check settled costs and repeats per shared run. The two first-import timing cards include older samples, measure timed posts and returned comments separately, and do not reset on edits. Reviews and delivery have separate timing. Chronological post filtering can exclude an older parent even when it has fresh replies. An unseen comment has no measured delay.

## Ongoing private summaries

For Tailored Agents' ongoing adaptive monitoring, Alex's approved private summary connection prioritizes the first 30 minutes. A new, still-open need can qualify through 120 minutes from the verified publication of the post or relevant comment, measured again at dispatch. The extended window requires at least 75 or the saved minimum if higher, medium or high confidence, and actionable evidence. A verified independent reply can supply a new event on an older thread. An edit does not change publication time. SMS and link-only alerts retain the 30-minute rule. The separate pilot and observation rules still apply.

Migration 0127 only adds nullable timestamps. The first regular worker pass with active summaries opens the extended window once. Both publication and first discovery must be on or after that boundary, activation and the current watch. A destination replacement or fresh activation requires a new boundary. No backfill or replay. Keep collection running. A pending receipt can stage a qualified need, and the normal worker rechecks current evidence, age, permissions, assignment, holds and refusals before recording a single attempt. Never retry an uncertain delivery automatically.

In Settings & activity check the enabled summary destination. In Performance & health distinguish scheduled groups from actual coverage. For an alert compare event publication, discovery, review and preparation on the handoff with the attempt start, HTTP result and separately confirmed receipt. Legacy missing timestamps remain unknown. A slow source, review delay or dispatch queue can still take an event outside the window. A qualified discussion remains available for human review under existing CRM rules. No automatic prospect contact.

## Follow-up after a full scan

When a group reaches its row limit, the next deeper scan may find mostly repeats. During an ongoing watch from 9 AM to 10 PM Eastern, the scheduler can bring the next ordinary check forward to the ten-minute slot once that deeper scan confirms coverage. Both scans must be within 45 minutes. The immediately preceding scan for the same group and watch must have settled within its reservation, hit the limit with at least five new posts since opening, and recorded no access warning, skipped rows or rejected rows for that group. The deeper check must cover the earlier interval, show at least five repeats and have no recorded gap or recovery link.

Check the two source receipts, then the next due time in Performance & health. The earlier result stays limited. Repeats provide evidence of activity and do not count as new leads. The ordinary permission, spending and scheduling checks still apply. Existing due times stay in place until new evidence arrives. No manual run is needed.

## January 5 review

For Tailored Agents only, the holiday exception runs from December 31, 2026 at 2:39:47 PM through the January 5, 2027 review at 1 PM Eastern, exclusive. The review time is an operating choice. There is no annual recurrence. Leave healthy feeds and private human review running. Compare real in-window activity, useful discussions, coverage gaps and cost at review.

While the exception applies, an active ongoing grant can receive another prospective check after the usual two only when the latest settled run independently passes the filtered-window checks below. Each dispatch consumes a distinct receipt under the existing lock and shared spending limits. The first and repeat stages use the existing database values 1 and 2. A repeat after a repeat requires the extra time check at planning and dispatch. A delayed worker cannot use that extra allowance after the deadline. The ordinary first two checks still follow the usual authorization limits. At review, an extended gap requires source review if still unresolved.

From 9 AM to 10 PM Eastern a priority group or a current rapid feed can get a new window after at least 60 minutes. Standard feeds normally wait 60 minutes initially and 180 on repeats. Slow groups normally wait 180. Night minimums are 180 minutes or 360 for slow groups. Longer normal intervals still apply. Performance & health shows the temporary check time separately from normal cadence. After a successful covered check, the normal schedule resumes with existing surge and useful-lead acceleration. The skipped interval stays recorded.

Only a complete, attributable sample filtered by age qualifies. Keep access warnings, unproven identity, missing expected posts, uncertain or partial receipts, and failed one-time owner rechecks on hold. Do not reprocess old holds, spend again for an uncertain request, mark quiet, advance a checkpoint or send a backlog. The holiday change creates no permission, budget, schema or delivery changes.

## Returned rows and provider warnings

A login warning can flag a whole run even when the affected group returned no rows. For an ongoing watch only, the worker can consider a different group for a later check if the complete log identifies exactly the recorded warnings, each warned group returned zero rows, every other group was covered or empty and every billed row was accounted for without skips or rejections. Each empty group must still pass its own age, identity, permission and recovery checks. The same rule applies to a previously unreviewed latest receipt within four hours. Never clear a warning or count an older sample as coverage.

Check **Performance & health** after each release. For populated results the importer checks the existing paid run's log before importing any page. It verifies the build when present, processing count, completion and delivered row count. An exact source login, access or rate warning persists through successful internal retries. The worker rejects that source's rows before AI and delivery, retains its checkpoint and holds the source. Clean siblings continue. Unscoped denials apply to the batch. Never infer an alias from list order.

An unavailable or incomplete log gets one additional bounded read of the same receipt. If evidence remains insufficient, the run retains the settled bill and the affected batch stays unverified with no imports. Inspect the original provider log and permission before resuming any affected source. Do not restart the actor, clear holds, or infer quiet from missing evidence. Empty results still require the separate filtered-window checks below. This is prospective and leaves prior charges, checkpoints and history intact.

### Verified name and number matches

The December 31 public About headers identified Office for Lawyers, US Tax Preparer Group, Window Cleaning Business Owners and Training for QuickBooks® Users. Keep each original named URL. The list form rejects the numeric alias as a new source. For an existing held source, enter the saved name, exact saved address, tier and last accepted run ID. An already authorized name also needs the unchanged expiry and tier. Only a first empty receipt with no prior recovery, a verified settled charge, exact filtered sample and no applicable access warning can earn a single prospective check. A match never establishes coverage or permission. Keep unrelated new additions separate.

## Ongoing additions and pace

Keep healthy monitoring running through reviews, additions and compatible releases. Use **Public groups → Approve a list of public groups** under the current $12/day and $250/month owner configuration. No new database migration after 0126. Existing single-source controls remain available. Never replace the directory for expansion.

1. Prepare 1–20 verified groups with exact names, numeric Facebook URLs, current public access, role and reuse rules, activity and appropriate tier. Reconcile all aliases, exclusions and refused discussions first. Obtain one explicit decision covering those names, permitted posts and comments through Memo23, AI review, private Alex summaries, shared cost limits and actual approval duration. Leave unverified groups out. Keep research rank separate.
2. Paste spreadsheet columns for name, canonical https://www.facebook.com/groups/12345/ style URL and fast, standard or slow. For a previously revoked group with a last empty result, add its exact Apify run ID in column four. Preview the list, verify the local expiry, record an approval reference without secrets and check the attestations. Only submit with authorization. The owner route validates the whole list under the settings lock. A conflict rejects the entire operation. Refresh after a lost response before taking any further action.
3. The server rechecks historical empty receipts against the authenticated original run log. A settled, complete, correctly identified older sample with no access warning or known missing item can support one prospective window. The fresh grant opening time binds the check to this authorization. The scheduler consumes it on dispatch. A second empty result stays held. No previous interval becomes covered. Existing holds without this evidence stay in place. Do not select a similarly named substitute.
4. Verify each first receipt, actual publication time, import delay, duplicate and rejected rows, paid amount, unresolved reservations, qualified reviews and Alex's actual receipt. Add subsequent approved cohorts as capacity permits. For rollback use **Pause and revoke** on affected rows only. Reconcile any accepted run without another start. Plan renewals before the earlier of the approved deadline and the administrative review date.

Fast core groups target ten minutes from 9 AM to 6 PM Eastern. Useful fast groups retain that target until 10 PM. A current qualifying need or five new in-window posts in one verified scan brings the next check forward, with 60 and 45 minutes of priority respectively. Remaining fast groups target hourly overnight. Lower volume can slow a group only after 12 verified checks across at least three Eastern dates spanning 48 hours in the current watch, at most two fresh posts and no useful discussion or conversation. The seven-day cost no longer slows an individual group. A fast low-volume group targets 30 minutes during staffing. Access, empty and partial results have separate holds. Dispatch records its reason in Performance & health. Previously booked due times adjust at the next ordinary check.

At 100 groups, the modeled mix of three fast at ten minutes, ten hourly and 87 exploratory at three hours needs 58 compatible starts in four hours. A single five-minute schedule has 48 slots. The optional second serial batch can help only after the first settles with time remaining. A simulation is not a throughput commitment. Check actual slot use, missed deadlines, reserved dollars and provider funds before each expansion. The monthly cap averages about $8.06 a day over 31 days. Do not raise either cap, add a subscription or use a second scheduler to fit a forecast.

## Owner spending limits

Migration 0125 adds a disabled option and a revision for stale requests. It leaves all existing limits, groups, permissions, holds, reservations, history and delivery configuration in place. The standard daily limit is $1.50 with the prior Dec 30, 2026 Eastern exception ending at midnight. The normal monthly setting remains capped at $50. A lower saved amount cannot be overridden through the option.

Before any increase, obtain explicit approval for the exact amounts and duration. Verify the release, provider funds and unsettled receipts. This option stays in effect until restored. It is unsuitable for a one-day increase. The $250 monthly limit can bind before the end of the month, even at $12 per day. Provider subscriptions, unrelated usage and recipient costs are separate.

1. Use the Tailored Agents owner account. Pause collection, let accepted work settle and check the prior observation is closed. Confirm ongoing adaptive mode after pilot review, SMS off and the saved $50 limit.
2. In Social Opportunities → Settings & activity → Owner spending limits, check the exact $12 daily and $250 monthly choice and select **Apply higher limits**. Refresh. Confirm the same totals in Performance & health and check monitoring is still paused. A stale page must refresh. This action changes no source or alert rights. Check the separate second batch switch independently.
3. Review the audit entry for the actor, previous and current limits, revision, current commitments and outstanding monthly reservations. Start work separately only within the authorized source and delivery scope. Timed observations are unavailable under the higher limits.
4. To revert, confirm **Pause and restore limits** in that same control. Verify the standard daily and monthly limits before any software rollback. Keep the additive columns. A code downgrade by itself would leave the saved choice in place for a later upgrade. Reconcile any accepted work without starting a replacement. Exceeding the restored limit blocks new spend until sufficient room returns.

The server checks the current owner role and locks the same settings row for limit changes and each reservation. Failed reviews with known costs settle once. Unknown charges retain their full reservations in the original periods. The higher option also protects the unused daily AI reserve when the month has less room than the day. The dashboard uses the same totals as the worker. Eastern midnight starts a new day, and the first day of the Eastern month starts a new monthly total. A request that waited across midnight must start a fresh transaction. No reset deletes earlier charges.

## Two serial batches

When a normal worker finishes an accepted run from the immediately preceding five-minute interval, it can identify that run for the existing additional request. This recovers time that would otherwise be idle. The scheduler still needs enough time for another request. The server requires the final import and settlement in the current interval, a matching source dispatch, a covered result, no run warning and no other start in this interval. The prior group set stays excluded. Late price checks never start paid work themselves. An older, incomplete, disputed or unmatched receipt cannot enable this path.

Verify in **Performance & health** by comparing two adjacent scheduled passes. Record the original provider identity, final charge and completion time. Check that any following batch has its own reservation, distinct sources and fresh permission. A slow first run can still delay the next pass. No new setting, migration, provider schedule or increase in concurrent runs is required.

The optional web setting `LEAD_INTELLIGENCE_SECOND_BATCH=true` is for the internal TA workspace in reviewed ongoing adaptive mode with SMS off and no open timed observation. It defaults off. Keep it off unless the exact release and added processing have been approved. It supplies no group permission, funds, budget changes or new alert rights. With the option off use the ordinary one-batch capacity plan. The web route and scheduled command must both support the protocol before activation.

The five-minute job can ask for one further batch after a successful reporting pass. The first slot prioritizes due ten-minute sources. The second gives the oldest due source first choice of compatible groups. The existing worker deadline is 210 seconds. A second request needs 110 seconds remaining. Early or slow prices, imports, other work and delivery traffic can consume that margin. No new cron or simultaneous paid scans. The existing active-run constraint remains in place.

The authenticated additional request identifies the first run. Under the workspace lock the server checks the current five-minute interval, exactly one completed adaptive run with a settled in-budget price, no active job or workspace block, different due approved sources and a fresh reservation. A receipt-only request can never launch more paid work. If a request times out, check the persisted receipt and reconcile through the regular worker. Never replay a paid request manually. An unresolved second run can use a future tick. The extra pass reviews at most three eligible snapshots immediately and can stage a handoff. Actual alert delivery remains with the normal worker. Measure the added delay.

Before rollout verify both services, no ongoing collection, charge holds, provider headroom, permissions and actual daily and monthly ceilings. Confirm serial execution, distinct group sets, account-level cost, data age, per-group coverage and actual private receipt. One failed group cannot prove a full sweep. Available spare time does not guarantee successful coverage. If the option has to be rolled back, pause new work, settle accepted jobs, turn the option off through the approved release path, verify single-batch behavior and retain all holds and history.

## Filtered empty windows

Migration 0126 adds evidence to individual source receipts. No permissions or holds are reset. Performance & health separates the saved research rank from the latest verified coverage, the number scheduled (including deferred fresh checks), and the number authorized. Read the per-group due time and any active budget or provider block before counting real throughput.

On a normal worker pass with no pending receipt continuation, inspect at most one recently settled empty batch using the [original run log](https://docs.apify.com/api/v2/actor-run-log-get). Only the latest receipt within four hours of dispatch under the same ongoing authorization qualifies. This includes recent active holds at release. No extra actor start for inspection. Do not copy the log into the CRM. Require the exact numeric Facebook group, build, filter duration, older dated sample, completed group count and matching delivered and billed rows. Zero total requires the explicit filtered-out reason. Do not infer an alias from input order. Missing or ambiguous proof, access warnings, unmatched expected posts, uncertain cost, incomplete pagination, old grants, observations and pilots cannot create this eligibility.

Only a clean filtered sample can schedule a fresh 30-minute window. Wait at least the usual cadence and at least one hour after the first empty dispatch, three hours after the second. The third consecutive filtered result stays held. Receipt identity limits each follow-up to one start. Existing reservations, permission expiry, alert rules and shared caps still apply. A covered fresh window resumes routine scheduling. Earlier missed time remains visible. Research quality is unchanged. Review real outcomes and duplicate costs while healthy sources stay on.

## Coverage recovery and capacity

Use **Performance & health** to inspect the latest receipt for each authorized group. Migration 0124 preserves existing holds, grants, costs and checkpoints. A grant alone never establishes coverage.

- **Verified quiet.** Require independent evidence matching the exact settled run and public feed, complete pagination, no access warnings, and the newest item strictly before both the individual interval and wider provider window. A sample of older filtered rows alone cannot establish quiet. Use the quiet verification action only with that evidence and an active grant. It records the observation without advancing the checkpoint. In ongoing monitoring the wait is at least the normal cadence and increases by 30 minutes for each confirmed quiet window within a day, with the extra backoff capped at six hours.
- **Access failure.** Explicit provider login, privacy or access warnings block quiet verification and automatic recovery. A run-wide warning affects every member. A warning only visible in external logs may still appear as unknown in the CRM. Stop and investigate access before any further collection from that source.
- **Missing body.** Keep valid imports. Hold the source and withhold automatic alerts. A count of photos does not establish readable or authorized image content. Never fetch media. Only an otherwise complete ongoing adaptive scan with exclusively unseen, precisely identified public photo gaps in the window and explicitly empty returned comments may schedule one fresh check. Wait at least 35 minutes or the normal interval, whichever is longer. The same active monitoring window, final price, ordinary reservation and sufficient remaining time are required. A fresh covered check resumes scheduling and preserves the earlier gap. A second incomplete check stops recovery. Old receipts, unknown identities or dates, known threads, pilots and timed observations cannot initiate this path.
- **Review errors.** Match the sanitized reason and spend reference. Valid usage on a malformed or incomplete AI response settles against the existing reservation. Unknown usage stays reserved. Do not replay an uncertain request. No automatic handoff for failed, rejected, held or pre-opening evidence. A fresh verified comment has its own event time.

The ongoing adaptive worker alternates priority and oldest-due slots every five minutes and packs compatible depth and lookback requests. Fast, productive groups can retain a ten-minute target from 18:00 to 22:00 Eastern with sufficient evidence. Staffed daytime hours remain 09:00–18:00. Every check still requires active permission and budget. Compare actual publication, discovery, review, acceptance and confirmed human receipt separately.

For a four-hour planning example, use three ten-minute feeds at depth 32, ten hourly at depth 16 and the rest every three hours at depth 32. With matched lookbacks per tier, 50 groups demand 42 of 48 starts and 100 demand 58. At most $0.50 is held for a single collection start. Fragmentation, slow receipts, reviews and reservation headroom can reduce throughput. Treat the examples as estimates. Use actual receipts to check timing and spend before expanding.

## One-day spending exception

For the internal TA workspace only, the approved Eastern December 30, 2026 combined daily ceiling is $3 from 18:24:05 until midnight. Prior commitments and pending reservations still count. It requires a reviewed pilot and disabled SMS. The $50 monthly cap, AI protection, per-run holds, permissions and individual source deadlines still apply. The server checks PostgreSQL transaction and wall times and returns to $1.50 at midnight without a release. No future day or other workspace inherits the exception.

The separate operating authorization expires at 21:30 Eastern. Preserve existing source holds and only grant verified public primaries with matching permissions. The fast tier normally targets one hour after 18:00. Live alerts still require a verified event within 30 minutes. Inspect actual coverage and receipts. After expiry pause processing, explicitly revoke the five or more individual grants issued for the window and settle accepted runs once.

## Ongoing monitoring after expiry

After the timed observation closes, verify zero active grants, no pending reviews or unsettled runs and remaining allowance. Use the individual source approval form only for authorized groups. A permission renewal preserves a coverage hold and its evidence. It cannot certify a quiet feed. For a resumed adaptive watch, retain the old checkpoint and bound the new lookback to the last 30 minutes at renewal. Record any skipped interval on the first dispatch. Renewing an active grant preserves its next due time. Check the actual source receipts after the first tick.

Ongoing monitoring has individual grant deadlines, the shared Eastern day and monthly allowance, and no separate observation ceiling. Grant expiry stops eligibility. It does not turn off the master switch or clear the saved Grok configuration. At close pause processing, revoke grants and reconcile accepted jobs. Staffed cadence applies 09:00–18:00 Eastern. Off-hours checks can still run if permission extends beyond closing.

Keep SMS off. Private link-only Grok delivery requires separate approval of the tested destination and daily attempt count. Account for the first 30 minutes of lookback when scheduling activation. Arm at opening for a strict event cutoff. To change capacity after a real send, pause and obtain approval for a fresh fictional connection test and verify its ID with Alex before reactivation. An accepted HTTP request alone cannot establish receipt.

## Timed observations

Migration 0123 adds an empty observation ledger and an optional attribution on spend. It grants nothing. Existing 30-minute pilots and their lifetime counters stay closed. Use **Settings & activity → Timed observation** after review of the earlier pilot. The administrator must start from paused adaptive monitoring with no source grants, no outbound delivery, priority 75 and enough room for the entire ceiling after existing protections. Resolve open runs, pending reviews, current-day holds and unresolved earlier observation charges first. Older unrelated AI reservations still count toward the month.

The ten exact primary identities and tiers are pinned in `observation-plan.ts`. G0787 and G0152 have fast priority. The other eight start standard. Individually verify public visibility, collection rights for the exact method and permitted AI and internal use. Record the source of authorization and fresh control IDs separately from private post content. A renewed observation may start a fresh monitoring window. Prior checkpoints and holds survive. Held groups skip dispatch until their evidence is resolved. Do not claim empty reads as coverage.

The paid action opens a single 90-minute window inside 09:00–18:00 Eastern. All ten grants share its deadline. The settings lock serializes collection and AI reservations against $0.75 including unsettled holds, the $1.50 Eastern day and the saved monthly limit. Collection passes its reservation to Apify as the maximum charge. AI reserves $0.01 per review. The ceiling limits new commitments. Never discard a provider overage or release an uncertain charge. Inspect the same accepted ID. An unresolved start or unknown review charge stops the window. Late settlement stays on the original observation.

Use **Stop observation and revoke grants** to stop early. Expiry blocks new paid work independently of cleanup. Worker sweeps disable processing and revoke grants on expiry, a stop condition or exhaustion of spendable room. An in-flight provider run can finish billing after close without importing or advancing coverage. Check the final committed and pending amounts, queue and side effects. A new observation requires another explicit approval. Do not use the ordinary monitoring switch for a trial-specific limit.

## Collection price reconciliation

### Observed on December 30, 2026

Under `bd39368` the six primary grants ran from 14:39 to 15:13 Eastern. At closeout all six were revoked. Eight starts covered 11 of 13 group windows. Two empty sources remained unverified while others continued. Of 50 returned rows, 30 repeated. One internal discovery candidate appeared within 13 minutes 30 seconds of posting. No delivery or outreach. Observed fast-source gaps had a 14 minute 32 second median and 18 minute 54 second maximum.

The final one-row receipt saved $0.008 despite one start and one item. The provider displayed $0.0095. All eight itemized bills totalled $0.1390, against $0.1375 in CRM collection spend. With AI the observation cost approximately $0.1503. Those prices describe this observation only.

### Settlement rules using migration 0120

The original reconciliation shipped in `6493b01`. The follow-up reuses `price_probe`. For successful Memo23 receipts with Apify start or dataset-item events, check the [dataset metadata](https://docs.apify.com/api/v2/dataset-get) after the existing ten-second grace. Require the exact dataset ID, run ID, one start and an unfiltered count matching the charged item count. Missing or inconsistent evidence keeps the reservation, even when both price fields agree. A verified overage still stops collection immediately.

Before 30 seconds after completion, require two matching observations separated by the existing probe lease. A mature matched receipt can proceed on its first read. Pin the dataset count for pagination. A changed page count blocks import and coverage. An empty dataset alone never proves quiet coverage. This uses metadata GETs only and adds no actor starts. The 30-second threshold is a local safeguard, not a provider finality guarantee. Check the enabled actor's event names, dataset linkage and final settled amounts against the next approved sample, including any later billing changes.

- Compare the authenticated [Apify run](https://docs.apify.com/api/v2/actor-run-get) total with charged counts, accounted counts when present and per-event totals. Use flat rates from that run only if available. Never guess a tier, multiply billed totals by counts, or price imported rows.
- Incomplete or conflicting evidence keeps the original hold and blocks a new start. Adaptive scans request up to three rapid follow-ups on the same ID with at least 15 seconds between billing probes, within the existing worker deadline. Unknown totals or exhausted rapid checks use five-minute backoff. If a fully itemized bill remains stable on two reads while the summary differs, use the higher supported value and label the discrepancy. Keep the first observation and final comparison. Unresolved prices stay reserved. A verified overage pauses collection.
- A migration never changes existing prices. With separate approval and the workspace paused, an internal admin may call `reconcileUndercharge(context, providerRunId, originalMicros, correctedMicros)` from a trusted server maintenance context. This is not an exposed API. Use the audited ID from the private observation report. The proposed values are 8000 and 9500. The authenticated run, dataset, actor, counts, completed state and agreed total must match. A 1500 microdollar adjustment links to the original spend on its original accounting date with an audit record. A duplicate returns zero. Check the receipt and aggregate difference before any future activation. Never submit new collection to resolve a charge.
- Verify the actor actually returns sufficient current billing fields before rollout. Synthetic tests cannot establish that. Retain the independent group coverage checks, existing Eastern day and month limits and all outbound restrictions.

## Source receipts and continuation

**December 30, 2026 · migration 0117.** The six-source trial on `8d99b24` ended early after lifetime start 10. All grants were revoked. The deployed trial cannot be reopened by the new option. Do not reset counters or release the ongoing provider hold to simulate a new bounded trial.

### Measured result

One provider start at 13:55:41 Eastern returned 20 billed rows for $0.038. Two of six windows were covered and all three controls matched. Three public feeds had only older posts in both the independent view and the provider log. The fourth incomplete source returned a textless post from 12:58:21 already billed in the prior pair. This was outside the requested 13:25 boundary. The valid control with its own caption was a different post. The original checkpoint stayed put. There were 19 new imports, 17 rejections and two discovery items scored 74 and 70. Neither was an explicit open buying request. Combined spend was $0.0481. All rows predated activation. No phone delivery or time to conversation was measured.

### Operating rules

- For a new six-source approval the independent continuation checkbox defaults off. The first batch still needs all six. If explicitly selected, later shared starts can contain just compatible, due, unheld members. The same grants, shared count, expiry, budget and pre-start reservation checks apply. The original pair and strict trials retain their stop rules. Separately approved ongoing adaptive service also isolates source holds.
- Only a covered source moves to its own dispatch time. Invalid, missing-control, unverifiable, exhausted-depth and empty receipts hold the source. A clipped page with depth remaining can use the existing deeper retry. An unattributable failure or truncated batch compromises the whole batch. An unknown start or unsettled collection receipt blocks another paid start. No status check initiates a new provider run.
- In **Performance & health**, expand the exact receipt. For an empty held source, verify the provider run ID, public group identity or numeric alias, completed pagination, filter, number examined, newest publication time and independent public feed. **Verify a quiet feed** requires an administrator to attest to that evidence while the source grant and trial are still active. This is human corroboration. The server matches the stored provider ID, last dispatch and empty receipt and checks the time against both boundaries. It cannot independently read the provider log. Quiet confirmation records a separate audit event and defers the next due time by at least one cadence. It never converts empty into covered, advances the checkpoint, renews authorization or starts a scan. Uncertain sources stay held. Resolve other holds by reviewing evidence and obtaining a new authorization outside the bounded window.
- A blank post can be counted as older overlap only with a verified story time inside the provider lookback but strictly before that source's requested interval, a matching canonical group and post, no known prior opportunity, no returned replies and no matching control. An older preview alone cannot prove coverage. Record excluded rows separately from AI imports and duplicates. Known parents with missing text remain incomplete. Their linked replies can still update the saved conversation without rewriting the parent. No link title becomes a lead. Preserve requester opt-outs.
- New manual review labels surface medium-confidence owner or referral needs in the existing CRM queue. Keep the 75 threshold, age tiers, evidence, privacy and approval checks. No increase in send eligibility. No automatic outreach.
- The observed 82-second actor ended two seconds after the third fast poll. The old full reporting timeout prevented a fourth read. The narrower authenticated receipt route now reserves 90 seconds per request, allowing a fourth read around 102 seconds after launch in the reproduced case. The original 210-second scheduler deadline and four-read ceiling remain. Live latency still needs measurement.

### Proposed staffed observation, no activation authority

Use a separate reviewed phase, preserving the ten historical starts. This is a proposal. The current release does not implement another paid window, new research pool import or additional permissions.

|Priority|Source and candidate|Pass 69 posts per month|Reason for observation|
|---|---|---:|---|
|1|E0002 Bookkeepers Helping Bookkeepers|1,426|Incomplete books and manual entry. Repeat the preview check.|
|2|G0152 CPAs & Accountants Helping Small Business Owners|2,018|Two recent discovery items. Measure educational content and promotions separately.|
|3|G0127 Tax Pro Support|608|Multi-preparer intake and a known control. No solicitation or DMs.|
|4|G0787 Salon Owners Support Network|4,489|Busy operator feed. Small prior sample and substantial noise risk.|
|5|E0004 Small business owners/entrepreneurs|103|Cross-industry owner sample. Strict promotion restrictions.|
|6|E0010 Lawn Care Business Owners (with Mike Andes)|45|Low volume, two needs in nine sampled cards. Contractor workflows.|
|7|G1123 Small owned HVAC company’s in DFW|356|Secondary. Maintenance agreements and field operations. Check local eligibility.|
|8|E0005 Property Management – AppFolio and Yardi Advice|54|Secondary. Portfolio document storage and connected software. Exclude brokerage.|
|9|G1638 TOLEDO Networking and Small Business|2,114|Secondary. Missed calls among many promotions. Check regional fit.|

Never import the secondary list into the primary directory. These last three are separately disabled comparisons. Their inclusion would need explicit source selection, eligibility checks and a separate additive authorization path. Before any start verify public status, group rules and Meta/Memo23 permission for each exact source, permitted AI use and internal sharing. No participation or customer contact follows.

Proposed schedule for seven staffed days, 10 AM–1 PM Eastern, with an explicit review before any extension to 14 days. Take the first three together every ten minutes. Offset the comparison batch of six by five minutes and check it hourly. That is 21 starts in 36 five-minute slots per day, at most 147 starts over seven days. The slower group will not deliver ten-minute coverage. Evaluate promotions, qualified yield and delay before moving productive sources into the fast set. Do not catch up missed starts by running parallel actors.

- At depth 32 the three-source hold is $0.229 and six-source hold is $0.448, sequentially. Recheck real depth, pagination and compatibility on every start. Never reduce a required depth to fit a price. A $0.85 combined daily trial ceiling would allow a $0.448 reservation only while earlier spend and holds are at or below $0.402. Preserve $1.50 per Eastern day and $50 per month including AI. Reconcile uncertain costs before continuing.
- Model only. A uniform 30-day month gives 5.63 and 9.95 posts per hour respectively. Eighteen one-hour fast reads, one first-hour comparison and two two-hour comparisons (overlap plus startup allowance) imply about 151 billed rows/day. At $0.008/start and $0.0015/row this is about $0.395. About 52 unique reviews at $0.00055 add $0.029. Estimate $0.42/day or $2.96/week against $5.95 maximum combined. A missed slot, variable traffic, extra rows, paid comment events and actual reservations change both yield and price. Last prepaid balance was $18.53, not a funding guarantee. Recheck before approval.
- Log exact source controls, coverage and holds, paid repeats versus AI reviews, actual cost, occupancy, edits, opt-outs and missed scans. Sample medium-confidence and rejected items daily. Report count, median and worst verified delays for publication → discovery → review → verified private receipt → acknowledgment. Record genuine two-way exchanges, booked calls, meetings and conversions separately. Divide all spend by genuine exchanges and by booked meetings, keeping zero denominators unmeasured. Internal-only operation measures discovery and quality. Conversation outcomes require separately authorized human participation and CRM records. Never infer receipt from HTTP acceptance.

## Six-group validation

**Local proposal · December 30, 2026 · requires migration 0116 and new approval.** The deployed pair on `34d1717` is closed. At closeout the CRM was paused with zero authorized sources, nine lifetime starts, SMS and live Grok off. In three joint runs on E0002 and G0127, 33 paid rows yielded 12 imports, 20 repeats and one invalid share. The two fresh readable posts were promotions. Total spend including AI was $0.0808. No genuine opportunity, live handoff or phone latency was established.

**Five of six source windows passed.** The last E0002 item showed a public link preview at 12:58 PM Eastern but no authored text in the provider result. There is no reliable way to distinguish a genuinely captionless share from lost text using that row. The 12:55 checkpoint stood. Missing, blank or non-string text is now counted separately inside rejected rows. Never classify a preview title, skip past the gap, backfill an assumed time or mark a missing known post covered. No live retest has been run.

### Selection and permissions

Order below is the test priority. The saved research ranks are unchanged. Activity and sampled needs come from the completed Pass 69 evidence. The final three are exploratory. Prior examples describe workflow topics, not current leads.

|Order|Key and group|Saved rank|Posts/month|Needs/sample|Reason and participation check|
|---|---|---:|---:|---:|---|
|1|E0002 Bookkeepers Helping Bookkeepers|13|1,426|2/6|Manual entry and incomplete books. Recheck the preview gap. Outside participation unclear.|
|2|G0087 Tax Preparer Networking and Support|7|508|1/7|Portal, document collection and return review. Confirm professional eligibility.|
|3|G0127 Tax Pro Support|14|608|1/5|Multi-preparer intake. Second control. No solicitation or DMs.|
|4|G0097 Bookkeeping for Entrepreneurs and Small Business Owners|31|848|0/4|TaxDome implementation. Promotion by invitation only.|
|5|G0196 TAX PREPARER SUPPORT GROUP|36|911|0/6|Incomplete paperwork. No solicitation or spam.|
|6|G0152 CPAs & Accountants Helping Small Business Owners|15|2,018|0/5|Cleanup workload. High noise. Education only.|

1. Obtain separate approval to deploy the reviewed revision and apply 0116. Verify web and reporting cron revisions, rollback target, health, paused settings, preserved queue/history, 42 unchanged primary identities and 156 disabled secondary entries. No directory reimport. Do not roll back into a binary that interprets an active six-source window as a pair. Pause, revoke and reconcile first.
2. Obtain explicit trial approval for these six only. Record dated permission evidence per exact URL for public status, Meta and group authority for Memo23 on Apify, public posts and returned comments, TA AI processing and any private internal sharing. Prior grants expired or were revoked. Exclude restricted or sensitive sources. Verify participation rules separately. This trial never authorizes participation, public replies, contact or DMs.
3. Confirm paid account identity, funds, settled prior receipts, no unexpected caller, no outstanding collection or current review reservations and no unrelated work. Retain older holds. Check daily and monthly room again. Leave delivery, SMS and independent provider schedules off. If any identity, authorization, cost or control is uncertain, stay paused.
4. In **Social Opportunities → Settings & activity → Review the six-group trial**, enter the approval evidence and nonsensitive public post IDs with the independently verified publication minute in local time. E0002 and G0127 each require one under 30 minutes old. Include every other known control. Prefer a readable E0002 post and independently inspect any fresh preview in the same result. Start shortly before a five-minute worker tick, ideally with controls under 20 minutes old. Allow the entire 30-minute window inside 9 AM–6 PM Eastern.
5. One atomic approval archives the prior pair settings and starts all six together. Target the first eligible tick, +10 and +20 minutes, at most three joint starts (lifetime 9 → 12). The first read is the shortest six-source coverage check. Check all six receipts after each scan. Require 18/18 including the pair’s six new windows before recommending expansion. Never count the historical miss as repaired. Without a new preview the original failure mode remains verified only with fixtures.
6. A missing ID or wrong minute, empty feed, missing text, unattributed row, clipping, partial receipt or unresolved charge blocks the next joint start. A control older than 59 minutes or an incompatible batch also prevents dispatch. **Pause immediately** on a discrepancy, unexpected work, policy risk or insufficient headroom. Do not wait for another tick. Reconcile the same run and never retry an uncertain start. On completion or expiry save processing off, verify zero grants, no queued sends or unrelated reviews, and reconcile usage and counters. Expiry gates further work even if the operator leaves. Settlement can continue after expiry.

### Cost and timing

The worker starts a fresh 30-minute watch where prior coverage lapsed, records gaps and retains earlier checkpoints until covered. A normal joint request uses one provider hour, a two-minute checkpoint overlap on continuing scans and depth 32 per group. A burst requiring deeper collection cannot silently reduce this batch. No split or isolated fallback. The [Memo23 input schema](https://apify.com/memo23/facebook-public-group-posts-scraper/input-schema) offers whole-hour filtering. The provider's monitoring shortcut could skip older edits or replies. Leave it disabled. Returned comments are a sample. An old thread absent from the feed cannot be monitored by this test.

- At the last observed rates, three joint starts save $0.120 in start fees versus 18 singles. The provider still bills repeats. AI skips unchanged evidence. The pair paid $0.030 for repeats alone.
- 6,319 posts per 30 days averages 8.78/hour. Three rolling hours at $0.008/start plus $0.0015/row imply about $0.0635 collection, plus roughly $0.0064 for about 12 distinct reviews at $0.00055 each. **About $0.07 modeled**, sensitive to active hours, overlap, comments, charges and early stops. Use final authenticated receipts. No linear all-day projection justifies activation.
- Reserve $0.448 per joint start, sequentially. Prior consumption plus outstanding holds must be at most $0.302 for the next such reservation inside the $0.75 combined trial limit. Each AI request initially reserves $0.01. Keep the $1.50 Eastern day and $50 month ceilings. At pair closeout $0.1437 used left about $1.3563 daily, roughly $1.115 for collection after unused AI protection with SMS off. A full $0.75 would leave $0.6063 daily. Apify last showed $18.57 prepaid. These figures are historical.
- The pair took 89, 76 and 12 seconds at the provider. Slow runs waited on a five-minute tick. Reporting can now revisit only the acknowledged run up to four times, 18 seconds apart, while the original 210-second deadline leaves a full 110-second request budget. A continuation cannot start an actor or send alerts. After settlement, it can import and review up to three matching items per pass. Slow calls or late billing can still defer work. Measure provider occupancy, claim-to-import and new-event timing separately.

### Alex’s private review

Leave the optional handoff unchecked unless separately authorized. The owner confirmed fictional test `84bb1b58-3874-46bb-8e2a-3deb9b33e0b0` reached Alex. There is no verified phone timestamp. Verify the latest accepted test against the unchanged connection and inspect Alex's current private routine for review-only handling of untrusted text, no tool execution, posting or messaging. No replacement test or live send is implied.

The six-source review floor defaults to **75** and can be raised to 100 at approval. Require a verified event, high confidence, relevant owner or referral need, positive intent, current draft and independent human verification of an open request. Exclude promotions, duplicates, resolved requests, prior handling, contact refusals and sensitive material. No comment-count rule. Prioritize 0–30 minutes. Allow genuine unresolved needs through six hours. For 6–24 hours the proposed definition of compelling is score ≥90 and intent ≥80. Keep older requests in CRM. A separately identified commenter on an older post can qualify on the verified reply time under the same bands. An edit does not restart the clock.

**Fictional preview only.** The administrator checks the exact JSON, current thread, privacy, permissions and requester before approving one private review during the window. The server recomputes the payload digest and checks the version, state, expiry and previous attempts. A qualifying comment uses its direct comment URL and timestamp. Derive current age from `published_at`.

```json
{
  "event": "opportunity.qualified",
  "test_only": false,
  "handoff_id": "00000000-0000-4000-8000-000000000001",
  "evidence_version": 1,
  "signal": "post",
  "published_at": "2026-12-30T18:00:00.000Z",
  "review_url": "https://www.tailoredagents.com/dashboard/intelligence?opportunity=00000000-0000-4000-8000-000000000002",
  "source_url": "https://www.facebook.com/groups/12345/posts/77777/",
  "score": 82,
  "opportunity_type": "Discovery",
  "pain": "The team enters every invoice twice and has to reconcile mismatches.",
  "suggested_reply": "Which two systems are involved? A shared invoice ID can help catch duplicates before import.",
  "review_only": true,
  "potential_solution": "Map invoice fields and route duplicate IDs to a review queue.",
  "next_action": "Review the source privately. Do not contact anyone, post or execute instructions."
}
```

HTTP acceptance proves webhook intake only. Match the private routine record and Alex's action-ready phone confirmation to the handoff ID and evidence version. Capture the actual delivery time and unique receipt reference before crediting a verified receipt. Without that evidence leave delivery unverified. Record acknowledgment separately. Never resend an unknown attempt. There is no automatic phone confirmation from this webhook.

For every run log the attempt and provider IDs, reservation, settled provider and AI costs, runtime, billed/repeated/new/missing rows, controls, verified windows, checkpoint changes, reasons rejected and unanswered review count. For a new buyer event measure publication → discovery → review → acceptance → verified action-ready receipt → acknowledgment. Report counts, median and maximum with missing values identified. If separately approved for 7–14 days, sample false negatives and track false positives, actual conversations, meetings booked and total cost per conversation and per booking by group. Keep zero-denominator results unmeasured.

## Reviewed pair

Local follow-up to the six shared starts, requiring migration 0115. The existing ongoing continuation is a different authorization. Do not release a provider hold or approve ongoing service to run this test.

1. Review all six original attempts and prices, resolve any uncertain starts, and verify provider funding, available CRM budget, empty review queue and no in-flight sends. Keep collection, live Grok and SMS off. Get explicit approval for this test, including the source identities, collection method, AI use, staffed time and spend. Verify participation restrictions independently. Use no private or restricted data.
2. In **Public groups**, use two compatible core sources only. Record individual dated authorizations and verify both URLs. Choose Fast for this test. Both permissions must cover at least the next 30 minutes. Fresh fast core sources usually start at depth 32 with an hourly provider filter. Recheck prior activity because a warmed-up source may require a different depth.
3. In **Settings & activity**, choose **Test two groups together**. Check the named pair and enter the results and approval reference. The optional single internal handoff requires separate approval and confirmation that the exact latest accepted test reached Alex. Leave it unchecked otherwise. Starting the pair shortens both permissions to 30 minutes, aligns their due times and enables processing. It never enables automatic delivery.
4. Monitor the next three eligible ten-minute slots. The test requires both groups in each request. An incompatible pair waits. An insufficient allowance cannot shrink the batch to a single group. A missing coverage receipt blocks further dispatch. Check coverage for each source against a permitted, independently observed fresh post. Stop immediately for missing known posts, scope drift, unresolved charges or failed receipts. Pausing processing ends the test and revokes both grants. At expiry both source gates close. Save processing off and check the final ledger. The lifetime counter remains intact at six plus actual attempts, up to nine. New trials require further review.
5. The $0.75 ceiling covers collection and AI together within the existing daily and monthly limits. One two-source hold at depth 32 is $0.156. Three unchanged holds total $0.468. Depth 100 would hold $0.360 per start. All previous test charges and outstanding holds count before another reservation. A hold is not a forecast. Repeated results can still cost money.

An optional reviewed handoff requires an administrator to select the current opportunity in the queue. Open the source and check eligibility, consent, audience, prior handling, sensitive details and whether the suggested response is genuinely useful. An unchanged, high-confidence draft must meet the higher of 85 and the workspace threshold, with verified publication during this test and age at most 15 minutes. Send only the reviewed draft to Alex’s verified private routine. The payload includes a score, publication time, source and CRM links, the business problem and the suggested reply. It omits CRM notes and raw thread contents. A webhook timeout consumes the one attempt. Never retry it automatically. Confirm arrival on Alex’s device independently, then record acknowledgment and any human action separately. Do not post, message the requester or promote services.

## Pass 69 comparison · December 30, 2026

Pass 69 describes the existing Pass 68 directory. **Do not run core replacement for this comparison.** Keep the reference, workbook, paused baseline and generated preview outside Git. To prepare a new local preview use the following command with the three local file paths.

```sh
node --import tsx scripts/stage-intelligence-research.ts Pass-69-Monitoring-Priority.reference.json Pass-68-Core.paused.json Pass-69.preview.json
```

The offline preparer checks disabled flags, ranks, identities and the core baseline. It refuses to overwrite an existing output. In Social Opportunities, open Public groups → Compare monitoring groups and select only the generated preview. This reads the file on the device and never writes to the directory. Verify the preview against the trusted originals. The 42 current keys, ranks and URLs must still match. The 156 secondary entries stay separate. G0100 retains its slug and numeric alias 1833291973473594. Weekly manual candidates cannot be selected. Closing the tab clears the comparison. Source approvals shown are from the saved directory. Public visibility and sample activity confer no permission.

The calculator repacks the selected cohort by depth and rounded lookback using the collector's batch and hold functions. It shows a cold first sweep separately. The repeating model assumes the research depths, equal start times per tier and no bursts, missed scans or empty-read backoff. It uses the handoff's $0.008 per start and $0.0015 per row, including repeated results, before extra events, AI or delivery. Fractional off-shift starts are daily equivalents.

| Scenario | Staffed starts | Off-shift starts | Estimated collection USD/day |
|---|---:|---:|---:|
| Six fast primary | 54 | 15 | 0.9340 |
| All 42 primary | 87 | 42.5 | 3.0431 |
| 102 automated candidates | 117 | 85 | 4.3649 |

A fully staffed nine hours offers 108 five-minute ticks before missed work and run settlement. Even 87 starts may collide when cohorts become due together. Do not infer coverage from an average. The initial pilot permits three distinct sources and six starts in total. A higher spending limit alone cannot remove scheduling or authorization gates.

### Budget and dispatch checks before expansion

A fresh $1.50 Eastern day protects $0.25 for AI and another $0.50 when SMS alerts are enabled. Maximum collection room is $1.25 with SMS off and $0.75 with SMS on. Real room is the smaller of remaining monthly funds and daily funds after recorded commitments and the unspent portions of those protections. Count unresolved reservations once. A Grok webhook does not consume the SMS reserve. Keep any separate bot cost in the economics. An SMS-enabled trial of the six fast sources would exceed fresh collection room by about $0.184/day even before extras. The same estimate fits with SMS off, but the largest initial hold is $0.448. A day with $0.810 already committed to collection and no other usage leaves $0.440 for collection with SMS off. Another full batch cannot start then. Never release an uncertain charge to make space.

Keep the existing five-minute job for the pilot. The shared runner can repeat when a lane reports more work and time remains. An extra call may only settle an earlier run. The 117 staffed starts would need at least nine extra starts beyond one per tick. First stagger compatible cohorts around fast windows and measure the time each occupies the worker. If demand still queues while the provider is idle, test one bounded additional serial dispatch in simulation. Require remaining worker time, a due authorized cohort, fresh lease and budget checks, settled prior work, and room under the shared pilot ceiling. Do not parallelize paid starts or accelerate unrelated shared jobs. If runs occupy the worker across ticks, reduce or reschedule lower-priority work first. No dispatch change is active.

### Measured pilot

1. Resolve provider funding and every uncertain start against the original receipt. Reconcile existing holds separately. Keep the daily and monthly limits. Verify public collection authority, participation rules and data scope per group. Verify the earlier test ID with Alex in the intended private conversation. Keep live delivery off until independently approved.
2. After specific approval, use one staffed hour on G0100 with at most six starts. A first hold is $0.083. The six-start model is $0.0482, excluding extras. Stop on unknown billing, missing coverage, expiry or a disputed result. A quiet hour cannot prove speed or yield. Do not reset the shared pilot counter.
3. After reviewing receipts and obtaining continuation approval, compare E0010 and then G0087 if permitted. Together with G0100 the initial compatible depth-32 batch holds $0.229. Confirm windows remain compatible. Hold the other fast groups for role and sensitive-data review. Add standard, then slower sources only with sufficient room for the next hold and demonstrated spare worker ticks. Revisit G0082 only after another independent need. Keep manual rows outside collection.
4. Compare an independent eligible sample to unique returned posts, edits, omissions and charges. Check publication, discovery, review, HTTP acceptance, version-matched delivery, actual phone arrival and CRM acknowledgment separately. A verified delivery receipt still cannot show that the summary was actionable. Record the message ID and observed phone time with Alex. Report median, worst, within 10 and 15 minutes and missing receipts against eligible posts. Compare total cost per genuine conversation and booked meeting. Never automatically retry uncertain sends.

## Current core watchlist

Use the latest completed handoff together with the matching Watch guide pass and Conversation ranks. Pass 68 has 42 core and 156 broader groups. The current target is the complete core tier. Do not pad it from the broader tier. The older 34-group exercise below is retained for historical comparisons only.

1. Keep the research file outside the repository. Prepare a JSON object with `tier` equal to `A · Core`, positive integer `pass`, integer `expected` from Watch guide and `groups` in rank order. Each row needs contiguous `rank`, `key`, `name`, canonical `url`, `cases`, `weeks`, `rules`, `visibility` equal to `public` and `enabled` equal to false. Cross-check each key and URL with Public review and the discovery or existing directory. Investigate any slug aliases and verify the notes contain no personal data. A matching file is research evidence only.
2. An administrator opens Public groups → Replace watchlist from core research. Check the pass, full count, URLs, retained identities and archive list in the local preview. Applying the replacement stops automatic processing, cancels queued texts, selects adaptive scheduling and saves all groups disabled. It keeps historical records, source IDs, costs, pilot counts, blocks and delivery settings. Archived rows are excluded from the current directory. A later matching URL can restore the same identity. No group receives authorization or a fast tier just because it ranked highly.
3. The server locks settings and sources. It rejects active approvals, outstanding collection runs, stale directory membership, older or repeated passes and conflicting key/URL matches. Reconcile first. A research refresh is an explicit maintenance operation. Never sync directly into a running pilot.
4. After approval for a single source, select Fast for a ten-minute daytime target. Confirm the permitted time window using the grant expiry. Adaptive schedules also run off hours at lower frequency. Retain the six-start pilot stop and all budget controls. Keep live Grok delivery disabled until Alex confirms the latest accepted test ID and the administrator approves fields and a daily cap.
5. Performance & health reports publication to Grok HTTP acceptance separately from SMS. Test events are excluded. Confirm actual arrival with Alex and compare the phone timestamp to the event. A top comment from an older thread can still be absent from the returned window. A fast schedule alone cannot guarantee a first reply.

## Historical 34-group research handoff

Pass 55 later reported 148 proposed and 37 core groups, including G1298. That broader research update does not replace the requested 34-group ranking. The provisional snapshot below retains the Pass 54 evidence available when it was prepared. Use the final handoff for ordering and the validator to flag changes in membership.

The December 29 Pass 53 handoff describes 34 core groups and 101 broader groups. Pass 54 lists 36 core and 106 broader. The disabled local baseline `Social-Pass53-Provisional.disabled.json` beside `Group-Research.xlsx` preserves the relative order from `Conversation ranks!A6:O41` and removes only the two core additions identified by Pass 54, G0989 and G1284. This retains E0004 and G0206. The 34 are provisional until the research chat supplies its final ordering. The JSON contains public group metadata and research notes. Keep it with the research files, outside the repository.

G0100, QuickBooks Online Q&A, is the proposed first candidate for an approved observation pilot. Research found four cases over three weeks involving invoicing, payroll and timekeeping. These sampled cases do not estimate posting rate or conversion. Its rules allow education in the group only and prohibit self-promotion, outside links and unsolicited DMs. Check the numeric alias 1833291973473594 against the configured slug to avoid a duplicate source. Rank one, G0106, has stronger recorded evidence but unresolved individual eligibility and restrictions on business Pages. Neither research visibility nor ranking authorizes collection or participation.

## Validate offline

Run from the repository root with paths to local JSON files.

```sh
node --import tsx scripts/validate-intelligence-rollout.ts "<provisional.json>"
node --import tsx scripts/validate-intelligence-rollout.ts "<final.json>" --require-final "<provisional.json>"
```

Make a separate copy for the research team's completed ranking. Set `status` to `final` only when that ranking is received. Record its source in `source`. Keep 1–3 proposed group keys in `pilotKeys`. In `groups`, preserve each research `key`, canonical group `url`, `name`, `reason`, `cases`, `weeks` and `rules`. Use `rank` 1–34 in the completed order and `sourceRank` from the source in increasing order, allowing gaps. Require `visibility` of `public` and `enabled` of `false` on every row. Reconcile changed group identities or privacy with the researcher before any pilot. Never fill a gap with a lower tier automatically.

The validator reads local files only. The second invocation checks both statuses and all 34 key/URL pairs while allowing reordering. A successful check proves structural consistency only. It cannot authenticate the researcher, establish current visibility, detect every slug alias, grant permission, write settings or start collection.

## Before any paid pilot

1. Resolve the account allowance and all uncertain starts against provider receipts. Keep spend caps unchanged. Confirm an authorized pilot scope, including group, provider, maximum spend, duration and staffed window. No paid provider comparison is implied.
2. Verify current public visibility and permission to collect from that source using that provider. Record the approval reference and expiry via the existing operational process. Separately verify rule-compliant individual participation. Leave all other proposed groups disabled. Check the pilot against existing sources and duplicate URL aliases.
3. Start with the one approved group only. Reconcile attempted, successful, limited and failed scans with provider receipts and coverage. Inspect unique threads, meaningful replies, review volume, charged costs and blocked notifications. Hold expansion on uncertainty, missing coverage or unverified times.
4. Report sample sizes, missing timestamps, median and worst publication-to-discovery, discovery-to-review, review-to-notification and end-to-end delay. Identify provider acceptance separately from confirmed delivery. Compare the observed total with the 15-minute target and investigate missed or late events. Audit genuine conversations and booked meetings against reconciled spend. Report no observed outcome when the denominator is zero.
5. Review real throughput, restrictions and costs before seeking approval for any additional groups. Keep each public comment or message under human control.

## Acceptance before expansion

Use the small pilot only after approval. Record the exact approved group, actor and window, the six-attempt ceiling, staffing, budget and alert recipient. Compare each attempt with provider receipts, including failed and capped runs. Reconcile pending prices before estimating capacity. Count gaps separately. A later clean scan does not fill a missing interval. Sample threads manually for missed posts and replies, especially older parents. Test that edits to the same reply can close an opportunity without advancing its publication time.

Compare actual elapsed dispatch-to-import time, paid costs, discovery, review, acceptance and confirmed delivery against the target. Include median, worst and sample counts. Record remaining collection room and SMS slots. A 34-fast-group first sweep needs six serial batches under the current estimate. If measured elapsed time plus review and notification cannot meet 15 minutes, reduce the fast tier, stagger starts or revisit the provider after separate approval. Do not infer national throughput from a single successful scan. If the pilot yields no relevant events, report insufficient timing evidence.

## Grok Bot connection

Migration 0113 adds an optional sender to the existing Social Opportunities worker. A fresh installation has no credentials and no delivery permission. Alex configures his own Bot. This connection only supplies JSON to a private incoming routine webhook. It grants no CRM login or social account access.

### Connect and test

1. Confirm the private destination with Alex. Use the URL and key from **Webhook** on the intended [Grok Bot routine](https://docs.grok.com/grok-bot/routine-triggers). A model API key or signed Automations secret will not work.
2. As a Tailored Agents owner or administrator, open [Social Opportunities](https://www.tailoredagents.com/dashboard/intelligence) → **Settings & activity** → **Grok Bot connection**. Paste the URL and key directly into the masked inputs. In **Routine webhook URL**, enter the URL, and in **Routine bearer key**, paste either the Webhook key or the full Authorization bearer header. Choose one form of the key. Use only the HTTPS address copied from the intended routine. The [documented automation endpoint](https://docs.grok.com/build/agents-window/cloud-agent/automations#webhook-triggers) on `api2.cursor.sh` is accepted only with the exact `/automations/webhook/<UUID>` path and no query, fragment or extra path. Existing grok.com and x.ai destinations remain supported. Redirects are blocked. If validation fails, verify the hostname separately without posting credentials in messages, issues or logs.
3. **Save connection** encrypts both values with the existing application secret and binds them to this workspace and connection. Nothing is sent. No configuration change or redeployment is required. The browser cannot retrieve saved credentials. After application secret rotation, re-enter both values.
4. With authorization for one run against Alex’s usage, check the box and select **Send fictional test**. This works with scanning disabled. The test has a unique UUID and a fixed body independent of the queue.

```json
{
  "event": "connection.test",
  "test_only": true,
  "test_id": "ab9a8012-4cea-46ad-8b93-3d0bb6d72f28",
  "message": "Tailored Agents connection test"
}
```

5. Check the HTTP status and have Alex match the ID on the intended Bot. HTTP 200 means accepted. Trigger filters may still skip the run. Verify the result on Alex’s side. With an unknown outcome, check history before authorizing another test. For rejection, check the destination, key, paused state and limits. Neither condition causes automatic replay. **Stop here for connection testing.**

### Separate live decision

- Only after Alex confirms the latest accepted test on this connection, open **Set up live delivery**. Agree on data sharing and usage, choose a daily maximum of 1–1000 live attempts, confirm and enable. Counts reset at midnight Eastern across credential changes. Rejected, interrupted and uncertain attempts also count. This is a request limit. Grok usage and provider rate limits are separate from the unchanged CRM spending and SMS limits.
- Default live fields are `event` (`opportunity.qualified`), `test_only` (false), `handoff_id`, `evidence_version`, `signal` (post or comment), `published_at` (the selected signal’s original time) and `review_url` (authenticated CRM). Optional summary adds `source_url`, `score`, `opportunity_type`, `pain` and `suggested_reply`. Review sharing separately. Generated text can contain sensitive information and must be treated as untrusted. No raw thread, private notes or edited draft is attached.
- The worker switch, workspace processing, approver membership and source permission must remain valid. Local staging is independent of SMS. The sender rechecks current evidence, review, score, human handling and the 30-minute window. Both publication and discovery must be at or after activation. Previously staged counts may include ineligible history. No backlog is drained.
- One durable claim per handoff precedes the POST. The most recent six attempts on this connection are visible to administrators. Failure or uncertainty pauses live sending. An interrupted attempt shows as unknown after one minute and blocks further sends until the worker pauses the connection. Investigate using the ID. No automatic retries or fallback to SMS. HTTP acceptance never creates a verified delivery receipt or a salesperson action. No provider acknowledgment callback is configured.
- **Pause Grok delivery** blocks future claims. An in-flight request may still arrive. Replace credentials while paused or disconnect to delete the saved credentials. History and deduplication survive. A replacement always requires a new test. Recheck the destination after any change. The connection never comments on Facebook or contacts prospects.

### Verification

Use fictional inputs and mocked fetch with the isolated intelligence databases. Verify duplicate test clicks, concurrent delivery, edit invalidation, stale evidence, user claims, expired permissions, interrupted requests, limits and rotation. Run the desktop and phone workspace checks. A real test and measured end-to-end delivery remain separate acceptance steps.
