import 'server-only';
import { trainingEnabled, trainingSlots } from './discovery';
import { reviewedCallback } from '@/lib/assistant/durable-sales';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { z } from 'zod';
import type { Principal } from '@/lib/assistant/oauth';
import { getDatabasePool, insertAuditLog } from '@/lib/dashboard/db';
import { normalizePhone } from '@/lib/sales/import';
import { CardError } from '@/lib/smart-cards/http';
import { CARD_ORIGIN, CARD_WORKSPACE as workspace } from '@/lib/smart-cards/types';
import { alexAccount } from './alex';
import { eligibleSlots, lockCalendar, requireOpenSlot, slotResult, type PublicSlot } from './calendar';
import { technicalHost, verifiedTechnicalSlots } from './edith';
import { ensureRecurringSlots } from './recurring';
import { assignment, assistantBooking, availabilityInput, publicBooking, requestKey } from './sales-contract';

type Assignment = z.infer<typeof assignment>;
type Booking = z.infer<typeof assistantBooking> | z.infer<typeof publicBooking>;
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const link = CARD_ORIGIN + '/book/alex';
const manual = { status: 'manual_review', bookingUrl: link, contact: 'alex@tailoredagents.com' } as const;
const lookup = (key: string, p?: Principal) =>
  digest((p ? 'assistant:' + p.context.user.id : 'public') + ':' + requestKey.parse(key));

