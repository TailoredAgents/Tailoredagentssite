import 'server-only';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import type {DashboardContext} from '@/lib/dashboard/data';
import {insertAuditLog} from '@/lib/dashboard/db';
import {AssistantError} from '@/lib/assistant/config';
import {linkedInActivity, type Milestone} from './sales';

/** Called only inside an authenticated write transaction holding the opportunity lock. */
export async function salesReceipt(db: PoolClient, c: DashboardContext, id: string, kind: Milestone, scheduled?: string) {
  const inserted = await db.query(
    `INSERT INTO intelligence_sales_events(workspace_id,opportunity_id,kind,actor_user_id,scheduled_for)
     VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
    [c.workspace.id, id, kind, c.user.id, scheduled ?? null],
  );
  if (inserted.rowCount) await insertAuditLog(db, {
    workspaceId:c.workspace.id, actorUserId:c.user.id, action:'intelligence.'+kind,
    targetType:'intelligence_opportunity', targetId:id,
  });
  return Boolean(inserted.rowCount);
}

const base = z.object({id:z.uuid(), revision:z.number().int().positive()});
const event = z.discriminatedUnion('kind', [
  base.extend({kind:z.enum(['acknowledged','contacted','replied','met'])}),
  base.extend({kind:z.literal('booked'), scheduled:z.iso.datetime({offset:true})}),
  base.extend({kind:z.literal('linkedin'), url:z.string().trim().max(2048), confirmed:z.literal(true)}),
]);

/** The sales UI records facts only. Booking is an observation, not a calendar command. */
export async function saveSalesEvent(db: PoolClient, c: DashboardContext, input: unknown) {
  const data = event.parse(input);
  const ws = c.workspace.id;
  const item = (await db.query(
    `SELECT revision,status,
        EXISTS(SELECT 1 FROM intelligence_sales_events WHERE workspace_id=$1 AND opportunity_id=$2) handled
      FROM intelligence_opportunities WHERE workspace_id=$1 AND id=$2 FOR UPDATE`,
    [ws,data.id],
  )).rows[0];
  if (!item) throw new AssistantError('not_found','Opportunity unavailable.',404);
  if (item.revision !== data.revision) throw new AssistantError('conflict','A teammate updated this opportunity. Refresh before continuing.',409);

  if (data.kind === 'linkedin') {
    const activity = linkedInActivity(data.url);
    if (!activity) throw new AssistantError('link','Enter a direct LinkedIn post or activity URL.');
    const inserted = await db.query(
      `INSERT INTO intelligence_linkedin_discussions(workspace_id,activity_id,opportunity_id,actor_user_id)
       VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,[ws,activity,data.id,c.user.id],
    );
    if (!inserted.rowCount) {
      const row = (await db.query(
        'SELECT opportunity_id FROM intelligence_linkedin_discussions WHERE workspace_id=$1 AND activity_id=$2',
        [ws,activity],
      )).rows[0];
      if (row?.opportunity_id === data.id) return {ok:true};
      if (!row) throw new AssistantError('conflict','Thread changed. Refresh before linking.',409);
      return {ok:false, existingOpportunity:row.opportunity_id as string};
    }
    await insertAuditLog(db,{workspaceId:ws,actorUserId:c.user.id,action:'intelligence.linkedin_linked',targetType:'intelligence_opportunity',targetId:data.id});
  } else {
    if (data.kind === 'acknowledged' && (item.handled || !['new','reviewing'].includes(item.status)))
      throw new AssistantError('conflict','This conversation has already been handled.',409);
    if (!await salesReceipt(db,c,data.id,data.kind,data.kind==='booked' ? data.scheduled : undefined))
      throw new AssistantError('conflict','This milestone was already recorded. Refresh to see who logged it.',409);
    await db.query("UPDATE intelligence_alerts SET status='cancelled', updated_at=now() WHERE opportunity_id=$1 AND status='queued'",[data.id]);
  }
  await db.query(
    `UPDATE intelligence_opportunities SET revision=revision+1,updated_at=now(),
       status=CASE WHEN status IN ('dismissed','converted','replied') THEN status
                   WHEN $3='replied' THEN 'replied'
                   WHEN $3='contacted' THEN 'contacted'
                   WHEN $3='acknowledged' AND status='new' THEN 'reviewing'
                   ELSE status END
     WHERE workspace_id=$1 AND id=$2`, [ws,data.id,data.kind],
  );
  return {ok:true};
}
