// Synthetic loopback only. No TA account, provider or database.
import { fork, execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { request } from 'node:https';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
const disk = mkdtempSync(join(tmpdir(), 'ta-vision-test-'));
async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const port = probe.address().port;
  probe.close();
  await once(probe, 'close');
  return port;
}
const bootstrap = { binding: randomBytes(32).toString('hex'), token: randomBytes(32).toString('hex') };
const key = join(disk, 'key'),
  cert = join(disk, 'cert');
const port = await freePort();
let gateway;
async function launch() {
  const env = {
    VISION_TEST_GATEWAY_PORT: String(await freePort()),
    VISION_TEST_DISK: disk,
    PORT: String(port),
    VISION_BOOTSTRAP: Buffer.from(JSON.stringify(bootstrap)).toString('base64'),
  };
  for (const k of ['SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT']) if (process.env[k]) env[k] = process.env[k];
  gateway = fork(new URL('./employee-gateway.mjs', import.meta.url), ['--loopback-test'], {
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
  });
  const ready = Promise.withResolvers();
  gateway.stdout.on('data', (b) => {
    if (b.toString().includes('accepting authenticated')) ready.resolve();
  });
  gateway.once('exit', () => ready.reject(new Error('Gateway exited before accepting requests')));
  await ready.promise;
}
async function stop() {
  if (!gateway?.connected) return;
  const done = once(gateway, 'exit');
  gateway.send('stop');
  await Promise.race([
    done,
    delay(16000, null, { ref: false }).then(() => {
      throw Error('Gateway did not drain');
    }),
  ]);
}
function rpc(data, binding = bootstrap.binding) {
  return new Promise((resolve, reject) => {
    const r = request(
      {
        hostname: '127.0.0.1',
        port,
        path: '/v1/agent',
        servername: 'vision.internal',
        ca: bootstrap.cert,
        method: 'POST',
        headers: { authorization: 'Bearer ' + bootstrap.token, 'x-vision-binding': binding },
        signal: AbortSignal.timeout(17000),
      },
      (res) => {
        let body = '';
        res.on('data', (b) => (body += b));
        res.on('end', () => resolve({ status: res.statusCode, event: JSON.parse(body || '{}').event }));
      },
    );
    r.on('error', reject);
    r.end(JSON.stringify(data));
  });
}
try {
  execFileSync(
    process.platform === 'win32' ? 'C:/Program Files/Git/usr/bin/openssl.exe' : 'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=vision.internal',
      '-addext',
      'subjectAltName=DNS:vision.internal',
      '-keyout',
      key,
      '-out',
      cert,
    ],
    { stdio: 'ignore' },
  );
  bootstrap.key = readFileSync(key, 'utf8');
  bootstrap.cert = readFileSync(cert, 'utf8');
  const start = {
    op: 'start',
    id: randomUUID(),
    sequence: 0,
    payload: {
      input: [{ role: 'user', content: 'Fictional question' }],
      instructions: 'Answer briefly.',
      profile: { model: 'fictional' },
      tools: [],
    },
  };
  const step = {
    op: 'step',
    id: start.id,
    sequence: 1,
    payload: {
      profile: start.payload.profile,
      response: {
        output: [{ type: 'message', content: [{ type: 'output_text', text: 'Verified' }] }],
        usage: { input_tokens: 1, output_tokens: 1 },
      },
    },
  };
  await launch();
  execFileSync(
    process.execPath,
    ['--conditions=react-server', '--import', 'tsx', 'scripts/vision-transport-check.ts'],
    {
      input: JSON.stringify({
        token: bootstrap.token,
        binding: bootstrap.binding,
        cert: bootstrap.cert,
        port,
      }),
      stdio: ['pipe', 'inherit', 'inherit'],
      timeout: 35000,
      windowsHide: true,
    },
  );
  assert.equal((await rpc(start, 'wrong-account')).status, 403);
  assert.equal((await rpc(start)).event.kind, 'model');
  assert.equal((await rpc(start)).status, 409);
  assert.equal((await rpc({ ...step, sequence: 2 })).status, 409);
  assert.equal((await rpc(step)).event.text, 'Verified');
  assert.equal((await rpc(step)).status, 409);
  console.log('Private Gateway answered. Wrong account and stale steps rejected.');
  await stop();
  await launch();
  assert.equal((await rpc(step)).status, 409);
  assert.equal((await rpc(start)).event.kind, 'model');
  assert.equal((await rpc({ id: start.id, op: 'close' })).status, 200);
  assert.equal((await rpc(step)).status, 409);
  assert.equal(readFileSync(join(disk, 'vision', 'binding'), 'utf8'), bootstrap.binding);
  console.log('Gateway restart retained binding, rejected stale sessions and closed an active child.');
} finally {
  await stop();
  rmSync(disk, { recursive: true, force: true, maxRetries: 3 });
}
