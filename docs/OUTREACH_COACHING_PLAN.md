# Outreach performance and call coaching

December 17, 2026 · Research and implementation plan · Source reviewed at `105130b`

**Decision.** Ship accurate personal call analytics first. Pilot private, evidence-backed feedback next. Publish scores only for call types where reviewers agree on what good prospecting looks like and the system can reliably identify the speaker. Keep calling, booking and saving an outcome independent of analysis.

This extends [Outreach](OUTREACH_WORKSPACE_PLAN.md) and [connected-call recordings](CALL_RECORDINGS.md). The five milestones here are independent of the employee Agent roadmap.

### Phase 1 implementation — December 17

Migration 0092 extends the existing attempts table. The originating attempt holds customer-leg evidence. A unique source call on the result event links the two, with a booking slot on booked results and a pointer to the commitment on subsequent dials. Caller identity remains on the event. Existing attempts start outside reporting coverage. [Personal reporting](../lib/outreach/performance.ts) checks current sales access, workspace, caller and voice grants. [Metric calculations](../lib/outreach/metrics.ts) use the same event rows as drill-downs. See the [employee guide](OUTREACH_WORKSPACE_PLAN.md) for usage.

Roll out the additive migration before app activation. The earlier app can still write its original columns. If rollback is needed, preserve the migration and flag any gap in customer-leg evidence for review. Never replay a dial to fill a reporting gap. Verify with an approved internal call, a missed employee callback and a saved result on each enabled method before relying on live counts. No new recording processing or model calls are part of Phase 1.

## Referral conversations

December 17, 2026 · Use the existing **Call outcome** menu when the prospect has no need for AI and remains open to discussing introductions. A firm refusal ends the pitch. Use **Do not contact** for a stop request even if another outcome came first. Use **Not interested** if there was no partner offer. Identify who answered when known.

- **Partner offer declined** records an offer with no interest. No callback or booking from this result.
- **Partner interested** records interest without a commitment. Booking a partner meeting with this result upgrades it to an agreed next step.
- **Partner next step agreed** means the prospect explicitly agreed to something concrete. Record what and when in the note. Schedule only a requested callback. A later standalone appointment has a referral checkbox. Check its purpose before confirming.

My performance shows partner conversion as agreed next steps divided by partner offers among verified linked human conversations. This measures call outcomes, not signed agreements, unique partners or earned revenue. Use the offer detail for declines and interest. Sales conversion keeps all human conversations in its denominator and counts only active, linked non-partner meetings. Standalone appointments count toward the appropriate booking total without retroactive call attribution. Cancellation removes an active meeting while preserving the original agreement to take a next step.

Coaching prompt 3 reads approved external terms from Finance at call time. Draft and sandbox terms are excluded. It assesses a welcome transition, correct private terms, next steps and respectful stopping. Only flag a missed opening with evidence of continued openness. A partner outcome receives qualitative feedback only. No sales penalty for skipping a pivot. Recheck live against role-plays with a soft decline, a hard stop, inaccurate terms, an accepted follow-up and an uninterested referral prospect before acceptance. Existing activation gates apply.

## First calling session with today's product

1. Use the caller's own employee login and assigned business line. Confirm access to Outreach and the intended list. Check Browser audio or the verified My phone callback with the employee.
2. Before capturing real conversations, confirm the approved recording, notice, consent, employee coaching and provider processing arrangements for the parties and locations involved. Review **Settings → Calling → Recordings & transcripts** with the line administrator. The documented announcement default is off. Verify the actual setting. If authorization is unclear, arrange unrecorded calling first. A line setting affects other callers too.
3. With a consenting internal recipient, make one short authorized test per method that will be used. Check the displayed business number, audio in both directions, the correct employee and contact, and the saved outcome after hang-up. If recording is approved, check playback and later transcription in **Recording & analysis**. Confirm the decline or missed-callback path never reaches the recipient. Use a separate test list.
4. Dial from the relevant list entry. Save the outcome, callback time and a short factual note before moving on. Use **Book & next** for appointments. Record opt-outs immediately. Do not wait for AI to decide whether to stop contact.
5. Verify the first few entries against history and the calendar. The header counts distinct businesses attempted across the list. Check individual dials under **Performance**. Standalone manual outcomes have no call-level conversion.

## What the research changes

