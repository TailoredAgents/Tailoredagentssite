import 'server-only';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { getDatabasePool, insertAuditLog } from '@/lib/dashboard/db';
import type { DashboardContext } from '@/lib/dashboard/data';
import { cardAccess } from '@/lib/smart-cards/data';
import { CardError } from '@/lib/smart-cards/http';
import { CARD_WORKSPACE as ws } from '@/lib/smart-cards/types';
import { eligibleSlots, lockCalendar, slotResult, type PublicSlot } from './calendar';
import { technicalHost, verifiedTechnicalSlots } from './edith';

type Reader = Pick<PoolClient, 'query'>;
export type DiscoveryHost = 'austin' | 'jeffrey';
export type DiscoverySlot = PublicSlot & { discoveryHost: DiscoveryHost; shadow: 'alex' };
const jeffreyEmail = 'jeffrey@tailoredagents.com';
type Policy = {
  training: boolean;
  revision: number;
  through: string | null;
  today: string;
  latest: string;
  jeffrey_user_id: string | null;
};
async function policy(db: Reader) {
  const row = (
    await db.query<Policy>(
      `SELECT training,revision,verified_through::text through,jeffrey_user_id,
 (now() AT TIME ZONE 'America/New_York')::date::text today,((now() AT TIME ZONE 'America/New_York')::date+90)::text latest
 FROM sales_discovery_policy WHERE workspace_id=$1`,
      [ws],
    )
  ).rows[0];
  if (!row) throw new CardError('Please contact Alex to schedule a call.', 503);
  return row;
}
export async function trainingEnabled(db: Reader) {
  return (await policy(db)).training;
}
async function jeffreyAccount(db: Reader) {
  const r = await db.query<{ id: string }>(
    `SELECT u.id FROM smart_card_profiles p JOIN "user" u ON lower(u.email)=p.login_email
 JOIN workspace_memberships m ON m.user_id=u.id AND m.workspace_id=p.workspace_id JOIN workspaces w ON w.id=m.workspace_id
 WHERE p.workspace_id=$1 AND p.slug='jeffrey' AND p.published AND p.login_email=$2
 AND m.status='active' AND m.role IN ('member','admin','owner') AND w.status='active' FOR SHARE OF p,u,m,w`,
    [ws, jeffreyEmail],
  );
  return r.rowCount === 1 ? r.rows[0].id : null;
}
const covered = (r: Policy, id: string | null) =>
  !!id && r.jeffrey_user_id === id && !!r.through && r.through >= r.today;
