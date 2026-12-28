import { reviewAction } from '../actions';
import { inlineReview } from '../inline-review';
import { transitionHandoff } from '../../relationships/handoffs';
import { delegationFixture, personalRequest } from '../../../tests/assistant/delegation-resource';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fixture, instruction, workspace } from '../../../tests/assistant/openclaw-fixture';
import { beginChatTurn, chatState } from '../chat-store';
import {
  settleFixtureReceipt,
  bindRun,
  claimWork,
  complete,
  disableWorker,
  selectedSource,
  stopWork,
  submit,
} from './store';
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
  it('C14 fences a stale phone correction and stop against the desktop revision', async () => {
    const d = delegationFixture(f),
      { p } = f.one;
    const token = d.pair(p, undefined, ['brief:prepare', 'brief:control', 'brief:status']);
    const send = (params: unknown, key = token) => d.handle(personalRequest(key, params));
    const read = async (params: unknown) => {
      const r = await send(params);
      expect(r.ok).toBe(true);
      return JSON.parse((await r.json()).result.content[0].text);
    };
    const { receipt } = await read({
      name: 'prepare_brief',
      arguments: { scope: 'both_sites', requestId: randomUUID() },
    });
    const { thread_id, source } = (
      await f.db.query(
        "SELECT thread_id,content->'source' source FROM assistant_worker_messages WHERE job_id=$1",
        [receipt],
      )
    ).rows[0];
    const change = {
      name: 'revise_brief',
      arguments: { scope: 'first_site', receipt, expectedRevision: 1, requestId: randomUUID() },
    };
    expect((await send(change, d.pair(p))).status).toBe(403);
    expect((await send(change, d.pair(p, undefined, ['brief:control']))).status).toBe(403);
    const [phone, desktop] = await Promise.all([
      send(change),
      submit(p, {
        threadId: thread_id,
        requestId: randomUUID(),
        source,
        message: 'Only the second site.',
        change: { jobId: receipt, expectedRevision: 1 },
      }).then(
        () => true,
        () => false,
      ),
    ]);
    expect(Number(phone.ok) + Number(desktop)).toBe(1);
    expect(
      (await send({ ...change, arguments: { ...change.arguments, requestId: randomUUID() } })).status,
    ).toBe(403);
    const revision = {
      ...change,
      arguments: { ...change.arguments, requestId: randomUUID(), expectedRevision: 2 },
    };
    const next = await read(revision);
    expect(next).toEqual({ receipt, status: 'queued', revision: 3 });
    expect(await read(revision)).toEqual(next);
    const stop = { name: 'stop_brief', arguments: { receipt, expectedRevision: 2, requestId: randomUUID() } };
    expect((await send(stop)).status).toBe(403);
    const latest = {
      ...stop,
      arguments: { ...stop.arguments, expectedRevision: 3, requestId: randomUUID() },
    };
    expect(await read(latest)).toEqual({ receipt, status: 'stopped', revision: 3 });
    expect((await read(latest)).status).toBe('stopped');
    expect(
      (await f.db.query('SELECT * FROM assistant_worker_messages WHERE job_id=$1', [receipt])).rowCount,
    ).toBe(3);
  });
  it('C13 routes one scoped colleague request to exact TA review and shares only status with its origin', async () => {
    const d = delegationFixture(f),
      { p, worker } = f.one,
      recipient = f.peer.p.context;
    const leadId = randomUUID(),
      recipientUserId = recipient.user.id;
    await f.db.query(
      "INSERT INTO leads(id,workspace_id,name,organization,email,source,description) VALUES($1,$2,'Casey','Dayton','casey@example.test','manual','Private details')",
      [leadId, workspace.id],
    );
    vi.stubEnv('OPERATIONS_ASSISTANT_WRITES_ENABLED', 'true');
    await f.db.query(
      "UPDATE assistant_grants SET scopes=array_append(scopes,'operations:write') WHERE id=$1",
      [p.grantId],
    );
    try {
      const key = d.pair(p, undefined, ['brief:prepare', 'brief:status', 'handoff:prepare'], {
        leadId,
        recipientUserId,
        dueAt: '2031-12-01T17:00:00Z',
      });
      const send = (params: unknown) => d.handle(personalRequest(key, params));
      const read = async (params: unknown) => {
        const r = await send(params);
        expect(r.ok).toBe(true);
        return JSON.parse((await r.json()).result.content[0].text);
      };
      const { receipt } = await read({
        name: 'prepare_brief',
        arguments: { scope: 'first_site', requestId: randomUUID() },
      });
      const run = await bindRun(worker, (await claimWork(worker))!, randomUUID());
      await complete(worker, run, 'The private result must stay in TA.');
      const requestId = randomUUID(),
        share = { name: 'propose_handoff', arguments: { requestId, receipt, expectedRevision: 1 } };
      expect((await send({ ...share, arguments: { ...share.arguments, recipientUserId } })).status).toBe(403);
      expect((await send({ ...share, arguments: { ...share.arguments, expectedRevision: 2 } })).status).toBe(
        403,
      );
      await send(share);
      expect(await read(share)).toEqual({ receipt, status: 'handoff_review' });
      expect(
        (await f.db.query('SELECT id FROM crm_relationship_handoffs WHERE id=$1', [requestId])).rowCount,
      ).toBe(0);
      const id = (
        await f.db.query('SELECT action_id FROM assistant_handoff_origins WHERE worker_job_id=$1', [receipt])
      ).rows[0].action_id;
      const review = await inlineReview(p.context, id);
      expect(review).toMatchObject({ canApprove: true, input: { context: '', recipientUserId } });
      expect((await reviewAction(p.context, id, 'approve', review.inputHash)).status).toBe('succeeded');
      const status = { name: 'brief_status', arguments: { receipt } };
      expect(await read(status)).toEqual({ receipt, status: 'handoff_pending' });
      await transitionHandoff(recipient, { handoffId: requestId, revision: 1, operation: 'accept' });
      await transitionHandoff(recipient, {
        handoffId: requestId,
        revision: 2,
        operation: 'complete',
        note: 'Internal outcome.',
      });
      expect(await read(status)).toEqual({ receipt, status: 'handoff_completed' });
      d.revoke(key);
      expect((await send(status)).status).toBe(403);
    } finally {
      await f.db.query(
        "UPDATE assistant_grants SET scopes=array_remove(scopes,'operations:write') WHERE id=$1",
        [p.grantId],
      );
    }
  });
  it('migrates populated history without guessing empty, mixed or unsupported routes', async () => {
    const rows = (
      await f.db.query("SELECT title,runtime_route FROM assistant_chat_threads WHERE user_id='old'")
    ).rows;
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
  it('inventories a shutdown and returns new work to Responses without moving prior history', async () => {
    const sql = await readFile('scripts/vision-inventory.sql', 'utf8');
    const inventory = async () => (await f.db.query(sql)).rows[0];
    const before = await inventory();
    const { p, worker } = f.one;
    const previous = instruction();
    await submit(p, previous);
    const attempt = (await claimWork(worker))!;
    const run = await bindRun(worker, attempt, randomUUID());
    vi.stubEnv('TA_OPENCLAW_FIXTURE_INTAKE', 'false');
    vi.stubEnv('TA_OPENCLAW_FIXTURE_STOP', 'true');
    await expect(complete(worker, run, 'late')).rejects.toThrow();
    await expect(beginChatTurn(p, previous.threadId, randomUUID(), 'Retry')).rejects.toThrow();
    await expect(submit(p, instruction())).rejects.toThrow();
    await beginChatTurn(p, randomUUID(), randomUUID(), 'Plan my day');
    const after = await inventory();
    expect(Number(after.responses_threads)).toBe(Number(before.responses_threads) + 1);
    expect(Number(after.gateway_threads)).toBe(Number(before.gateway_threads) + 1);
    expect(after.quarantined_threads).toBe(before.quarantined_threads);
    expect(after.open_gateway_jobs).toBe('1');
    expect(after.gateway_holds).toBe('1');
    expect(after.outstanding_gateway_deliveries).toBe('0');
    expect((await f.db.query('SELECT 1 FROM assistant_worker_events')).rowCount).toBe(0);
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
    expect(
      (await f.db.query('SELECT sequence FROM assistant_worker_messages ORDER BY sequence')).rows,
    ).toEqual([{ sequence: '1' }, { sequence: '2' }]);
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
    expect(
      (await f.db.query('SELECT stopped_at FROM assistant_worker_children')).rows[0].stopped_at,
    ).toBeTruthy();
    await expect(stopWork(f.two.p, revised)).rejects.toThrow();
    await stopWork(p, revised);
    expect(await claimWork(worker)).toBeNull();
  });
  it('reserves before dispatch under contention and retains missing receipts through an emergency stop', async () => {
    const { p, worker } = f.one;
    const attempts = [];
    for (let i = 0; i < 6; i++) {
      await submit(p, instruction());
      attempts.push((await claimWork(worker))!);
    }
    const outcomes = await Promise.allSettled(attempts.map((a) => bindRun(worker, a, randomUUID())));
    expect(outcomes.filter((result) => result.status === 'fulfilled')).toHaveLength(5);
    const denied = outcomes.findIndex((result) => result.status === 'rejected');
    expect(
      (
        await f.db.query('SELECT run_id FROM assistant_worker_attempts WHERE id=$1', [
          attempts[denied].attemptId,
        ])
      ).rows[0].run_id,
    ).toBeNull();
    const used = async () =>
      Number(
        (
          await f.db.query(
            'SELECT sum(coalesce(settled_micros,reserved_micros)) AS held FROM assistant_worker_usage',
          )
        ).rows[0].held,
      );
    expect(await used()).toBe(25000);
    vi.stubEnv('TA_OPENCLAW_FIXTURE_STOP', 'true');
    expect(await claimWork(worker)).toBeNull();
    await disableWorker(worker);
    expect(await used()).toBe(25000);
    const first = attempts[outcomes.findIndex((result) => result.status === 'fulfilled')];
    const settle = (amount: number) => settleFixtureReceipt(first.attemptId, first.submissionId, amount);
    await expect(settleFixtureReceipt(first.attemptId, randomUUID(), 0)).rejects.toThrow();
    await expect(settle(5001)).rejects.toThrow();
    await settle(750);
    await settle(750);
    await expect(settle(0)).rejects.toThrow();
    expect(await used()).toBe(20750);
    expect((await f.db.query('SELECT 1 FROM assistant_worker_deliveries')).rowCount).toBe(0);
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
    expect((await f.db.query('SELECT state FROM assistant_worker_jobs')).rows).toEqual([
      { state: 'uncertain' },
    ]);
    expect((await f.db.query('SELECT * FROM assistant_worker_events')).rowCount).toBe(0);
  });
});
