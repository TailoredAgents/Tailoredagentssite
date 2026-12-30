import 'server-only';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { CARD_WORKSPACE } from '@/lib/smart-cards/types';
import type { PublicSlot } from './calendar';

const instant = z
  .string()
  .regex(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)$/)
  .pipe(z.iso.datetime({ offset: true }));
const verified = z.strictObject({
  status: z.literal('verified'),
  checkedAt: instant,
  busy: z.array(z.strictObject({ start: instant, end: instant })).max(512),
});
export function technicalEnabled() {
  return (
    process.env.TA_EDITH_FREEBUSY_ENABLED === 'true' &&
    !!process.env.TA_EDITH_FREEBUSY_ORIGIN &&
    /^[A-Za-z0-9_-]{43,128}$/.test(process.env.TA_EDITH_FREEBUSY_GRANT ?? '')
  );
}
export async function technicalHost(db: Pick<PoolClient, 'query'>) {
  if (!technicalEnabled()) return false;
  const account = await db.query(
    `SELECT u.id FROM smart_card_profiles p JOIN "user" u ON lower(u.email)=p.login_email
 JOIN workspace_memberships m ON m.user_id=u.id AND m.workspace_id=p.workspace_id
 WHERE p.workspace_id=$1 AND p.slug='austin' AND p.published AND p.login_email='austin@tailoredagents.com'
 AND m.status='active' AND m.role<>'viewer' FOR SHARE OF p,u,m`,
    [CARD_WORKSPACE],
  );
  return account.rowCount === 1;
}
// Installation grant fixes Austin and the TA workspace. No caller-controlled identity or destination.
export async function verifiedTechnicalSlots(slots: PublicSlot[]): Promise<PublicSlot[] | null> {
  if (!technicalEnabled()) return null;
  if (!slots.length) return [];
  const start = Math.min(...slots.map((s) => Date.parse(s.startsAt)));
  const end = Math.max(...slots.map((s) => Date.parse(s.endsAt)));
  if (!(
    end > start &&
    end - start <= 7 * 86400000 &&
    start >= Date.now() - 86400000 &&
    end <= Date.now() + 91 * 86400000
  ))
    return null;
  try {
    const origin = new URL(process.env.TA_EDITH_FREEBUSY_ORIGIN!);
    if (
      origin.protocol !== 'https:' ||
      origin.username ||
      origin.password ||
      origin.pathname !== '/' ||
      origin.search ||
      origin.hash
    )
      return null;
    const response = await fetch(new URL('/v1/lab/ta-booking/freebusy', origin), {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
      headers: {
        authorization: 'Bearer ' + process.env.TA_EDITH_FREEBUSY_GRANT,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ start: new Date(start).toISOString(), end: new Date(end).toISOString() }),
    });
    if (response.status !== 200) return null;
    const v = verified.parse(await response.json());
    const age = Date.now() - Date.parse(v.checkedAt);
    if (
      age < 0 ||
      age > 15000 ||
      v.busy.some(
        (b) =>
          Date.parse(b.start) >= Date.parse(b.end) || Date.parse(b.start) < start || Date.parse(b.end) > end,
      )
    )
      return null;
    return slots.filter(
      (s) =>
        !v.busy.some(
          (b) => Date.parse(b.start) < Date.parse(s.endsAt) && Date.parse(b.end) > Date.parse(s.startsAt),
        ),
    );
  } catch {
    return null;
  }
}
