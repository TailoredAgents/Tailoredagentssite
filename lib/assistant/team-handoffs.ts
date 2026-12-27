import 'server-only';
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { getDatabasePool } from '@/lib/dashboard/db';
import type { DashboardContext } from '@/lib/dashboard/data';
import { getWorkspaceMembers } from '@/lib/operations/data';
import { handoffSchema, type RelationshipTarget } from '@/lib/relationships/contract';
import { requestHandoffInTransaction, listHandoffs, handoffHistory } from '@/lib/relationships/handoffs';
import { relationshipHref } from '@/lib/relationships/overview';
import { SalesAccessError } from '@/lib/sales/data';
import type { Principal } from './oauth';
import { asAssistant, requireScopes } from './access';
import { briefEvidence } from './brief-evidence';
import { AssistantError } from './config';
import type { HandoffUpdate, WorkHandoff } from './team-contract';

export const teamEnabled = () =>
  process.env.ASSISTANT_HANDOFFS_ENABLED !== 'false' && process.env.ASSISTANT_CHAT_ENABLED !== 'false';
export const teamKey = (key: string) => key.startsWith('vision_team_');
export const changed = () =>
  new AssistantError(
    'handoff_changed',
    'The record, recipient or request changed. Review the current details before sharing.',
    409,
  );
export type Origin = {
  threadId: string;
  turnId?: string;
  briefId?: string;
  workerJobId?: string;
  workerRevision?: number;
};
export type TeamInput = ReturnType<typeof handoffSchema.parse>;

export async function teammates(p: Principal) {
  return asAssistant(p, ['operations:read', 'operations:write'], true, async (fresh) => {
    if (!teamEnabled()) throw changed();
    return (await getWorkspaceMembers(fresh.context))
      .filter((m) => m.role !== 'viewer' && m.id !== fresh.context.user.id)
      .map(({ id, name, email }) => ({ id, name, email }));
  });
}

const tables = {
  lead: 'leads',
  business: 'crm_businesses',
  opportunity: 'crm_opportunities',
  client: 'clients',
  contact: 'contacts',
} as const;
const fields = {
  lead: 'lead_id',
  business: 'business_id',
  opportunity: 'opportunity_id',
  client: 'client_id',
  contact: 'contact_id',
} as const;

