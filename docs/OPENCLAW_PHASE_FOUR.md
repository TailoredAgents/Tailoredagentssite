# Vision Phase 4 · Memory and follow-through

December 27, 2026 · [Delivery plan](OPENCLAW_DELIVERY_PLAN.md#phase-4--remember-and-follow-through) · [Employee guide](ASSISTANT_WORKSPACE_UI.md)

## Reply preferences

Use Settings → Reply preferences, or say “From now on, shorter.” Review the suggestion and choose **Save for me**. Ask “What are my reply preferences?” to inspect the current choices. “Forget that” opens the controls. **Forget reply preferences** removes the choices without deleting notes or chat history. A one-time request such as “Make it warmer this time” affects the current prompt only. Current CRM evidence takes priority over personal context. The first release covers length, tone and format in standard Vision conversations. Ordinary private notes, archived activity and current tasks retain their own controls.

**Prepare a team writing method** shows the full reusable text. Only fixed presentation choices enter the private Knowledge draft. No chat, example, name, source document or customer field is copied. Review the draft and audience in Knowledge before publishing. A saved preference alone never changes company guidance.

Apply [0102](../db/migrations/0102_vision_reply_style.sql) before rollout. On restore, keep traffic closed and follow the [private recovery procedure](OPENCLAW_PHASE_THREE.md#operations-and-recovery). Rotate `ASSISTANT_PRIVATE_EPOCH` outside the backup and omit or clear `assistant_style_access` along with `assistant_question_access` data. Verify old styles are inactive before reopening traffic. A database recovery that clears the unlogged table requires employees to save their preferences again. Forgotten choices leave only a revision to prevent stale updates.

Local [C07 and C16 tests](../lib/assistant/chat.integration.test.ts) cover cross-session use, one-time instructions, stale revisions, separation between employees, restore simulation, private method drafts and publication to the selected audience. These tests use synthetic data and scripted responses.
