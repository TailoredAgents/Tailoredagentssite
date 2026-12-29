# Native agreements and agent revenue sharing

December 4, 2026. This runbook describes the source implementation. Release checks and observed provider results are recorded separately below. Actual company policy, rates, durations and legal profile belong in private program records, never in this public repository.

## Document control and delivery — December 29, 2026

Start with the [daily paperwork checklist](PAPERWORK_READINESS.md). The Finance-scoped Agreements navigation item opens the searchable register, contacts and representatives, and a page of record checks. The manual partner ledger and commercial history remain separate. Native commercial entries open the signing record. Existing stored agreements, tax documents, approvals and permissions are unchanged.

New templates must retain the standard placeholders for their document type. Approval verifies the stored company and template content against the version under review. Confirm legal wording and how free-text scope and cancellation fields affect the terms. New test documents and invitations identify sandbox use. PDFs show the document digest and plain-language verification method. Internal evidence remains in the private audit rows. Previously generated PDFs remain unchanged. The recipient portal excludes drafts, voids and private tax review fields.

The named representative can sign and send, release to the assigned recruiter for an eligible partner prospect, or authorize later delivery from their account. [Scoped MCP tools](OPERATIONS_ASSISTANT_SETUP.md#agreement-tools) can create drafts and issue explicitly released invitations. A direct connection cannot sign or change the destination. Check the current invitation receipt before replacing a link. The worker checks for stale queued invitations before dispatch. Changes cannot recall messages already in transit.

## Prospecting to agreement

Apply migration 0096 before deployment. Positive Outreach outcomes and partner bookings add prospects to **Prospecting → Partners**. In Inbox, choose **Details → Add to Partners**. Repeat saves reuse a linked CRM contact or the same source identity. Unlinked records from different sources can still be separate. A shared phone or name alone never authorizes access. The original recruiter stays assigned. Only that employee and authorized managers work the prospect. No statement or banking access is added.

1. Review prefilled details and submit the signer information to Finance. The prospect remains separate from a financial partner. No automatic email, entitlement or commission.
2. A finance manager opens the prospect and selects **Prepare agreement**. This requires an approved live program. Choose an existing partner if applicable. Verify the legal name, address, signer, email, representative, scope, cancellation and tax reference. **Preview agreement** creates or reuses the partner and signing identity and opens the exact draft for that manager to review. Conflicting identities require Finance review.
3. The named representative can sign and send directly or choose the named recruiter to deliver. In the latter case the company signature is recorded and the document stays in draft until delivery. The recruiter opens **Ready to send** in Partners and selects **Send agreement**. Only that signed document and authorized email are accepted once. Monitor pending, failed or uncertain email in Finance. Void an invalid draft before replacing it.
4. Once signed, a unique completed internal recruiter agreement for the same program appears for Finance confirmation in Partners. Missing or ambiguous matches require review in Finance. Customer attribution and activation remain separate below.

## Staff workflow

Open **Finance → Generate & sign agreements** (`/dashboard/finance/agreements`). An owner saves a versioned program and reviews all three reusable templates: partner referral, internal recruitment and customer agent service. Approval locks that exact program. Changes require a new version. Starter wording is a business draft for owner review; the software does not establish legal approval.

Add the counterparty’s signing contact against an existing CRM partner, teammate or customer. Generate an agreement with their legal name, address, authorized signer, scope, cancellation terms and effective date. Select the company representative’s account and enter their full legal name and title. That representative must personally sign from an account with finance management access. Signing queues the invitation; no agreement is sent merely by generating a draft.

The counterparty reviews the exact document after verifying an emailed code, consents to electronic signing, and types or draws a signature. Both signatures reference the same document hash. Completion preserves an encrypted PDF and audit record. Finance can instead verify and upload a paper-signed copy; both the paper copy and its verification record remain downloadable. A replacement invitation invalidates the previous link and its signing sessions. Completed documents cannot be rewritten.

Link a signed partner agreement to the signed agreement of the teammate who recruited that partner. After the customer service agreement is signed, approve the customer’s attribution once. Conflicting existing attribution is held for review. A partner referral link records introductions in a review queue; it never grants automatic attribution or charges the prospect.

The private portal at `/partner-portal` gives each verified identity its own agreements, payment setup, customers, earnings and statements. It creates no employee membership. After completing an agreement, a signer with recent email verification can continue directly into their own portal; otherwise they verify a new code. Signing-link sessions alone cannot manage billing or banking. Internal recruiter terms are excluded from external documents and portal queries. Tax PDFs are encrypted and finance scoped; Stripe hosts banking and identity collection. Owner review determines tax readiness and contractor/owner classification.

## Billing and calculations

An enrolled customer authorizes recurring card billing through Stripe Checkout after full signature and staff attribution approval. Monthly and annual prices come from the immutable agreement; setup fees are separate. Customer and price creation have durable operation records. Checkout reuses open sessions, reconciles completed sessions and only replaces expired sessions. Existing subscriptions are never silently duplicated. An explicitly configured Stripe customer portal provides invoices and payment-method management.

Exact Stripe customer, subscription and price identifiers drive the recurring classification. Description matching is not used. Unknown prices, unsupported prorations, currency conflicts, stale/incomplete imports and reviewed allocation conflicts hold the customer for finance review. Refunds, credits, partial payments and disputes use the existing billing evidence and exception-review pipeline.

The first successful positive recurring payment fixes each customer’s original clock, independently of clearing. Processing fees remain the company’s expense. Eligible recurring collections exclude taxes, setup and unrelated charges. Annual prepayments are allocated over service months; forecasts reserve future shares and pending collections. Late collections retain their original service-period eligibility. Pauses, upgrades and reactivation do not reset a window.

Recruiter eligibility follows the private program. An official departure preserves accrued obligations and allows only the configured continuation for customers approved and paying before departure. The departure record and original payment anchor are immutable. New customers after departure do not qualify for that recruiter.

The worker appends commission differences to the existing ledger. It stages all calculations before posting any part of a customer. Monthly statements are created once per recipient/mode/cycle after the configured day at 9 AM America/New_York. Negative adjustments offset future statements. Remaining debt is held for review; the application does not debit recipients’ bank accounts.

## Stripe payout and reserve controls

Global Payouts uses recipient Accounts v2, hosted Account Links and USD ACH payout methods. Each recipient needs an active US ACH capability, eligible US USD bank method and reviewed tax documentation. Payout intents and their individual outbound attempts are reconciled through account-pinned API reads. A posted attempt creates one settlement; a returned attempt creates one reversal and reopens the obligation. Reviewed retries retain the payout intent and use a distinct attempt reference. Stripe approval or regulatory requirements are never bypassed.

An exception affecting a customer holds statements containing that customer. A pending account-wide billing scan pauses release until evidence is current. An unknown provider outcome is retried only with its original idempotency key inside the provider retention window; old unknown outcomes require reconciliation rather than a fresh request. Failed/returned payout retries require an owner’s recorded resolution.

Before releasing company revenue, the worker reserves each recipient’s full remaining forecast plus a company-funded fee buffer. It does not treat an accepted payout intent as proof that funds are already reserved by Stripe. Company withdrawals are at most once per Eastern date. Pending/unknown money operations and incomplete source evidence stop company withdrawals. Funding snapshots and operation receipts remain auditable.

Use a verified US storage FinancialAccount and company withdrawal method. Configure Stripe settlement routing so settled customer funds enter that account before any company withdrawal. The previous automatic bank payout configuration must be reconciled with this routing before enabling company sweeps; Stripe’s refund/dispute minimum balance is not a commission reserve. No external-bank funding debit is initiated by this code.

## Deployment and activation

Migration **0085** adds private programs, signing identities, signatures, encrypted artifacts, referral tracking, operation receipts, controls, payout attempts and audit records. Existing commercial preparation and v2 calculation workflows remain separate. The existing five-minute `npm run billing:worker` also runs agreement automation when enabled.

Configure the same artifact encryption key and key ID on web and cron. Back it up in the credential vault with database backups. Losing it makes signed PDFs, tax documents and queued email unreadable. Rotate only with an explicit migration of encrypted records; changing the active key alone is not rotation.

| Configuration | Purpose |
| --- | --- |
| `REVENUE_SHARE_ORIGIN`, `REVENUE_SHARE_WORKSPACE_ID` | Canonical secure origin and authorized workspace |
| `REVENUE_SHARE_ARTIFACT_KEY`, `_KEY_ID` | Base64 32-byte AES-GCM key and retained key identifier |
| `REVENUE_SHARE_WORKER_ENABLED` | Scheduled reconciliation and outbox processing |
| `REVENUE_SHARE_EMAIL_ENABLED`, `REVENUE_SHARE_FROM_EMAIL`, existing `RESEND_API_KEY` | Verified transactional sender; Invitations and OTP are attempted immediately with bounded retries |
| `REVENUE_SHARE_ONBOARDING_ENABLED` | Recipient account creation and hosted bank setup |
| `REVENUE_SHARE_TEST_ACCOUNT_ID`, `_READ_KEY`, `_BILLING_KEY`, `_PAYOUT_KEY` | Separate sandbox account and credentials; equivalent `LIVE` variables are separate |
| `REVENUE_SHARE_TEST_IMPORT_ENABLED` | Additional sandbox reader without replacing the established live reader |
| `REVENUE_SHARE_MONEY_API_VERSION` | Pinned v2 API version; default `2026-11-18.endive` |
| `REVENUE_SHARE_TEST_WEBHOOK_SECRET` | Signed event wake-up endpoint `/api/revenue-share/webhook/test`; independent live counterpart |
| `REVENUE_SHARE_TEST_CUSTOMER_PORTAL_CONFIGURATION` | Reviewed Stripe portal configuration; independent live counterpart |
| `REVENUE_SHARE_TEST_BILLING_ENABLED`, `_POSTING_ENABLED`, `_PAYOUTS_ENABLED`, `_FUNDING_ENABLED` | Deployment gates, each also requiring its corresponding private database control; independent live counterparts |

Billing v1 remains pinned to `2026-10-28.endive`. Keep the existing live billing reader and webhook intact. Live write credentials must be restricted keys. Restrict recipient configuration, financial-account reads, payout-method access, payout-intent/outbound-payment access and company outbound transfers to the functions actually activated. Billing write access is a separate credential. No credential belongs in a browser bundle or tracked file.

For webhooks, configure sandbox and live destinations separately. The agreement endpoint verifies the signature/mode/context and deduplicates delivery, then queues reads. Event payloads never establish an amount owed or proof of payment. Existing billing webhooks continue importing financial evidence. Monitor the outbox, source holds and provider-operation queue; a successful HTTP creation response is not proof of bank arrival.

Before live activation, complete the sandbox flow through signing, Checkout, recurring invoices, clearing, refunds, annual recognition, recipient onboarding, payout posting/returns and company reserves. Review the exact private templates and customer attribution, verify settlement routing and fee reserve, then authorize a bounded real customer pilot. Do not enable live money movement merely because source tests pass.

Finance can download mode-specific CSV accounting exports; recipients can download only their own statements. Signed PDFs and tax documents require authenticated, scoped download requests and are never publicly indexed. CSV text cells are protected against formula interpretation.

## Verification record

Local checks on December 4: 25 new unit/database tests passed, including exact-version signing, OTP limits, portal isolation, immutable evidence, original windows, prepayments, pending-funds reserves, refund adjustments, eligible/archived bank methods and posted/returned/retried settlement idempotency. The broader targeted run passed 108 tests; 42 legacy integration tests were skipped without their separate database variable. A separate isolated database run passed all 69 billing, commissions and commercial integration tests. Desktop and phone browser tests passed through staff generation/signing, counterparty email verification, typed/drawn signature, PDF download, private portal continuation and access isolation. TypeScript, lint and the production build passed. Deployment evidence is recorded separately below.

Actual Stripe sandbox checks used synthetic contacts, signed local fixtures and test funds. The current API created exact recurring/setup prices, completed a hosted card Checkout subscription, and imported its invoice with the signed price mapping. The pending receipt fixed the original payment clock, reserved the expected future shares and produced no prematurely payable earnings. Both recipient accounts acquired active US ACH capability and eligible bank methods. A funded storage account sent a test payout; Stripe subsequently reported its intent and individual outbound payment as posted. A second test payout returned with a closed-bank-method reason. Updating that same intent to its verified test method produced a distinct, posted retry attempt. Local settlement tests separately cover reopening the obligation and recording that retry without duplication. Creation of a company withdrawal method received a provider access/approval rejection and was not retried through another credential. Company sweeps therefore remain unverified and disabled. The sandbox customer portal also accepted an invoice/payment-method-only configuration and returned a hosted session. The synthetic subscription was set to cancel at period end after acceptance. Provider checks found and corrected current Checkout payment-method naming, indexed GET include parameters, hosted Account Link URLs and the payout method's top-level archived field. No live customer, payment, agreement email or payout was created by these checks. Provider refund/dispute recovery, annual-cycle/time advancement, full monthly payout scheduling and company settlement routing remain live-activation acceptance gates; local simulation coverage is not represented as observed provider acceptance.

### Production observation — December 4

Application commit `115151c` deployed from `main` to both the existing web service and five-minute billing cron. Render recorded migration 0085 applied, the worker release live at 18:36 UTC and the web release live at 18:38 UTC. Matching encryption and sender configuration were saved on web and cron, with all new billing/posting/onboarding/payout/funding gates off. The encryption-key backup is private and excluded from Git.

The authenticated production workspace loaded successfully. The confirmed company policy and legal profile were saved as a private live-mode **draft**, with all three templates awaiting owner review. Live database activation controls were explicitly saved disabled. No customer agreement or enrollment was created. The public portal returned HTTP 200 with private/no-store, no-referrer and noindex headers, no marketing-consent banner or browser errors, and no horizontal overflow. An unauthenticated finance API request was rejected. Actual transactional email delivery remains unobserved because no invitation or OTP was sent during production setup.

Primary integration references: [Global Payouts recipient creation](https://docs.stripe.com/global-payouts/recipient-creation), [sending and retrying payouts](https://docs.stripe.com/global-payouts/send-money), [sandbox testing](https://docs.stripe.com/global-payouts/testing), [Treasury](https://docs.stripe.com/treasury), [FinancialAccount API](https://docs.stripe.com/api/v2/money-management/financial-accounts), [IRS Form W-9](https://www.irs.gov/forms-pubs/about-form-w-9), and [federal E-SIGN statute](https://www.govinfo.gov/content/pkg/USCODE-2024-title15/pdf/USCODE-2024-title15-chap96-subchapI-sec7001.pdf). These describe the integration and recordkeeping context; they do not approve an individual agreement.

### Guided production-site demonstration — December 4, afternoon

Jeffrey requested a complete walkthrough with actual email invitations to his designated address, stopping before real revenue payouts. A separate test-mode program and three clearly nonbinding demonstration agreements were prepared on the live site. The demo partner/customer records are labeled; the customer is inactive. The original live-mode program remains unapproved. Actual policy, recipients and record references remain in the private acceptance pack.

Sandbox credentials, customer billing portal, import, Checkout, onboarding and test posting are configured on web and cron. Both live and test bank payouts/company withdrawals remain disabled; all live billing/posting gates remain disabled. The sandbox has a separate snapshot webhook with 23 billing/subscription events. Its signed delivery returned HTTP 200 at 2:41 PM Eastern; the configured worker also completed successfully. These checks establish configuration readiness, not completion of the human signing/payment walkthrough.

The general test run passed 1,052 cases initially, with three export tests blocked by a missing `python` command and 844 environment-dependent cases skipped. The three blocked cases passed with an isolated Python 3 launcher. A separate isolated database run passed 94 agreement, billing, commercial and commission checks; desktop and phone signing checks also passed. No application code change was required for the test environment issue.

At this checkpoint the three demo agreements await the named representative's personal company signature. No invitation, recipient signature, demo attribution or demo customer payment has yet been claimed as complete. Signing and sending queues the requested email; continue through email verification, both-party PDF/audit, the three portal identities, referral approval, sandbox customer Checkout, recipient bank/tax setup and ledger verification. Preserve the real-money blocks throughout the walkthrough.

### Invitation-delivery follow-up — December 4

The guided demo recorded the representative's signature, but the queued invitation had not appeared in the recipient mailbox. The review page previously described an issued agreement as “Sent” without showing the outbox outcome. Migration **0086** adds the email-provider receipt, response status and acceptance timestamp. Issue and replacement-link actions now attempt their own queued invitation immediately; the existing lease and idempotency key prevent duplicate worker attempts. Finance sees queued, sending, accepted, failed or uncertain status and a safe configuration error. Provider acceptance is explicitly distinct from inbox delivery; raw provider messages, invitation tokens and OTP content are not exposed by the status view.

Local follow-up checks: all 27 agreement unit/database tests, TypeScript, lint and production build passed. Desktop and phone signing checks also passed, including the queued/disabled email state. Commit `d33e7f8` deployed to cron at 2:54 PM Eastern and web at 2:56 PM; migration 0086 applied. The original partner invitation subsequently reached the user, who personally completed both signatures and sandbox bank setup; its signed PDF returned HTTP 200. Connector and customer invitation acceptance receipts were recorded at 2:57 and 2:58 PM. The customer invitation was accepted during the sign/send action. Recipient completion of those two documents, attribution and demo Checkout remained pending at this checkpoint. This follow-up does not activate billing or money movement.

### Guided-demo clarity follow-up

The demo's three agreements are now personally completed, both sandbox recipients report bank readiness, and clearly marked synthetic upload fixtures exercise document review without certifying real tax readiness. The approved synthetic customer attribution and public referral-intake review are linked. Sandbox Checkout is prepared; payment completion and source reconciliation still require observation.

Invitation and completion subjects now identify partner, internal connector or customer documents, so recipients can distinguish multiple agreements in one mailbox. The finance attribution table separates each recipient's projected shares from earned shares and displays the earned calculation cutoff. Projections include recorded receipts awaiting clearance; earned amounts require completed service months and cleared funds. Totals include prior periods and are not payout confirmations. These reads stay finance-scoped and do not expose internal amounts to partner/customer portals.

Local checks for this follow-up: 27 agreement unit/database tests, TypeScript and lint passed. The existing pending-collection integration check now also verifies the separate partner/connector projections and cross-workspace isolation. The production build also passed. Deployment and payment outcomes remain to be observed.

### Partial-month rounding correction

The real sandbox walkthrough exposed a one-cent projection drift when one recurring invoice covered parts of two calendar months. Independent month rounding could change the recipient's total percentage. Native agreement calculation revision `agent-service-v3-r2` now rounds each entitlement's total invoice share once, then apportions cents deterministically across its service months using exact integer arithmetic. Recognition filters this fixed allocation by completed month, so advancing the cutoff does not shuffle prior-month cents. Refund recalculation, earning windows and monthly revenue caps remain enforced. The legacy `calendar-month-v2` convention is unchanged.

The revision is included in immutable run fingerprints, preserving older calculation evidence and ensuring corrected calculations receive new runs. No demo earnings or payouts had been posted when the discrepancy was found. Local checks passed 108 agreement, commission, billing and commercial tests, TypeScript and lint; the new regressions cover partial-month totals, stable recognition cutoffs, annual totals and refunds. The production build also passed. Commit `8296304` deployed to cron at 3:14 PM Eastern and web at 3:15 PM; the 3:15 worker completed successfully and the actual demo projections reconciled exactly, with no holds or pending provider operations.

### Guided-demo observed result — December 4, 3:15 PM Eastern

All three nonbinding demo agreements were personally completed by the user. Each executed PDF downloaded successfully through scoped access. Both sandbox recipients reported ready bank methods; explicitly synthetic PDFs exercised encrypted tax-document upload and owner review only, without claiming real tax certification. The public referral intake, finance acceptance and customer attribution were recorded against the completed documents.

Hosted sandbox Checkout produced a paid recurring-plus-setup invoice. Signed webhooks returned HTTP 200; canonical import established the original first-payment date and exact signed price mapping. The customer billing portal displayed the paid invoice and test payment method. The partner portal displayed its original earning window; the connector portal showed ongoing eligibility. The revised projected shares reconciled to the private program's exact rates with setup excluded. Earned amounts remained zero because no covered service month had closed. There were no payout records, source holds or pending provider operations.

The synthetic subscription is scheduled to cancel at the end of its first period, with Stripe displaying “No further invoice”; no refund was requested. Both modes' bank payouts and company withdrawals remain disabled, as do live billing and posting. The original live program remains unapproved. The demo establishes actual signing, delivery, onboarding, collection, attribution and projection behavior. It does not establish real tax readiness, live settlement routing, a provider refund/dispute recovery cycle or an actual month-close/statement/payout cycle for these records. Earlier independent sandbox payout/return acceptance and local monthly-cycle tests remain separately documented above. Private IDs, amounts, dates and receipts are retained in the ignored acceptance pack.

### Document control verification — December 29

The final isolated run passed 288 checks across 18 files covering agreements, relationships, commercial documents, client follow-up, commissions, billing and Operations OAuth/MCP. The direct connection created all three draft types and issued each personally released invitation to a mock transport once. Changed recipients, modes, document digests, stale approvals, conflicting account authority and concurrent claims were tested. Checks included paper evidence, program content changes, pre-issue privacy, obsolete queued links and the record checklist. Two Chromium browser runs (desktop and phone emulation) passed through search, signing, email-code verification, PDF download and scoped portal access. The phone path also held and released an invitation. Both downloaded PDFs were inspected locally. Lint, TypeScript, the scripted Vision check and the production build passed.

The broader library run passed 1,261 tests and skipped 778, with no failures. These counts overlap the focused checks. Local verification used synthetic fixtures, isolated Postgres instances and local email captures. No template approval, email, provider transaction or permission change was made for a real company or counterparty.

Render reported `42820e4` live on the web service and billing worker on December 29. Both production OAuth discovery documents advertised `agreements:read`, `agreements:write` and `agreements:send`. An unauthenticated visit to the register redirected to sign-in. The portal returned private, no-store, no-referrer and noindex headers. The two unauthenticated API checks returned HTTP 400 without records.

Those public checks do not establish private access or delivery. A Finance reviewer still needs to reconcile the live register and outside documents, confirm approval and signing authority, and verify the full invitation and inbox journey with the intended reauthorized account and an approved sandbox recipient.

### Finance summary and recovery exercise

December 29 follow-up. The [private summary](PAPERWORK_READINESS.md#capture-the-review) uses the same review criteria as the dashboard, with counts across all pages. Live evidence checks compare the body to the stored digest and verify workspace and identity on artifact references. Database triggers already prevent edits to approved programs and signed content. The app also checks for an inconsistent stored program fingerprint at draft creation.

Local evidence includes 290 passing tests across 18 files and two Chromium journeys. Checks covered Finance permissions, a second workspace, a result set larger than one page, omission of personal fields, version integrity and rejection of a portal-only session. A custom-format dump of the isolated browser database was restored to a separate empty database. Both test PDFs opened using the synthetic key. The stored body and file digests matched and both signatures for each agreement referenced its document digest. This exercise did not test a hosted backup or production key custody.

Lint, TypeScript, the scripted Vision check and Next production compilation passed. The local Apple Silicon worker needed the pinned Node 24.24.0 binary from the official Node distribution after npm omitted the optional native package. Its archive checksum matched the release manifest. No dependency or runtime version changed.

The Finance report shipped in `09f4c05` on the web service and billing worker. The unauthenticated production download redirected to sign-in with private, no-store headers. A signed-in live export must be evaluated separately.

The PDF renderer now keeps the standard closing clause and both signer names together when they fit on a single page. A local pagination test extracts the rendered text to verify the grouping. Three fictional agreements were rendered and checked, and both browser journeys passed again. Existing executed copies are unchanged.

December 29 release verification. Render reported `2c6756a` live on both the web service and billing worker. The final local library run passed 1,264 tests and skipped 778 with no failures. The unauthenticated production summary again redirected to sign-in. This establishes deployment and the public access boundary only. The signed-in inventory, authorized delivery, hosted restore and company approvals still require evidence.
