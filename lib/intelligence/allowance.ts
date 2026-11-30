import type {PoolClient} from 'pg';

export const DAILY_LIMIT = 1_500_000;
export const REVIEW_PROTECTION = 250_000;
export const ALERT_PROTECTION = 500_000;
export type PaidLane = 'collection' | 'ai' | 'sms';
export type Allowance = {daily:number;monthly:number;ai:number;sms:number;monthlyLimit:number;alertsEnabled:boolean};

/** Protection is unspent room inside the existing cap, never a charge or extra allowance. */
export function allowanceDecision(a:Allowance,kind:PaidLane,amount:number) {
 const protectedReview=kind==='collection'?Math.max(0,REVIEW_PROTECTION-a.ai):0;
 const protectedAlerts=kind!=='sms'&&a.alertsEnabled?Math.max(0,ALERT_PROTECTION-a.sms):0;
 if(!Number.isSafeInteger(amount)||amount<=0)return 'Invalid reservation';
 if(a.monthly+amount>a.monthlyLimit)return 'Monthly allowance is committed';
 if(a.daily+amount>DAILY_LIMIT)return 'Daily allowance is committed';
 if(a.daily+amount+protectedReview+protectedAlerts>DAILY_LIMIT)return 'Remaining daily room is protected for AI review and SMS';
 return null;
}

export async function readAllowance(db:PoolClient,workspaceId:string,settings:{monthly_limit_micros:number;alerts_enabled:boolean}):Promise<Allowance>{
 const row=(await db.query(`SELECT
 COALESCE(sum(reserved_micros) FILTER(WHERE month=date_trunc('month',now() AT TIME ZONE 'America/New_York')::date),0) monthly,
 COALESCE(sum(reserved_micros) FILTER(WHERE created_at>=date_trunc('day',now(),'America/New_York')),0) daily,
 COALESCE(sum(reserved_micros) FILTER(WHERE created_at>=date_trunc('day',now(),'America/New_York') AND kind='ai'),0) ai,
 COALESCE(sum(reserved_micros) FILTER(WHERE created_at>=date_trunc('day',now(),'America/New_York') AND kind='sms'),0) sms
 FROM intelligence_spend WHERE workspace_id=$1 AND (month=date_trunc('month',now() AT TIME ZONE 'America/New_York')::date OR created_at>=date_trunc('day',now(),'America/New_York'))`,[workspaceId])).rows[0];
 return {daily:Number(row.daily),monthly:Number(row.monthly),ai:Number(row.ai),sms:Number(row.sms),monthlyLimit:Number(settings.monthly_limit_micros),alertsEnabled:settings.alerts_enabled};
}
