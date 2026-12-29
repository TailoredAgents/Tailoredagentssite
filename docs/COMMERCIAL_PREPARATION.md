# Commercial preparation workspace

November 15, 2026 implementation checkpoint. The owner requested building the software before Jeffrey sets up/connects Stripe. This release starts that sequence; it does not complete the full recurring-finance or client-success implementation.

**Later November 15 eligibility checkpoint:** [Customer eligibility](CUSTOMER_ELIGIBILITY.md) now captures exact executed authority per customer, external/direct/recruiter attribution, dated nonoverlapping service periods, manager assignment evidence and distinct work/leave/notice/cure histories. It preserves attribution across supersession and offboarding. Verified receipts and window anchors remain pending; no payable rules are activated.

**Later November 15 billing checkpoint:** [Billing reconciliation](BILLING_RECONCILIATION.md) adds the disabled-by-default Stripe reader, signed webhook queue, recovery worker, immutable source snapshots, explicit customer/line/clearing review and receipt-based unposted previews. Source-derived internal-role calculations retain historical service eligibility; fixed external windows stay held for original receipt-anchor approval in the next phase. Jeffrey's account connection, restricted-key verification and provider-backed acceptance remain last.

**Later November 15 recurring-ledger checkpoint:** [Recurring commissions](RECURRING_COMMISSIONS.md) implements original window approval, saved partial-month/prepaid calculations, typed recipients, append-only differences and reviewed monthly statements in migration 0072. Posting stays disabled; original draft previews remain hypothetical. Lifecycle/settlement exceptions and private/provider acceptance remain gates.

**Later November 15 client-success checkpoint:** [Client success](CLIENT_SUCCESS.md) implements versioned business calendars, recurring and event-based obligations in My day, actual human-response evidence, manager availability/assignment controls and opted-in employee alerts in migration 0073. Source/local acceptance is separate from activation; scheduling and reminders remain disabled until reviewed operational enrollment. Financial eligibility and payment rights are unchanged.

**December 29 signing records** — Native documents now open the [agreement desk](PAPERWORK_READINESS.md) from Finance. Use the actual signed text and signing status there. Manual evidence, budgets and billing remain here. New native customer summaries show customer billing terms.

## Using the workspace

Open **Partners → Agreements, referral decisions & billing drafts**. `/dashboard/finance` requires existing finance read/manage permission or an owner/admin role. Selecting a finance work focus does not grant access.

Finance managers can prepare:

- Versioned external referral, internal commission and customer service agreement records. Store references to private documents and their exact proposed terms. No commercial rates or named counterparties are seeded.
- Separate upfront project budgets with the actual closer/developers, explicit amounts, costs and conditions. The project must belong to the selected client and uses cannot exceed its proposed fee.
- Internal invoice drafts with separate recurring, upfront, tax, pass-through and other lines. Recurring lines require covered service dates. These are local drafts; they are not Stripe invoices.
- Referral submissions and explicit accepted/rejected/disputed/expired decisions, evidence and dates. Related CRM records are checked for conflicting accepted attribution. Record actual acceptance and conversion deadlines; the application does not invent contractual dates.

Revising a document creates a new draft version; it does not edit the old contents. Internal review precedes recording execution. Recording a signed agreement or authorized project budget requires evidence and an effective date. It records an action completed outside the software; it does not sign anything or activate payable rules. Invoice drafts cannot be executed/issued here. Supersession preserves previous versions and history.

Client account-manager changes now append dated assignment/unassignment history, actor and reason. Existing UI and assistant writes use the same database capture. Existing current assignments receive a migration-time baseline explicitly marked as unverified prior history. An assignment is not proof of compensation eligibility. The current assignment remains in its existing client field for compatibility.

The assistant has permissioned `get_commercial_workspace` and `get_commercial_document` reads. It can explain these records using the employee's existing finance access. New contract-signing, invoice-sending, subscription-creation, approval, payout and finance-grant tools are not added by this release.

## Calculation previews

An invoice draft's detail page includes **Test a collection scenario**. Enter hypothetical collection/refund facts and role segments referencing saved agreement versions. The preview obtains rates from those private versions, not from AI guesses. Saved drafts can be used for simulation; they are not treated as executed authority.

The current preview convention is explicit: proportionally allocate net collections across invoice lines, divide prepaid full service months equally, and recognize at month-end after the assumed clearing gate. It excludes nonrecurring lines, defers future months, clips eligibility/windows and prorates manager calendar days with integer cent conservation. Overlapping same-role segments are rejected. Missing window anchors, partial-month service schedules and excessive combined commissions are held for review.

These are arithmetic scenarios, not verified receipt ingestion or payable ledger entries. They do not establish real referral acceptance, assignment eligibility or bank settlement. Actual program conventions and signed policy must be confirmed before the later calculation/posting engine is activated. The existing partner ledger and statement workflow remain unchanged.

## Implementation and migration

