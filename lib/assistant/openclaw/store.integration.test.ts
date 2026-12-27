import { delegationFixture, personalRequest } from '../../../tests/assistant/delegation-resource';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { fixture, instruction, workspace } from '../../../tests/assistant/openclaw-fixture';
import { beginChatTurn, chatState } from '../chat-store';
import { bindRun, claimWork, complete, disableWorker, selectedSource, stopWork, submit } from './store';
vi.mock('server-only', () => ({}));

describe.skipIf(!process.env.TA_OPENCLAW_TEST_DATABASE_URL)('Isolated employee assignments', () => {
  let f: Awaited<ReturnType<typeof fixture>>;
  beforeAll(async () => {
    f = await fixture(async (db) => {
      await db.query(`INSERT INTO "user"(id,name,email) VALUES('old','Old','prior@example.test')`);
      const meetingId = randomUUID();
      const managed = { runtime: 'managed-meeting-v1', meetingId };
      const samples: Record<string, unknown[]> = {
        legacy: [null],
        native: [{ input: [], step: 2, instructions: 'previous checkpoint' }],
        meeting: [managed],
        mixed: [null, managed],
        missing: [{ ...managed, meetingId: randomUUID() }],
        unknown: [{ runtime: 'new' }],
        empty: [],
        malformed: [{ step: 1 }],
      };
      for (const [name, states] of Object.entries(samples)) {
        const thread = randomUUID();
        await db.query(
          "INSERT INTO assistant_chat_threads(id,workspace_id,user_id,title) VALUES($1,$2,'old',$3)",
          [thread, workspace.id, name],
        );
        for (const state of states) {
          const id = randomUUID();
          await db.query(
            `INSERT INTO assistant_chat_turns(id,thread_id,user_message,status,engine_state)
            VALUES($1,$2,'Retained history','completed',$3)`,
            [id, thread, state],
          );
          if (state === managed)
            await db.query(
              `INSERT INTO assistant_meeting_runs(turn_id,meeting_id,revision,transcript_hash,stage)
            VALUES($1,$2,1,'fictional','deleted')`,
              [id, meetingId],
            );
        }
      }
    });
  }, 30000);
  afterAll(async () => {
    vi.unstubAllEnvs();
    await f?.close();
  });
  beforeEach(async () => {
    vi.stubEnv('TA_OPENCLAW_FIXTURE_INTAKE', 'true');
    vi.stubEnv('TA_OPENCLAW_FIXTURE_STOP', 'false');
    await f.db.query('TRUNCATE assistant_worker_threads CASCADE');
    await f.db.query(
      "UPDATE assistant_worker_bindings SET enabled=true,generation=1,capabilities=ARRAY['fixture.selected_lead']",
    );
    await f.db.query('UPDATE assistant_grants SET revoked_at=NULL');
  });
  it('C13 accepts one intentional text request, reconciles a lost acknowledgement and returns only discreet status', async () => {
    const d = delegationFixture(f),
      { p, worker } = f.one;
    const token = d.pair(p),
      requestId = randomUUID();
    const send = (params: unknown, key: string = token) => d.handle(personalRequest(key, params));
    const prepare = { name: 'prepare_brief', arguments: { requestId, scope: 'first_site' } };
    const read = async (params: unknown) => {
      const res = await send(params);
      expect(res.ok).toBe(true);
      return JSON.parse((await res.json()).result.content[0].text);
    };
    const privateAside = 'private unrelated detail';
    for (const extra of [
      { history: [privateAside] },
      { approval: true },
      { userId: f.two.p.context.user.id },
      { scope: privateAside },
    ]) {
      expect((await send({ ...prepare, arguments: { ...prepare.arguments, ...extra } })).status).toBe(403);
    }
    for (const key of [
      p.grantId,
      d.pair(p, 'https://operations.example.test'),
      d.pair(p, undefined, ['brief:status']),
    ])
      expect((await send(prepare, key)).status).toBe(403);
    expect((await f.db.query('SELECT 1 FROM assistant_worker_jobs')).rowCount).toBe(0);
    await send(prepare); // Lose the first acknowledgement.
    const receipt = await read(prepare);
    expect(receipt).toEqual({ receipt: expect.any(String), status: 'queued' });
    const status = { name: 'brief_status', arguments: { receipt: receipt.receipt } };
    expect((await send({ ...prepare, arguments: { requestId, scope: 'both_sites' } })).status).toBe(403);
    for (const key of [d.pair(f.two.p), d.pair(p), d.pair(p, undefined, ['brief:prepare'])])
      expect((await send(status, key)).status).toBe(403);
    const messages = await f.db.query('SELECT content FROM assistant_worker_messages');
    expect(messages.rowCount).toBe(1);
    expect(JSON.stringify(messages.rows)).not.toContain(privateAside);
    const run = await bindRun(worker, (await claimWork(worker))!, randomUUID());
    expect((await read(status)).status).toBe('running');
    await complete(worker, run, 'Confidential result stays inside TA.');
    expect(await read(status)).toEqual({ ...receipt, status: 'completed' });
    d.revoke(token);
    expect((await send(status)).status).toBe(403);
  });
  it('migrates populated history without guessing empty, mixed or unsupported routes', async () => {
    const rows = (await f.db.query("SELECT title,runtime_route FROM assistant_chat_threads WHERE user_id='old'"))
      .rows;
    expect(Object.fromEntries(rows.map((r) => [r.title, r.runtime_route]))).toEqual({
      legacy: 'responses',
      native: 'responses',
      meeting: 'managed-meeting-v1',
      mixed: 'quarantined',
      missing: 'quarantined',
      unknown: 'quarantined',
      empty: 'quarantined',
      malformed: 'quarantined',
    });
    expect(
      (await f.db.query("SELECT 1 FROM assistant_chat_turns WHERE user_message='Retained history'")).rowCount,
    ).toBe(8);
    await expect(
      f.db.query("UPDATE assistant_chat_threads SET runtime_route='responses' WHERE title='meeting'"),
    ).rejects.toThrow('reassign');
  });
  it('refuses disabled intake, absent enrollment, missing capability and a legacy thread', async () => {
    const input = instruction();
    vi.stubEnv('TA_OPENCLAW_FIXTURE_INTAKE', 'false');
    await expect(submit(f.one.p, input)).rejects.toThrow();
    vi.stubEnv('TA_OPENCLAW_FIXTURE_INTAKE', 'true');
    await expect(submit(f.peer.p, input)).rejects.toThrow();
    await f.db.query("UPDATE assistant_worker_bindings SET capabilities='{}' WHERE worker_id=$1", [
      f.two.worker.workerId,
    ]);
    await expect(submit(f.two.p, input)).rejects.toThrow();
    // Phase 1 comparison. An in-progress legacy brief occupies the whole thread.
    await beginChatTurn(f.one.p, input.threadId, randomUUID(), 'Prepare the Northline Freight brief.');
    await expect(
      beginChatTurn(f.one.p, input.threadId, randomUUID(), 'What is on my calendar?'),
    ).rejects.toMatchObject({ code: 'busy' });
    await expect(submit(f.one.p, input)).rejects.toThrow();
    expect((await f.db.query('SELECT * FROM assistant_worker_jobs')).rowCount).toBe(0);
  });
  it('deduplicates concurrent requests, preserves order and allows concurrent work in one thread', async () => {
    const input = { ...instruction(), message: 'Prepare the Northline Freight brief.' },
      { p, worker, session } = f.one;
    const [a, b] = await Promise.all([submit(p, input), submit(p, input)]);
    expect(a).toEqual(b);
    await expect(submit(p, { ...input, message: 'Changed' })).rejects.toThrow('Conflicting');
    await expect(submit(f.two.p, input)).rejects.toThrow();
    await expect(beginChatTurn(p, input.threadId, randomUUID(), 'Old client')).rejects.toThrow('new chat');
    await expect(chatState(p.context, session, input.threadId)).rejects.toThrow();
    await submit(p, { ...instruction(input.threadId), message: 'What is on my calendar?' });
    const claims = await Promise.all([claimWork(worker), claimWork(worker)]);
    expect(new Set(claims.map((job) => job!.jobId)).size).toBe(2);
    expect(await claimWork(worker)).toBeNull();
    expect(await claimWork(f.two.worker)).toBeNull();
    expect((await f.db.query('SELECT sequence FROM assistant_worker_messages ORDER BY sequence')).rows).toEqual([
      { sequence: '1' },
      { sequence: '2' },
    ]);
  });
  it('fences an expired attempt and prior worker credentials before a read or receipt', async () => {
    const { p, worker } = f.one;
    await submit(p, instruction());
    const a = (await claimWork(worker))!;
    await f.db.query("UPDATE assistant_worker_jobs SET lease_until=now()-interval '1 second'");
    const b = (await claimWork(worker))!;
    expect(b.leaseGeneration).toBe(a.leaseGeneration + 1);
    await expect(bindRun(worker, a, 'stale')).rejects.toThrow();
    const run = await bindRun(worker, b, randomUUID());
    await f.db.query('UPDATE assistant_worker_bindings SET generation=generation+1');
    await expect(selectedSource(worker, run)).rejects.toThrow();
    await expect(complete({ ...worker, generation: 2 }, run, 'wrong generation')).rejects.toThrow();
  });
  it('targets one correction, stops children and rejects a stale desktop update', async () => {
    const { p, worker } = f.one,
      input = instruction();
    const { jobId } = await submit(p, input);
    const run = await bindRun(worker, (await claimWork(worker))!, randomUUID());
    await f.db.query(
      `INSERT INTO assistant_worker_children(id,parent_attempt,session_key,deadline,budget_micros)
      VALUES($1,$2,'child',now(),0)`,
      [randomUUID(), run.attemptId],
    );
    const correction = {
      ...instruction(input.threadId),
      message: 'Dayton only',
      change: { jobId, expectedRevision: 1 },
    };
    const revised = await submit(p, correction);
    expect(revised).toEqual({ jobId, revision: 2 });
    expect(await submit(p, correction)).toEqual(revised);
    await expect(submit(p, { ...correction, requestId: randomUUID() })).rejects.toThrow('Stale');
    await expect(complete(worker, run, 'obsolete')).rejects.toThrow();
    expect((await f.db.query('SELECT stopped_at FROM assistant_worker_children')).rows[0].stopped_at).toBeTruthy();
    await expect(stopWork(f.two.p, revised)).rejects.toThrow();
    await stopWork(p, revised);
    expect(await claimWork(worker)).toBeNull();
  });
  it('drains after closing intake, suppresses duplicate publication and keeps one zero-cost receipt', async () => {
    const { p, worker } = f.one,
      input = instruction();
    await submit(p, input);
    const run = await bindRun(worker, (await claimWork(worker))!, randomUUID());
    await submit(p, instruction());
    vi.stubEnv('TA_OPENCLAW_FIXTURE_INTAKE', 'false');
    expect(await claimWork({ ...worker })).toBeNull();
    await expect(submit(p, instruction())).rejects.toThrow();
    expect(await selectedSource(worker, run)).toEqual(input.source);
    await complete(worker, run, 'Dayton');
    await expect(complete(worker, run, 'Dayton')).rejects.toThrow();
    expect((await f.db.query('SELECT destination FROM assistant_worker_deliveries')).rows).toEqual([
      { destination: input.threadId },
    ]);
    expect((await f.db.query('SELECT settled_micros FROM assistant_worker_usage')).rows).toEqual([
      { settled_micros: '0' },
    ]);
  });
  it('disables a worker after revocation without losing receipts or stopping a colleague', async () => {
    const { p, worker } = f.one;
    await submit(p, instruction());
    const run = await bindRun(worker, (await claimWork(worker))!, randomUUID());
    await submit(p, instruction());
    await submit(f.two.p, instruction());
    await f.db.query('UPDATE assistant_grants SET revoked_at=now() WHERE id=$1', [p.grantId]);
    expect(await disableWorker(worker)).toBe(2);
    expect(await disableWorker(worker)).toBe(0);
    expect(await claimWork(worker)).toBeNull();
    await expect(complete(worker, run, 'late')).rejects.toThrow();
    expect(await claimWork(f.two.worker)).toBeTruthy();
    expect((await f.db.query('SELECT 1 FROM assistant_worker_usage')).rowCount).toBe(1);
  });
  it('refuses access on an emergency stop, revoked grant or an uncertain submission', async () => {
    const { p, worker } = f.one;
    await submit(p, instruction());
    const run = await bindRun(worker, (await claimWork(worker))!, randomUUID());
    vi.stubEnv('TA_OPENCLAW_FIXTURE_STOP', 'true');
    await expect(selectedSource(worker, run)).rejects.toThrow();
    vi.stubEnv('TA_OPENCLAW_FIXTURE_STOP', 'false');
    await f.db.query('UPDATE assistant_grants SET revoked_at=now() WHERE id=$1', [p.grantId]);
    await expect(complete(worker, run, 'private')).rejects.toThrow();
    await f.db.query("UPDATE assistant_worker_jobs SET lease_until=now()-interval '1 second'");
    expect(await claimWork(worker)).toBeNull();
    expect((await f.db.query('SELECT state FROM assistant_worker_jobs')).rows).toEqual([{ state: 'uncertain' }]);
    expect((await f.db.query('SELECT * FROM assistant_worker_events')).rowCount).toBe(0);
  });
});
