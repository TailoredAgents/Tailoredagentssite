import 'server-only';
import type { GatewayTarget } from './private-gateway';
import { runSpecialist } from './specialist-core';
import { VisionSession, VISION_ENGINE } from './vision-session';

// Exercise the same child, SDK, tool validation, continuation and reply path as
// chat. No employee, provider, database, private state or user-supplied input.
export async function checkVision(gateway?: GatewayTarget) {
  const agent = new VisionSession();
  const tools = [
    {
      name: 'read_sample',
      description: 'Read a fictional record',
      parameters: {
        type: 'object',
        properties: { key: { type: 'string' } },
        required: ['key'],
        additionalProperties: false,
      },
    },
  ];
  const first = {
    step: 0,
    instructions: 'Use the fictional record.',
    input: [
      { role: 'user', content: 'We were reviewing Juniper.' },
      { role: 'assistant', content: 'I remember Juniper.' },
      { role: 'user', content: 'Which day?' },
    ],
  };
  const call = {
    type: 'function_call',
    call_id: 'sample',
    name: 'read_sample',
    arguments: '{"key":"Juniper"}',
  };
  const usage = { input_tokens: 0, output_tokens: 0 };
  try {
    const request = await agent.next('sample', first, tools, gateway);
    if (request.kind !== 'model') throw Error('model');
    const tool = await agent.next(
      'sample',
      { ...first, response: { status: 'completed', output: [call], usage } },
      tools,
      gateway,
    );
    if (tool.kind !== 'tool' || tool.name !== 'read_sample' || tool.args.key !== 'Juniper')
      throw Error('tool');
    const output = { type: 'function_call_output', call_id: tool.callId, output: 'Friday' };
    const next = { step: 1, instructions: first.instructions, input: [...first.input, call, output] };
    const followup = await agent.next('sample', next, tools, gateway);
    if (followup.kind !== 'model') throw Error('continue');
    const message = { type: 'message', content: [{ type: 'output_text', text: 'Friday' }] };
    const reply = await agent.next(
      'sample',
      { ...next, response: { status: 'completed', output: [message], usage } },
      tools,
      gateway,
    );
    if (reply.kind !== 'answer' || reply.text !== 'Friday') throw Error('answer');
    agent.close();
    const result = await runSpecialist(
      'sample-review',
      { role: 'reviewer', task: 'Check the day', evidence: 'Friday' },
      async (payload) => {
        if (payload.tools.length || payload.input.length !== 1) throw Error('unexpected_context');
        return { status: 'completed', output: [message], usage };
      },
      gateway,
    );
    if (result !== 'Friday') throw Error('specialist');
    return {
      status: 'ok',
      engine: VISION_ENGINE,
      specialist: 'verified',
      gateway: gateway ? 'verified' : 'local',
      probe: 'history-tool-answer',
      model: 'scripted',
    };
  } finally {
    agent.close();
  }
}
