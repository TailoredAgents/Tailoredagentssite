import 'server-only';
import { fork, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import type { ChatResponse } from '../chat-provider';
import { GatewaySession, type GatewayTarget } from './private-gateway';
import { AssistantError } from '../config';
import { DEFAULT_PROFILE, type ModelProfile } from '../model-policy';

export const VISION_ENGINE = 'OpenClaw';
const version = '2026.12.22';
type Tool = { name: string; description: string; parameters: object };
type Checkpoint = {
  step: number;
  instructions: string;
  input: unknown[];
  profile?: ModelProfile;
  response?: ChatResponse;
};
const eventSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('model'),
    version: z.literal(version),
    input: z.array(z.unknown()),
    tools: z.array(z.string()),
  }),
  z.object({
    kind: z.literal('tool'),
    callId: z.string().min(1),
    name: z.string().min(1),
    args: z.record(z.string(), z.unknown()),
  }),
  z.object({ kind: z.literal('answer'), text: z.string().min(1) }),
  z.object({ kind: z.literal('failed') }),
  z.object({ kind: z.literal('repeat') }),
]);
type AgentEvent = z.infer<typeof eventSchema>;
const unavailable = () =>
  new AssistantError(
    'agent_unavailable',
    'Vision could not continue this step. Saved work and receipts are available. Resume to try again.',
    503,
  );

function start() {
  const dir = join(/* turbopackIgnore: true */ process.cwd(), 'apps', 'assistant-worker');
  const windows = process.platform === 'win32';
  const platform = windows ? 'win' : process.platform;
  return fork(/* turbopackIgnore: true */ join(dir, 'vision.mjs'), [], {
    cwd: dir,
    windowsHide: true,
    execPath: join(
      dir,
      'node_modules',
      `node-${platform}-${process.arch}`,
      'bin',
      windows ? 'node.exe' : 'node',
    ),
    execArgv: ['--permission', '--allow-fs-read=' + dir, '--max-old-space-size=96'],
    env: { NODE_ENV: 'production' },
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
  });
}

// Each exchange ends at a durable TA boundary. No provider call or business action
// runs inside the child. Only one job and one outstanding request per process.
function exchange(child: ChildProcess, value: object) {
  return new Promise<AgentEvent>((resolve, reject) => {
    function finish() {
      clearTimeout(timer);
      child.off('exit', fail).off('error', fail).off('message', receive);
    }
    function fail() {
      finish();
      reject(unavailable());
    }
    function receive(raw: unknown) {
      finish();
      const event = eventSchema.safeParse(raw);
      if (!event.success) reject(unavailable());
      else resolve(event.data);
    }
    const timer = setTimeout(fail, 12_000);
    child.once('exit', fail).once('error', fail).once('message', receive);
    if (!child.connected) return fail();
    child.send(value, (err) => {
      if (err) fail();
    });
  });
}

export class VisionSession {
  private child?: ChildProcess;
  private remote?: GatewaySession;
  private async exchange(value: object) {
    if (!this.remote) return exchange(this.child!, value);
    const reply = eventSchema.safeParse(await this.remote.exchange(value));
    if (!reply.success) throw unavailable();
    return reply.data;
  }
  private turn?: string;
  private step = -1;
  private registered: string[] = [];
  private pending?: Extract<AgentEvent, { kind: 'model' | 'tool' }>;

  close() {
    this.remote?.close();
    this.remote = undefined;
    this.child?.kill();
    this.child = undefined;
    this.pending = undefined;
    this.turn = undefined;
  }

  async next(turn: string, state: Checkpoint, tools: Tool[], gateway?: GatewayTarget) {
    const profile = state.profile ?? DEFAULT_PROFILE;
    const names = tools.map((t) => t.name);
    const last = state.input.at(-1) as { type?: string; call_id?: string; output?: string } | undefined;
    // Only a matching continuation may release a tool result. A different lease,
    // reviewed action, changed scope or new user input can always rehydrate from TA.
    const resume =
      this.pending?.kind === 'tool' &&
      this.step + 1 === state.step &&
      last?.type === 'function_call_output' &&
      last.call_id === this.pending.callId;
    if (
      this.turn !== turn ||
      this.remote?.target.binding !== gateway?.binding ||
      (!this.remote && !this.child?.connected) ||
      !isDeepStrictEqual(this.registered, names) ||
      (!resume && (this.pending?.kind !== 'model' || this.step !== state.step))
    ) {
      this.close();
    }
    let request: AgentEvent | undefined = this.pending;
    if (!this.child && !this.remote) {
      if (gateway) this.remote = new GatewaySession(gateway);
      else this.child = start();
      this.turn = turn;
      this.registered = names;
      request = await this.exchange({
        input: state.input,
        tools,
        instructions: state.instructions,
        profile,
      });
    } else if (resume) {
      request = await this.exchange({ output: last!.output });
    }
    // Never let an SDK projection change a saved message, approval or tool receipt.
    if (
      request?.kind !== 'model' ||
      !isDeepStrictEqual(request.tools, names) ||
      !isDeepStrictEqual(request.input, state.input)
    )
      throw unavailable();
    this.step = state.step;
    this.pending = request;
    if (!state.response) return request;

    const calls = state.response.output.filter((o) => o.type === 'function_call');
    if (calls.length > 1)
      throw new AssistantError(
        'tool_limit',
        'Vision received multiple actions in one step. No action was taken.',
        409,
      );
    const event = await this.exchange({ response: state.response, profile });
    if (event.kind === 'repeat')
      throw new AssistantError(
        'agent_repeat',
        'Vision stopped a repeated tool call. Check saved work before starting a different request.',
        409,
      );
    if (event.kind === 'answer' && !calls.length) {
      const expected = state.response.output
        .filter((o) => o.type === 'message')
        .flatMap((o) => o.content ?? [])
        .map((c) => (c.type === 'output_text' ? c.text : c.type === 'refusal' ? c.refusal : undefined))
        .filter(Boolean)
        .join('\n')
        .trim();
      if (event.text !== expected) throw unavailable();
      return event;
    }
    const call = calls[0];
    if (
      event.kind !== 'tool' ||
      !call?.arguments ||
      event.callId !== call.call_id ||
      event.name !== call.name ||
      !names.includes(event.name) ||
      !isDeepStrictEqual(event.args, JSON.parse(call.arguments))
    ) {
      throw new AssistantError(
        'invalid_agent_tool',
        'Vision could not validate the requested tool. No dependent work was attempted.',
        409,
      );
    }
    this.pending = event;
    return event;
  }
}
