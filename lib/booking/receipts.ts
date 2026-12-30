import 'server-only';
import { getDatabasePool } from '@/lib/dashboard/db';
import { CARD_WORKSPACE } from '@/lib/smart-cards/types';
import type { Principal } from '@/lib/assistant/oauth';
import { salesIdentity } from '@/lib/assistant/sales-access';
import { eventInput } from './sales-contract';

export async function salesEvents(p: Principal, raw: unknown) {
  salesIdentity(p.context, p.scopes);
  const { after } = eventInput.parse(raw);
  if (p.scopes[0] !== 'sales-events:read') throw new Error('Separate authorization required.');
  const feed = `SELECT e.cursor,e.booking_id AS "bookingId",e.revision,e.kind,e.status,b.opportunity_id AS "opportunityId",
 e.starts_at AS start,e.ends_at AS "end" FROM sales_booking_events e JOIN sales_bookings b ON b.id=e.booking_id
 JOIN leads l ON l.workspace_id=b.workspace_id AND l.id=b.lead_id
 JOIN intelligence_opportunities o ON o.id=b.opportunity_id AND o.workspace_id=b.workspace_id AND o.lead_id=l.id
 WHERE b.workspace_id=$1 AND e.cursor>$2 AND b.owner_id=$3 AND l.owner_user_id=$3 AND l.anonymized_at IS NULL
 AND NOT EXISTS(SELECT 1 FROM crm_opportunities c WHERE c.workspace_id=l.workspace_id AND c.lead_id=l.id AND c.owner_user_id IS DISTINCT FROM $3)`;
  const { rows } = await getDatabasePool().query(feed + ' ORDER BY e.cursor LIMIT 51', [
    CARD_WORKSPACE,
    after,
    p.context.user.id,
  ]);
  const events = rows.slice(0, 50);
  return { events, next: events.at(-1)?.cursor ?? after, hasMore: rows.length > 50 };
}
