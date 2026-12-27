import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Pool } from 'pg';
import { getDatabasePool } from '../../lib/dashboard/db';
import { connectNative, nativePrincipal } from '../../lib/assistant/chat-store';

export const workspace = {
  id: '00000000-0000-4000-8000-000000000001',
  name: 'Tailored Agents',
  slug: 'tailored-agents',
};
export function instruction(threadId = randomUUID()) {
  return {
    threadId,
    requestId: randomUUID(),
    message: 'Read the selected fictional lead.',
    source: { id: randomUUID(), revision: 1 },
  };
}

// Each invocation has a fresh schema. Never reset public or use an application URL.
export async function fixture(beforeRoutes?: (pool: Pool) => Promise<void>) {
  const url = new URL(process.env.TA_OPENCLAW_TEST_DATABASE_URL ?? '');
  const globals = globalThis as { tailoredAgentsDatabasePool?: Pool };
  if (
    url.protocol !== 'postgresql:' ||
    url.hostname !== '127.0.0.1' ||
    url.pathname !== '/ta_openclaw_test' ||
    url.search ||
    process.env.NODE_ENV === 'production' ||
    globals.tailoredAgentsDatabasePool
  )
    throw Error('Use a fresh local test process');
  const schema = 'fixture_' + randomUUID().replaceAll('-', '');
  url.searchParams.set('options', '-c search_path=' + schema);
  const settings = {
    DATABASE_URL: url.href,
    BETTER_AUTH_URL: 'http://127.0.0.1:3311',
    DASHBOARD_AUTH_MODE: 'password',
    DASHBOARD_ALLOWED_EMAILS: 'one@example.test,two@example.test,peer@example.test',
    BETTER_AUTH_SECRET: randomUUID(),
    OPERATIONS_ASSISTANT_ENABLED: 'true',
    ASSISTANT_CHAT_ENABLED: 'true',
    TA_OPENCLAW_FIXTURE_STOP: 'false',
    TA_OPENCLAW_FIXTURE_INTAKE: 'false',
  };
  const previous = new Map(Object.keys(settings).map((key) => [key, process.env[key]]));
  Object.assign(process.env, settings);
  const db = getDatabasePool();
  async function close() {
    try {
      await db.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
    } finally {
      await db.end();
      delete globals.tailoredAgentsDatabasePool;
      for (const [key, value] of previous) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  }
  try {
    await db.query('CREATE SCHEMA ' + schema);
    const path = resolve('db/migrations');
    for (const file of (await readdir(path)).filter((f) => f.endsWith('.sql')).sort()) {
      if (file.startsWith('0097_')) await beforeRoutes?.(db);
      await db.query(await readFile(resolve(path, file), 'utf8'));
    }
    async function employee(name: string, enrolled = true) {
      const user = { id: randomUUID(), name, email: name + '@example.test' };
      const context = { workspace, user, role: 'member' as const };
      const session = randomUUID();
      await db.query('INSERT INTO "user"(id,name,email) VALUES($1,$2,$3)', [user.id, name, user.email]);
      await db.query(
        `INSERT INTO "session"(id,"userId",token,"expiresAt") VALUES($1,$2,$3,now()+interval '1 day')`,
        [session, user.id, randomUUID()],
      );
      await db.query(
        `INSERT INTO workspace_memberships(id,workspace_id,user_id,role,status) VALUES($1,$2,$3,'member','active')`,
        [randomUUID(), workspace.id, user.id],
      );
      await connectNative(context, session, 'read', false);
      const p = await nativePrincipal(context, session);
      const worker = { workerId: randomUUID(), gatewayId: randomUUID(), generation: 1, configRevision: 1 };
      if (enrolled)
        await db.query(
          `INSERT INTO assistant_worker_bindings
        (id,workspace_id,user_id,worker_id,gateway_id,enabled,capabilities)
        VALUES($1,$2,$3,$4,$5,true,ARRAY['fixture.selected_lead'])`,
          [randomUUID(), workspace.id, user.id, worker.workerId, worker.gatewayId],
        );
      return { p, worker, session };
    }
    return {
      db,
      close,
      one: await employee('one'),
      two: await employee('two'),
      peer: await employee('peer', false),
    };
  } catch (error) {
    await close();
    throw error;
  }
}