// Bind employee, target, recipient and source version inside the same transaction
// that prepares or publishes the exact dashboard action.
export async function checkTeamSource(db: PoolClient, p: Principal, origin: Origin, v: TeamInput) {
  requireScopes(p, ['operations:read', 'operations:write'], true);
  const { workspace, user } = p.context;
  if (!teamEnabled() || v.recipientUserId === user.id || Date.parse(v.dueAt) <= Date.now()) throw changed();
  const thread = (
    await db.query(
      `SELECT runtime_route FROM assistant_chat_threads
  WHERE id=$1 AND workspace_id=$2 AND user_id=$3 FOR SHARE`,
      [origin.threadId, workspace.id, user.id],
    )
  ).rows[0];
  if (!thread || thread.runtime_route !== (origin.workerJobId ? 'openclaw' : 'responses')) throw changed();
  if (origin.briefId) {
    const brief = (
      await db.query(
        `SELECT sources,evidence_hash FROM assistant_lead_briefs
   WHERE id=$1 AND thread_id=$2 AND lead_id=$3 AND status='completed' FOR SHARE`,
        [origin.briefId, origin.threadId, v.id],
      )
    ).rows[0];
    if (!brief || v.kind !== 'lead' || (await briefEvidence(p, v.id, brief.sources)).hash !== brief.evidence_hash)
      throw changed();
  } else if (origin.turnId) {
    const turn = (
      await db.query(
        `SELECT user_message FROM assistant_responses_turns WHERE id=$1 AND thread_id=$2
   AND grant_id=$3 AND routine_id IS NULL AND status IN ('queued','running','waiting') FOR SHARE`,
        [origin.turnId, origin.threadId, p.grantId],
      )
    ).rows[0];
    if (!turn) throw changed();
    // A sender can explicitly exclude their own notes while asking for a
    // team action. Other privacy restrictions need a different channel.
    const permission = String(turn.user_message).replace(
      /\b(?:keep|leave) (?:my|the) (?:[\w-]+ ){0,2}(?:notes?|thoughts?|aside|comments?) private\b/gi,
      '',
    );
    if (
      /\b(confidential(?:ly)?|in confidence|off the record|private(?:ly)?|just between|between us|only (?:you|him|her|them)|no one else|nobody else|(?:do not|don['’]t) (?:share|tell|show|post)|(?:only|just) \w+ (?:can|should|to) (?:see|read|know)|(?:outside|off) (?:the )?crm)\b/i.test(
        permission,
      )
    )
      throw new AssistantError(
        'private_request',
        'CRM handoffs are visible to the team. I kept this request private.',
        409,
      );
  } else if (origin.workerJobId) {
    if (
      process.env.NODE_ENV === 'production' ||
      !user.email.endsWith('@example.test') ||
      !(
        await db.query(
          `SELECT 1
   FROM assistant_worker_jobs j JOIN assistant_worker_bindings b ON j.binding_id=b.id
   JOIN assistant_worker_messages m ON m.job_id=j.id AND m.revision=j.revision
   WHERE current_database()='ta_openclaw_test' AND inet_server_addr() IN ('127.0.0.1'::inet,'::1'::inet)
    AND j.id=$1 AND j.thread_id=$2 AND j.grant_id=$3 AND j.revision=$4 AND j.state='completed'
    AND b.enabled AND b.user_id=$5 AND b.workspace_id=$6 AND m.content->'source'->>'id'=$7
    AND j.capability=ANY(b.capabilities) FOR SHARE OF j,b,m`,
          [origin.workerJobId, origin.threadId, p.grantId, origin.workerRevision, user.id, workspace.id, v.id],
        )
      ).rowCount ||
      v.kind !== 'lead'
    )
      throw changed();
  } else throw changed();
  const member = (
    await db.query(
      `SELECT u.id,u.name,u.email,m.role FROM workspace_memberships m JOIN "user" u ON m.user_id=u.id
   WHERE m.workspace_id=$1 AND m.user_id=$2 AND m.status='active' AND m.role IN ('owner','admin','member') FOR SHARE OF u,m`,
      [workspace.id, v.recipientUserId],
    )
  ).rows[0];
  if (!member) throw changed();
  const source = (
    await db.query(
      `SELECT to_jsonb(t)::text AS version FROM ${tables[v.kind]} t WHERE t.workspace_id=$1
  AND t.id=$2 ${v.kind === 'lead' || v.kind === 'business' ? 'AND t.anonymized_at IS NULL' : ''} FOR SHARE`,
      [workspace.id, v.id],
    )
  ).rows[0];
  if (!source) throw changed();
  return createHash('sha256')
    .update(JSON.stringify([member, source.version]))
    .digest('hex');
}

export async function verifyTeamReview(db: PoolClient, p: Principal, actionId: string, raw: unknown) {
  const v = handoffSchema.parse(raw);
  const origin = (
    await db.query(
      `SELECT thread_id "threadId",turn_id "turnId",brief_id "briefId",
  worker_job_id "workerJobId",worker_revision "workerRevision",source_hash FROM assistant_handoff_origins
  WHERE action_id=$1 AND request_id=$2 AND published_id IS NULL`,
      [actionId, v.requestId],
    )
  ).rows[0];
  if (!origin || (await checkTeamSource(db, p, origin, v)) !== origin.source_hash) throw changed();
  return v;
}

// Called with the review and grant already locked. The CRM row, event, private
// link and successful approval receipt all commit or roll back together.
export async function publishTeamReview(db: PoolClient, p: Principal, actionId: string, raw: unknown) {
  const v = await verifyTeamReview(db, p, actionId, raw);
  try {
    const result = await requestHandoffInTransaction(db, p.context, v);
    if (result.replayed) throw changed();
    await db.query('UPDATE assistant_handoff_origins SET published_id=$2 WHERE action_id=$1', [
      actionId,
      result.id,
    ]);
    await db.query(
      `UPDATE assistant_actions SET status='succeeded',result=$2,approved_at=now(),
    execution_authority='dashboard',updated_at=now() WHERE id=$1`,
      [actionId, result],
    );
    return result;
  } catch (error) {
    if (error instanceof SalesAccessError) throw changed();
    throw error;
  }
}

// Pull the durable event for the current revision on every read. A dropped
// refresh requires no replay queue, model call, or new CRM write.
export async function teamHistory(p: Principal, threadId: string): Promise<HandoffUpdate[]> {
  if (!teamEnabled() || !p.scopes.includes('operations:read')) return [];
  return asAssistant(p, ['operations:read'], false, async ({ context: c }) => {
    const { rows } = await getDatabasePool().query(
      `SELECT o.*,a.input,a.status action_status,a.expires_at,
  h.status,h.recipient_user_id,h.created_by,h.lead_id,h.business_id,h.opportunity_id,h.client_id,h.contact_id,
  u.name recipient,e.note,e.id event_id
  FROM assistant_handoff_origins o JOIN assistant_actions a ON a.id=o.action_id
  JOIN assistant_chat_threads t ON t.id=o.thread_id AND t.user_id=a.user_id AND t.workspace_id=a.workspace_id
  JOIN workspace_memberships m ON m.workspace_id=t.workspace_id AND m.user_id=a.input->>'recipientUserId'
    AND m.status='active' AND m.role IN ('owner','admin','member')
  JOIN "user" u ON u.id=m.user_id
  LEFT JOIN crm_relationship_handoffs h ON h.id=o.published_id AND h.workspace_id=a.workspace_id
    AND h.created_by=a.user_id AND h.recipient_user_id=m.user_id
  LEFT JOIN LATERAL (SELECT id,note FROM crm_relationship_handoff_events
    WHERE workspace_id=h.workspace_id AND handoff_id=h.id AND status=h.status ORDER BY created_at DESC,id DESC LIMIT 1) e ON true
  WHERE a.workspace_id=$1 AND a.user_id=$2 AND t.id=$3 AND a.tool='request_relationship_handoff'
   AND (t.runtime_route='responses' OR (t.runtime_route='openclaw' AND $4))
   AND (a.input->>'kind'<>'lead' OR EXISTS(SELECT 1 FROM leads l WHERE l.workspace_id=t.workspace_id AND l.id::text=a.input->>'id' AND l.anonymized_at IS NULL))
   AND (a.input->>'kind'<>'business' OR EXISTS(SELECT 1 FROM crm_businesses b WHERE b.workspace_id=t.workspace_id AND b.id::text=a.input->>'id' AND b.anonymized_at IS NULL))
  ORDER BY o.created_at DESC LIMIT 100`,
      [c.workspace.id, c.user.id, threadId, process.env.NODE_ENV !== 'production'],
    );
    return rows.reverse().flatMap((row) => {
      const v = handoffSchema.parse(row.input);
      if (row.action_status === 'succeeded' && (!row.status || row[fields[v.kind]] !== v.id)) return [];
      const status =
        row.status ??
        (row.action_status === 'cancelled'
          ? 'declined'
          : row.action_status !== 'awaiting_approval'
            ? 'unavailable'
            : row.expires_at <= new Date()
              ? 'expired'
              : 'review');
      return [
        {
          actionId: row.action_id,
          turnId: row.turn_id,
          briefId: row.brief_id,
          createdAt: row.created_at.toISOString(),
          status,
          recipient: row.recipient,
          summary: v.nextAction,
          dueAt: v.dueAt,
          url: relationshipHref(v),
          outcome: row.note || undefined,
          eventId: row.event_id ?? undefined,
        },
      ];
    });
  });
}

export async function handoffWork(c: DashboardContext): Promise<WorkHandoff[]> {
  const items = await listHandoffs(c);
  if (!items.length) return [];
  const ids = items.map((h) => h.id);
  const [events, links] = await Promise.all([
    handoffHistory(c, ids),
    getDatabasePool().query(
      `SELECT o.published_id,t.id
  FROM assistant_handoff_origins o JOIN assistant_chat_threads t ON t.id=o.thread_id
  WHERE t.workspace_id=$1 AND t.user_id=$2 AND t.runtime_route='responses' AND o.published_id=ANY($3::uuid[])`,
      [c.workspace.id, c.user.id, ids],
    ),
  ]);
  return items.map((h) => ({
    id: h.id,
    direction: h.recipient_user_id === c.user.id ? 'incoming' : 'outgoing',
    status: h.status,
    person: (h.recipient_user_id === c.user.id ? h.sender : h.recipient) || 'Former teammate',
    relationship: h.relationship_name,
    summary: h.next_action,
    dueAt: h.due_at,
    url: relationshipHref({ kind: h.kind, id: h.target_id } as RelationshipTarget),
    threadId: links.rows.find((l) => l.published_id === h.id)?.id,
    outcome: events.find((e) => e.handoff_id === h.id && e.status === h.status)?.note || undefined,
  }));
}
