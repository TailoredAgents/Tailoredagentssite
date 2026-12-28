// One ephemeral OpenClaw conversation. TA owns the durable transcript, authorization and provider receipts.
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { runAgentLoop } from 'openclaw/plugin-sdk/agent-core';

const pkg = JSON.parse(readFileSync(new URL('./node_modules/openclaw/package.json', import.meta.url)));
if (pkg.version !== '2026.12.22' || process.versions.node !== '24.24.0' || !process.permission) {
  throw Error('vision_runtime_mismatch');
}
process.on('disconnect', () => process.exit(0));
const timeout = setTimeout(() => process.exit(1), 180_000);
timeout.unref();

async function exchange(event) {
  const next = once(process, 'message');
  process.send(event);
  const [value] = await next;
  return value;
}

// Keep provider-specific reasoning and citation records lossless alongside the SDK projection.
function restore(item) {
  const timestamp = Date.now();
  if (item.type === 'function_call_output')
    return {
      role: 'toolResult',
      toolCallId: item.call_id,
      toolName: 'saved',
      isError: false,
      content: [{ type: 'text', text: item.output }],
      timestamp,
      items: [item],
    };
  if (item.role === 'user') return { role: 'user', content: item.content, timestamp, items: [item] };
  return { role: 'assistant', content: blocks([item]), timestamp, items: [item], stopReason: 'stop' };
}

function blocks(items) {
  return items.flatMap((item) => {
    if (item.type === 'function_call') {
      return [{ type: 'toolCall', id: item.call_id, name: item.name, arguments: JSON.parse(item.arguments) }];
    }
    if (typeof item.content === 'string') return [{ type: 'text', text: item.content }];
    return (item.content ?? []).flatMap((c) => {
      const text = c.type === 'output_text' ? c.text : c.type === 'refusal' ? c.refusal : null;
      return text ? [{ type: 'text', text }] : [];
    });
  });
}

async function stream(model, context) {
  const { response, profile } = await exchange({
    kind: 'model',
    version: pkg.version,
    input: context.messages,
    tools: context.tools.map((t) => t.name),
  });
  const message = {
    role: 'assistant',
    api: model.api,
    provider: model.provider,
    model: profile.model,
    content: blocks(response.output),
    items: response.output,
    timestamp: Date.now(),
    usage: { input: response.usage.input_tokens, output: response.usage.output_tokens },
    stopReason: response.output.some((item) => item.type === 'function_call') ? 'toolUse' : 'stop',
  };
  // The provider adapter only releases a completed, paid and checkpointed response.
  return {
    async *[Symbol.asyncIterator]() {
      yield { type: 'done', reason: message.stopReason, message };
    },
    result: async () => message,
  };
}

let repeated = false;
async function main() {
  const [{ input, tools, instructions, profile }] = await once(process, 'message');
  const messages = input.map(restore);
  const prompt = messages.at(-1)?.role === 'user' ? [messages.pop()] : [];
  const registered = tools.map(({ name, description, parameters }) => ({
    name,
    label: name,
    description,
    parameters,
    async execute(callId, args) {
      const { output } = await exchange({ kind: 'tool', callId, name, args });
      return { content: [{ type: 'text', text: output }], details: { output } };
    },
  }));
  const transcript = await runAgentLoop(
    prompt,
    { messages, tools: registered, systemPrompt: instructions },
    {
      model: { provider: 'openai', api: 'openai-responses', id: profile.model },
      toolExecution: 'sequential',
      onToolRepeat: (verdict) => {
        if (verdict.kind !== 'note') repeated = true;
      },
      convertToLlm: (history) =>
        history.flatMap((m) => {
          if (m.items) return m.items;
          if (m.role === 'toolResult' && !m.isError && typeof m.details?.output === 'string') {
            return [{ type: 'function_call_output', call_id: m.toolCallId, output: m.details.output }];
          }
          throw Error('invalid_agent_history');
        }),
    },
    (event) => {
      if (event.type === 'turn_end' && event.toolResults.some((t) => t.isError)) throw Error('invalid_tool');
    },
    undefined,
    stream,
  );
  const final = transcript.at(-1);
  if (final?.role !== 'assistant' || final.stopReason !== 'stop') throw Error('incomplete_agent_reply');
  const text = final.content
    .filter((c) => c.type === 'text')
    .map((c) => c.text)
    .join('\n')
    .trim();
  if (!text) throw Error('empty_agent_reply');
  process.send({ kind: 'answer', text });
}

main().catch(() => process.send?.({ kind: repeated ? 'repeat' : 'failed' }));
