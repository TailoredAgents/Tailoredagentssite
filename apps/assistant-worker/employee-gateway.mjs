// Dedicated single-employee host. Only the TA service plugin binds outside loopback.
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';

const root = dirname(fileURLToPath(import.meta.url));
const packed = process.env.VISION_BOOTSTRAP;
const { binding, token, key, cert } = JSON.parse(Buffer.from(packed ?? '', 'base64').toString());
if (
  process.versions.node !== '24.24.0' ||
  ![binding, token].every((v) => /^[a-f0-9]{64}$/.test(v)) ||
  !key ||
  !cert
)
  throw Error('Invalid Gateway configuration');
const test = process.argv.includes('--loopback-test');
const disk = resolve(test ? process.env.VISION_TEST_DISK : '/var/data');
if (!existsSync(disk)) throw Error('Missing persistent storage');
const home = join(disk, 'vision');
mkdirSync(home, { recursive: true, mode: 0o700 });
const owner = join(home, 'binding');
if (!existsSync(owner)) writeFileSync(owner, binding, { mode: 0o600, flag: 'wx' });
if (readFileSync(owner, 'utf8') !== binding) throw Error('Refusing to reassign employee storage');
const config = join(home, 'openclaw.json');
writeFileSync(
  config,
  JSON.stringify({
    gateway: {
      mode: 'local',
      bind: 'loopback',
      port: test ? Number(process.env.VISION_TEST_GATEWAY_PORT) : 18789,
      auth: { mode: 'token', token: randomBytes(32).toString('hex') },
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
      },
    },
    plugins: {
      allow: ['ta-vision'],
      load: { paths: [join(root, 'employee-plugin')] },
      slots: { memory: 'none' },
      entries: { 'ta-vision': { enabled: true } },
    },
    tools: { deny: ['*'], toolSearch: false, codeMode: false },
  }),
  { mode: 0o600 },
);

const env = {
  ...Object.fromEntries(
    ['SystemRoot', 'WINDIR', 'PATHEXT', 'ComSpec']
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
  OPENCLAW_CONFIG_PATH: config,
  OPENCLAW_NO_RESPAWN: '1',
  OPENCLAW_SKIP_CHANNELS: '1',
  OPENCLAW_SKIP_GMAIL_WATCHER: '1',
  VISION_BOOTSTRAP: packed,
  VISION_WORKER_ROOT: root,
  VISION_PORT: process.env.PORT || '10000',
  VISION_INTERFACE: test ? '127.0.0.1' : '0.0.0.0',
};
const child = spawn(process.execPath, [join(root, 'node_modules/openclaw/openclaw.mjs'), 'gateway', 'run'], {
  cwd: home,
  env,
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe'],
});
let ready = false;
for (const stream of [child.stdout, child.stderr])
  stream.on('data', (b) => {
    const msg = b.toString();
    if (msg.includes('VISION_GATEWAY_ACCEPTING')) {
      ready = true;
      console.log('Vision private Gateway accepting authenticated requests');
    }
    if (test && /error|failed|invalid|warning/i.test(msg))
      console.error(msg.replaceAll(packed, '[redacted]').replaceAll(token, '[redacted]').slice(0, 480));
  });
const timer = setTimeout(() => {
  if (!ready) {
    console.error('Vision service startup failed');
    child.kill();
  }
}, 85000);
function stop() {
  child.kill('SIGTERM');
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
if (process.connected)
  process.on('message', (msg) => {
    if (msg === 'stop') stop();
  });
child.once('exit', (code) => {
  clearTimeout(timer);
  process.exit(ready ? (code ?? 0) : 1);
});