- [Migration 0069](../db/migrations/0069_commercial_preparation.sql): commercial document versions/review events, referral submission/decision history and client assignment capture.
- [Commercial services](../lib/commercial/service.ts): transactional finance authorization, request replay protection, version serialization and conflicting referral checks.
- [Calculation engine](../lib/commercial/calculation.ts) and [invoice simulation](../lib/commercial/simulation.ts): pure integer arithmetic behind finance-scoped source reads; no ledger writes or provider calls.
- [Workspace](../app/dashboard/finance/page.tsx) and [document review](../app/dashboard/finance/[id]/page.tsx): existing dashboard components and styles, separate preparation notices and review controls.

Apply migrations using the existing deployment process before serving the new pages. No credentials or provider configuration are needed for this release. Disabling links is not an authorization control; service checks run on every action/read. The migration adds history and no commercial defaults. Preserve the new records on rollback; do not delete signed references or attribution history to roll back UI.

## Remaining sequence — Stripe activation last

1. Customer-specific attribution and internal eligibility capture are implemented in migration 0070. Complete private policy approval and the explicit lifecycle exceptions listed in [the eligibility runbook](CUSTOMER_ELIGIBILITY.md) before enabling an affected real cohort. Payment-window verification and financial consumption belong to the collection/posting phases below.
2. Collection/source review and the Stripe read-only adapter are implemented and locally tested with synthetic responses. Complete the [documented provider acceptance](BILLING_RECONCILIATION.md) at Jeffrey's final stage; unresolved split/out-of-band/credit/dispute cases remain held for explicit adjustment support before any affected financial cohort is enabled.
3. Recurring/internal-recipient ledger and reviewed monthly statements are implemented in migration 0072. Reconcile shadow results against approved private examples. Complete the explicit exception, credit/partial-settlement and statement-delivery requirements in [the ledger runbook](RECURRING_COMMISSIONS.md) before enabling an affected real cohort.
4. Add client-success calendars, client tasks, check-in/response evidence and permissioned employee notifications. Reuse My day/Services; keep automatic forfeiture and customer outreach disabled.
5. Add explicitly reviewed assistant billing actions after the underlying services and approval contracts are tested.
6. Finalize [Jeffrey's Stripe handoff](JEFFREY_STRIPE_SETUP.md) from the implemented adapter, then let Jeffrey create/verify/connect the account and complete provider-backed sandbox/live acceptance. Connecting keys alone is not final financial acceptance.

The private pack and [gap analysis](REFERRAL_CLIENT_SUCCESS_GAP_ANALYSIS.md) retain detailed requirements. Legal review, actual signatures and final policy decisions remain business-owner work; this release does not certify or replace them.

## Verification

**Recurring-ledger checkpoint, November 15:** 14 new database cases and ten allocation cases passed, together with all 71 prior commercial/billing/operating-model checks (95 total). Migration 0072 was applied from a fresh isolated PostgreSQL database. After the final calculation bounds, all 24 recurring-ledger cases passed again. Ten desktop/phone journeys passed, including original-window approval, saved shadow calculations, disabled-posting controls and synthetic statement review/approval/settlement. The two new journeys passed again after the shared finance-list layout correction. Accessibility/overflow assertions and desktop/phone screenshot review passed. TypeScript, lint, production build and whitespace checks passed; all 143 local links across the eight affected runbooks/summaries resolve. These are local synthetic checks: no actual policy, provider connection, payment, message or production acceptance was activated.

**Billing checkpoint, November 15:** 12 new billing database cases and 12 reader/allocation cases passed, followed by all 47 existing commercial/calculation/operating-model regression cases (71 total). Eight desktop/phone browser journeys passed, including collection mapping/classification and unposted calculation, existing draft/eligibility flows and finance access denial. Accessibility, overflow and desktop/phone screenshot review passed. TypeScript, lint and production build passed. Stripe calls were mocked; no provider sandbox/live acceptance or production deployment acceptance was performed. Source snapshots and review immutability were exercised against isolated PostgreSQL with migration 0071.

**Eligibility checkpoint, November 15:** 22 commercial database cases, ten pure calculation cases and 15 existing operating-model cases passed against isolated PostgreSQL after migration 0070 (47 total). Six desktop/phone browser journeys passed, covering invoice preparation, finance access denial and customer attribution → service period → protected-leave evidence, with accessibility and overflow checks. Eligibility screenshots were visually reviewed at desktop and phone sizes. TypeScript, lint and production build passed. These are local results; no production, payment, signature or Stripe acceptance is implied. The original checkpoint below is preserved as dated evidence.

Local checks use isolated PostgreSQL databases and synthetic counterparties/terms. The existing operating-model integration suite passed all 15 cases after migration 0069; ten new commercial integration cases and ten pure calculation cases passed. TypeScript, lint and production build passed. Four desktop/phone browser journeys passed for invoice preparation/review/simulation and finance access restrictions, including accessibility and overflow assertions. Desktop and phone screenshots were visually reviewed and panel spacing/headings corrected before the final browser pass. All 154 local links across the eight affected/new runbooks and planning documents resolve; `git diff --check` passed. Private reference files remain Git-ignored. These are local results, not production, signature, payment or Stripe acceptance.

**Later November 15 assistant checkpoint:** [Reviewed local invoice proposals](ASSISTANT_BILLING.md) now save new invoice drafts through exact human approval with finance access, version/revision checks and replay protection. This does not issue invoices or authorize Stripe writes.
