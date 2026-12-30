import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from '../src/lib/server/test-db';
import { createUser, login, getAuthenticatedSession } from '../src/lib/server/auth';
import { hashToken } from '../src/lib/server/crypto';
import { handleDashboardAuth } from '../src/lib/server/dashboard-auth';
import {
  reserveLogin,
  creditVerifiedLogin,
  activeLoginLocks,
  unlockLogin,
} from '../src/lib/server/login-limit';
const password = 'Password for local fixture only';
const secret = 'fake-dashboard-login-test-only-secret';
const ip = '192.0.2.15';
async function setup() {
  const { db, sqlite } = createTestDb();
  const owner = await createUser(db, { email: 'owner@example.test', name: 'Owner', password, isAdmin: true });
  const user = await createUser(db, {
    email: 'person@example.test',
    name: 'Teammate',
    password,
    mustChangePassword: true,
  });
  const other = await createUser(db, { email: 'other@example.test', name: 'Other', password });
  const signed = await login(db, owner.email, password);
  const session = (await getAuthenticatedSession(db, signed!.token))!.sessionId;
  const key = 'login-account:' + (await hashToken(user.email));
  const attempts = (k = key) => sqlite.query('SELECT count FROM rate_limits WHERE key=?').all(k)[0]?.count;
  const bridge = (pw: string) =>
    handleDashboardAuth(
      new Request('https://example.test/api/dashboard-auth', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + secret },
        body: JSON.stringify({ action: 'login', email: user.email, password: pw, clientIp: ip }),
      }),
      db,
      secret,
    );
  return { owner, user, other, session, db, sqlite, attempts, bridge, signed };
}
test('correct temporary password does not spend the shared budget, failures still lock Mail and dashboard', async () => {
  const f = await setup();
  for (let i = 0; i < 12; i++) assert.equal((await f.bridge(password)).status, 403);
  assert.equal(f.attempts(), 0);
  assert.equal(f.attempts('dashboard-login-ip:' + (await hashToken(ip))), 12);
  assert.equal((await f.bridge('invalid')).status, 401);
  for (let i = 0; i < 9; i++)
    assert.ok((await reserveLogin(f.db, ' PERSON@example.test ', ip, 'mail')).allowed);
  const blocked = await f.bridge(password);
  assert.equal(blocked.status, 429);
  const retry = Number(blocked.headers.get('Retry-After'));
  assert.ok(retry > 0 && retry <= 900);
  assert.equal(f.attempts(), 10);
});
test('only an active owner session can unlock the one eligible member for this window, once, with audit', async () => {
  const { db, owner, user, other, session, attempts, sqlite, signed } = await setup();
  const first = await reserveLogin(db, user.email, ip, 'mail');
  assert.ok(first.allowed);
  assert.deepEqual(await activeLoginLocks(db, [user]), {});
  for (let i = 0; i < 9; i++) await reserveLogin(db, user.email, ip, 'mail');
  for (let i = 0; i < 10; i++) await reserveLogin(db, other.email, ip, 'mail');
  const start = (await activeLoginLocks(db, [user]))[user.id];
  assert.ok(start);
  for (const [actor, sessionId, target, window] of [
    [other.id, session, user.id, start],
    [owner.id, 'wrong', user.id, start],
    [owner.id, session, owner.id, start],
    [owner.id, session, user.id, start - 900],
  ] as const)
    assert.equal(await unlockLogin(db, actor, sessionId, target, window), false);
  assert.equal(attempts(), 10);
  assert.equal(await unlockLogin(db, owner.id, session, user.id, start), true);
  assert.equal(attempts(), 0);
  assert.equal(attempts('login-account:' + (await hashToken(other.email))), 10);
  assert.equal(attempts('login-ip:' + (await hashToken(ip))), 20);
  assert.ok(await getAuthenticatedSession(db, signed!.token));
  await reserveLogin(db, user.email, ip, 'mail');
  await creditVerifiedLogin(db, first.reservation);
  assert.equal(attempts(), 1);
  for (let i = 0; i < 9; i++) await reserveLogin(db, user.email, ip, 'mail');
  assert.equal(await unlockLogin(db, owner.id, session, user.id, start), false);
  assert.equal((await reserveLogin(db, 'new@example.test', ip, 'mail')).allowed, false);
  assert.equal(attempts('login-account:' + (await hashToken('new@example.test'))), undefined);
  assert.deepEqual(sqlite.query('SELECT actor_id,target_id FROM login_unlocks').all(), [
    { actor_id: owner.id, target_id: user.id },
  ]);
});
test('a late success does not erase a concurrent failure or a new window', async () => {
  const { db, attempts, user } = await setup();
  const first = await reserveLogin(db, user.email, ip, 'mail');
  assert.ok(first.allowed);
  await reserveLogin(db, user.email, ip, 'dashboard');
  await creditVerifiedLogin(db, first.reservation);
  assert.equal(attempts(), 1);
  await creditVerifiedLogin(db, { ...first.reservation, start: first.reservation.start - 900 });
  assert.equal(attempts(), 1);
});
