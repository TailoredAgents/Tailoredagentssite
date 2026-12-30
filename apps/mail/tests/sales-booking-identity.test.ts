import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestDb } from '../src/lib/server/test-db';
import { createUser, setUserPassword } from '../src/lib/server/auth';
import { handleDashboardAuth, inspectDashboardGrant } from '../src/lib/server/dashboard-auth';
import { inspectBackgroundGrant } from '../src/lib/server/background-grants';

test('only the existing authenticated TA server can read the fixed sales identity version', async () => {
  const { db } = createTestDb(),
    secret = 'fictional-test-bridge-identity-only'.repeat(2);
  const call = (extra: Record<string, string> = {}, credential = secret) =>
    handleDashboardAuth(
      new Request('https://mail.example.test/api/dashboard-auth', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + credential, 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'sales_booking_identity', ...extra }),
      }),
      db,
      secret,
    );
  assert.equal((await call({}, 'wrong')).status, 401);
  assert.equal((await call()).status, 403);
  const user = await createUser(db, {
    email: 'alex@tailoredagents.com',
    name: 'Fictional member',
    password: 'Synthetic-long-example-123',
    isAdmin: false,
  });
  await db
    .prepare('UPDATE users SET dashboard_access=1,must_change_password=0 WHERE id=?')
    .bind(user.id)
    .run();
  assert.equal((await call({ email: 'other@example.test' })).status, 400);
  const version = async () => {
    const response = await call();
    assert.equal(response.status, 200);
    const body = (await response.json()) as { id: string; generation: string };
    assert.deepEqual(Object.keys(body).sort(), ['generation', 'id']);
    assert.equal(body.id, user.id);
    return body.generation;
  };
  let previous = await version();
  assert.equal(await version(), previous);
  assert.equal(await inspectDashboardGrant(db, previous), null);
  assert.equal(await inspectBackgroundGrant(db, previous), null);
  for (const column of ['disabled_at', 'must_change_password', 'dashboard_access']) {
    const disable =
      column === 'disabled_at' ? "datetime('now')" : column === 'must_change_password' ? '1' : '0';
    const enable = column === 'disabled_at' ? 'NULL' : column === 'must_change_password' ? '0' : '1';
    await db
      .prepare('UPDATE users SET ' + column + '=' + disable + ' WHERE id=?')
      .bind(user.id)
      .run();
    assert.equal((await call()).status, 403);
    await db
      .prepare('UPDATE users SET ' + column + '=' + enable + ' WHERE id=?')
      .bind(user.id)
      .run();
    const next = await version();
    assert.notEqual(next, previous);
    previous = next;
  }
  await setUserPassword(db, user.id, 'Synthetic-rotated-password-123');
  assert.equal((await call()).status, 403);
  await db.prepare('UPDATE users SET must_change_password=0 WHERE id=?').bind(user.id).run();
  assert.notEqual(await version(), previous);
  await db.prepare("UPDATE users SET email='other@example.test' WHERE id=?").bind(user.id).run();
  assert.equal((await call()).status, 403);
});