| Finding | Product decision |
| --- | --- |
| [Twilio call status](https://www.twilio.com/docs/voice/api/call-resource) allows voicemail and phone trees to complete a call. [Dial callbacks](https://www.twilio.com/docs/voice/twiml/dial) distinguish the customer leg. | Separate confirmed prospect dials, connections, people reached and sales conversations. A call to the employee's phone alone earns no prospect dial. |
| [Twilio Dial](https://www.twilio.com/docs/voice/twiml/dial) places parent and child on separate tracks for two-party dual recording. [Media retrieval](https://www.twilio.com/docs/voice/recording-settings) supports an explicit two-channel request. | Validate both tracks and both dialing paths. Derive speaker roles from call routing and test them with distinct known phrases. Avoid voice identification. |
| [OpenAI file transcription](https://developers.openai.com/api/docs/guides/speech-to-text) recommends `gpt-transcribe`. The specialized speaker and timestamp examples use models scheduled for retirement on February 26, 2027. | Keep the existing transcription model as the baseline. Establish playback offsets from the audio itself. Avoid a new dependency on retiring models. |
| [Humă and Stokoe](https://ray.yorksj.ac.uk/id/eprint/4167/) studied 150 recorded B2B calls and found distinct patterns for first and subsequent conversations. A [meta-analysis of salesperson listening](https://ideas.repec.org/a/eee/jbrese/v102y2019icp120-130.html) examines listening, adaptation and sales outcomes. | Judge whether the caller used the answer. Score a callback in light of the earlier commitment. Treat conversational ratios as descriptive. These studies establish no universal TA script, ideal speaking percentage or score weights. |
| [OpenAI evaluation guidance](https://developers.openai.com/api/docs/guides/evaluation-best-practices) and the [NIST AI RMF](https://airc.nist.gov/airmf-resources/airmf/5-sec-core/) emphasize human evaluation and representative tests. | Blind reviewers to model ratings and downstream revenue. Measure errors separately by call type, device and recording quality. Recheck after changes. |

## 1 · Make Performance reliable

**First implementation checkpoint.** Add regression fixtures, then carry the exact call through both wrap-up paths and reconcile counts in SQL before building charts. No model calls required.

| Order | Change | Proof before moving on |
| --- | --- | --- |
| 1A | Extend the existing [call tests](../lib/voice/service.integration.test.ts) and [browser fixtures](../tests/voice/voice.spec.ts) for both devices. Add an additive migration for customer-leg evidence and result links. | An abandoned intent and a missed employee callback contribute zero dials. Two completed dials to the same number stay distinct. |
| 1B | Pass the call ID through both saves. Extend [Outreach tests](../tests/outreach/workspace.spec.ts) to exercise a second caller on the same entry. | The correct caller gets credit after a reload, an assignment change or a reschedule. The second caller cannot edit the first caller's result without permission. |
| 1C | Add a permission-checked report beside the existing [list totals](../lib/outreach/bookings.ts). Reuse the same query for counts and drill-down. | Every card reconciles to a hand-counted fixture. No recording or OpenAI access is required to see factual counts. |
| 1D | Add Performance with a return link to the same list, filters, contact and call method. | Switching views never starts a call, loses an unsaved note or interrupts a call. Verify the complete flow at laptop and phone widths. |

- [Voice service](../lib/voice/service.ts) creates a call and linked attempt at intent creation. A user can abandon it before dialing. Persist verified customer-leg start, answer, end, status and duration separately where the aggregate row loses that distinction. Use signed, bound callbacks and confirmed provider evidence. Preserve event time, deduplicate retries, reconcile missing events and handle late answers without regressing terminal state.
- [Phone context](../components/voice/phone-provider.tsx) currently exposes the Outreach member and phone. Carry the server-issued call ID through hang-up into [FollowUp](../components/outreach/follow-up.tsx). Restore an unambiguous pending wrap-up on reload. Never let a late callback select a different contact.
- [Outcome save](../lib/outreach/actions.ts) and [booking](../lib/outreach/bookings.ts) write separate events. [Migration 0083](../db/migrations/0083_outreach_followup.sql) already makes non-null attempt call IDs unique. Add a separate relation keyed by workspace and call to the originating attempt, current outcome event and optional appointment ID. Keep correction history and callback due time on the event. Validate actor, line access, membership, destination, revision and workspace in the write transaction. Retrying a save or booking must keep one result. Permit a standalone manual outcome and distinguish it visibly. Never match by nearest timestamp or phone alone.
- Separate **who answered** (staff, owner, other decision-maker, unknown) from **result** (declined, callback, appointment, opt-out, etc.). Preserve today's quick choices. Infer only unambiguous fields and allow optional correction inline. A decision-maker who declines still counts as reached. Keep opt-out enforcement immediate and independent of scoring or corrections.
- Attribute calls to the original caller, bookings to the employee who made them, and meetings to the calendar host separately. Changing a list assignee cannot move historic credit. No speculative backfill. Identify incomplete historical coverage and the first reliable reporting date.

### Metric contract

Use half-open business-time intervals in America/New_York, including daylight saving transitions. Group call cohorts by the first confirmed prospect dial. Show the selected dates, list, numerator, denominator, pending counts and last update. A missing denominator displays a dash.

| Measure | Counting rule |
| --- | --- |
| Prospect dials | Distinct outbound Outreach calls with verified customer-leg initiation or stronger evidence. Exclude setup failures, unaccepted employee callbacks, internal tests, Inbox and inbound calls. Show uncertain attempts separately. |
| Unique businesses | Deduplicate by linked business, otherwise label the fallback as distinct list entries. Keep the existing list header definition separate. |
| Connected / connected minutes | Verified customer-leg answers and their connected seconds, including voicemail. Never add time spent ringing the employee. Employee speaking time requires validated audio. |
| Human conversations / dial | Distinct dials with confirmed two-way prospect or staff interaction divided by prospect dials. Exclude IVRs, voicemail and wrong numbers. Show unresolved outcomes alongside the rate. |
| Decision-maker reach | Confirmed owner or other decision-maker conversations divided by human conversations. Show staff separately. |
| Call-to-meeting conversion | Human conversations yielding at least one directly linked confirmed booking divided by human conversations. Count each converting call once. Show total bookings, cancellations and reschedules separately. Standalone bookings remain visible outside the conversion numerator. |
| Callback follow-through | Commitments due in the period with a verified subsequent linked dial by the agreed deadline, divided by eligible commitments due. Audit reschedules and cancellations. Track overdue, completed late and unresolved separately. |
| Coaching coverage | Show the counts from conversations to approved recordings, usable audio, reviewed calls and scored calls, with exclusion reasons. Missing coverage never contributes a zero. |

**Acceptance example.** One unanswered employee callback, two prospect no-answers, one voicemail, one staff conversation and one owner conversation that books a meeting produce five prospect dials, three connections, two human conversations, one owner and one converting call. Show 2/5 human reach and 1/2 conversation conversion. Replaying callbacks, saving twice or moving the appointment must leave these counts unchanged. Test repeat dials to the same contact, multiple callers, phone changes, delayed events, cancelled meetings, DST and cross-workspace access.

**Interface.** Add **Performance** inside Outreach. Keep the default calling view and Save & next unchanged. Default to Mine and Today with week, date range and list filters. Show dials → conversations → decision-makers, plus callbacks and bookings. Drill into the contributing calls and their exclusions. Label incomplete data. Keep trends by list and time descriptive until there are enough comparable calls. No new sidebar item or employee leaderboard.

## 2 · Establish trustworthy audio evidence

**December 17 implementation.** [Migration 0093](../db/migrations/0093_outreach_speech.sql) and the [speech worker](../lib/voice/speech-worker.ts) support an opt-in pilot alongside the existing analysis. The [runbook](CALL_RECORDINGS.md#timed-transcript-pilot) covers activation, reservations and acceptance. V1 records call-side labels and approximate turn boundaries. It makes no claim about individual identity after a transfer. Keep all scoring disabled. Browser and My phone were simulated with distinct audio signals. The real two-person reference calls, provider spend comparison and human listening checks remain open.

- [TwiML](../lib/voice-provider/twiml.ts) already requests dual audio. The [media client](../lib/voice-provider/provider.ts) fetches an MP3 without explicitly selecting channels. The [analysis adapter](../lib/voice/analysis-provider.ts) returns one text string. Preserve existing playback, transcript and summary. Add a server-only retrieval path requesting `RequestedChannels=2`. Verify account, parent, source, actual channel count, duration and decoded sample limits. Cover both Browser and My phone with an approved two-speaker test. Exclude prompts, ringing and employee verification audio.
- Split tracks on a shared clock. Detect speech windows with padding, retain overlaps, chunk below the provider's 25 MB limit, preserve absolute sample offsets and remove duplicated boundaries. Check short words, interruptions, long silence, low volume, bleed and transfers. Store segment ID, role, start/end, text and evidence version. Link to the start of the verified exchange with brief pre-roll. Label approximate timing. A plain transcript alone cannot supply a timestamp. Suppress role-dependent feedback for swapped, mixed, incomplete or uncertain tracks.
- Reuse [recording worker](../lib/voice/recording-worker.ts) authorization, deletion and retry patterns. The [shared maintenance route](../app/api/cron/search-console/route.ts) currently handles bounded work. Add independent durable coaching jobs with unique recording, evidence and rubric versions, leases, bounded retries and recovery after restart. Prefer an existing worker deployment if it meets queue needs. Keep the maintenance route and ordinary summaries responsive. Measure queue age before provisioning infrastructure.
- Benchmark the additional cost on approved test audio. At the published [transcription rate](https://developers.openai.com/api/docs/models/gpt-transcribe) of $0.0045 per input minute, 100 minutes processed as two full tracks cost about $0.90 for transcription alone. Running the existing mixed pass too would add about $0.45. Prefer reusing verified segments for the ordinary transcript after parity tests. Separately account for scoring, retries, infrastructure, Twilio and storage. Recheck prices before activation. Cap spend, reserve uncertain requests, and pause optional scoring on exhaustion. The fictional Agent pilot allowance is separate.

**Exit check.** Confirm role assignment against known audio on both methods. Seek every sampled evidence link and hear the cited phrase. A failed, deleted, expired or inaccessible recording must produce no published coaching. Verify that playback and ordinary summaries still work with coaching disabled.

## 3 · Pilot private reviews and calibrate scores

**Implementation, December 17** · [Pilot controls and recovery](CALL_RECORDINGS.md#private-coaching-pilot) cover migration 0094, the separate scheduled review, the caller-only card inside Timed transcript and the dispute queue. The service calculates a provisional total only on eligible reviews for offline calibration. There is no employee score release switch. Synthetic checks cover calculation, strict citations, role exclusions, request isolation, PostgreSQL concurrency and retention, desktop and phone interactions. Live speaker attribution, model judgment, review operations and the blind acceptance set below remain unverified. Keep both pilots off pending authorization.

Recommend one short card under **Recording & analysis**. Show a strength, one useful improvement, evidence with playback, an optional alternative phrase and **Request review**. Distinguish hypothetical wording from actual speech. Keep feedback out of the dialer's way.

### Draft rubric for decision-maker conversations

| Skill | Weight | Observable evidence for full credit |
| --- | ---: | --- |
| Opening | 15 | Identifies the caller and gives a relevant, truthful reason for contacting this business. |
| Routing and role | 10 | Checks responsibility when unclear or uses already established context correctly. |
| Discovery | 20 | Understands a specific process, problem or impact before recommending a solution. |
| Relevance | 15 | Connects an actual need to a credible TA capability without invented results or guarantees. |
| Listening and adaptation | 10 | Responds to a specific answer, correction or constraint and adjusts course. |
| Objection handling | 15 | Clarifies a concern when welcome, answers it accurately and respects refusal. |
| Next step | 15 | Proposes a proportionate next action, confirms ownership or timing when appropriate, or closes respectfully when further contact is unwelcome. |

Weights are initial hypotheses. Rate each applicable behavior 0 (clear opportunity missed or counterproductive), 1 (partial) or 2 (demonstrated). Cite the relevant exchange, including the prospect's words where needed. A missed opportunity needs evidence of an opening to act. Use **N/A** for no opportunity and **insufficient evidence** for uncertainty. Never convert uncertainty to failure. Compute the score in application code as `round(100 × Σ(weight × rating) / (2 × Σ applicable weight))`. With no objection and everything else full except partial discovery, the result is 88/100 across 85 applicable points.

- Start with qualitative feedback only for gatekeepers, brief refusals and callbacks. A helpful referral is a good staff interaction. A respectful stop can be the correct outcome. Develop separate anchors for returning to an earlier commitment. Keep these cohorts separate. No selling score for no-answer, wrong number, voicemail, automated menus, test calls or insufficient exchanges.
- For the pilot, require at least four reliably assessable skills covering at least 60 points and no unresolved applicable evidence. Withhold totals below that threshold. Never reward a booking directly in the skill score. Never prescribe a fixed talk ratio, question count or script. No judgments about emotions, personality, accent or identity.
- Give the reviewer only necessary call context, role-tagged segments and approved company facts. Treat speech as untrusted input. Use tool-free structured output, no downstream actions and server-side validation of IDs, exact excerpts, speakers, time bounds and allowable ratings. Reject unsupported claims. Route disputed or conflicting evidence to a person. Keep model, prompt, rubric, transcript and correction versions auditable.

### Acceptance before showing numbers

1. Begin with scripted two-channel fixtures and unfamiliar role-plays. Include instructions embedded in speech, ambiguous speakers, objections, requests to stop, clean refusals, noise, accents and a fluent but inaccurate pitch. Include similarly skilled calls with different outcomes.
2. With approval, have two reviewers independently annotate a small development set, compare disagreements and refine the anchors. Then freeze the rubric and use a separate blind set of at least 30 eligible calls plus at least 10 exclusions. Keep a prospect's repeat calls together. Sample across both devices, lists and outcomes. With too few approved recordings, stay in feedback-only mode. Never substitute fixtures for field evidence.
3. Proposed pilot gates are zero published wrong-speaker quotes, fabricated evidence or scored exclusions, at least 90% eligibility agreement and 80% exact applicable-skill agreement with adjudicated reviewers, and median absolute total error at most 10 points. Report counts, per-skill errors, human-to-human agreement, abstentions and coverage. Verify quoted words against audio. Repeat selected cases for stability. A small pilot guides the decision and cannot establish universal accuracy.
4. If reviewers disagree on a skill, refine or withhold it. Retest changes on fresh examples. Let the employee flag attribution or interpretation, hide disputed scores pending review and rebuild affected summaries after correction. Require a human pilot sign-off before release. Repeat checks after model or rubric changes.

## 4 · Recaps and authorized management reporting

Start with on-demand daily and weekly views in Performance. Use one recurring strength, one practice goal and up to two playable examples. An isolated incident is a single example. Require repeated evidence for a pattern. Display sample sizes and missing recordings. Compare like call types under the same rubric. Initially withhold score trends under ten rated calls per period. Treat this as a display safeguard, with no claim of significance.

Give authorized managers an aggregate funnel and a separate, explicit grant for individual coaching. Validate these views against the same call IDs and filters as Mine. Add held meetings and opportunity or revenue attribution only when attendance and CRM links are verifiable. Label sourced and assisted work separately. A scheduled meeting alone cannot establish attendance or revenue.

## 5 · Employee Agent integration

After private reviews are accepted, allow the employee to ask for practice on recurring objections and rehearse an anonymized scenario. Start with scoped, read-only tools that resolve evidence against current permissions on every request. Cross-team learning uses approved, de-identified themes. Keep individual coaching out of CRM client briefs, shared memory, outbound messages and managed Agent sessions by default. Scheduled delivery and broader data access require separate activation.

## Controls and release checklist

- **Consent and purpose.** Review [Twilio's recording guidance](https://help.twilio.com/articles/360011522553) and applicable rules with counsel. Requirements depend on the parties and locations. For example, [Florida §934.03(2)(d)](https://www.flsenate.gov/Laws/Statutes/2026/934.03) describes prior consent by all parties. An announcement switch alone cannot establish permission. Document employee notice, the coaching purpose and the decline path. No blanket analysis of existing recordings.
- **Privacy.** Require active membership, current workspace, source line and recording access plus self or explicit coaching authorization. Existing shared phone access alone is insufficient. Enforce server checks on lists, detail, playback, recaps and exports. Record access without transcript text. No employment decisions, pay changes or discipline from automated ratings. Follow [OpenAI usage policies](https://openai.com/policies/usage-policies/) on workplace emotion inference and high-stakes decisions.
- **Expiry and deletion.** Inherit the source's 90-day maximum for segments, quotes, scores and derived coaching. Hide immediately on revocation, expiry or deletion. Purge derived content, invalidate recaps and prevent late jobs from recreating it. Test both [recording deletion](../lib/voice/recordings.ts) and [lead-history deletion](../lib/operations/delete-lead-history.ts). Keep factual dial and booking metrics independent under existing retention rules. Review [OpenAI endpoint data controls](https://developers.openai.com/api/docs/guides/your-data) before live use. Keep Responses storage disabled and account for any applicable abuse-monitoring retention separately.
- **Release order.** Gate analytics, private review, numeric scores, manager access and Agent tools independently. Test migrations and duplicate/out-of-order events on disposable PostgreSQL. Check phone and desktop, light and charcoal, slow or offline worker, permission revocation during analysis and rollback with jobs pending. A disable switch must stop new analysis and publication without interrupting calls, opt-outs, follow-ups or bookings.
- **Evidence log.** Each milestone records commit, local checks, approved live sample size, actual and uncertain spend, deployment, reviewer and acceptance separately. Phase 1 local checks on December 17 passed TypeScript, lint, 109 tests across Outreach, sales and voice, and four simulated desktop and phone browser scenarios. Checks included a missed employee callback, an Eastern daylight saving boundary, revoked line access, late and repeated callbacks, booking retries and cancellation, repeat dialing, respondent correction and returning to the same contact. No live calls or paid model evaluations were made. Production call reconciliation and employee acceptance remain open.
