import {z} from 'zod';
import {requireDashboardContext} from '@/lib/dashboard/data';
import {finance} from '@/lib/revenue-share/service';
import {errorResponse} from '@/lib/revenue-share/http';
export const runtime='nodejs';
export async function GET(request:Request){try{
 const mode=z.enum(['test','live']).parse(new URL(request.url).searchParams.get('mode'));
 const c=await requireDashboardContext();
 const rows=await finance(c,false,async db=>(await db.query(`SELECT x.id,c.name customer,i.name recipient,i.kind,x.service_month,x.amount_cents,x.statement_id,s.status statement_status,p.status payout_status,p.provider_id
 FROM crm_referral_earnings x JOIN crm_commission_runs r ON r.id=x.run_id JOIN crm_agent_enrollments e ON e.policy_id=r.policy_id JOIN clients c ON c.id=e.client_id
 JOIN crm_agent_payees payee ON payee.recipient_id=x.recipient_id AND payee.mode=e.mode JOIN crm_agent_identities i ON i.id=payee.identity_id
 LEFT JOIN crm_referral_statements s ON s.id=x.statement_id LEFT JOIN crm_agent_payouts p ON p.statement_id=s.id
 WHERE e.workspace_id=$1 AND e.mode=$2 ORDER BY x.created_at,x.id LIMIT 10001`,[c.workspace.id,mode])).rows);
 if(rows.length>10000)return Response.json({error:'The export exceeds 10,000 entries. Request a dated accounting export.'},{status:400});
 const cell=(v:unknown)=>'"'+String(v??'').replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')+'"';
 const csv=[['Entry','Customer','Recipient','Role','Service month','Earning / adjustment USD','Statement','Statement status','Payout status','Stripe payout'],...rows.map(r=>[r.id,r.customer,r.recipient,r.kind,new Date(r.service_month).toISOString().slice(0,7),(Number(r.amount_cents)/100).toFixed(2),r.statement_id,r.statement_status,r.payout_status,r.provider_id])].map(r=>r.map(cell).join(',')).join('\r\n');
 return new Response('\uFEFF'+csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':`attachment; filename="agent-commissions-${mode}.csv"`,'Cache-Control':'private, no-store'}});
 }catch(e){return errorResponse(e);}}
