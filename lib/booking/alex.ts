import 'server-only';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import type { DashboardContext } from '@/lib/dashboard/data';
import { getDatabasePool, insertAuditLog } from '@/lib/dashboard/db';
import { cardAccess } from '@/lib/smart-cards/data';
import { CardError } from '@/lib/smart-cards/http';
import { CARD_WORKSPACE } from '@/lib/smart-cards/types';
import { lockCalendar } from './calendar';
import { fillRecurringSlots } from './recurring';

export const alexEmail = 'alex@tailoredagents.com';
export async function alexAccount(db: Pick<PoolClient, 'query'>, published = true): Promise<string> {
  const result = await db.query<{ id: string }>(
    `SELECT u.id FROM smart_card_profiles p JOIN "user" u ON lower(u.email)=p.login_email
 JOIN workspace_memberships m ON m.user_id=u.id AND m.workspace_id=p.workspace_id JOIN workspaces w ON w.id=m.workspace_id
 WHERE p.slug='alex' AND p.workspace_id=$1 AND p.login_email=$2 AND p.email=$2 AND (p.published OR NOT $3)
 AND w.status='active' AND m.role='member' AND m.status='active' FOR SHARE OF u,p,m,w`,
    [CARD_WORKSPACE, alexEmail, published],
  );
  if (result.rowCount !== 1) throw new CardError('This host is unavailable. Please contact the team.', 403);
  return result.rows[0].id;
}
const time = z
  .string()
  .regex(/^(0[3-9]|1\d|2[0-3]):(00|30)$/)
  .transform((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3)));
const schedule = z
  .object({
    opens: time,
    closes: time,
    days: z.array(z.coerce.number().int().min(1).max(7)).min(1).max(7),
    cap: z.coerce.number().int().min(1).max(24),
    confirmed: z.literal('on'),
  })
  .refine((s) => s.opens < s.closes);

export async function alexSettings(context: DashboardContext) {
  const role = await cardAccess(context);
  if (role !== 'owner' && !(role === 'member' && context.user.email.toLowerCase() === alexEmail)) return null;
  return (
    (
      await getDatabasePool().query<{
        published: boolean;
        opens_minute: number | null;
        closes_minute: number | null;
        sales_days: number[] | null;
        daily_cap: number | null;
        version: string;
      }>(
        `SELECT p.published,r.opens_minute,r.closes_minute,r.sales_days,r.daily_cap,extract(epoch from p.updated_at)::text version
 FROM smart_card_profiles p LEFT JOIN booking_schedules r ON r.workspace_id=p.workspace_id AND r.profile_slug=p.slug
 WHERE p.workspace_id=$1 AND p.slug='alex'`,
        [CARD_WORKSPACE],
      )
    ).rows[0] ?? null
  );
}

export async function configureAlex(context: DashboardContext, form: FormData) {
  const db = await getDatabasePool().connect();
  try {
    await db.query('BEGIN');
    const role = await cardAccess(context, false, db);
    await lockCalendar(db, CARD_WORKSPACE);
    const state = await db.query(
      "SELECT 1 FROM smart_card_profiles WHERE workspace_id=$1 AND slug='alex' AND extract(epoch from updated_at)::text=$2 FOR UPDATE",
      [CARD_WORKSPACE, form.get('version')],
    );
    if (!state.rowCount) throw new CardError('Settings changed. Refresh and review them before saving.');
    const operation = z.enum(['save', 'publish', 'hide']).parse(form.get('operation'));
    if (role !== 'owner' || operation !== 'hide') {
      const alex = await alexAccount(db, false);
      if (role !== 'owner' && alex !== context.user.id)
        throw new CardError('Only Alex and the owner can set these hours.', 403);
    }
    const publish = operation === 'publish';
    if (publish && process.env.TA_SALES_BOOKING_ENABLED !== 'true')
      throw new CardError('Publication is disabled. Save a draft until rollout is approved.');
    if (operation !== 'hide') {
      const settings = schedule.safeParse({ ...Object.fromEntries(form), days: form.getAll('days') });
      if (!settings.success)
        throw new CardError(
          'Confirm the contact and choose days, a start and later end in half-hour steps, and a daily limit.',
        );
      const v = settings.data;
      await db.query(
        `INSERT INTO booking_schedules(workspace_id,profile_slug,opens_minute,closes_minute,sales_days,daily_cap)
   VALUES($1,'alex',$2,$3,$4,$5) ON CONFLICT(workspace_id,profile_slug) DO UPDATE SET opens_minute=$2,closes_minute=$3,sales_days=$4,daily_cap=$5,generated_through=null`,
        [CARD_WORKSPACE, v.opens, v.closes, v.days, v.cap],
      );
      await db.query(
        "DELETE FROM booking_slots WHERE workspace_id=$1 AND profile_slug='alex' AND recurring AND status='open' AND starts_at>now()",
        [CARD_WORKSPACE],
      );
      await fillRecurringSlots(db, CARD_WORKSPACE);
    }
    await db.query(
      "UPDATE smart_card_profiles SET published=$2,updated_at=clock_timestamp() WHERE workspace_id=$1 AND slug='alex'",
      [CARD_WORKSPACE, publish],
    );
    await db.query(
      "UPDATE smart_cards SET active=$2 WHERE workspace_id=$1 AND profile_slug='alex' AND code='alex-personal'",
      [CARD_WORKSPACE, publish],
    );
    await insertAuditLog(db, {
      workspaceId: CARD_WORKSPACE,
      actorUserId: context.user.id,
      action: 'booking.alex_' + operation,
      targetType: 'smart_card_profile',
      targetId: 'alex',
    });
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
}