export function requireSales() {
  if (process.env.TA_SALES_BOOKING_ENABLED !== 'true')
    throw new CardError('Online scheduling is paused.', 503);
}
export async function nextDiscovery(timezone: string) {
  requireSales();
  const pool = getDatabasePool();
  await alexAccount(pool);
  await ensureRecurringSlots(workspace);
  if (await trainingEnabled(pool)) {
    const options = await trainingSlots(pool, timezone);
    if (!options.length)
      return {
        ...manual,
        slots: [],
        message: 'No verified times in the next openings. Try a specific date or email Alex.',
      };
    const local = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone });
    const day = local.format(new Date(options[0].startsAt));
    return {
      status: 'available',
      host: 'alex',
      day,
      timezone,
      slots: options.filter((s) => local.format(new Date(s.startsAt)) === day),
      bookingUrl: link,
    };
  }
  const first = (await eligibleSlots(pool, 'alex'))[0];
  if (!first) return { ...manual, slots: [] };
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone }).format(first.starts_at);
  return salesAvailability({ host: 'alex', day, timezone });
}
export async function salesAvailability(raw: unknown) {
  requireSales();
  const { host, day, timezone } = availabilityInput.parse(raw);
  const pool = getDatabasePool();
  await alexAccount(pool);
  await ensureRecurringSlots(workspace);
  if (await trainingEnabled(pool)) {
    if (host !== 'alex') return { ...manual, slots: [] };
    const slots = await trainingSlots(pool, timezone, day);
    if (!slots.length)
      return {
        ...manual,
        day,
        timezone,
        slots: [],
        message: 'No verified team openings for this date. Choose another day or contact Alex.',
      };
    return { status: 'available', host, day, timezone, slots, bookingUrl: link };
  }
  if (host === 'austin' && !(await technicalHost(pool))) return { ...manual, slots: [] };
  const slots = (await eligibleSlots(pool, host, day, timezone))
    .filter((r) => r.ends_at.getTime() - r.starts_at.getTime() === 1800000)
    .map(slotResult);
  const available = host === 'alex' ? slots : await verifiedTechnicalSlots(slots);
  return available === null
    ? { ...manual, slots: [] }
    : { status: 'available', host, day, timezone, slots: available, bookingUrl: link };
}
export async function salesWriter(db: PoolClient, p?: Principal, published = true) {
  const id = await alexAccount(db, published);
  if (p) {
    if (
      p.context.user.id !== id ||
      p.context.workspace.id !== workspace ||
      p.context.role !== 'member' ||
      (!p.sessionId && p.authority !== 'sales_booking')
    )
      throw new CardError('Unavailable.', 403);
    const ok =
      p.authority === 'sales_booking'
        ? await db.query(
            `SELECT 1 FROM assistant_grants g JOIN assistant_sales_installations i ON i.id=g.sales_installation AND i.workspace_id=g.workspace_id AND i.user_id=g.user_id
      WHERE g.workspace_id=$1 AND g.user_id=$2 AND g.id=$3 AND g.session_id IS NULL AND g.authority='sales_booking'
      AND g.revoked_at IS NULL AND g.expires_at>now() AND g.direct_actions AND NOT g.writes_paused
      AND g.scopes=ARRAY[i.access_scope] AND i.access_scope=$5 AND NOT i.admin_paused AND i.callback=$4 FOR SHARE OF g,i`,
            [workspace, id, p.grantId, reviewedCallback(p.scopes[0]), p.scopes[0]],
          )
        : await db.query(
            `SELECT 1 FROM assistant_grants g JOIN "session" s ON s.id=g.session_id AND s."userId"=g.user_id
   WHERE g.workspace_id=$1 AND g.user_id=$2 AND g.id=$3 AND g.session_id=$4 AND g.revoked_at IS NULL AND g.expires_at>now()
    AND s."expiresAt">now() AND g.direct_actions AND NOT g.writes_paused AND g.scopes=ARRAY['sales-booking:write']::text[] FOR SHARE OF g,s`,
            [workspace, id, p.grantId, p.sessionId],
          );
    if (!ok.rowCount) throw new CardError('Reconnect with booking permission.', 403);
  }
  return id;
}
// A social ID is accepted only if already linked to this assigned CRM lead.
// Never guess among multiple conversations or return a person's saved contact details.
async function assigned(db: PoolClient, owner: string, target: Assignment, phone?: string) {
  const lead = (
    await db.query<{ phone: string }>(
      `SELECT phone FROM leads WHERE workspace_id=$1 AND id=$2 AND owner_user_id=$3
 AND anonymized_at IS NULL AND status NOT IN ('lost','won','archived') FOR UPDATE`,
      [workspace, target.leadId, owner],
    )
  ).rows[0];
  const saved = normalizePhone(lead?.phone ?? '');
  if (!saved || (phone && saved !== phone)) return null;
  const other = await db.query(
    `SELECT 1 FROM crm_opportunities WHERE workspace_id=$1 AND lead_id=$2
 AND (owner_user_id IS DISTINCT FROM $3 OR closed_at IS NOT NULL OR stage IN ('won','lost','archived')) FOR SHARE`,
    [workspace, target.leadId, owner],
  );
  if (other.rowCount) return null;
  const sources = await db.query<{ id: string }>(
    `SELECT id FROM intelligence_opportunities WHERE workspace_id=$1 AND lead_id=$2
 AND status='converted' AND ($3::uuid IS NULL OR id=$3) LIMIT 2 FOR SHARE`,
    [workspace, target.leadId, target.opportunityId ?? null],
  );
  if (sources.rows.length > 1 || (target.opportunityId && !sources.rowCount)) return null;
  if (
    (
      await db.query('SELECT 1 FROM booking_slots WHERE workspace_id=$1 AND lead_id=$2', [
        workspace,
        target.leadId,
      ])
    ).rowCount
  )
    return null;
  return { leadId: target.leadId, opportunityId: sources.rows[0]?.id ?? null };
}
export async function invitation(p: Principal, raw: unknown) {
  requireSales();
  const target = assignment.parse(raw);
  const db = await getDatabasePool().connect();
  try {
    await db.query('BEGIN');
    const owner = await salesWriter(db, p);
    const match = await assigned(db, owner, target);
    if (!match) throw new CardError('An eligible assigned contact is required.', 403);
    const token = randomBytes(32).toString('base64url');
    await db.query('DELETE FROM sales_booking_links WHERE expires_at<now()');
    await db.query(
      `INSERT INTO sales_booking_links(token_hash,workspace_id,owner_id,lead_id,opportunity_id,expires_at)
    VALUES($1,$2,$3,$4,$5,now()+interval '48 hours')`,
      [digest(token), workspace, owner, match.leadId, match.opportunityId],
    );
    await db.query('COMMIT');
    return { bookingUrl: link + '#invite=' + token, expiresInHours: 48, sent: false };
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
}
async function resolveLead(db: PoolClient, v: Booking, owner: string, phone: string, hash: string) {
  if ('leadId' in v) return assigned(db, owner, v, phone);
  if (v.invite) {
    const row = (
      await db.query(
        `SELECT lead_id,opportunity_id FROM sales_booking_links
   WHERE workspace_id=$1 AND owner_id=$2 AND token_hash=$3 AND used_at IS NULL AND expires_at>now() FOR UPDATE`,
        [workspace, owner, digest(v.invite)],
      )
    ).rows[0];
    if (!row) return null;
    const match = await assigned(
      db,
      owner,
      { leadId: row.lead_id, opportunityId: row.opportunity_id ?? undefined },
      phone,
    );
    if (!match || match.opportunityId !== row.opportunity_id) return null;
    await db.query('UPDATE sales_booking_links SET used_at=now() WHERE token_hash=$1', [digest(v.invite)]);
    return match;
  }
  // A matching number is not authorization to attach to an existing CRM record.
  const digits = phone.slice(1);
  const existing = await db.query(
    `SELECT 1 FROM leads WHERE workspace_id=$1 AND anonymized_at IS NULL
  AND regexp_replace(regexp_replace(phone,'(ext[.]?|x|#)[[:space:]]*[0-9]+[[:space:]]*$','','i'),'[^0-9]','','g')=ANY($2::text[]) LIMIT 1`,
    [workspace, phone.startsWith('+1') ? [digits, digits.slice(1)] : [digits]],
  );
  if (existing.rowCount) return null;
  const leadId = randomUUID();
  await db.query(
    `INSERT INTO leads(id,workspace_id,submission_id,fingerprint,source,status,name,organization,email,phone,owner_user_id,delivery_status,description,smart_card_context)
 VALUES($1,$2,$3,$4,'smart_card','new',$5,'',null,$6,$7,'not_configured',$8,$9::jsonb)`,
    [
      leadId,
      workspace,
      'sales:' + leadId,
      hash,
      v.name,
      phone,
      owner,
      'Visitor agreed to a discovery call. See the team calendar.',
      JSON.stringify({
        profile: 'alex',
        channel: 'direct',
        requestKind: 'appointment',
        slotId: v.slotId,
        consentedAt: new Date().toISOString(),
      }),
    ],
  );
  return { leadId, opportunityId: null };
}
type Receipt = {
  training: boolean;
  id: string;
  host: string;
  status: string;
  starts_at: Date;
  ends_at: Date;
  timezone: string;
  revision: number;
  fingerprint: string;
  slot_id: string;
};
async function receipt(
  db: Pick<PoolClient, 'query'>,
  hash: string,
  p?: Principal,
): Promise<Receipt | undefined> {
  return (
    await db.query<Receipt>(
      `SELECT b.* FROM sales_bookings b JOIN leads l ON l.id=b.lead_id AND l.workspace_id=b.workspace_id
 WHERE b.workspace_id=$1 AND b.request_hash=$2 AND l.anonymized_at IS NULL
 AND ($3::text IS NULL OR (l.owner_user_id=$3 AND b.owner_id=$3 AND NOT EXISTS(
 SELECT 1 FROM crm_opportunities c WHERE c.workspace_id=l.workspace_id AND c.lead_id=l.id AND c.owner_user_id IS DISTINCT FROM $3)))`,
      [workspace, hash, p?.context.user.id ?? null],
    )
  ).rows[0];
}
const present = (r: Receipt) => ({
  status: r.status,
  bookingId: r.id,
  host: r.host,
  ...(r.training ? { shadow: 'alex' } : {}),
  revision: r.revision,
  startsAt: r.starts_at.toISOString(),
  endsAt: r.ends_at.toISOString(),
  timezone: r.timezone,
  notificationSent: false,
});
const unknown = {
  status: 'unknown',
  message: 'Check status with the same request key. Do not submit another booking.',
  bookingUrl: link,
} as const;
export async function bookingStatus(key: string, p?: Principal) {
  const result = await receipt(getDatabasePool(), lookup(key, p), p);
  return result ? present(result) : unknown;
}
// Austin stays pending across the independent-provider boundary. Lost readback
// remains pending for a human. Only the original revision may be promoted.
export async function verifyAustinReservation(
  slot: PublicSlot,
  bookingId: string,
  revision: number,
  db: Pick<PoolClient, 'query'> = getDatabasePool(),
) {
  if (!(await verifiedTechnicalSlots([slot]))?.length) return;
  await db.query(
    `UPDATE sales_bookings SET status='confirmed',revision=revision+1
 WHERE workspace_id=$1 AND slot_id=$2 AND host='austin' AND starts_at=$3 AND status='pending' AND id=$4 AND revision=$5`,
    [workspace, slot.id, slot.startsAt, bookingId, revision],
  );
}
export async function reserveSales(raw: unknown, p?: Principal) {
  requireSales();
  const v = p ? assistantBooking.parse(raw) : publicBooking.parse(raw);
  const actualHost = v.discoveryHost ?? v.host;
  const hash = lookup(v.idempotencyKey, p);
  const phone = normalizePhone(v.phone)!;
  const fingerprint = digest(JSON.stringify({ ...v, phone }));
  const db = await getDatabasePool().connect();
  const id = randomUUID();
  let committing = false,
    committed = false,
    released = false;
  let slot: PublicSlot;
  try {
    await db.query('BEGIN');
    // Match the CRM's lock order for conversion, deduplication and team calendar writes.
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['agency-sales:' + workspace]);
    await lockCalendar(db, workspace);
    const owner = await salesWriter(db, p);
    const prior = await receipt(db, hash, p);
    if (prior) {
      await db.query('ROLLBACK');
      return prior.fingerprint === fingerprint
        ? present(prior)
        : { status: 'key_conflict', message: 'The request changed. Check the original booking.' };
    }
    const training = await trainingEnabled(db);
    if (training) {
      if (v.host !== 'alex' || !v.discoveryHost)
        throw new CardError('Refresh to agree to the assigned host.', 409);
      const day = new Intl.DateTimeFormat('sv-SE', { timeZone: v.timezone }).format(new Date(v.startsAt));
      const offered = (await trainingSlots(db, v.timezone, day)).find((s) => s.id === v.slotId);
      if (!offered || offered.discoveryHost !== v.discoveryHost)
        throw new CardError('The available host changed. Choose a verified time.', 409);
    } else if (v.discoveryHost) throw new CardError('Refresh to see current availability.', 409);
    slot = await requireOpenSlot(db, v.slotId, actualHost);
    if (
      Date.parse(slot.startsAt) !== Date.parse(v.startsAt) ||
      Date.parse(slot.endsAt) - Date.parse(slot.startsAt) !== 1800000
    )
      throw new CardError('Choose a current slot.', 409);
    const match = await resolveLead(db, v, owner, phone, fingerprint);
    if (!match) {
      await db.query('ROLLBACK');
      return manual;
    }
    await db.query(
      "UPDATE booking_slots SET status='booked',lead_id=$3,updated_at=now() WHERE workspace_id=$1 AND id=$2",
      [workspace, slot.id, match.leadId],
    );
    await db.query(
      `INSERT INTO sales_bookings(id,workspace_id,owner_id,lead_id,opportunity_id,slot_id,host,starts_at,ends_at,timezone,channel,request_hash,fingerprint,status,training)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
      [
        id,
        workspace,
        owner,
        match.leadId,
        match.opportunityId,
        slot.id,
        actualHost,
        slot.startsAt,
        slot.endsAt,
        v.timezone,
        p ? 'assistant' : 'public',
        hash,
        fingerprint,
        actualHost === 'austin' ? 'pending' : 'confirmed',
        training,
      ],
    );
    await insertAuditLog(db, {
      workspaceId: workspace,
      actorUserId: p?.context.user.id,
      action: 'sales.consultation_reserved',
      targetType: 'sales_booking',
      targetId: id,
      metadata: { host: actualHost, training, grantId: p?.grantId, notificationSent: false },
    });
    if (actualHost === 'austin') {
      const checked = (await technicalHost(db)) ? await verifiedTechnicalSlots([slot]) : null;
      if (!checked) {
        await db.query('ROLLBACK');
        return manual;
      }
      if (!checked.length) throw new CardError('Choose a current slot.', 409);
    }
    committing = true;
    await db.query('COMMIT');
    committed = true;
  } catch (e) {
    if (committing) return unknown;
    await db.query('ROLLBACK');
    if (e instanceof CardError && e.status === 409) {
      db.release();
      released = true;
      const day = new Intl.DateTimeFormat('sv-SE', { timeZone: v.timezone }).format(new Date(v.startsAt));
      const alternatives = await salesAvailability({ host: v.host, day, timezone: v.timezone });
      return { status: 'conflict', alternatives: alternatives.slots, bookingUrl: link };
    }
    throw e;
  } finally {
    if (!released) db.release(committing && !committed);
  }
  try {
    if (actualHost === 'austin') await verifyAustinReservation(slot, id, 1);
    return await bookingStatus(v.idempotencyKey, p);
  } catch {
    return unknown;
  }
}
