import { issueFixtureCertificate } from './fixture-tls.mjs';
import { GatewayClient } from '@openclaw/gateway-client';
import { PROTOCOL_VERSION } from '@openclaw/gateway-protocol/version';
import { createHash, createPublicKey, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';

const rawKey = (pem) => createPublicKey(pem).export({ format: 'der', type: 'spki' }).subarray(-32);
const plugin = fileURLToPath(new URL('./plugin', import.meta.url));
const entry = fileURLToPath(new URL('./node_modules/openclaw/openclaw.mjs', import.meta.url));

function device() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
  return {
    deviceId: createHash('sha256').update(rawKey(publicKeyPem)).digest('hex'),
    publicKeyPem,
    privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  };
}

export async function fixtureGateway(home, port, binding, modelToken, launch, controllerCert) {
  await mkdir(home, { recursive: true });
  const probe = createServer().listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const gatewayPort = probe.address().port;
  probe.close();
  let fingerprint;
  let token = randomUUID(),
    deviceIdentity = device();
  const config = {
    gateway: {
      mode: 'local',
      bind: 'loopback',
      port: gatewayPort,
      auth: { mode: 'token', token },
      controlUi: { enabled: false },
      reload: { mode: 'off' },
    },
    update: { checkOnStart: false },
    discovery: { mdns: { mode: 'off' } },
    cron: { enabled: false },
    browser: { enabled: false },
    commands: { native: false, nativeSkills: false, text: false, restart: false },
    agents: {
      defaults: {
        workspace: join(home, 'workspace'),
        skipBootstrap: true,
        heartbeat: { every: '0m' },
        memorySearch: { enabled: false },
        model: { primary: 'fictional/assistant' },
        thinkingDefault: 'off',
        timeoutSeconds: 45,
      },
    },
    models: {
      mode: 'replace',
      providers: {
        fictional: {
          baseUrl: (controllerCert ? 'https' : 'http') + '://127.0.0.1:' + port + '/v1',
          api: 'openai-completions',
          apiKey: modelToken,
          models: [{ id: 'assistant', name: 'Fictional', contextWindow: 128000, maxTokens: 4096 }],
        },
      },
    },
    plugins: {
      allow: ['ta-fixture', 'openai'],
      load: { paths: [plugin] },
      slots: { memory: 'none' },
      entries: { 'ta-fixture': { enabled: true } },
    },
    tools: { allow: ['ta_selected_lead'], toolSearch: false, codeMode: false },
  };
  const configPath = join(home, 'openclaw.json');
  await writeFile(configPath, JSON.stringify(config), { mode: 0o600 });
  let child,
    client,
    issued,
    logs = '';
  const env = {
    ...Object.fromEntries(
      ['SystemRoot', 'WINDIR', 'ComSpec', 'PATHEXT']
        .filter((k) => process.env[k])
        .map((k) => [k, process.env[k]]),
    ),
    PATH: dirname(process.execPath),
    HOME: home,
    USERPROFILE: home,
    TEMP: home,
    TMP: home,
    TMPDIR: home,
    APPDATA: home,
    LOCALAPPDATA: home,
    OPENCLAW_HOME: home,
    OPENCLAW_STATE_DIR: home,
    OPENCLAW_CONFIG_PATH: configPath,
    OPENCLAW_NO_RESPAWN: '1',
    OPENCLAW_SKIP_CHANNELS: '1',
    OPENCLAW_SKIP_GMAIL_WATCHER: '1',
    TA_FIXTURE_PORT: String(port),
    TA_FIXTURE_BINDING: binding,
  };
  async function start() {
    let transport;
    if (launch) {
      const tls = issueFixtureCertificate(home);
      assert.notEqual(tls.fingerprint, fingerprint);
      if (fingerprint) {
        token = randomUUID();
        config.gateway.auth.token = token;
        deviceIdentity = device();
        issued = undefined;
        await writeFile(configPath, JSON.stringify(config), { mode: 0o600 });
      }
      fingerprint = tls.fingerprint;
      transport = { cert: tls.cert, key: tls.key, controllerCert };
    }
    child = launch
      ? launch(home, env, entry, config, transport)
      : spawn(process.execPath, [entry, 'gateway', 'run'], {
          cwd: home,
          env,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
    for (const stream of [child.stderr, child.stdout])
      stream.on('data', (b) => {
        logs = (logs + b).slice(-3500);
      });
    await connect();
  }
  async function connect() {
    const ready = Promise.withResolvers();
    const timeout = setTimeout(() => ready.reject(Error('Gateway handshake timed out')), 60000);
    const earlyExit = () => ready.reject(Error('Gateway exited'));
    child.once('exit', earlyExit);
    if (child.exitCode !== null) earlyExit();
    client = new GatewayClient({
      url: (fingerprint ? 'wss' : 'ws') + '://127.0.0.1:' + gatewayPort,
      tlsFingerprint: fingerprint,
      token,
      minProtocol: PROTOCOL_VERSION,
      maxProtocol: PROTOCOL_VERSION,
      deviceIdentity,
      clientName: 'cli',
      mode: 'cli',
      scopes: ['operator.read', 'operator.write'],
      hostDeps: {
        signDevicePayload: (pem, payload) => sign(null, Buffer.from(payload), pem).toString('base64url'),
        publicKeyRawBase64UrlFromPem: (pem) => rawKey(pem).toString('base64url'),
        loadDeviceAuthToken: () => issued ?? null,
        storeDeviceAuthToken: ({ token, scopes }) => {
          issued = { token, scopes };
        },
        clearDeviceAuthToken: () => {
          issued = undefined;
        },
      },
      onHelloOk: ready.resolve,
      onConnectError: (err) => {
        if (!/ECONNREFUSED/.test(err.message)) ready.reject(err);
      },
    });
    client.start();
    try {
      const hello = await ready.promise;
      assert.equal(hello.protocol, 4);
      for (const method of ['chat.send', 'chat.abort', 'chat.history', 'sessions.create'])
        assert(hello.features.methods.includes(method));
      assert.equal(hello.server.version, '2026.12.22');
      assert.deepEqual(hello.auth?.scopes, ['operator.read', 'operator.write']);
      assert(issued?.token, 'Expected a paired device');
      console.log('Paired Gateway', hello.server.version, 'protocol', hello.protocol, hello.auth.scopes);
    } finally {
      clearTimeout(timeout);
      child.off('exit', earlyExit);
    }
  }
  async function close() {
    await client?.stopAndWait();
    if (child && child.exitCode === null && child.signalCode === null) {
      const done = once(child, 'exit');
      if (child.connected) child.send('close');
      else child.kill();
      await Promise.race([done, delay(4000, undefined, { ref: false })]);
      if (!child.connected && child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    }
  }
  return {
    start,
    close,
    async reconnect() {
      await client.stopAndWait();
      await connect();
    },
    get deviceId() {
      return deviceIdentity.deviceId;
    },
    get client() {
      return client;
    },
    diagnostics: () =>
      logs.replaceAll(token, '[hidden]').replaceAll(binding, '[hidden]').replaceAll(modelToken, '[hidden]'),
  };
}
