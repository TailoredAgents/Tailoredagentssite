import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { refreshPrincipal, type Principal } from '../../lib/assistant/oauth';
import { submit } from '../../lib/assistant/openclaw/store';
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
const rpc = z
  .object({
    jsonrpc: z.literal('2.0'),
    id: z.number().int(),
    method: z.literal('tools/call'),
    params: z.discriminatedUnion('name', [task, status]),
  })
  .strict();

type Pair = {
  p: Principal;
  resource: string;
  threadId: string;
  source: { id: string; revision: number };
  scopes: string[];
  expires: number;
};

export function delegationFixture(f: Awaited<ReturnType<typeof fixture>>) {
  const pairs = new Map<string, Pair>();
  function pair(p: Principal, resource = audience, scopes = ['brief:prepare', 'brief:status']) {
    if (process.env.NODE_ENV === 'production' || !p.context.user.email.endsWith('@example.test'))
      throw Error('Fixture only');
    const token = randomUUID();
    pairs.set(token, {
      p,
      resource,
      scopes,
      threadId: randomUUID(),
      source: { id: randomUUID(), revision: 1 },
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
      let receipt: string;
      if (params.name === 'prepare_brief') {
        if (!binding.scopes.includes('brief:prepare')) return deny();
        const { requestId, scope } = params.arguments;
        const message =
          scope === 'first_site'
            ? 'Prepare a read-only brief for the first site.'
            : 'Prepare a read-only brief for both sites.';
        receipt = (await submit(p, { requestId, message, threadId, source })).jobId;
      } else {
        if (!binding.scopes.includes('brief:status')) return deny();
        receipt = params.arguments.receipt;
      }
      const row = (
        await f.db.query(
          `SELECT j.state FROM assistant_worker_jobs j JOIN assistant_worker_bindings b
    ON b.id=j.binding_id WHERE j.id=$1 AND j.thread_id=$2 AND j.grant_id=$3 AND b.enabled
    AND b.workspace_id=$4 AND b.user_id=$5 AND j.capability=ANY(b.capabilities)`,
          [receipt, threadId, p.grantId, p.context.workspace.id, p.context.user.id],
        )
      ).rows[0];
      if (!row) return deny();
      const result = { receipt, status: row.state };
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
