import 'server-only';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { getDatabasePool, insertAuditLog } from '@/lib/dashboard/db';
import { insertManualLead } from '@/lib/operations/manual-leads';
import { createLeadSchema } from '@/lib/operations/validation';
import { findBusiness, linkInquiryInTransaction, salesTransaction } from '@/lib/sales/service';
import { normalizePhone, normalizeEmail, normalizeDomain } from '@/lib/sales/import';
import { requestHandoffInTransaction } from '@/lib/relationships/handoffs';
import { salesWriter } from '@/lib/booking/sales';
import { AssistantError, workScope } from './config';
import type { Principal } from './oauth';

const id = z.uuid(),
  text = (n: number) => z.string().trim().min(1).max(n),
  due = z.iso.datetime({ offset: true });
const key = {
  idempotencyKey: z.uuidv4().describe('One new UUID v4 per change. Keep it unchanged when retrying.'),
};
const target = { ...key, leadId: id };
const facts = {
  name: text(100).optional(),
  organization: text(140).optional(),
  email: z.email().max(254).optional(),
  phone: text(40).optional(),
  websiteUrl: text(2000).optional(),
  interest: text(160).optional(),
  description: text(3000).optional(),
};
const stage = z.enum(['prospect', 'contacted', 'interested', 'discovery', 'mockup', 'proposal', 'lost']);
const revision = z.iso.datetime({ offset: true }).describe('Use the exact revision from sales_record.');
export const inputs = {
  sales_search: z.strictObject({
    query: text(120).optional(),
    team: z.boolean().default(false),
    stage: stage.optional(),
    opportunityId: id
      .optional()
      .describe('Original social opportunity from a review URL, if already converted.'),
    page: z.number().int().min(1).max(500).default(1),
  }),
  sales_record: z.strictObject({ leadId: id }),
  sales_agenda: z.strictObject({ through: due.optional() }),
  sales_capture_lead: z.strictObject({ ...key, ...facts }),
  sales_update_lead: z.strictObject({
    ...target,
    revision,
    ...facts,
    stage: stage.optional(),
    nextAction: text(300).optional(),
    nextActionAt: due.optional(),
  }),
  sales_note: z.strictObject({
    ...target,
    kind: z.enum(['note', 'draft', 'conversation']).default('note'),
    body: text(3000),
  }),
  sales_follow_up: z.strictObject({ ...target, title: text(220), dueAt: due, notes: text(2000).optional() }),
  sales_complete_task: z.strictObject({ ...target, taskId: id, revision, outcome: text(1000) }),
  sales_handoff: z.strictObject({
    ...target,
    recipientUserId: text(200),
    nextAction: text(220),
    dueAt: due,
    context: text(2000).optional(),
  }),
};
export type WorkName = keyof typeof inputs;
type Change = Exclude<WorkName, 'sales_search' | 'sales_record' | 'sales_agenda'>;
const fail = (
  message = 'Choose an active lead assigned to you. Check for a duplicate or ask your teammate for a handoff.',
) => new AssistantError('sales_review', message, 409);
const own = (p: Principal) => {
  if (p.authority !== 'sales_booking' || p.scopes.length !== 1 || p.scopes[0] !== workScope) throw fail();
  return [p.context.workspace.id, p.context.user.id];
};
// Only show shared sales summaries for teammates. Direct contact details and activity stay with the assignee.
const readable = `(o.id IS NULL OR (o.client_id IS NULL AND o.stage NOT IN ('won','archived'))) AND l.workspace_id=$1 AND l.anonymized_at IS NULL AND l.retained_until>now() AND l.client_id IS NULL AND l.status NOT IN ('won','archived')`;
const mine = `(l.owner_user_id=$2 AND (o.id IS NULL OR o.owner_user_id=$2))`;
const join = `FROM leads l LEFT JOIN crm_opportunities o ON o.lead_id=l.id AND o.workspace_id=l.workspace_id`;
export async function readWork(p: Principal, name: WorkName, raw: unknown) {
  const pool = getDatabasePool(),
    args = own(p);
  if (name === 'sales_search') {
    const v = inputs.sales_search.parse(raw);
    const results = await pool.query(
      `SELECT l.id "leadId",l.name,l.organization,l.status,o.stage, u.name AS "assignedTo",
    COALESCE(${mine},false) AS mine,CASE WHEN ${mine} THEN l.next_action END "nextAction",CASE WHEN ${mine} THEN l.next_action_at END "nextActionAt"
    ${join} LEFT JOIN "user" u ON u.id=coalesce(o.owner_user_id,l.owner_user_id)
    WHERE ${readable} AND ($3 OR ${mine}) AND ($4::text IS NULL OR strpos(lower(l.name||' '||l.organization),lower($4))>0 OR
       (${mine} AND (lower(l.email)=lower($4) OR crm_normalized_phone(l.phone)=$5)))
    AND ($6::text IS NULL OR o.stage=$6) AND ($7::uuid IS NULL OR EXISTS(SELECT 1 FROM intelligence_opportunities i WHERE i.workspace_id=$1 AND i.id=$7 AND i.status='converted' AND i.lead_id=l.id))
    ORDER BY l.updated_at DESC,l.id LIMIT 26 OFFSET $8`,
      [
        ...args,
        v.team,
        v.query ?? null,
        normalizePhone(v.query ?? ''),
        v.stage ?? null,
        v.opportunityId ?? null,
        (v.page - 1) * 25,
      ],
    );
    return { items: results.rows.slice(0, 25), hasMore: results.rows.length > 25 };
  }
  if (name === 'sales_agenda') {
    const v = inputs.sales_agenda.parse(raw);
    const until = v.through ?? new Date(Date.now() + 7 * 86400000).toISOString();
    const items = await pool.query(
      `SELECT * FROM (
    SELECT l.id "leadId",l.name,l.organization,t.id "taskId",t.title,t.due_at AS "dueAt",t.updated_at revision,'follow_up' AS kind
    ${join} JOIN crm_tasks t ON t.opportunity_id=o.id AND t.workspace_id=l.workspace_id
    WHERE ${readable} AND ${mine} AND t.owner_user_id=$2 AND t.status='open' AND t.kind='follow_up'
    UNION ALL SELECT l.id,l.name,l.organization,NULL,l.next_action,l.next_action_at,l.updated_at,'next_action' ${join}
    WHERE ${readable} AND ${mine} AND l.next_action_at IS NOT NULL AND l.status NOT IN ('lost','won')
    UNION ALL SELECT l.id,l.name,l.organization,NULL,CASE WHEN b.training THEN 'Shadow '||initcap(b.host)||' · Discovery call' ELSE 'Discovery call' END,b.starts_at,NULL,'consultation' ${join}
    JOIN sales_bookings b ON b.lead_id=l.id AND b.workspace_id=l.workspace_id
    WHERE ${readable} AND ${mine} AND b.owner_id=$2 AND b.status='confirmed' AND b.starts_at>=now()
    ) work WHERE "dueAt"<=$3 ORDER BY "dueAt" LIMIT 51`,
      [...args, until],
    );
    const team = await pool.query(
      `SELECT u.id "recipientUserId",u.name FROM workspace_memberships m JOIN "user" u ON u.id=m.user_id
   WHERE m.workspace_id=$1 AND m.status='active' AND m.role IN ('admin','owner','member') AND u.id<>$2 ORDER BY u.name LIMIT 50`,
      args,
    );
    return { until, items: items.rows.slice(0, 50), hasMore: items.rows.length > 50, team: team.rows };
  }
  const v = inputs.sales_record.parse(raw);
  // One snapshot for ownership, sales history and upcoming work. Never return invoices, valuations, documents or mailbox data.
  const row = (
    await pool.query(
      `SELECT l.id "leadId",l.name,l.organization,l.email,l.phone,l.website_url "websiteUrl",l.interest,l.description,l.status,l.next_action "nextAction",l.next_action_at "nextActionAt",o.stage,
   GREATEST(l.updated_at,o.updated_at) revision,
   (SELECT array_agg(i.id) FROM intelligence_opportunities i WHERE i.workspace_id=$1 AND i.lead_id=l.id AND i.status='converted') "originalOpportunityIds",
   (SELECT json_agg(n) FROM (SELECT body,created_at FROM lead_notes WHERE workspace_id=$1 AND lead_id=l.id ORDER BY created_at DESC LIMIT 12) n) notes,
   (SELECT json_agg(a) FROM (SELECT kind,left(body,1500) body,occurred_at FROM crm_activities WHERE workspace_id=$1 AND opportunity_id=o.id AND kind='note' ORDER BY occurred_at DESC LIMIT 10) a) history,
   (SELECT json_agg(t) FROM (SELECT id AS "taskId",title,due_at AS "dueAt",updated_at AS revision FROM crm_tasks WHERE workspace_id=$1 AND owner_user_id=$2 AND opportunity_id=o.id AND kind='follow_up' AND status='open' ORDER BY due_at LIMIT 20) t) tasks,
   (SELECT json_agg(b) FROM (SELECT id AS "bookingId",status,host,training,starts_at AS "startsAt",ends_at AS "endsAt",timezone,revision FROM sales_bookings WHERE workspace_id=$1 AND owner_id=$2 AND lead_id=l.id ORDER BY starts_at DESC LIMIT 8) b) bookings
   ${join} WHERE ${readable} AND ${mine} AND l.id=$3`,
      [...args, v.leadId],
    )
  ).rows[0];
  if (!row) throw fail();
  return row;
}

