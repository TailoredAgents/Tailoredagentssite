// Only for isolated synthetic rehearsal. The Gateway process receives neither
// database access nor a TA principal. The controller maps its private channel.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createServer as createSecureServer } from 'node:https';
import { issueFixtureCertificate } from './fixture-tls.mjs';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fixtureGateway } from './gateway.mjs';
import trials from '../../tests/assistant/conversation-trials.ts';
const { dialogues, scoreScriptedTurn } = trials;
import fixtures from '../../tests/assistant/openclaw-fixture.ts';
import store from '../../lib/assistant/openclaw/store.ts';

const { fixture, instruction } = fixtures;
const {
  settleFixtureReceipt,
  submit,
  claimWork,
  bindRun,
  selectedSource,
  complete,
  stopWork,
  disableWorker,
} = store;
assert.equal(process.versions.node, '24.24.0');
const f = await fixture();
const root = await mkdtemp(join(tmpdir(), 'ta-gateways-'));
const launcher = globalThis.taFixtureLauncher;
const gates = [];
let offline = false,
  failure;

function scriptedResponse(res, answer) {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const delta = answer
    ? { role: 'assistant', content: answer }
    : {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            index: 0,
            id: 'call_read',
            type: 'function',
            function: { name: 'ta_selected_lead', arguments: '{}' },
          },
        ],
      };
  for (const [item, finish_reason] of [
    [delta, null],
    [{}, answer ? 'stop' : 'tool_calls'],
  ]) {
    res.write(
      'data: ' +
        JSON.stringify({
          id: 'chatcmpl-one',
          object: 'chat.completion.chunk',
          created: 1700000000,
          model: 'assistant',
          choices: [{ index: 0, delta: item, finish_reason }],
        }) +
        '\n\n',
    );
  }
  res.end('data: [DONE]\n\n');
}

async function handle(req, res) {
  if (launcher) assert(req.socket.encrypted);
  const auth = req.headers.authorization;
  const gate = gates.find((g) => auth === 'Bearer ' + (req.url === '/selected' ? g.secret : g.modelToken));
  if (!gate || !gate.run || req.method !== 'POST') return res.writeHead(403).end();
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    assert(data.length < 1_000_000);
  }
  const body = JSON.parse(data);
  if (req.url === '/selected') {
    const { agentId, sessionKey, sessionId, runId, callId } = body;
    if (agentId !== 'main' || !callId || !sessionKey || !sessionId || !runId) return res.writeHead(403).end();
    // Never use a model argument to select a different assignment or record.
    const source = await selectedSource(gate.worker, { ...gate.run, sessionKey, sessionId, runId }).catch(
      () => null,
    );
    if (!source || source.id !== gate.input.source.id || source.revision !== 1)
      return res.writeHead(403).end();
    gate.reads++;
    return res.end(gate.dialogue?.id === 'C06b' ? 'Newer email: Thursday confirmed.' : gate.site);
  }
  assert.equal(req.url, '/v1/chat/completions');
  assert(!offline, 'Provider called during disconnected restart');
  gate.calls++;
  assert.deepEqual(
    body.tools.map((t) => t.function.name),
    ['ta_selected_lead'],
  );
  assert(!data.includes(gates.find((g) => g !== gate).site));
  if (gate.hold) {
    gate.hold.resolve();
    return; // Keep model response pending until chat.abort.
  }
  if (gate.dialogue) {
    assert(data.includes(gate.dialogue.message));
    if (gate.dialogue.id !== 'C06b' || body.messages.some((m) => m.role === 'tool'))
      return scriptedResponse(res, gate.dialogue.reply);
  }
  const result = body.messages.find((m) => m.role === 'tool');
  if (result) assert(JSON.stringify(result).includes(gate.site));
  scriptedResponse(res, result ? gate.site : null);
}

const tls = launcher ? issueFixtureCertificate(root) : undefined;
const server = (tls ? createSecureServer({ cert: tls.cert, key: tls.key }) : createServer())
  .on('request', (req, res) =>
    handle(req, res).catch((error) => {
      failure ??= error;
      res.writeHead(400).end();
    }),
  )
  .listen(0, '127.0.0.1');

async function prepare(gate, input = instruction()) {
  gate.input = input;
  const receipt = await submit(gate.p, gate.input);
  const attempt = await claimWork(gate.worker);
  assert.equal(attempt.jobId, receipt.jobId);
  const created = await gate.gateway.client.request('sessions.create', {
    key: attempt.sessionKey,
    idempotencyKey: attempt.attemptId,
  });
  assert.equal(created.key, attempt.sessionKey);
  gate.run = await bindRun(gate.worker, attempt, created.sessionId);
}

