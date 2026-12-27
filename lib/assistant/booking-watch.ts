import 'server-only';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import type { DashboardContext } from '@/lib/dashboard/data';
import { getDatabasePool } from '@/lib/dashboard/db';
import { principal, type Principal } from './oauth';
import { requireScopes } from './access';
import { AssistantError } from './config';
import { workTransaction } from './work-evidence';
import { timezoneSchema } from './routine-contract';

const enabled = () =>
  process.env.ASSISTANT_WATCHES_ENABLED !== 'false' &&
  process.env.ASSISTANT_CHAT_ENABLED !== 'false' &&
  process.env.ASSISTANT_PROACTIVE_ENABLED !== 'false';
const key = (c: DashboardContext) => [c.workspace.id, c.user.id];
const unavailable = () =>
  new AssistantError(
    'watch_changed',
    'Check the current lead, watch and your recurring work permissions.',
    409,
  );
const scopes = ['routines:write', 'operations:read'] as const;
const create = z
  .object({
    operation: z.literal('watch'),
    id: z.uuid(),
    briefId: z.uuid(),
    local: z.iso.datetime({ local: true, precision: -1 }).refine((s) => !s.endsWith('Z')),
    timezone: timezoneSchema,
  })
  .strict();
const manage = z
  .object({
    operation: z.enum(['cancel', 'pause', 'resume', 'done']),
    id: z.uuid(),
    revision: z.number().int().positive(),
  })
  .strict();
const settings = `SELECT coalesce(p.timezone,'America/New_York') timezone,
 coalesce(p.quiet_start,'21:00')::text AS start,coalesce(p.quiet_end,'08:00')::text AS finish
 FROM workspace_memberships m JOIN workspaces w ON w.id=m.workspace_id AND w.status='active'
 LEFT JOIN assistant_notification_preferences p USING(workspace_id,user_id)
 WHERE m.workspace_id=$1 AND m.user_id=$2 AND m.status='active' AND m.role<>'viewer'`;
export async function watchList(c: DashboardContext) {
  const db = getDatabasePool();
  const prefs = (await db.query(settings, key(c))).rows[0];
  if (!prefs) return { enabled: false, items: [] };
  const items = (
    await db.query(
      `SELECT a.id,a.lead_id AS "leadId",l.name,l.organization,a.timezone,a.revision,a.state,a.due_at AS due,
 a.next_check AS "nextCheck",a.checked_at AS checked,a.reminded_at AS reminded,a.booking_id AS "bookingId",
 (a.next_check < now()-interval '15 minutes') overdue
 FROM assistant_booking_watches a JOIN leads l ON l.workspace_id=a.workspace_id AND l.id=a.lead_id
 WHERE a.workspace_id=$1 AND a.user_id=$2 AND l.anonymized_at IS NULL
 ORDER BY (a.state IN ('booked','cancelled','done')),a.due_at DESC LIMIT 60`,
      key(c),
    )
  ).rows;
  return { enabled: enabled(), ...prefs, items };
}
export async function localDue(db: Pick<PoolClient, 'query'>, local: string, zone: string) {
  const r = (
    await db.query(
      `SELECT candidate FROM
 (SELECT ($1::timestamp AT TIME ZONE $2)+n*interval '1 minute' candidate FROM generate_series(-120,120,15) n) t
 WHERE candidate AT TIME ZONE $2=$1::timestamp`,
      [local, zone],
    )
  ).rows;
  if (r.length !== 1)
    throw new AssistantError(
      'watch_clock',
      'Choose another time. This local time is skipped or repeated by the clock change.',
      409,
    );
  return r[0].candidate as Date;
}
async function access(db: PoolClient, id: string) {
  const p = await principal(
    (await db.query('SELECT * FROM assistant_grants WHERE id=$1 FOR SHARE', [id])).rows[0],
    db,
  );
  requireScopes(p, [...scopes], true);
  return p;
}
export async function changeWatch(c: DashboardContext, raw: unknown, p?: Principal) {
  const v = z.union([create, manage]).parse(raw);
  await workTransaction(async (db) => {
    const args = key(c);
    const prefs = (await db.query(settings + ' FOR SHARE OF m,w', args)).rows[0];
    if (!prefs) throw unavailable();
    const save = v.operation === 'resume' || v.operation === 'watch';
    if (save) {
      if (!p || !enabled()) throw unavailable();
      const current = await access(db, p.grantId);
      if (current.context.user.id !== c.user.id || current.context.workspace.id !== c.workspace.id)
        throw unavailable();
    }
    if (v.operation === 'watch') {
      if (prefs.timezone !== v.timezone) throw unavailable();
      const due = await localDue(db, v.local, v.timezone);
      if (due.getTime() <= Date.now() || due.getTime() >= p!.expiresAt.getTime())
        throw new AssistantError(
          'watch_date',
          'Choose a future check before your assistant access expires. Enable background work to continue after sign-out.',
          409,
        );
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', ['watch:' + args.join('/')]);
      const row = (
        await db.query(
          `SELECT l.id,l.owner_user_id FROM assistant_lead_briefs b
    JOIN assistant_chat_threads t ON t.id=b.thread_id JOIN leads l ON l.workspace_id=t.workspace_id AND b.lead_id=l.id
    WHERE t.workspace_id=$1 AND t.user_id=$2 AND b.id=$3 AND b.status='completed' AND l.anonymized_at IS NULL FOR SHARE OF l`,
          [...args, v.briefId],
        )
      ).rows[0];
      if (!row) throw unavailable();
      const open = (
        await db.query(
          "SELECT id,lead_id,due_at FROM assistant_booking_watches WHERE workspace_id=$1 AND user_id=$2 AND state NOT IN ('done','cancelled','booked')",
          args,
        )
      ).rows;
      if (open.some((r) => r.id === v.id && r.lead_id === row.id && +r.due_at === +due)) return;
      if (open.length >= 30 || open.some((r) => r.lead_id === row.id))
        throw new AssistantError(
          'duplicate_watch',
          'Check existing appointment watches in My work. You can keep up to 30 open, one per lead.',
          409,
        );
      await db.query(
        `INSERT INTO assistant_booking_watches(workspace_id,user_id,id,lead_id,grant_id,original_owner,due_at,timezone,next_check)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$7)`,
        [...args, v.id, row.id, p!.grantId, row.owner_user_id, due, v.timezone],
      );
      return;
    }
    const r = (
      await db.query(
        `SELECT a.*,l.owner_user_id FROM assistant_booking_watches a JOIN leads l ON a.lead_id=l.id AND a.workspace_id=l.workspace_id
   WHERE a.workspace_id=$1 AND a.user_id=$2 AND a.id=$3 AND a.revision=$4 AND l.anonymized_at IS NULL FOR UPDATE OF a`,
        [...args, v.id, v.revision],
      )
    ).rows[0];
    if (!r || ['cancelled', 'done', 'booked'].includes(r.state)) throw unavailable();
    if (save) {
      if (
        !['paused', 'transferred', 'access', 'uncertain'].includes(r.state) ||
        r.reminded_at ||
        r.due_at >= p!.expiresAt
      )
        throw unavailable();
      await db.query(
        "UPDATE assistant_booking_watches SET original_owner=$2,grant_id=$3,state='watching',next_check=greatest(due_at,now()),revision=revision+1 WHERE id=$1",
        [r.id, r.owner_user_id, p!.grantId],
      );
    } else {
      if (v.operation === 'pause' && r.reminded_at) throw unavailable();
      await db.query(
        'UPDATE assistant_booking_watches SET state=$2,next_check=NULL,revision=revision+1 WHERE id=$1',
        [r.id, v.operation === 'cancel' ? 'cancelled' : v.operation === 'pause' ? 'paused' : 'done'],
      );
    }
  });
}

