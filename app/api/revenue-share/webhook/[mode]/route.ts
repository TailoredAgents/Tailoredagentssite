import {z} from 'zod';
import {boundedBody,verifyStripeSignature} from '@/lib/billing/stripe';
import {queueBillingJob} from '@/lib/billing/reconciliation';
import {providerConfig,transaction} from '@/lib/revenue-share/core';
export const runtime='nodejs';
// This endpoint records wake-ups only. Money and readiness always come from
// account-pinned Stripe reads; event payloads never establish a settlement.
export async function POST(request:Request,{params}:{params:Promise<{mode:string}>}){
 try{
  const mode=z.enum(['test','live']).parse((await params).mode),cfg=providerConfig(mode);
  const secret=process.env[`REVENUE_SHARE_${mode.toUpperCase()}_WEBHOOK_SECRET`];
  if(!secret||!cfg.workspaceId||!cfg.accountId)return Response.json({error:'Webhook unavailable'},{status:503});
  const body=await boundedBody(request,250000);
  if(!verifyStripeSignature(body,request.headers.get('stripe-signature'),secret))return Response.json({error:'Invalid signature'},{status:400});
  const e=z.object({id:z.string().regex(/^evt_[A-Za-z0-9_]+$/),type:z.string().max(200),livemode:z.boolean(),account:z.string().optional(),context:z.string().nullable().optional(),related_object:z.object({id:z.string().max(200)}).nullable().optional(),data:z.object({object:z.object({id:z.string().max(200).optional()})}).optional()}).parse(JSON.parse(body));
  if(e.livemode!==(mode==='live')||e.account&&e.account!==cfg.accountId)return Response.json({error:'Event account mismatch'},{status:400});
  await transaction(async db=>{
   if(!(await db.query("SELECT 1 FROM workspaces WHERE id=$1 AND status='active'",[cfg.workspaceId])).rowCount)throw new Error('Inactive workspace');
   if(e.context&&e.context!==cfg.accountId&&!(await db.query('SELECT 1 FROM crm_agent_payees WHERE workspace_id=$1 AND mode=$2 AND stripe_recipient=$3',[cfg.workspaceId,mode,e.context])).rowCount)throw new Error('Unknown event context');
   const saved=await db.query('INSERT INTO crm_agent_provider_events(workspace_id,event_id,mode,type,object_id) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING',[cfg.workspaceId,e.id,mode,e.type,e.related_object?.id??e.data?.object.id??null]);
   if(!saved.rowCount)return;
   const connections=(await db.query('SELECT id FROM crm_billing_connections WHERE workspace_id=$1 AND account_id=$2 AND mode=$3',[cfg.workspaceId,cfg.accountId,mode])).rows;
   for(const c of connections)await queueBillingJob(db,c.id);
  });return Response.json({received:true});
 }catch{return Response.json({error:'Event requires review'},{status:400});}
}
