import 'server-only';
import type { Principal } from '@/lib/assistant/oauth';
import { getDatabasePool } from '@/lib/dashboard/db';
import { CARD_WORKSPACE } from '@/lib/smart-cards/types';
import { getBookingCalendar } from './calendar';

// The existing Operations account keeps its normal team view. Only a reviewed,
// pinned Austin grant can see identifiers that make an Apple copy eligible.
// A missing row is never a cancellation. Emit one current state per identity.
export async function operationsCalendar(p: Principal) {
  const calendar = await getBookingCalendar(p.context);
  if (
    !process.env.TA_EDITH_MIRROR_GRANT_ID ||
    p.grantId !== process.env.TA_EDITH_MIRROR_GRANT_ID ||
    !p.sessionId ||
    !p.scopes.includes('operations:read') ||
    p.context.workspace.id !== CARD_WORKSPACE ||
    p.context.user.email.toLowerCase() !== 'austin@tailoredagents.com' ||
    p.context.role === 'viewer'
  )
    return calendar;
  if (calendar.truncated || calendar.profiles.filter((x) => x.slug === 'austin' && x.editable).length !== 1)
    return { ...calendar, truncated: true };
  // Keep the last confirmed Austin interval through moves. A hold isn't
  // mirrorable. A closure is a CRM outcome, not a calendar cancellation.
  const result = await getDatabasePool().query<{
    id: string;
    slot_id: string;
    starts_at: Date;
    ends_at: Date;
    created_at: Date;
    active: boolean;
  }>(
    `
 SELECT b.id,b.slot_id,last_austin.starts_at,last_austin.ends_at,state.created_at,
   state.host='austin' AND state.status='confirmed' AS active
 FROM sales_bookings b
 JOIN LATERAL (SELECT * FROM sales_booking_events e WHERE e.booking_id=b.id AND e.kind<>'closed'
    AND e.host='austin' AND e.status='confirmed' ORDER BY revision DESC LIMIT 1) last_austin ON true
 JOIN LATERAL (SELECT * FROM sales_booking_events e WHERE e.booking_id=b.id AND e.kind<>'closed'
    AND e.status<>'pending' ORDER BY revision DESC LIMIT 1) state ON true
 WHERE b.workspace_id=$1 AND b.status<>'pending'
 AND (state.host<>'austin' OR state.status='cancelled' OR last_austin.ends_at>now()-interval '30 days')
 LIMIT 1001`,
    [CARD_WORKSPACE],
  );
  const bySlot = new Map(calendar.slots.map((s) => [s.id, s]));
  const cancellations = [];
  for (const row of result.rows) {
    const startsAt = row.starts_at.toISOString(),
      endsAt = row.ends_at.toISOString();
    const identity = { bookingId: row.id, updatedAt: row.created_at.toISOString(), kind: 'consultation' };
    if (row.active) {
      const entry = bySlot.get(row.slot_id);
      if (
        !entry ||
        entry.profile !== 'austin' ||
        entry.status !== 'booked' ||
        entry.isBlock ||
        entry.startsAt !== startsAt ||
        entry.endsAt !== endsAt
      )
        return { ...calendar, truncated: true };
      // The serializer only needs identity, time and status for these calls.
      Object.assign(entry, identity, {
        leadId: null,
        name: null,
        email: null,
        phone: null,
        notes: '',
        location: '',
      });
    } else {
      cancellations.push({
        ...identity,
        id: 'cancelled-' + row.id,
        profile: 'austin',
        isBlock: false,
        allDay: false,
        status: 'cancelled',
        startsAt,
        endsAt,
      });
    }
  }
  // No partial set should ever be used to infer a delete.
  if (result.rows.length > 1000 || calendar.slots.length + cancellations.length > 1000)
    return { ...calendar, truncated: true };
  return { ...calendar, slots: [...calendar.slots, ...cancellations] };
}
