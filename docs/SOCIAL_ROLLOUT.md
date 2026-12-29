# Social Opportunities pilot preparation

## Research handoff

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
