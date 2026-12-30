import 'server-only';
import { randomUUID } from 'node:crypto';
import type { DashboardContext } from '@/lib/dashboard/data';
import { insertAuditLog } from '@/lib/dashboard/db';
import { access, lockSettings, transaction } from './service';
import { collectionPrice } from './collection-price';
import { MEMO_ACTOR_ID } from './collection-recovery';
import { apify } from './provider';

// Explicit operator repair only. No scheduled task, public route or migration calls this.
export async function reconcileUndercharge(c: DashboardContext, providerId: string, from: number, to: number) {
  const ws = c.workspace.id;
  if (!/^[a-zA-Z0-9]{5,40}$/.test(providerId) || ![from,to].every(Number.isSafeInteger) || from <= 0 || to <= from)
    throw Error('invalid_adjustment');
  const target = await transaction(async db => {
    await access(db,c,'admin');
    const {rows} = await db.query(`SELECT r.id,r.dataset_id,r.spend_id FROM intelligence_runs r
      JOIN intelligence_settings s ON s.workspace_id=r.workspace_id
      WHERE r.workspace_id=$1 AND r.provider_id=$2 AND r.status='completed'
        AND r.provider_status='SUCCEEDED' AND NOT s.enabled`,[ws,providerId]);
    if (!rows[0]) throw Error('unavailable_receipt');
    return rows[0];
  });
  const r = (await apify('actor-runs/' + providerId)).data;
  if (r?.actId !== MEMO_ACTOR_ID || r.id !== providerId || r.defaultDatasetId !== target.dataset_id ||
      r.status !== 'SUCCEEDED' || !(Date.parse(r.finishedAt) <= Date.now()-60_000))
    throw Error('invalid_receipt');
  const price = collectionPrice(r);
  if (price.cost !== to || price.itemized !== to) throw Error('unsettled_price');
  return transaction(async db => {
    await access(db,c,'admin');
    if ((await lockSettings(db,ws)).enabled) throw Error('pause_required');
    const id = randomUUID();
    const delta = to-from;
    const result = await db.query(`INSERT INTO intelligence_spend
      (id,workspace_id,month,kind,reserved_micros,actual_micros,created_at,adjusts_spend_id,observation_id)
      SELECT $1,sp.workspace_id,sp.month,'collection',$2,$2,sp.created_at,sp.id,sp.observation_id
      FROM intelligence_spend sp JOIN intelligence_runs r ON r.workspace_id=sp.workspace_id AND r.spend_id=sp.id
      WHERE r.workspace_id=$3 AND r.id=$4 AND r.provider_id=$5 AND r.dataset_id=$6 AND sp.id=$7
        AND r.status='completed' AND r.provider_status='SUCCEEDED' AND r.billed_events=$8::jsonb
        AND sp.kind='collection' AND sp.actual_micros=$9 AND sp.reserved_micros=$9
      ON CONFLICT (adjusts_spend_id) DO NOTHING`,
      [id,delta,ws,target.id,providerId,target.dataset_id,target.spend_id,JSON.stringify(price.events),from]);
    if (!result.rowCount) {
      const match = await db.query('SELECT 1 FROM intelligence_spend WHERE workspace_id=$1 AND adjusts_spend_id=$2 AND actual_micros=$3',
        [ws,target.spend_id,delta]);
      if (match.rowCount) return 0;
      throw Error('receipt_changed');
    }
    await insertAuditLog(db,{workspaceId:ws,actorUserId:c.user.id,action:'intelligence.price_adjusted',
      targetType:'intelligence_run',targetId:target.id,metadata:{providerId,from,to,delta,adjustmentId:id,events:price.events}});
    return delta;
  });
}
