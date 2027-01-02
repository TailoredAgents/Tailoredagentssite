# Talk to Vision

January 1, 2027 · Local backend candidate based on iOS source `f9f4d78`, including the Build 8 operation introduced in `344b10b`. No production grant, voice activation, real conversation, paid call or measured device latency is implied.

## Where the wait comes from

| Stage | TA Build 7 at `ea7cd7c` | EDITH source at `940ddde` |
| --- | --- | --- |
| Start and capture | [Phone access](../apps/ios/TailoredAgents/VisionAccess.swift) and Start voice were separate. Apple speech recognition runs on the device. A final transcript or about 1.15 seconds of quiet plus stable text ended the phrase. | `liftoff/apps/ios/Liftoff/VoiceConversation.swift` uses a live connection. The user is told microphone audio and recent context go to OpenAI. |
| Response | [Voice room](../apps/ios/TailoredAgents/VoiceRoom.swift) posts text. The server builds chat state before the after-response job starts. The client initially waits one second between checks, then two. | `liftoff/lab_openclaw/live_voice.py` negotiates WebRTC audio with a server-side session attachment. It receives partial transcripts and delegation events. |
| Thinking and work | [Conversation-only turns](../lib/assistant/voice-conversation.ts) have multi-turn history but a single model request per answer. They explicitly disable all tools. The [provider](../lib/assistant/chat-provider.ts) uses the normal reservation ledger and default Sol low profile, buffers the complete result and validates it. | EDITH can delegate selected work across a separate control channel. Its transcript alone does not authorize tools or recipients. |
| First audible reply | A completed, saved message must reach the phone before [local speech synthesis](../apps/ios/TailoredAgents/VisionVoice.swift) can start rendering audio buffers. The browser dictation upload endpoint is unrelated. | A live media stream can start playing before a complete text answer is saved. |

These are sequential waits and configured intervals. They do not establish a measured end-to-end delay. The same worker's workspace lease can also defer a turn when other work is running.

## One endpoint for the Build 8 candidate

The [native contract](../apps/ios/NATIVE.md#build-8-candidate--voice-entry-and-response-time) chooses the new operation only with both ordinary eligibility and `voiceAgent: true`. Keep the flag off until deployment and device testing are coordinated. `ASSISTANT_VOICE_AGENT_ENABLED=true` enables the candidate on the server. Leave it unset or false to disable new agent turns and prevent existing ones from advancing. No schema migration or new account permission is needed.

- Use authenticated `POST /api/assistant/chat` with exactly `operation: "voiceAgent"`, `threadId`, unique `requestId` and a 1–2,000 character text message. The same session, origin, role, rate limit, ownership, grant, history, spending and revocation checks apply. The API accepts no selected role, grant, tools, files or approval. Existing `voice` requests stay conversation-only.
- The [route](../app/api/assistant/chat/route.ts) starts one scoped worker immediately. It waits up to eight seconds for that work before assembling the normal chat response, with the same promise registered for completion after the response. This is a bound on waiting for work, not a network timeout guarantee. A queued or running turn uses the existing authenticated GET for that thread. On a lost response, reconcile the exact request ID. Never resubmit via the other operation or with a new ID.
- [OpenClaw dispatch](../lib/assistant/chat-runner.ts) offers native business discovery and calls, private work plans and clarification. The voice path excludes hosted research, specialists, document generation and model escalation. Exact private work questions bypass model inference. Additional tool steps can still take time and consume the existing allowance.
- A signed-in user without a connection may choose the existing create-only read setup. It cannot upgrade permissions or replace active, paused or background access. Read access stays read-only. For eligible changes [dispatch](../lib/assistant/chat-tools.ts) checks the durable voice marker and prepares the exact proposal even under a direct grant. Spoken assent does not execute or approve it. The employee must inspect the on-screen recipient and version and approve under the existing rules. Stop or revocation never authorizes a retry.

## Evidence and next check

Use the guarded local chat database with `lib/assistant/chat.integration.test.ts`, the scripted OpenClaw check and `lib/mobile/session.test.ts`. The HTTP fixture exercises authentication, field rejection, immediate dispatch and duplicate handling. The worker fixture exercises real PostgreSQL, OpenClaw and simulated model replies, including a scoped lookup, history, private check-in, pending review, wrong approver, one authorized goal, revocation and read-only denial.

Before enabling on staff accounts, compare the same fictional prompts on an approved device. Measure only elapsed intervals from end of speech through final recognition, POST, worker start, completed answer, receipt on device and first audible buffer. Include a cold start, a warm reply, one tool lookup, an interrupted request and a review stop. Do not log employee audio, messages or business records. This candidate still uses complete text replies. A live microphone transport would require separate privacy, spending and interruption controls.