export async function discoverySettings(c: DashboardContext) {
  const role = await cardAccess(c);
  const db = getDatabasePool();
  const me = await jeffreyAccount(db);
  const owner = role === 'owner',
    jeffrey = c.user.id === me;
  if (!owner && !jeffrey && c.user.email.toLowerCase() !== 'alex@tailoredagents.com') return null;
  const row = await policy(db);
  return {
    owner,
    jeffrey,
    training: row.training,
    revision: row.revision,
    today: row.today,
    latest: row.latest,
    through: covered(row, me) ? row.through : null,
    austin: await technicalHost(db),
  };
}
export async function configureDiscovery(c: DashboardContext, form: FormData) {
  const operation = z.enum(['verify', 'withdraw', 'training', 'alex']).parse(form.get('routing'));
  const db = await getDatabasePool().connect();
  try {
    await db.query('BEGIN');
    await lockCalendar(db, ws);
    const role = await cardAccess(c, false, db);
    const row = await policy(db);
    if (form.get('revision') !== String(row.revision))
      throw new CardError('Refresh to see the latest host settings.', 409);
    const me = await jeffreyAccount(db);
    if (operation === 'verify' || operation === 'withdraw') {
      if (c.user.id !== me) throw new CardError('Only Jeffrey can confirm his calendar.', 403);
      const through = operation === 'verify' ? z.iso.date().parse(form.get('through')) : null;
      if (through && (form.get('confirmed') !== 'on' || through < row.today || through > row.latest))
        throw new CardError('Check your availability and confirm a date within 90 days.', 400);
      await db.query(
        'UPDATE sales_discovery_policy SET verified_through=$2,jeffrey_user_id=$3,revision=revision+1 WHERE workspace_id=$1',
        [ws, through, through ? me : null],
      );
    } else {
      if (role !== 'owner') throw new CardError('Only a workspace owner can change discovery hosts.', 403);
      if (operation === 'training' && (!covered(row, me) || !(await technicalHost(db))))
        throw new CardError(
          'Verify Jeffrey’s calendar and configure Austin’s availability before enabling the split.',
          409,
        );
      await db.query(
        'UPDATE sales_discovery_policy SET training=$2,revision=revision+1 WHERE workspace_id=$1',
        [ws, operation === 'training'],
      );
    }
    await insertAuditLog(db, {
      workspaceId: ws,
      actorUserId: c.user.id,
      action: 'sales.discovery_' + operation,
      targetType: 'sales_discovery_policy',
      targetId: ws,
      metadata: { revision: row.revision + 1 },
    });
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
}
// Never copy event fields or private provider responses into offers. Calls count only while held or confirmed.
// Cancellation restores the balance. A move replaces a row and never consumes a second turn.
async function preferredHost(db: Reader): Promise<DiscoveryHost> {
  const {
    rows: [count],
  } = await db.query<{ austin: number; jeffrey: number }>(
    `SELECT
 count(*) FILTER(WHERE host='austin')::int austin,count(*) FILTER(WHERE host='jeffrey')::int jeffrey
 FROM sales_bookings WHERE workspace_id=$1 AND training AND status<>'cancelled'`,
    [ws],
  );
  return count.austin <= count.jeffrey ? 'austin' : 'jeffrey';
}
const eastern = (iso: string) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(new Date(iso));
const matches = (list: PublicSlot[], slot: PublicSlot) =>
  list.find((s) => s.startsAt === slot.startsAt && s.endsAt === slot.endsAt);
export async function trainingSlots(db: Reader, timezone: string, day?: string): Promise<DiscoverySlot[]> {
  const row = await policy(db);
  if (!row.training) return [];
  const pref = await preferredHost(db);
  const a = await technicalHost(db),
    j = covered(row, await jeffreyAccount(db));
  if (!a && !j) return [];
  const [shadow, as, js] = await Promise.all(
    ['alex', 'austin', 'jeffrey'].map(async (profile) =>
      (await eligibleSlots(db, profile, day, timezone))
        .map(slotResult)
        .filter((s) => Date.parse(s.endsAt) - Date.parse(s.startsAt) === 1800000),
    ),
  );
  const jeffrey = j ? js.filter((s) => eastern(s.startsAt) <= row.through!) : [];
  const candidates = as.filter((s) => matches(shadow, s));
  const austin = a ? ((await verifiedTechnicalSlots(candidates)) ?? []) : [];
  const result: DiscoverySlot[] = [];
  for (const slot of shadow) {
    const left = matches(austin, slot),
      right = matches(jeffrey, slot);
    const selected = pref === 'austin' ? (left ?? right) : (right ?? left);
    if (selected)
      result.push({ ...selected, discoveryHost: selected === left ? 'austin' : 'jeffrey', shadow: 'alex' });
  }
  return result;
}

// Staff moves preserve the agreed trainer, even after Alex has become primary.
// The caller holds the calendar lock and rechecks Austin before and after commit.
export async function checkTrainingMove(db: Reader, host: string, slot: PublicSlot, bookingId: string) {
  const localDay = eastern(slot.startsAt);
  if (host === 'jeffrey') {
    const row = await policy(db);
    if (!covered(row, await jeffreyAccount(db)) || localDay > row.through!)
      throw new CardError('Jeffrey needs to verify his calendar for that day.', 409);
  }
  if (
    !matches((await eligibleSlots(db, 'alex', localDay, 'America/New_York', bookingId)).map(slotResult), slot)
  )
    throw new CardError('Alex is unavailable to shadow at this time.', 409);
}
