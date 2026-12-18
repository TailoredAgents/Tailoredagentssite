# Connected-call recordings, transcripts and summaries

## Suggested call outcomes

New AI summaries request a short result and an optional outcome supported by an exact transcript excerpt. This uses the existing notes request independently of speech separation and coaching. Missing or unverified quotes suppress the suggestion. The suggestion can prefill a linked Outreach wrap-up while it is open. No automatic disposition, suppression, assignment or communication occurs. Verify the interpretation before saving. Existing summaries remain readable without reprocessing.

## Private coaching pilot

December 17, 2026 · Outreach Phase 3 · Migration `0094_outreach_coaching.sql`

Apply migration 0095 before using [referral feedback](OUTREACH_COACHING_PLAN.md#referral-conversations). Prompt 3 uses only the external rate and duration from the latest live program approved when the call began. Without approval it skips terms judgments. It treats partner outcomes separately, including an unknown respondent role for qualitative feedback only. Remove earlier pilot IDs before rollout unless a fresh paid review is authorized. Never mix prompt versions in calibration.

**Activation stays off.** Verify [timed speech](#timed-transcript-pilot) against approved reference audio first. Obtain distinct approval for coaching, processing scope and cost. Configure the existing scheduled route and dashboard with the same settings. Keep normal AI notes independent.

- Require working call analysis and line credentials. Set `OUTREACH_COACHING_WORKSPACE` to the approved workspace UUID, `OUTREACH_COACHING_PILOT_IDS` to comma-separated approved recording UUIDs and `OUTREACH_COACHING_METHODS` to verified methods (`browser`, `phone` or both). No bulk intake. Unset the pilot IDs to stop new reviews and hide the card. In-flight requests can still finish.
- Set `OUTREACH_COACHING_MAX_REQUESTS` to a positive cumulative workspace ceiling only after pricing the approved workload. Each request allows 48,000 UTF-8 bytes of segments plus context, instructions and schema, and 3,600 output tokens. This is a request limit, not a dollar cap. Include corrected revisions and uncertain attempts. Monitor reserved, confirmed and token counts in `outreach_coaching_usage` against provider billing. Never draw from the employee Agent pilot. No additional infrastructure required.
- Each scheduled pass claims at most one eligible revision and commits its reservation before sending. Only bounded turns, duration, respondent category, outcome and callback flag enter the tool-free review with storage disabled. Speech may contain sensitive data. No raw audio, CRM notes or identifiers from the surrounding records are appended. Confirm provider handling separately.
- Require a linked, known human outcome and ready two-sided transcript. Exclude internal tests, unknown roles, no answer, wrong numbers and voicemail. Corrections invalidate the old review. Access, source revision and expiry are checked again at publication and read. Deleting or expiring the recording removes the review with its speech data. A failed or interrupted request stays charged against the ceiling. Pending jobs older than five minutes become failed on a subsequent enabled pass. No automatic paid retry. Reconcile failures and provider usage before authorizing a new version.
- Only the originating caller with active access sees feedback under **Recording & analysis → Transcript, summary & follow-ups → Timed transcript**. **Request review** hides feedback and records the reason. The designated pilot reviewer must check disputed rows by requested time within their authorized scope. There is no automated notification or manager feed. Verify the audio and disposition with the caller, retain the evidence under the recording policy and keep disputes suppressed pending adjudication. No automated reinstatement.
- The [rubric and release gates](OUTREACH_COACHING_PLAN.md#acceptance-before-showing-numbers) require independent human checks. Quote matching verifies provenance only. A misleading interpretation or incorrect transcription can still occur. Never use pilot output for employment decisions.

## Timed transcript pilot

December 17, 2026 · Outreach Phase 2 · Migration `0093_outreach_speech.sql`

The [employee guide](OUTREACH_WORKSPACE_PLAN.md#reviewing-an-eligible-recording) covers playback. This pilot adds a second transcript for explicitly eligible outbound Outreach calls. The original MP3 player, full transcript, summary, tasks and client memory continue as before. The pilot never writes transcript fragments into client memory or Agent sessions.

### Deployment and approval

1. Apply migration 0093 before app activation. Keep the existing voice and scheduled recording services. The authenticated reporting job runs one separate speech batch per invocation. The cron service needs no audio or model credentials.
2. New processing defaults off. Confirm permission for recording and additional processing, the employee's current line grant, provider retention and a separate allowance before enabling. Keep the existing analysis configuration. Configure the following on the web service only.

| Variable | Meaning |
| --- | --- |
| `OUTREACH_SPEECH_WORKSPACE` | One approved workspace UUID. |
| `OUTREACH_SPEECH_SECONDS` | Positive cumulative ceiling on reserved audio input seconds across all attempts for this workspace. An absent or invalid value stops work. Verify actual charges separately. |
| `OUTREACH_SPEECH_PILOT_IDS` | Comma-separated internal recording UUIDs approved for the two-person pilot. Use the recording IDs, never provider secrets. These specific recordings can be processed independently of the automatic date window. |
| `OUTREACH_SPEECH_FROM` | Leave unset during the pilot. For subsequent automatic intake use an approved UTC ISO instant ending in Z. Earlier recordings are excluded except explicitly listed pilot IDs. |
| `OUTREACH_SPEECH_METHODS` | Leave unset during the pilot. After listening checks, enable only accepted methods with `browser`, `phone` or `browser,phone`. Automatic intake also requires the date, line auto-analysis and completed ordinary analysis. |

3. Use two consenting internal participants. For each method confirm the employee says a known opening, the other participant gives a distinct response and they interrupt once. Verify the destination leg actually connected. My phone must also have the press-one acceptance event. Include short replies, a quiet speaker and a silence. Check all pilot links against the audio. Confirm that pre-call prompts and ringing are absent, both sides match the known phrases and seeking reaches each exchange. Test a declined personal callback separately. Record the method, number of samples, actual and uncertain charges, queue delay, offsets, missing or incorrect words and reviewer decision. Never infer permission to process other calls from one pilot.
4. Stop new work by removing the cap and restarting the web service. In-flight requests may still be charged. Keep the migration for rollback. Completed evidence follows recording access and retention. Deleting the source removes the derived content. Removing a provider key would also interrupt existing AI notes.

### Evidence and limits

The server validates [Twilio dual recording metadata](https://www.twilio.com/docs/voice/twiml/dial) and asks for [two channels](https://www.twilio.com/docs/voice/recording-settings) in a private WAV. The decoder accepts interleaved 8 kHz 16-bit stereo PCM within one second of the confirmed duration. The parent track is the caller in these two outbound paths. The child track is the recipient. The audio windows use a shared timeline with padding, allow overlap and split long turns at up to 20 seconds. Each mono WAV goes to the existing [file transcription API](https://developers.openai.com/api/docs/guides/speech-to-text). No voiceprints are created. The labels identify call legs only. The worker rejects unsupported files, missing tracks, strong duplication and certain repeated excerpts. It cannot detect every echo, prompt, swapped track, transfer or transcription error. Hold back any questionable route.

The worker keeps only the transcript segments and an audio fingerprint. A batch re-fetches the bounded WAV, checks the fingerprint and submits up to three windows concurrently. Large calls can take multiple scheduled runs. Measure bandwidth and queue age before enabling at volume. The two-minute lease and three attempts per batch allow interrupted work to resume. Incomplete batches remain private. Expiry immediately blocks reads, and maintenance purges expired data. Recording deletion and lead-history deletion trigger a database purge.

Operators can inspect progress without accessing speech. Run the following against the approved workspace using a bound workspace UUID.

```sql
SELECT method, state, issue, count(*), min(created_at) AS oldest
FROM outreach_speech WHERE workspace_id=$1 GROUP BY method,state,issue;
SELECT reserved_seconds, confirmed_seconds,
       reserved_seconds-confirmed_seconds AS uncertain_seconds
FROM outreach_speech_usage WHERE workspace_id=$1;
```

Reservations round each uploaded window up to a second and include retries. Confirmed seconds count successful provider responses. Keep the remainder reserved even after interruption or deletion. Compare against the provider invoice and [current price](https://developers.openai.com/api/docs/models/gpt-transcribe). The ledger excludes Twilio charges and ordinary analysis. It never resets automatically. A paused job requires operator review of access and remaining capacity. Once resolved, requeue that approved job only with `UPDATE outreach_speech SET state='queued', attempts=0, issue=NULL WHERE workspace_id=$1 AND recording_id=$2 AND version=1 AND state='paused'`. Failed or ambiguous audio requires review before any further processing.

### Verification on December 17

Local checks passed for both calling methods using synthetic PCM and mocked provider responses, repeated claims, interruption recovery, changed media, spending limits, late deletion, expiry and grant revocation. Desktop and phone Chromium checks used a simulated call, test transcript and muted fixture audio to verify forward and backward seeking. No live calls, customer recordings or paid API requests were used. Live speaker accuracy, commercial usage and employee acceptance remain open.

## Original recording rollout

**Owner confirmation, October 22, 2026:** following deployment and the activation instructions, the owner reports that the recording/analysis setup is verified. Treat initial OpenAI activation and the basic live recording/analysis check as completed by the owner. This is owner-reported acceptance; it does not claim independent production testing of every deletion, retention or access-control scenario. The setup instructions below remain a reference for future configuration.

October 22, 2026. The owner reports live calling and two-way SMS are working. This increment adds automatic connected-call recordings and optional OpenAI analysis to that existing Inbox. New recording/transcript acceptance is separate from that earlier calling confirmation.

## Behavior

- New answered incoming and outgoing calls are recorded automatically in dual-channel audio. As explicitly requested by the owner, the recording announcement defaults **off**. Owners/admins can change automatic recording, announcement and automatic analysis in **Settings → Calling → Recordings & transcripts**. Changes apply to subsequent calls; a call snapshots its recording settings before dialing. Calls already in progress at deployment are not retroactively recorded.
- Incoming calls that immediately go to voicemail retain the separate voicemail recording path. Connected-call capture starts at answer, rather than recording ringing. The existing one-hour call limit remains. A pending card does not claim the provider has delivered audio.
- The call's timeline entry contains an authenticated audio player and an expandable transcript/summary section. Summaries contain highlights and suggested follow-ups with expandable verbatim transcript evidence. Suggested follow-ups can be edited and copied into a reply or explicitly saved using **Create task**, with a teammate and due date. Tasks and customer messages still require explicit human action. Since migration **0020**, the worker can automatically save evidence-backed call takeaways to the [client brief](UNIFIED_INBOX.md#client-brief-and-durable-memory-october-24-2026); it does not autonomously change sales stages, projects or billing. Suggestion edits are temporary until copied or saved as a task. [Call follow-up tasks](CALL_FOLLOW_UP_TASKS.md) describes the migration **0015** handoff and Home workflow.
- Call read grants cover the recording and analysis. The existing recording-management grant (`can_manage_voicemail` in storage) permits deleting both voicemail and connected-call audio. The updated Settings labels explain this. A viewer remains read-only. Current membership, workspace, line/account and grants are checked again on each protected request, including after provider audio retrieval.
- Signed recording callbacks are tied to the chosen call and independently verified against Twilio's account, parent call, source, channel count and duration. Duplicate callbacks cannot requeue finished analysis, replace an established recording identity or resurrect deleted content. A bounded worker poll recovers missed callbacks; provider outages are not classified as proof that no recording exists.
- Audio, transcript and summary share a **90-day** expiry. Reads immediately hide expired/deleting/deleted content. Deletion immediately erases local transcript/summary and hides playback, then removes provider audio. Failed provider deletions retry in the scheduled worker, at most ten attempts; inspect exhausted failures. Twilio storage charges can continue until provider deletion succeeds.
- Saved client-brief facts have a separate **24-month** retention period. Normal recording expiry preserves those short facts; explicit recording deletion also removes its derived memory. Memory access continues to require the original source's current permissions.

## Enable analysis in Render

Recording uses the existing Twilio connection and requires **no new number webhook or TwiML App changes**. The application includes its signed recording callback in the generated TwiML.

1. Deploy website migration **0014_call_recordings.sql** and this source. The existing Render build applies migrations automatically. Existing verified lines default to recording on, announcement off, automatic analysis on, matching the owner's instructions. Existing call history is preserved.
2. In the **tailored-agents-web** service's **Environment**, add `OPENAI_API_KEY` using the owner's API key. Keep it server-only. Add `CALL_ANALYSIS_ENABLED=true`. Save and redeploy. Keep existing Twilio, Mail and worker secrets unchanged; never put keys in chat, source or screenshots.
3. Check **Settings → Calling → Recordings & transcripts** for the three preferences. Recording works independently of the OpenAI switch. Automatic analysis begins for new ready recordings when its configuration is enabled. Earlier ready recordings can be queued using **Generate transcript & summary**.
4. Confirm the existing **tailored-agents-search-console-sync** cron service is running. Its repository schedule is every five minutes and its existing shared secret authenticates `/api/cron/search-console`. This endpoint now runs bounded recording maintenance and analysis stages alongside reporting; the script continues while due work remains, within its existing 210-second invocation budget. No OpenAI key belongs on the cron service: processing happens in the web service.
5. Place one short owner-authorized test call, hang up, and refresh the conversation. Verify playback first. After a worker run, expand **Transcript, summary & follow-ups** and verify the transcript, summary and evidence. Check **Trigger Run** on the existing cron service if waiting for its next schedule. A summary failure retains a successful transcript; an explicit retry resumes the missing stage.

Source implementation and synthetic tests do not independently verify production credentials or actual call/analysis delivery. The owner subsequently confirmed the basic live setup as recorded above; do not repeat initial activation merely because the original delivery record below predates that confirmation. Jeffrey's Meta/shared-email/SEO checklist stays separate.

## Processing and limits

The existing authenticated worker leases one eligible recording stage at a time using a unique token. Each provider attempt is recorded before I/O; completion requires the same lease, ready audio and unexpired retention. Two worker invocations cannot claim the same stage. A deleted or expired recording cannot have transcript/summary restored by an in-flight result. A stale lease becomes a visible failure requiring review rather than silently repeating a paid request.

Transcription is checkpointed before summarization. Each stage permits at most three attempts, including explicit retries. Summaries are schema-validated; every evidence quote must occur verbatim in the transcript. Call content is untrusted model input, no tools are supplied, and no external or CRM actions are executed by a model. Model output is rendered as plain text.

The adapter uses [GPT-Transcribe](https://developers.openai.com/api/docs/guides/speech-to-text) at `/v1/audio/transcriptions` and [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) with [structured outputs](https://developers.openai.com/api/docs/guides/structured-outputs) at `/v1/responses`, with `store:false` on summaries. No deprecated Whisper model was copied from the reference project. The first version provides full transcript text and verbatim evidence, not speaker identities or invented timestamps.

Audio playback is bounded to 64 MiB; the first transcription version accepts at most 24 MiB and 150,000 transcript characters. Oversized/empty audio, unavailable models/credentials, timeouts, refusals, invalid summaries and unsupported evidence become visible failures. Long-audio chunking and timestamped/speaker-labeled transcripts remain refinements. Playback can remain available when analysis fails. API calls have fixed official origins, redirect refusal, response-size bounds and timeouts; provider credentials and recording URLs never enter the browser.

Reference reviewed: StonegateOS's [call-analysis adapter](https://github.com/TailoredAgents/StonegateOS/blob/main/apps/api/src/lib/call-analysis.ts), [recording persistence](https://github.com/TailoredAgents/StonegateOS/blob/main/apps/api/src/lib/call-recording-persistence.ts) and [outbox recovery](https://github.com/TailoredAgents/StonegateOS/blob/main/apps/api/src/lib/call-recording-outbox.ts). Reused the design principles of durable attempts, separate stages, bounded retry and cleanup; no Stonegate records, accounts or home-service fields were imported.

## Verification

Verification: 345 code/PostgreSQL tests across 35 files, all 20 existing/new calling desktop/phone scenarios, the new recording flow in both light/dark palettes, and four shared Inbox history/draft/send regression checks passed. Lint, TypeScript and the production build passed. Synthetic browser fixtures generate fake dual-channel audio references and preseed analysis for UI checks; code/database tests exercise the actual lease/checkpoint/retry/deletion flow with mocked providers. These checks make no live Twilio/OpenAI requests. Deployment and new owner acceptance remain separate from these automated results.

Previews: [desktop](previews/call-recording-desktop.png), [phone](previews/call-recording-phone.png), [dark desktop](previews/themes/dark/providers/call-recording-desktop.png), [dark phone](previews/themes/dark/providers/call-recording-phone.png).

## Website delivery

Historical deployment evidence follows. The owner confirmation at the top supersedes the pending initial-activation status at this release's cutoff.

Source **423106aa7ebd5bf777de2c83c6a6a8b8a9561ff9** was pushed to `main`. Render reported success on **October 22, 2026 at 2:26:16 p.m. EDT** (18:26:16 UTC), GitHub deployment **7260177290**, [Render deployment](https://dashboard.render.com/web/srv-db6hod8473hc739q2uo0/deploys/dep-dbd59mgu01pc73bn9d4g). Health and sign-in returned 200; anonymous Inbox/connected-recording media requests redirected to sign-in (307); recording and customer-answer callbacks rejected GET (405). The workspace was clean after pushing. No live recording, transcription or summary was independently generated in this release check; the owner still adds the OpenAI key/switch and performs the short acceptance call.
