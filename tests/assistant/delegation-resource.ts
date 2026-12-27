import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { refreshPrincipal, type Principal } from '../../lib/assistant/oauth';
import { prepareTeamHandoff } from '../../lib/assistant/team-proposals';
import { teamHistory } from '../../lib/assistant/team-handoffs';
import { stopWork, submit } from '../../lib/assistant/openclaw/store';
import type { fixture } from './openclaw-fixture';

// In-process text transport. No production route, OAuth issuer or device secrets.
// The fixture pairs one preselected TA record. The client never supplies its ID.
export const audience = 'https://delegation.example.test/mcp';
const task = z
  .object({
    name: z.literal('prepare_brief'),
    arguments: z
      .object({
        requestId: z.uuid(),
        scope: z.enum(['first_site', 'both_sites']),
      })
      .strict(),
  })
  .strict();
const status = z
  .object({ name: z.literal('brief_status'), arguments: z.object({ receipt: z.uuid() }).strict() })
  .strict();
const control = z
  .object({ requestId: z.uuid(), receipt: z.uuid(), expectedRevision: z.number().int().positive() })
  .strict();
const revise = z
  .object({
    name: z.literal('revise_brief'),
    arguments: control.extend({ scope: z.enum(['first_site', 'both_sites']) }),
  })
  .strict();
const stop = z.object({ name: z.literal('stop_brief'), arguments: control }).strict();
const share = z.object({ name: z.literal('propose_handoff'), arguments: control }).strict();
const rpc = z
  .object({
    jsonrpc: z.literal('2.0'),
    id: z.number().int(),
    method: z.literal('tools/call'),
    params: z.discriminatedUnion('name', [task, status, revise, stop, share]),
  })
  .strict();

type Target = { leadId: string; recipientUserId: string; dueAt: string };
type Pair = {
  target?: Target;
  commands: Map<string, { params: string; result: Promise<void> }>;
  p: Principal;
  resource: string;
  threadId: string;
  source: { id: string; revision: number };
  scopes: string[];
  expires: number;
};

export function delegationFixture(f: Awaited<ReturnType<typeof fixture>>) {
  const pairs = new Map<string, Pair>();
  function pair(p: Principal, resource = audience, scopes = ['brief:prepare', 'brief:status'], target?: Target) {
    if (process.env.NODE_ENV === 'production' || !p.context.user.email.endsWith('@example.test'))
      throw Error('Fixture only');
    const token = randomUUID();
    pairs.set(token, {
      p,
      resource,
      scopes,
      threadId: randomUUID(),
      source: { id: target?.leadId ?? randomUUID(), revision: 1 },
      target,
      commands: new Map(),
      expires: Date.now() + 60000,
    });
    return token;
  }
  const deny = () => new Response(null, { status: 403 });
  async function handle(request: Request) {
    const header = request.headers.get('authorization') ?? '';
    const binding = header.startsWith('Bearer ') ? pairs.get(header.slice(7)) : undefined;
    if (
      request.method !== 'POST' ||
      request.url !== audience ||
      binding?.resource !== audience ||
      binding.expires <= Date.now()
    )
      return deny();
    try {
      const raw = await request.text();
      if (raw.length > 512) return deny();
      const { id, params } = rpc.parse(JSON.parse(raw));
      const p = await refreshPrincipal(binding.p);
      const { threadId, source } = binding;
      const command = params.name;
      const message = (scope: string) =>
        scope === 'first_site'
          ? 'Prepare a read-only brief for the first site.'
          : 'Prepare a read-only brief for both sites.';
      async function current(job: string) {
        const row = (
          await f.db.query(
            `SELECT j.state,j.revision FROM assistant_worker_jobs j JOIN assistant_worker_bindings b
        ON b.id=j.binding_id WHERE j.id=$1 AND j.thread_id=$2 AND j.grant_id=$3 AND b.enabled
        AND b.workspace_id=$4 AND b.user_id=$5 AND j.capability=ANY(b.capabilities)`,
            [job, threadId, p.grantId, p.context.workspace.id, p.context.user.id],
          )
        ).rows[0];
        if (!row) throw Error('Unavailable');
        return row;
      }
      let receipt: string;
      if (command === 'prepare_brief') {
        if (!binding.scopes.includes('brief:prepare')) return deny();
        const { requestId, scope } = params.arguments;
        receipt = (await submit(p, { requestId, message: message(scope), threadId, source })).jobId;
      } else {
        receipt = params.arguments.receipt;
        if (command === 'brief_status') {
          if (!binding.scopes.includes('brief:status')) return deny();
        } else {
          const { requestId, expectedRevision } = params.arguments;
          if (!binding.scopes.includes(command === 'propose_handoff' ? 'handoff:prepare' : 'brief:control'))
            return deny();
          const row = await current(receipt);
          const key = JSON.stringify(params),
            previous = binding.commands.get(requestId);
          if (previous) {
            if (previous.params !== key) return deny();
            await previous.result;
          } else {
            if (row.revision !== expectedRevision) return deny();
            // The in-memory pairing only deduplicates the synthetic transport.
            // TA itself serializes the correction or stop against the desktop.
            const run = async () => {
              if (params.name === 'revise_brief') {
                await submit(p, {
                  threadId,
                  source,
                  requestId,
                  message: message(params.arguments.scope),
                  change: { jobId: receipt, expectedRevision },
                });
              } else if (command === 'stop_brief') {
                await stopWork(p, { jobId: receipt, revision: expectedRevision });
              } else {
                const target = binding.target;
                if (!target || row.state !== 'completed') throw Error('Unavailable');
                await prepareTeamHandoff(
                  p,
                  { threadId, workerJobId: receipt, workerRevision: expectedRevision },
                  {
                    kind: 'lead',
                    id: source.id,
                    recipientUserId: target.recipientUserId,
                    dueAt: target.dueAt,
                    nextAction: 'Review the selected site and report any open questions.',
                    context: '',
                    requestId,
                  },
                );
              }
            };
            const result = run();
            binding.commands.set(requestId, { params: key, result });
            await result;
          }
        }
      }
      const row = await current(receipt);
      if (pairs.get(header.slice(7)) !== binding || binding.expires <= Date.now()) return deny();
      let state = row.state;
      if (binding.scopes.includes('handoff:prepare') && binding.target) {
        const origin = (
          await f.db.query('SELECT action_id FROM assistant_handoff_origins WHERE worker_job_id=$1', [receipt])
        ).rows[0];
        if (origin) {
          const update = (await teamHistory(p, threadId)).find((h) => h.actionId === origin.action_id);
          if (!update) return deny();
          state = 'handoff_' + update.status;
        }
      }
      const result = {
        receipt,
        status: state,
        ...(binding.scopes.includes('brief:control') ? { revision: row.revision } : {}),
      };
      return Response.json({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(result) }] },
      });
    } catch {
      return deny();
    }
  }
  return { pair, handle, revoke: (token: string) => pairs.delete(token) };
}

// Only an explicit command crosses this narrow boundary. Conversation history
// and free-form excerpts have no field on the wire.
export function personalRequest(token: string, params: unknown) {
  return new Request(audience, {
    method: 'POST',
    headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params }),
  });
}