async function assignedRecord(db: PoolClient, p: Principal, leadId: string) {
  const args = [...own(p), leadId];
  await db.query(
    'SELECT id FROM leads WHERE workspace_id=$1 AND owner_user_id=$2 AND id=$3 FOR UPDATE',
    args,
  );
  await db.query('SELECT id FROM crm_opportunities WHERE workspace_id=$1 AND lead_id=$2 FOR UPDATE', [
    args[0],
    leadId,
  ]);
  const row = (
    await db.query(
      `SELECT l.id,l.name,l.email,l.organization,l.phone,l.website_url,l.description,l.interest,l.business_id,l.status,o.id AS opportunity,o.primary_contact_id,o.closed_at,o.stage,
 GREATEST(l.updated_at,o.updated_at) revision ${join} WHERE ${readable} AND ${mine} AND l.id=$3`,
      args,
    )
  ).rows[0];
  if (!row) throw fail();
  return row;
}
async function rejectDuplicate(
  db: PoolClient,
  p: Principal,
  v: { phone?: string; email?: string; websiteUrl?: string },
  leadId?: string,
  businessId?: string,
) {
  const phone = normalizePhone(v.phone ?? ''),
    email = normalizeEmail(v.email ?? '');
  const match = await db.query(
    `SELECT 1 FROM leads WHERE workspace_id=$1 AND anonymized_at IS NULL AND id IS DISTINCT FROM $4 AND
  (crm_phone_matches(phone,alternate_phones,$2) OR lower(email)=$3) UNION ALL SELECT 1 FROM contacts WHERE workspace_id=$1 AND business_id IS DISTINCT FROM $5 AND crm_phone_matches(phone,alternate_phones,$2) LIMIT 1`,
    [p.context.workspace.id, phone, email, leadId ?? null, businessId ?? null],
  );
  if (match.rowCount || (await findBusiness(db, p.context, v, businessId)))
    throw fail(
      'Possible duplicate. Search your leads first. Do not merge, reassign or create another record.',
    );
}
function checkRevision(current: Date, expected: string) {
  if (current.getTime() !== Date.parse(expected))
    throw fail('The record changed. Read it again before updating.');
}
export async function writeWork(p: Principal, name: Change, raw: unknown) {
  const v = inputs[name].parse(raw),
    args = own(p);
  const hash = createHash('sha256')
    .update(JSON.stringify([name, v]))
    .digest('hex');
  return salesTransaction(p.context, async (db) => {
    await salesWriter(db, p, false);
    const prior = (
      await db.query(
        'SELECT * FROM sales_work_receipts WHERE workspace_id=$1 AND user_id=$2 AND request_id=$3',
        [...args, v.idempotencyKey],
      )
    ).rows[0];
    if (prior) {
      if (prior.fingerprint !== hash)
        throw fail('This request key has already been used for another change.');
      await assignedRecord(db, p, prior.lead_id);
      return {
        status: 'saved',
        leadId: prior.lead_id,
        objectId: prior.object_id,
        replayed: true,
        notificationSent: false,
      };
    }
    let leadId: string, objectId: string;
    if (name === 'sales_capture_lead') {
      const data = createLeadSchema.parse({
        ...inputs.sales_capture_lead.parse(v),
        submissionId: v.idempotencyKey,
      });
      await rejectDuplicate(db, p, data);
      const used = await db.query('SELECT 1 FROM leads WHERE submission_id=$1', [
        'manual:' + args[0] + ':' + args[1] + ':' + v.idempotencyKey,
      ]);
      if (used.rowCount) throw fail();
      leadId = (await insertManualLead(db, p.context, data)).leadId;
      objectId = await linkInquiryInTransaction(db, p.context, leadId);
    } else {
      if (!('leadId' in v)) throw fail();
      leadId = v.leadId;
      const row = await assignedRecord(db, p, leadId);
      if (
        row.closed_at ||
        ['won', 'lost'].includes(row.status) ||
        ['won', 'lost', 'archived'].includes(row.stage)
      )
        throw fail();
      objectId = leadId;
      if (name === 'sales_update_lead') {
        const edit = inputs.sales_update_lead.parse(v);
        if (Object.keys(edit).length === 3) throw fail('Supply a change to save.');
        if (edit.nextActionAt && !edit.nextAction) throw fail('Include the next action with its time.');
        checkRevision(row.revision, edit.revision);
        const data = createLeadSchema.parse({
          submissionId: v.idempotencyKey,
          name: row.name,
          organization: row.organization,
          email: row.email ?? undefined,
          phone: row.phone ?? undefined,
          websiteUrl: row.website_url ?? undefined,
          description: row.description ?? undefined,
          interest: row.interest ?? undefined,
          ...edit,
        });
        if (edit.phone || edit.email || edit.websiteUrl)
          await rejectDuplicate(db, p, data, leadId, row.business_id ?? undefined);
        // Do not change a shared company or overwrite the agreed phone for an upcoming call.
        if (
          edit.phone &&
          normalizePhone(edit.phone) !== normalizePhone(row.phone ?? '') &&
          (
            await db.query(
              "SELECT 1 FROM booking_slots WHERE lead_id=$1 AND status='booked' AND ends_at>now()",
              [leadId],
            )
          ).rowCount
        )
          throw fail('Verify the callback number with the team before changing a booked call.');
        if (
          row.business_id &&
          (edit.phone || edit.email || edit.organization || edit.name || edit.websiteUrl)
        ) {
          const isolated = await db.query(
            `SELECT b.id FROM crm_businesses b WHERE b.workspace_id=$1 AND b.id=$2 AND b.client_id IS NULL AND b.anonymized_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM crm_opportunities WHERE business_id=b.id AND id<>$3)
      AND NOT EXISTS (SELECT 1 FROM leads WHERE business_id=b.id AND id<>$4)
      AND NOT EXISTS (SELECT 1 FROM contacts WHERE business_id=b.id AND id IS DISTINCT FROM $5) FOR UPDATE`,
            [args[0], row.business_id, row.opportunity, leadId, row.primary_contact_id],
          );
          if (!isolated.rowCount)
            throw fail('Shared business. Have the record owner review contact changes.');
          await db.query(
            `UPDATE crm_businesses SET name=coalesce($2,name),normalized_email=coalesce($3,normalized_email),normalized_phone=coalesce($4,normalized_phone),website_url=coalesce($5,website_url),normalized_domain=coalesce($6,normalized_domain),updated_at=now() WHERE id=$1`,
            [
              row.business_id,
              edit.organization ?? null,
              edit.email ? normalizeEmail(edit.email) : null,
              edit.phone ? normalizePhone(edit.phone) : null,
              edit.websiteUrl ? data.websiteUrl : null,
              edit.websiteUrl ? normalizeDomain(data.websiteUrl!) : null,
            ],
          );
          await db.query(
            `UPDATE contacts SET name=coalesce($3,name),email=coalesce($4,email),phone=coalesce($5,phone),updated_at=now() WHERE business_id=$1 AND id=$2 AND client_id IS NULL`,
            [row.business_id, row.primary_contact_id, edit.name, edit.email, edit.phone],
          );
        }
        const status =
          edit.stage === 'lost'
            ? 'lost'
            : edit.stage === 'proposal'
              ? 'proposal'
              : edit.stage
                ? 'qualified'
                : row.status;
        await db.query(
          `UPDATE leads SET name=$2,organization=$3,email=$4,phone=$5,website_url=$6,interest=$7,description=$8,next_action=coalesce($9,next_action),next_action_at=coalesce($10,next_action_at),status=$11,updated_at=now() WHERE id=$1`,
          [
            leadId,
            data.name ?? row.name,
            data.organization ?? '',
            data.email,
            data.phone,
            data.websiteUrl,
            data.interest,
            data.description,
            edit.nextAction,
            edit.nextActionAt,
            status,
          ],
        );
        if (edit.stage) {
          if (!row.opportunity && (await findBusiness(db, p.context, data))) throw fail();
          const opp = row.opportunity ?? (await linkInquiryInTransaction(db, p.context, leadId));
          await db.query(
            "UPDATE crm_opportunities SET stage=$2,closed_at=CASE WHEN $2='lost' THEN now() ELSE NULL END,updated_at=now() WHERE id=$1 AND owner_user_id=$3",
            [opp, edit.stage, args[1]],
          );
        }
      } else if (name === 'sales_note') {
        const note = inputs.sales_note.parse(v);
        objectId = randomUUID();
        const body =
          note.kind === 'draft'
            ? 'Unsent draft · ' + note.body
            : note.kind === 'conversation'
              ? 'Conversation summary · ' + note.body
              : note.body;
        await db.query(
          'INSERT INTO lead_notes(id,workspace_id,lead_id,author_user_id,body) VALUES($1,$2,$3,$4,$5)',
          [objectId, args[0], leadId, args[1], body],
        );
      } else if (name === 'sales_handoff') {
        const h = inputs.sales_handoff.parse(v);
        if (h.recipientUserId === args[1]) throw fail('Choose another teammate.');
        objectId = (
          await requestHandoffInTransaction(db, p.context, {
            kind: 'lead',
            id: leadId,
            requestId: v.idempotencyKey,
            recipientUserId: h.recipientUserId,
            nextAction: h.nextAction,
            context: h.context,
            dueAt: h.dueAt,
          })
        ).id;
      } else if (name === 'sales_follow_up') {
        const task = inputs.sales_follow_up.parse(v);
        if (
          !row.opportunity &&
          (await findBusiness(db, p.context, {
            phone: row.phone,
            email: row.email,
            websiteUrl: row.website_url,
          }))
        )
          throw fail();
        const opp = row.opportunity ?? (await linkInquiryInTransaction(db, p.context, leadId));
        objectId = randomUUID();
        await db.query(
          `INSERT INTO crm_tasks(id,workspace_id,opportunity_id,owner_user_id,title,due_at,notes) VALUES($1,$2,$3,$4,$5,$6,$7)`,
          [objectId, args[0], opp, args[1], task.title, task.dueAt, task.notes],
        );
      } else {
        const done = inputs.sales_complete_task.parse(v);
        const task = (
          await db.query(
            "SELECT updated_at FROM crm_tasks WHERE id=$1 AND owner_user_id=$2 AND opportunity_id=$3 AND kind='follow_up' AND status='open' FOR UPDATE",
            [done.taskId, args[1], row.opportunity],
          )
        ).rows[0];
        if (!task) throw fail();
        checkRevision(task.updated_at, done.revision);
        objectId = done.taskId;
        await db.query(
          "UPDATE crm_tasks SET status='completed',completed_at=now(),updated_at=now() WHERE id=$1",
          [objectId],
        );
        await db.query(
          'INSERT INTO lead_notes(id,workspace_id,lead_id,author_user_id,body) VALUES($1,$2,$3,$4,$5)',
          [randomUUID(), args[0], leadId, args[1], 'Follow-up completed · ' + done.outcome],
        );
      }
    }
    await db.query(
      'INSERT INTO sales_work_receipts(workspace_id,user_id,request_id,fingerprint,lead_id,object_id) VALUES($1,$2,$3,$4,$5,$6)',
      [...args, v.idempotencyKey, hash, leadId, objectId],
    );
    await insertAuditLog(db, {
      workspaceId: args[0],
      actorUserId: args[1],
      action: 'assistant.' + name,
      targetType: 'lead',
      targetId: leadId,
      metadata: { grantId: p.grantId, objectId },
    });
    return { status: 'saved', leadId, objectId, replayed: false, notificationSent: false };
  });
}
