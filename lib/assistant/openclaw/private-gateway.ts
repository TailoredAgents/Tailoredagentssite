import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { request } from 'node:https';
import { z } from 'zod';
import type { Principal } from '../oauth';
import { AssistantError } from '../config';

const credentials = z
  .object({
    binding: z.string().regex(/^[a-f0-9]{64}$/),
    token: z.string().regex(/^[a-f0-9]{64}$/),
    cert: z.string().startsWith('-----BEGIN CERTIFICATE-----'),
  })
  .strict();
export type GatewayTarget = z.infer<typeof credentials> & { host: string; port: number };

function unavailable() {
  return new AssistantError(
    'agent_unavailable',
    'Your private Vision Gateway is temporarily unavailable. Your work is saved. Resume after the connection returns.',
    503,
  );
}
export function configuredGateway(): GatewayTarget | undefined {
  const packed = process.env.VISION_EMPLOYEE_GATEWAY;
  if (!packed) return;
  try {
    const [host, sealed, ...extra] = packed.split(':');
    if (!/^ta-vision-[a-z0-9-]+$/.test(host) || extra.length) throw Error('invalid_host');
    return {
      ...credentials.parse(JSON.parse(Buffer.from(sealed, 'base64').toString('utf8'))),
      host,
      port: 10000,
    };
  } catch {
    throw unavailable();
  }
}

// Always select by TA's verified grant. The caller, model and thread never supply a destination.
export function gatewayFor(p: Pick<Principal, 'context'>) {
  const target = configuredGateway();
  if (!target) return;
  const { workspace, user } = p.context;
  const binding = createHash('sha256')
    .update(JSON.stringify([workspace.id, user.id]))
    .digest('hex');
  return target.binding === binding ? target : undefined;
}

export class GatewaySession {
  readonly id = randomUUID();
  private sequence = 0;
  constructor(readonly target: GatewayTarget) {}

  private async post(body: object) {
    const { host, port, cert, token, binding } = this.target;
    const bytes = Buffer.from(JSON.stringify(body));
    if (bytes.length > 2000000) throw unavailable();
    return new Promise<unknown>((resolve, reject) => {
      const fail = () => reject(unavailable());
      const req = request(
        {
          hostname: host,
          port,
          path: '/v1/agent',
          method: 'POST',
          agent: false,
          ca: cert,
          servername: 'vision.internal',
          rejectUnauthorized: true,
          minVersion: 'TLSv1.3',
          signal: AbortSignal.timeout(15500),
          headers: {
            authorization: 'Bearer ' + token,
            'x-vision-binding': binding,
            'content-type': 'application/json',
            'content-length': bytes.length,
          },
        },
        (res) => {
          if (res.statusCode !== 200) {
            res.resume();
            return fail();
          }
          const chunks: Buffer[] = [];
          let size = 0;
          res.on('error', fail);
          res.on('data', (chunk) => {
            size += chunk.length;
            if (size > 2000000) {
              res.destroy();
              fail();
            } else chunks.push(chunk);
          });
          res.on('end', () => {
            try {
              resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
            } catch {
              fail();
            }
          });
        },
      );
      req.on('error', fail);
      req.end(bytes);
    });
  }

  async exchange(payload: object) {
    const sequence = this.sequence++;
    const result = await this.post({ op: sequence === 0 ? 'start' : 'step', id: this.id, sequence, payload });
    const parsed = z
      .object({ id: z.literal(this.id), sequence: z.literal(sequence), event: z.unknown() })
      .safeParse(result);
    if (!parsed.success) throw unavailable();
    return parsed.data.event;
  }

  close() {
    // Lost cleanup is bounded by the Gateway's hard session timeout. There is no model retry.
    void this.post({ op: 'close', id: this.id }).catch(() => undefined);
  }
}
