import type {PoolClient} from 'pg';

export const budgetWorkspace='00000000-0000-4000-8000-000000000001';
export const expandedLimits={daily:12_000_000,monthly:250_000_000} as const;
export const DAILY_LIMIT = 1_500_000;
export const REVIEW_PROTECTION = 250_000;
export const ALERT_PROTECTION = 500_000;
export type PaidLane = 'collection' | 'ai' | 'sms';
export type Allowance = {daily:number;monthly:number;ai:number;sms:number;monthlyLimit:number;alertsEnabled:boolean;dailyLimit?:number};

// One owner-approved exception for the TA workspace. Eastern midnight ends it
// even for a transaction that waited on the settings lock. Never use client time.
export function dailyLimitFor(workspace:string,reviewed:boolean,sms:boolean,transactionAt:Date,wall:Date) {
 const start=Date.parse('2026-12-30T18:24:05-05:00');
 const end=Date.parse('2026-12-31T00:00:00-05:00');
 return workspace===budgetWorkspace && reviewed && !sms &&
   transactionAt.getTime()>=start && wall.getTime()>=transactionAt.getTime() && wall.getTime()<end
   ? 3_000_000 : DAILY_LIMIT;
}

export function protectedRoom(a:Allowance,kind:PaidLane) {
 return (kind==='collection'?Math.max(0,REVIEW_PROTECTION-a.ai):0)
   +(kind!=='sms'&&a.alertsEnabled?Math.max(0,ALERT_PROTECTION-a.sms):0);
}

// The larger option also keeps review room when the month binds first.
// Existing smaller pilot budgets retain their original monthly behavior.
export function monthlyProtection(a:Allowance,kind:PaidLane) {
 return a.monthlyLimit===expandedLimits.monthly?protectedRoom(a,kind):0;
}

/** Protection is unspent room inside the existing cap, never a charge or extra allowance. */
export function allowanceDecision(a:Allowance,kind:PaidLane,amount:number) {
 const protection=protectedRoom(a,kind);
 if(!Number.isSafeInteger(amount)||amount<=0)return 'Invalid reservation';
 if(a.monthly+amount>a.monthlyLimit)return 'Monthly allowance is committed';
 const limit=a.dailyLimit??DAILY_LIMIT;
 if(a.daily+amount>limit)return 'Daily allowance is committed';
 if(a.monthly+amount+monthlyProtection(a,kind)>a.monthlyLimit)return 'Remaining monthly room is protected for AI review and SMS';
 if(a.daily+amount+protection>limit)return 'Remaining daily room is protected for AI review and SMS';
 return null;
}

export async function readAllowance(db:PoolClient,workspaceId:string,settings:{monthly_limit_micros:number;alerts_enabled:boolean;pilot_reviewed_at?:Date|null;adaptive?:boolean;expanded_budget?:boolean}){
 const row=(await db.query(`SELECT
 now() AS transaction_at, clock_timestamp() AS wall_at,
 COALESCE(sum(actual_micros) FILTER(WHERE month=date_trunc('month',now() AT TIME ZONE 'America/New_York')::date),0) confirmed,
 COALESCE(sum(reserved_micros) FILTER(WHERE actual_micros IS NULL AND month=date_trunc('month',now() AT TIME ZONE 'America/New_York')::date),0) pending,
 COALESCE(sum(reserved_micros) FILTER(WHERE month=date_trunc('month',now() AT TIME ZONE 'America/New_York')::date),0) monthly,
 COALESCE(sum(reserved_micros) FILTER(WHERE created_at>=date_trunc('day',now(),'America/New_York')),0) daily,
 COALESCE(sum(reserved_micros) FILTER(WHERE created_at>=date_trunc('day',now(),'America/New_York') AND kind='ai'),0) ai,
 COALESCE(sum(reserved_micros) FILTER(WHERE created_at>=date_trunc('day',now(),'America/New_York') AND kind='sms'),0) sms
 FROM intelligence_spend WHERE workspace_id=$1 AND (month=date_trunc('month',now() AT TIME ZONE 'America/New_York')::date OR created_at>=date_trunc('day',now(),'America/New_York'))`,[workspaceId])).rows[0];
 const expanded=workspaceId===budgetWorkspace && settings.expanded_budget===true &&
   settings.adaptive && settings.pilot_reviewed_at && !settings.alerts_enabled && Number(settings.monthly_limit_micros)===50_000_000;
 return {confirmed:Number(row.confirmed),pending:Number(row.pending),daily:Number(row.daily),monthly:Number(row.monthly),ai:Number(row.ai),sms:Number(row.sms),monthlyLimit:expanded?expandedLimits.monthly:Number(settings.monthly_limit_micros),alertsEnabled:settings.alerts_enabled,
   dailyLimit:expanded?expandedLimits.daily:dailyLimitFor(workspaceId,!!settings.pilot_reviewed_at,settings.alerts_enabled,row.transaction_at,row.wall_at)};
}