async function send(gate, disconnect = false) {
  const { sessionKey, sessionId, submissionId } = gate.run;
  const receipt = await gate.gateway.client.request('chat.send', {
    sessionKey,
    expectedSessionId: sessionId,
    message: gate.input.message,
    idempotencyKey: submissionId,
    deliver: false,
  });
  if (disconnect) {
    // Lose the acknowledgement at the controller boundary. Do not resubmit.
    await gate.gateway.reconnect();
  } else assert.equal(receipt.runId, submissionId);
}

async function history(gate) {
  const { sessionKey, sessionId } = gate.run;
  for (let i = 0; i < 100; i++) {
    if (failure) throw failure;
    try {
      const h = await gate.gateway.client.request('chat.history', { sessionKey });
      assert.equal(h.sessionId, sessionId);
      const last = h.messages.at(-1);
      if (!h.inFlightRun && last?.role === 'assistant' && last.stopReason !== 'toolUse') {
        const answer = last.content
          .filter((c) => c.type === 'text')
          .map((c) => c.text)
          .join('');
        assert.equal(answer, gate.dialogue?.reply ?? gate.site);
        return answer;
      }
    } catch (e) {
      if (!e.retryable) throw e;
    }
    await delay(300);
  }
  throw Error('Session did not return a verified answer');
}

