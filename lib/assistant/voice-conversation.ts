import 'server-only';
import { assertTurnActive, chatHistory, finishChatTurn } from './chat-store';
import { requestChatResponse } from './chat-provider';
import { AssistantError } from './config';
import type { Principal } from './oauth';

// The same scoped thread, rate limit, model and reservation ledger as typed chat.
// Do not enter the action, specialist, memory-writing or hosted-tool paths.
export async function answerVoiceTurn(p: Principal, threadId: string, id: string) {
  if (p.context.role === 'viewer' || p.writesPaused)
    throw new AssistantError('voice_unavailable', 'Voice conversation is unavailable.', 403);
  await assertTurnActive(p, id);
  const input = await chatHistory(p, threadId);
  if (input.at(-1)?.role !== 'user') throw new AssistantError('voice_context', 'Refresh the thread.', 409);
  const response = await requestChatResponse(p, id, 0, {
    input, tools: [], tool_choice: 'none', parallel_tool_calls: false,
    instructions: [
      'You are Vision in an ongoing spoken conversation with the employee. Respond naturally and briefly.',
      'Follow corrections in context. Preserve unchanged names, constraints, dates and unsent status.',
      'Answer the last question directly. Prefer one or two plain spoken sentences unless asked for more.',
      'You have no tools here. Keep drafts in this conversation. Never claim to send, schedule, save or take action.',
      'If asked to take action, explain that it needs separate review in regular chat. Never guess missing information.'
    ].join(' ')
  });
  await assertTurnActive(p, id);
  const message = response.output.filter(o => o.type === 'message')
    .flatMap(o => o.content ?? []).filter(c => c.type === 'output_text')
    .map(c => c.text).join(' ').trim();
  if (!message || response.output.some(o => !['message', 'reasoning'].includes(o.type)))
    throw new AssistantError('voice_output', 'No spoken answer was available. No action was taken.', 409);
  await finishChatTurn(id, message, 'completed');
}
