import type {PoolClient} from 'pg';
import {getTwilioConfiguration} from '@/lib/twilio/config';
import {alertText} from './contract';
import {allowanceDecision,REVIEW_PROTECTION,ALERT_PROTECTION,type Allowance} from './allowance';

type Settings={enabled:boolean;alerts_enabled:boolean;minimum_score:number};
type Gate={block:string|null;today:number;budget:string|null;enabledSources:string[];baseUrl:string};
type AlertOpportunity={id:string;source_id:string;qualification_status:string;qualification:{category:string;title:string}|null;score:number|null;status:string;created_at:string|Date;draft:string;post_url:string;alert_status:string|null};
export function explainAlert(o:AlertOpportunity,gate:Gate,s:Settings,now=Date.now()){
 if(o.alert_status)return `SMS ${o.alert_status}${o.alert_status==='unknown'?' — delivery is uncertain; no automatic resend':''}`;
 if(o.qualification_status==='failed')return 'AI review failed; no score is ready for alerts';
 if(o.qualification_status!=='completed')return 'Waiting for AI review';
 if(o.qualification?.category==='irrelevant')return 'AI marked this post irrelevant';
 if(o.score===null||o.score<s.minimum_score)return `Below the saved ${s.minimum_score} priority threshold`;
 if(!['new','reviewing'].includes(o.status))return 'Already handled or dismissed';
 if(new Date(o.created_at).getTime()<=now-86400000)return 'Imported over 24 hours ago; kept for review without a late alert';
 if(!gate.enabledSources.includes(o.source_id))return 'This group is paused';
 if(gate.block)return gate.block;
 if(gate.today>=5)return 'Five-alert daily limit reached (Eastern time)';
 if(alertText(o.qualification?.title||'',o.draft,o.post_url,`${gate.baseUrl}/dashboard/intelligence?opportunity=${o.id}`).length>600)return 'Alert text exceeds the supported message length';
 if(gate.budget)return gate.budget;
 return 'Eligible now; waiting for the next worker pass (not yet sent)';
}
const iso=(value:unknown)=>value?new Date(value as string).toISOString():null;
const numberFields=<K extends string>(row:Record<string,unknown>,keys:K[])=>Object.fromEntries(keys.map(k=>[k,Number(row[k]??0)])) as Record<K,number>;

