import type { D1Database } from '@cloudflare/workers-types';
import { checkRateLimit, getUserById } from './auth';
import { hashToken } from './crypto';

const windowSeconds = 900;
const maximum = 10;
const nowSeconds = () => Math.floor(Date.now() / 1000);
const currentWindow = () => Math.floor(nowSeconds() / windowSeconds) * windowSeconds;
const accountKey = async (email: string) => 'login-account:' + (await hashToken(email.trim().toLowerCase()));
type Reservation = { key: string; start: number; generation: number };
type Decision = { allowed: false; retry: string } | { allowed: true; reservation: Reservation };
const limited = (start: number): Decision => ({
  allowed: false,
  retry: String(Math.max(1, start + windowSeconds - nowSeconds())),
});

// Both sign-in paths reserve against the same account before checking the password.
// An exhausted IP cannot spend any more of another account's budget.
export async function reserveLogin(
  db: D1Database,
  email: string,
  ip: string,
  channel: 'mail' | 'dashboard',
): Promise<Decision> {
  const ipKey = (channel === 'mail' ? 'login-ip:' : 'dashboard-login-ip:') + (await hashToken(ip));
  const ipStart = currentWindow();
  if (!(await checkRateLimit(db, ipKey, 30, windowSeconds))) return limited(ipStart);
  const key = await accountKey(email);
  const start = currentWindow();
  const row = await db
    .prepare(
      `INSERT INTO rate_limits(key,count,window_start) VALUES (?,1,?)
 ON CONFLICT(key) DO UPDATE SET count=CASE WHEN rate_limits.window_start=excluded.window_start
 THEN rate_limits.count+1 ELSE 1 END,window_start=excluded.window_start
 WHERE rate_limits.window_start<excluded.window_start OR
 (rate_limits.window_start=excluded.window_start AND rate_limits.count<?)
 RETURNING login_generation`,
    )
    .bind(key, start, maximum)
    .first<{ login_generation: number }>();
  return row
    ? { allowed: true, reservation: { key, start, generation: row.login_generation } }
    : limited(start);
}

// Refund this verification only. Other failures, in-flight requests and IP counters stay intact.
export async function creditVerifiedLogin(db: D1Database, r: Reservation) {
  await db
    .prepare(
      'UPDATE rate_limits SET count=count-1 WHERE key=? AND window_start=? AND login_generation=? AND count>0',
    )
    .bind(r.key, r.start, r.generation)
    .run();
}

export async function activeLoginLocks(
  db: D1Database,
  users: { id: string; email: string; is_admin: boolean; disabled_at?: string | null }[],
) {
  const targets = users.filter((u) => !u.is_admin && !u.disabled_at);
  const locks: Record<string, number> = {};
  if (!targets.length) return locks;
  const start = currentWindow();
  const keys = await Promise.all(targets.map((u) => accountKey(u.email)));
  const rows = await db.batch<{ window_start: number }>(
    targets.map((u, i) =>
      db
        .prepare(
          `SELECT window_start FROM rate_limits
 WHERE key=? AND window_start=? AND count>=? AND NOT EXISTS
 (SELECT 1 FROM login_unlocks WHERE target_id=? AND window_start=?)`,
        )
        .bind(keys[i], start, maximum, u.id, start),
    ),
  );
  rows.forEach((result, i) => {
    if (result.results.length) locks[targets[i].id] = start;
  });
  return locks;
}

// Authenticate the owner again inside the same D1 transaction as the audit and unlock.
// The dashboard supplies only the teammate id and observed window. A stale screen does nothing.
export async function unlockLogin(
  db: D1Database,
  owner: string,
  session: string,
  target: string,
  start: number,
) {
  if (start !== currentWindow() || target === owner) return false;
  const user = await getUserById(db, target);
  if (!user || user.is_admin || user.disabled_at) return false;
  const key = await accountKey(user.email);
  const audit = crypto.randomUUID();
  const results = await db.batch([
    db
      .prepare(
        `INSERT INTO login_unlocks(id,actor_id,target_id,window_start)
 SELECT ?,a.id,t.id,r.window_start FROM users a
 JOIN sessions s ON s.user_id=a.id AND s.id=? AND datetime(s.expires_at)>datetime('now')
 JOIN users t ON t.id=? AND t.email=? AND t.is_admin=0 AND t.disabled_at IS NULL
 JOIN rate_limits r ON r.key=? AND r.window_start=? AND r.count>=?
 WHERE a.id=? AND a.is_admin=1 AND a.disabled_at IS NULL AND a.must_change_password=0
 AND r.window_start=(unixepoch()/900)*900
 ON CONFLICT(target_id,window_start) DO NOTHING`,
      )
      .bind(audit, session, target, user.email, key, start, maximum, owner),
    db
      .prepare(
        `UPDATE rate_limits SET count=0,login_generation=login_generation+1
 WHERE key=? AND window_start=? AND EXISTS(SELECT 1 FROM login_unlocks WHERE id=?)`,
      )
      .bind(key, start, audit),
  ]);
  return results[1].meta.changes === 1;
}