export async function checkBookingWatches(at = new Date(), limit = 5) {
  if (!enabled()) return 0;
  let checked = 0;
  for (let i = 0; i < limit; i++) {
    let id: string | undefined;
    try {
      await workTransaction(async (db) => {
        const r = (
          await db.query(
            'SELECT * FROM assistant_booking_watches WHERE next_check<=$1 ORDER BY next_check,id LIMIT 1 FOR UPDATE SKIP LOCKED',
            [at],
          )
        ).rows[0];
        if (!r) return;
        id = r.id;
        async function settle(state: string, next: Date | null = null, booking: string | null = null) {
          await db.query(
            `UPDATE assistant_booking_watches SET state=$2,next_check=$3,booking_id=$4,checked_at=$5,
      reminded_at=CASE WHEN $2='reminded' THEN $5 ELSE reminded_at END,revision=revision+1 WHERE id=$1`,
            [r.id, state, next, booking, at],
          );
        }
        const grant = (await db.query('SELECT * FROM assistant_grants WHERE id=$1 FOR SHARE', [r.grant_id]))
          .rows[0];
        if (
          !grant ||
          grant.revoked_at ||
          grant.writes_paused ||
          grant.expires_at <= at ||
          grant.user_id !== r.user_id ||
          grant.workspace_id !== r.workspace_id
        )
          return settle('access');
        const current = await access(db, r.grant_id);
        const args = key(current.context);
        const prefs = (await db.query(settings + ' FOR SHARE OF m,w', args)).rows[0];
        const lead = (
          await db.query(
            'SELECT owner_user_id FROM leads WHERE workspace_id=$1 AND id=$2 AND anonymized_at IS NULL FOR SHARE',
            [r.workspace_id, r.lead_id],
          )
        ).rows[0];
        if (!prefs || !lead) return settle('access');
        if (lead.owner_user_id !== r.original_owner) return settle('transferred');
        // Only a committed TA booking for this lead counts. Messages, suggestions and handoff acceptance cannot satisfy the condition.
        const booking = (
          await db.query(
            "SELECT id FROM booking_slots WHERE workspace_id=$1 AND lead_id=$2 AND status='booked' AND starts_at>=$3 LIMIT 1 FOR SHARE",
            [r.workspace_id, r.lead_id, r.created_at],
          )
        ).rows[0];
        if (booking) return settle('booked', null, booking.id);
        const { clock, next } = (
          await db.query(
            `SELECT ($1::timestamptz AT TIME ZONE $2)::time::text clock,
      ((($1::timestamptz AT TIME ZONE $2)::date+CASE WHEN ($1::timestamptz AT TIME ZONE $2)::time >= $3::time THEN 1 ELSE 0 END)+$3::time) AT TIME ZONE $2 AS next`,
            [at, prefs.timezone, prefs.finish],
          )
        ).rows[0];
        const quiet =
          prefs.start < prefs.finish
            ? clock >= prefs.start && clock < prefs.finish
            : prefs.start > prefs.finish && (clock >= prefs.start || clock < prefs.finish);
        if (quiet) return settle('watching', next);
        return settle('reminded');
      });
    } catch {
      if (!id) throw unavailable();
      // Recheck after transient failures without overwriting a concurrent pause or completion.
      await getDatabasePool().query(
        `UPDATE assistant_booking_watches SET state='uncertain',next_check=$2::timestamptz+interval '15 minutes',revision=revision+1 WHERE id=$1 AND next_check<=$2`,
        [id, at],
      );
    }
    if (!id) break;
    checked++;
  }
  return checked;
}
