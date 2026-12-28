// Disposable Linux test host only. Start using a trusted Node binary with no
// preload, NODE_OPTIONS or inherited service credentials. No account changes.
// Fork before loading dependencies. All application and Gateway code runs
// without privileges. Use a controller and two distinct unused test identities.
import { fork, spawn } from 'node:child_process';
import {
  chmodSync,
  chownSync,
  cpSync,
  existsSync,
  renameSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  rmdirSync,
  writeFileSync,
} from 'node:fs';
import { basename, join } from 'node:path';
import assert from 'node:assert/strict';

if (process.argv[2] === 'host') {
  assert(process.getuid() > 0 && !process.getgroups().includes(0));
  const ownerDir = process.argv[3],
    dir = join(ownerDir, 'state');
  process.on('uncaughtException', (error) => {
    console.error(
      'Fixture host failed',
      error.code,
      error.syscall,
      error.stack?.split('\n').find((line) => line.includes('linux-isolation.mjs:')),
    );
    process.exit(1);
  });
  const { DatabaseSync } = await import('node:sqlite');
  process.once('message', ({ home, env, entry, config, transport }) => {
    mkdirSync(dir, { mode: 0o700, recursive: true });
    const agent = join(dir, 'agents', 'main', 'agent');
    const sessions = join(agent, 'openclaw-agent.sqlite');
    const snapshot = join(ownerDir, 'snapshot');
    if (basename(ownerDir) === 'Dayton' && process.argv[4] === 'last') {
      assert(!existsSync(sessions));
      assert(existsSync(snapshot), 'No stopped session snapshot');
      mkdirSync(agent, { mode: 0o700, recursive: true });
      renameSync(snapshot, sessions);
      const db = new DatabaseSync(sessions, { readOnly: true });
      try {
        assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
        assert(db.prepare('SELECT 1 FROM session_transcript_active_events LIMIT 1').get());
      } finally {
        db.close();
      }
    }
    const certPath = join(dir, 'server.crt'),
      keyPath = join(dir, 'server.key');
    env.NODE_EXTRA_CA_CERTS = join(dir, 'controller.crt');
    writeFileSync(env.NODE_EXTRA_CA_CERTS, transport.controllerCert, { mode: 0o600 });
    writeFileSync(certPath, transport.cert, { mode: 0o600 });
    writeFileSync(keyPath, transport.key, { mode: 0o600 });
    config.gateway.tls = { enabled: true, autoGenerate: false, certPath, keyPath };
    const local = join(dir, 'plugin');
    cpSync(config.plugins.load.paths[0], local, { recursive: true });
    config.plugins.load.paths = [local];
    config.agents.defaults.workspace = join(dir, 'workspace');
    for (const key of Object.keys(env)) if (env[key] === home) env[key] = dir;
    env.OPENCLAW_CONFIG_PATH = join(dir, 'openclaw.json');
    writeFileSync(env.OPENCLAW_CONFIG_PATH, JSON.stringify(config), { mode: 0o600 });
    assert.throws(() => readFileSync(join(home, 'openclaw.json')), { code: 'EACCES' });
    const sibling = join(
      ownerDir,
      '..',
      basename(ownerDir) === 'Dayton' ? 'Toledo' : 'Dayton',
      'state',
      'openclaw.json',
    );
    assert.throws(() => readFileSync(sibling), { code: 'EACCES' });
    const child = spawn(process.execPath, [entry, 'gateway', 'run'], {
      cwd: dir,
      env,
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    function stop() {
      child.kill();
      setTimeout(() => child.kill('SIGKILL'), 2500).unref();
    }
    process.once('message', stop);
    process.once('disconnect', stop);
    child.once('exit', () => {
      // The pinned build keeps history in SQLite. Remove profile rows in the stopped
      // synthetic database, then compact into a separate backup to exclude free pages.
      if (process.argv[4] === 'first' && existsSync(sessions)) {
        const db = new DatabaseSync(sessions);
        try {
          for (const { name } of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()) {
            if (['auth_profile_state', 'auth_profile_store'].includes(name)) db.exec('DELETE FROM ' + name);
          }
          db.prepare('VACUUM INTO ?').run(snapshot);
          chmodSync(snapshot, 0o600);
        } finally {
          db.close();
        }
      }
      rmSync(dir, { recursive: true, force: true });
      assert(!existsSync(dir));
      process.exit();
    });
  });
} else {
  assert(process.platform === 'linux' && process.getuid() === 0);
  const ids = process.argv.slice(2).map(Number);
  assert(
    ids.length === 3 &&
      new Set(ids).size === 3 &&
      ids.every((id) => Number.isSafeInteger(id) && id >= 1000 && id < 65534),
  );
  const [controller, first, second] = ids;
  const root = mkdtempSync('/tmp/ta-isolated-');
  process.setgroups([]);
  const hosts = [];
  for (const [name, uid, order] of [
    ['Dayton', first, 'first'],
    ['Toledo', second, 'last'],
    ['Dayton', first, 'last'],
  ]) {
    const dir = join(root, name);
    if (order === 'first' || uid === second) {
      mkdirSync(dir, { mode: 0o700 });
      chownSync(dir, uid, uid);
    }
    const child = fork(import.meta.filename, ['host', dir, order], {
      uid,
      gid: uid,
      env: {},
      execArgv: [],
      silent: true,
    });
    hosts.push({ name, child });
  }
  chmodSync(root, 0o711);
  chownSync(root, controller, controller);
  process.setgid(controller);
  process.setuid(controller);
  assert.equal(process.getuid(), controller);
  console.log('Unprivileged controller and worker UIDs', ids);
  globalThis.taFixtureLauncher = (home, env, entry, config, transport) => {
    const index = hosts.findIndex((h) => h.name === basename(home));
    assert(index >= 0);
    const [{ child }] = hosts.splice(index, 1);
    child.stderr.on('data', (chunk) => {
      for (const line of chunk.toString().split('\n'))
        if (line.startsWith('Fixture host failed ')) console.error(line);
    });
    child.send({ home, env, entry, config, transport });
    return child;
  };
  let completed = false;
  try {
    if (process.env.TA_OPENCLAW_FIXTURE_URL_FILE) {
      process.env.TA_OPENCLAW_TEST_DATABASE_URL = readFileSync(
        process.env.TA_OPENCLAW_FIXTURE_URL_FILE,
        'utf8',
      ).trim();
    }
    await import('tsx');
    await import('./rehearsal.mjs');
    completed = true;
  } finally {
    for (const { child } of hosts) if (child.connected) child.disconnect();
    let retained = false;
    for (const name of ['Dayton', 'Toledo']) {
      try {
        rmdirSync(join(root, name));
      } catch {
        retained = true;
        console.error('Retained failed worker state in', join(root, name));
      }
    }
    try {
      rmdirSync(root);
    } catch {
      retained = true;
      console.error('Worker cleanup needed at', root);
    }
    if (completed) assert(!retained, 'Worker storage cleanup failed');
  }
}