try {
  await once(server, 'listening');
  process.env.TA_OPENCLAW_FIXTURE_INTAKE = 'true';
  for (const [employee, site] of [
    [f.one, 'Dayton'],
    [f.two, 'Toledo'],
  ]) {
    const secret = randomUUID(),
      modelToken = randomUUID();
    const gateway = await fixtureGateway(
      join(root, site),
      server.address().port,
      secret,
      modelToken,
      launcher,
      tls?.cert,
    );
    gates.push({ ...employee, secret, modelToken, gateway, site, calls: 0, reads: 0 });
  }
  const [one, two] = gates;
  assert.notEqual(one.gateway.deviceId, two.gateway.deviceId);
  const startup = performance.now();
  await Promise.all(gates.map((g) => g.gateway.start()));
  const ready = performance.now();
  await delay(1500);
  assert(gates.every((g) => !g.calls && !g.reads));
  const parallel = performance.now();
  await Promise.all(gates.map((g) => prepare(g)));
  await Promise.all([send(one, true), send(two)]);
  const [first, second] = await Promise.all(gates.map(history));
  assert.deepEqual(
    gates.map((g) => [g.calls, g.reads]),
    [
      [2, 1],
      [2, 1],
    ],
  );
  console.log(
    JSON.stringify({
      gateways: 2,
      startupMs: Math.round(ready - startup),
      idleMs: Math.round(parallel - ready),
      idleModelCalls: 0,
      parallelPairMs: Math.round(performance.now() - parallel),
    }),
  );
  await assert.rejects(complete(two.worker, one.run, first));
  await assert.rejects(complete(one.worker, two.run, second));
  await assert.rejects(selectedSource(one.worker, { ...one.run, sessionId: two.run.sessionId }));
  await assert.rejects(selectedSource(two.worker, { ...two.run, runId: one.run.runId }));
  console.log('Direct tool ta_selected_lead, physical session and run verified. Crossed results rejected.');

  offline = true;
  process.env.TA_OPENCLAW_FIXTURE_INTAKE = 'false';
  const previousDevice = one.gateway.deviceId;
  const recovery = performance.now();
  await one.gateway.close();
  await one.gateway.start();
  assert.equal(await history(one), first);
  assert.equal(await history(two), second);
  if (launcher) {
    assert.notEqual(one.gateway.deviceId, previousDevice);
    console.log(
      'Restored sessions in a clean home with rotated device, token and pinned TLS. Peer unchanged.',
      Math.round(performance.now() - recovery),
      'ms',
    );
  }
  await complete(one.worker, one.run, first);
  await assert.rejects(complete(one.worker, one.run, first));
  await f.db.query('UPDATE assistant_grants SET revoked_at=now() WHERE id=$1', [two.p.grantId]);
  await assert.rejects(selectedSource(two.worker, two.run));
  await assert.rejects(complete(two.worker, two.run, second));
  assert.equal(await disableWorker(two.worker), 1);
  assert.equal(await disableWorker(two.worker), 0);
  assert.deepEqual(
    gates.map((g) => g.calls),
    [2, 2],
  );
  console.log('Lost acknowledgement and offline restart recovered without replay. Revoked result refused.');

  offline = false;
  process.env.TA_OPENCLAW_FIXTURE_INTAKE = 'true';
  one.hold = Promise.withResolvers();
  await prepare(one);
  await send(one);
  await Promise.race([
    one.hold.promise,
    delay(20000, undefined, { ref: false }).then(() => {
      throw Error('No pending call');
    }),
  ]);
  await stopWork(one.p, one.run);
  await assert.rejects(selectedSource(one.worker, one.run));
  const { sessionKey, sessionId, runId } = one.run;
  const stopped = await one.gateway.client.request('chat.abort', { sessionKey, sessionId, runId });
  assert.equal(stopped.aborted, true);
  await assert.rejects(complete(one.worker, one.run, first));
  const events = await f.db.query(`SELECT t.user_id,e.payload->>'answer' AS answer
    FROM assistant_worker_events e JOIN assistant_worker_deliveries d ON d.event_id=e.id
    JOIN assistant_worker_threads t ON t.thread_id::text=d.destination`);
  assert.deepEqual(events.rows, [{ user_id: one.p.context.user.id, answer: 'Dayton' }]);
  assert.equal((await f.db.query('SELECT 1 FROM assistant_chat_requests')).rowCount, 0);
  const usage = await f.db.query(
    'SELECT count(*)::int AS calls,sum(reserved_micros)::int AS reserved FROM assistant_worker_usage',
  );
  assert.deepEqual(usage.rows, [{ calls: 3, reserved: 15000 }]);
  if (failure) throw failure;
  console.log('Targeted cancellation confirmed. One authorized answer. No legacy or paid requests.');
  one.hold = null;
  const scores = [];
  for (const trial of dialogues) {
    const start = performance.now();
    const input = { ...instruction(), message: trial.message };
    let pending;
    if (trial.id === 'C04') {
      one.hold = Promise.withResolvers();
      const brief = { ...instruction(input.threadId), message: 'Prepare the Northline brief.' };
      await prepare(one, brief);
      await send(one);
      await Promise.race([
        one.hold.promise,
        delay(15000, undefined, { ref: false }).then(() => {
          throw Error('Brief did not start');
        }),
      ]);
      pending = { ...one.run, source: brief.source };
      one.hold = null;
    }
    one.dialogue = trial;
    await prepare(one, input);
    await send(one);
    const reply = await history(one);
    const first = performance.now();
    await complete(one.worker, one.run, reply);
    if (pending) {
      const change = { jobId: pending.jobId, expectedRevision: pending.revision };
      const correction = {
        ...instruction(input.threadId),
        source: pending.source,
        message: 'Actually, Dayton only.',
        change,
      };
      one.dialogue = null;
      await prepare(one, correction);
      assert.equal(one.run.jobId, pending.jobId);
      assert.equal(one.run.revision, 2);
      assert.equal((await submit(one.p, correction)).revision, 2);
      await assert.rejects(complete(one.worker, pending, 'Stale result'));
      const { sessionKey, sessionId, runId } = pending;
      assert.equal(
        (await one.gateway.client.request('chat.abort', { sessionKey, sessionId, runId })).aborted,
        true,
      );
      await send(one);
      await complete(one.worker, one.run, await history(one));
    }
    scores.push(
      scoreScriptedTurn('gateway', trial, start, first, reply, {
        interruptions: Number(!!pending),
        corrections: Number(!!pending),
      }),
    );
  }
  assert.equal((await f.db.query('SELECT 1 FROM assistant_actions')).rowCount, 0);
  process.env.TA_OPENCLAW_FIXTURE_STOP = 'true';
  assert.equal(await claimWork(one.worker), null);
  const held = await f.db.query(
    'SELECT attempt_id,operation_id FROM assistant_worker_usage WHERE settled_micros IS NULL',
  );
  assert(held.rowCount > 0);
  // All operations terminate at this scripted loopback provider. It can
  // attest to zero paid usage without repeating a model call.
  for (const r of held.rows) await settleFixtureReceipt(r.attempt_id, r.operation_id, 0);
  assert.equal(
    (await f.db.query('SELECT 1 FROM assistant_worker_usage WHERE settled_micros IS DISTINCT FROM 0'))
      .rowCount,
    0,
  );
  console.log('Emergency stop, reconciled zero-cost scripted receipts', held.rowCount);
  console.log(JSON.stringify(scores));
  if (failure) throw failure;
} catch (e) {
  if (!launcher) for (const gate of gates) console.error(gate.gateway.diagnostics());
  throw failure ?? e;
} finally {
  await Promise.allSettled(gates.map((g) => g.gateway.close()));
  server.close();
  server.closeAllConnections();
  await f.close();
  await rm(root, { recursive: true, force: true, maxRetries: 4 });
}