export async function readHealth(db:PoolClient,ws:string,saved:Record<string,unknown>|undefined,s:Settings,allowance:Allowance){
 const config=getTwilioConfiguration();
 const recipient=(await db.query(`SELECT
 EXISTS(SELECT 1 FROM workspace_memberships WHERE workspace_id=$1 AND user_id=$2 AND status='active') member,
 EXISTS(SELECT 1 FROM sms_numbers WHERE workspace_id=$1 AND account_sid=$3 AND phone=$4 AND status='active') line,
 EXISTS(SELECT 1 FROM crm_channel_preferences WHERE workspace_id=$1 AND channel='sms' AND normalized_address=$5 AND status='blocked') blocked,
 (SELECT count(*) FROM intelligence_alerts WHERE workspace_id=$1 AND created_at>=date_trunc('day',now(),'America/New_York')) today`,[ws,saved?.recipient_user_id??null,config.accountSid??'',config.phoneNumber??'',saved?.recipient_phone??''])).rows[0];
 const enabledSources=(await db.query('SELECT id FROM intelligence_sources WHERE workspace_id=$1 AND enabled',[ws])).rows.map(r=>r.id as string);
 const workerOn=process.env.LEAD_INTELLIGENCE_ENABLED==='true';
 const alertGate:Gate={today:Number(recipient.today),budget:allowanceDecision(allowance,'sms',500000),enabledSources,baseUrl:config.baseUrl,
 block:!workerOn?'Server worker switch is off':!s.enabled?'Collection and processing are paused':!s.alerts_enabled?'SMS alerts are switched off':!config.enabled||!config.ready?'Twilio sending is not ready':!saved?.recipient_phone||saved.recipient_phone===config.phoneNumber?'Receiving mobile number needs configuration':!recipient.member?'Receiving teammate is not active':!recipient.line?'Business sending number is not active in this workspace':recipient.blocked?'SMS to the receiving number is blocked':null};
 const totals=(await db.query(`SELECT count(*) total,
 count(*) FILTER(WHERE qualification_status='pending') pending,
 count(*) FILTER(WHERE qualification_status='working') working,
 count(*) FILTER(WHERE qualification_status='failed') failed,
 count(*) FILTER(WHERE qualification_status='completed' AND qualification->>'category'='irrelevant') rejected,
 count(*) FILTER(WHERE qualification_status='completed' AND qualification->>'category'<>'irrelevant') relevant,
 count(*) FILTER(WHERE qualification_status='completed' AND qualification->>'category'<>'irrelevant' AND score>=$2) matches,
 count(*) FILTER(WHERE status='replied') replied,count(*) FILTER(WHERE status='converted') converted
 FROM intelligence_opportunities WHERE workspace_id=$1`,[ws,s.minimum_score])).rows[0];
 const groups=(await db.query(`SELECT g.id,g.name,g.enabled,
 (SELECT max(r.created_at) FROM intelligence_runs r WHERE r.workspace_id=g.workspace_id AND r.source_snapshot @> jsonb_build_array(jsonb_build_object('id',g.id::text))) last_attempt,
 (SELECT max(r.updated_at) FROM intelligence_runs r WHERE r.workspace_id=g.workspace_id AND r.status='completed' AND r.source_snapshot @> jsonb_build_array(jsonb_build_object('id',g.id::text))) last_completed,
 COALESCE(sc.scans,0) measured_scans,COALESCE(sc.returned,0) returned,COALESCE(sc.new_posts,0) new_posts,COALESCE(sc.duplicates,0) duplicates,
 COALESCE(sc.rejected_rows,0) rejected_rows,COALESCE(sc.skipped,0) skipped,
 COALESCE(q.total,0) total,COALESCE(q.relevant,0) relevant,COALESCE(q.matches,0) matches,COALESCE(q.rejected,0) rejected,COALESCE(q.failed,0) failed,COALESCE(q.pending,0) pending,
 COALESCE(q.replied,0) replied,COALESCE(q.converted,0) converted
 FROM intelligence_sources g
 LEFT JOIN LATERAL(SELECT count(*) scans,sum(x.returned) returned,sum(x.new_posts) new_posts,sum(x.duplicate_posts) duplicates,sum(x.rejected) rejected_rows,sum(x.skipped) skipped
 FROM intelligence_run_sources x JOIN intelligence_runs r ON r.id=x.run_id AND r.workspace_id=g.workspace_id WHERE x.source_id=g.id AND r.created_at>=now()-interval '7 days') sc ON true
 LEFT JOIN LATERAL(SELECT count(*) total,
 count(*) FILTER(WHERE qualification_status='completed' AND qualification->>'category'<>'irrelevant') relevant,
 count(*) FILTER(WHERE qualification_status='completed' AND qualification->>'category'<>'irrelevant' AND score>=$2) matches,
 count(*) FILTER(WHERE qualification_status='completed' AND qualification->>'category'='irrelevant') rejected,
 count(*) FILTER(WHERE qualification_status='failed') failed,count(*) FILTER(WHERE qualification_status IN ('pending','working')) pending,
 count(*) FILTER(WHERE status='replied') replied,count(*) FILTER(WHERE status='converted') converted
 FROM intelligence_opportunities o WHERE o.workspace_id=g.workspace_id AND o.source_id=g.id AND o.created_at>=now()-interval '7 days') q ON true
 WHERE g.workspace_id=$1 ORDER BY g.name,g.id`,[ws,s.minimum_score])).rows.map(r=>({id:r.id as string,name:r.name as string,enabled:r.enabled as boolean,lastAttempt:iso(r.last_attempt),lastCompleted:iso(r.last_completed),...numberFields(r,['measured_scans','returned','new_posts','duplicates','rejected_rows','skipped','total','relevant','matches','rejected','failed','pending','replied','converted'])}));
 const runs=(await db.query(`SELECT r.id,r.status,r.created_at,r.updated_at,r.error_code,r.imported,r.new_posts,r.duplicate_posts,
 sp.actual_micros,sp.reserved_micros,
 (SELECT jsonb_agg(jsonb_build_object('name',g.name,'returned',x.returned,'new',x.new_posts,'duplicates',x.duplicate_posts,'rejected',x.rejected,'skipped',x.skipped) ORDER BY g.name) FROM intelligence_run_sources x JOIN intelligence_sources g ON g.id=x.source_id AND g.workspace_id=r.workspace_id WHERE x.run_id=r.id) groups
 FROM intelligence_runs r JOIN intelligence_spend sp ON sp.id=r.spend_id AND sp.workspace_id=r.workspace_id WHERE r.workspace_id=$1 ORDER BY r.created_at DESC,r.id LIMIT 12`,[ws])).rows.map(r=>({id:r.id as string,status:r.status as string,createdAt:iso(r.created_at)!,finishedAt:iso(r.updated_at),error:r.error_code as string|null,imported:Number(r.imported),newPosts:r.new_posts as number|null,duplicates:r.duplicate_posts as number|null,cost:r.actual_micros===null?null:Number(r.actual_micros)/1e6,held:Number(r.reserved_micros)/1e6,groups:(r.groups??[]) as {name:string;returned:number;new:number;duplicates:number;rejected:number;skipped:number}[]}));
 const active=runs.find(r=>['starting','running','importing','unknown'].includes(r.status));
 const alerts=(await db.query(`SELECT a.status,count(*) count FROM intelligence_alerts a WHERE a.workspace_id=$1 AND a.created_at>=now()-interval '7 days' GROUP BY a.status`,[ws])).rows.map(r=>({status:r.status as string,count:Number(r.count)}));
 return {alertGate,public:{asOf:new Date().toISOString(),lastWorkerAt:iso(saved?.last_worker_at),lastCollectionCheck:iso(saved?.collection_checked_at),lastCollectionBlock:(saved?.collection_block_reason??null) as string|null,nextRunAt:iso(saved?.next_run_at),
 collectionBlock:!workerOn?'Server worker switch is off':!s.enabled?'Collection is paused':!process.env.APIFY_API_TOKEN?.trim()?'Apify key is missing':!enabledSources.length?'No public groups are enabled':active?active.status==='unknown'?'Previous scan start is uncertain; another paid scan is held':`Current scan: ${active.status}`:allowanceDecision(allowance,'collection',500000),
 reviewBlock:!workerOn?'Server worker switch is off':!s.enabled?'Processing is paused':!process.env.OPENAI_API_KEY?.trim()?'OpenAI key is missing':allowanceDecision(allowance,'ai',10000),
 alertBlock:alertGate.block||(alertGate.today>=5?'Five-alert daily limit reached (Eastern time)':alertGate.budget),alertsToday:alertGate.today,
 protectedReview:Math.max(0,REVIEW_PROTECTION-allowance.ai)/1e6,protectedAlerts:s.alerts_enabled?Math.max(0,ALERT_PROTECTION-allowance.sms)/1e6:0,
 totals:numberFields(totals,['total','pending','working','failed','relevant','rejected','matches','replied','converted']),groups,runs,alerts}};
}
