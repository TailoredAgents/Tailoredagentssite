import {selectedScope} from './thedoor';
import {doorScope} from './contract';
import { requesterDeclined } from './refusal';
import 'server-only';
import {randomUUID} from 'node:crypto';
import {getDatabasePool} from '@/lib/dashboard/db';
import {getTwilioConfiguration,TWILIO_MESSAGE_SID} from '@/lib/twilio/config';
import {createSms,fetchSms,TwilioProviderError} from '@/lib/twilio/provider';
import {TwilioWebhookError} from '@/lib/twilio/webhook';
import {transaction,reserve} from './service';
import {actionablePurposes,freshnessBlock,opportunityAlertText,urgentMinutes} from './freshness';

export async function runAlert(now=new Date()){
 if(selectedScope()===doorScope)return false;
 const config=getTwilioConfiguration();if(!config.enabled||!config.ready)return false;
 const pool=getDatabasePool();await pool.query("UPDATE intelligence_alerts SET status='unknown',error_code='send_unknown' WHERE status='sending' AND updated_at<now()-interval '2 minutes'");
 const job=await transaction(async db=>{
 const o=(await db.query(`SELECT o.*,s.recipient_user_id,s.recipient_phone FROM intelligence_opportunities o
 JOIN intelligence_settings s ON s.workspace_id=o.workspace_id AND s.enabled AND s.alerts_enabled
 JOIN workspaces w ON w.id=o.workspace_id AND w.status='active'
 JOIN workspace_memberships m ON m.workspace_id=o.workspace_id AND m.user_id=s.recipient_user_id AND m.status='active'
 JOIN sms_numbers n ON n.workspace_id=o.workspace_id AND n.account_sid=$1 AND n.phone=$2 AND n.status='active'
 WHERE NOT ${requesterDeclined} AND o.qualification_status='completed' AND o.score>=s.minimum_score AND o.qualification->>'category'<>'irrelevant' AND o.status IN ('new','reviewing')
 AND o.event_at BETWEEN $3::timestamptz-($4::int*interval '1 minute') AND $3::timestamptz
 AND o.qualification->'assessment'->>'postPurpose'=ANY($5::text[]) AND length(trim(o.draft))>0
 AND (o.qualification->'assessment'->>'sourceCommentId' IS NULL OR length(trim(o.qualification->>'suggestedComment'))>0)
 AND s.recipient_phone<>'' AND s.recipient_phone<>$2
 AND EXISTS(SELECT 1 FROM intelligence_sources g WHERE g.id=o.source_id AND g.workspace_id=o.workspace_id
   AND g.thedoor_approved_at IS NULL AND g.enabled AND (g.watch_opened_at IS NULL OR o.event_at>=g.watch_opened_at) AND g.coverage_hold IS NULL AND g.approval_ref IS NOT NULL AND g.approved_until>now())
 AND NOT EXISTS(SELECT 1 FROM intelligence_sales_events se WHERE se.workspace_id=o.workspace_id AND se.opportunity_id=o.id)
 AND NOT EXISTS(SELECT 1 FROM intelligence_alerts a WHERE a.opportunity_id=o.id)
 AND NOT EXISTS(SELECT 1 FROM crm_channel_preferences p WHERE p.workspace_id=o.workspace_id AND p.channel='sms' AND p.normalized_address=s.recipient_phone AND p.status='blocked')
 AND (SELECT count(*) FROM intelligence_alerts a WHERE a.workspace_id=o.workspace_id AND (a.created_at AT TIME ZONE 'America/New_York')::date=($3::timestamptz AT TIME ZONE 'America/New_York')::date)<5
 ORDER BY o.event_at DESC,o.score DESC,o.id LIMIT 1 FOR UPDATE OF o,s SKIP LOCKED`,[config.accountSid,config.phoneNumber,now.toISOString(),urgentMinutes,actionablePurposes])).rows[0];if(!o)return null;
 // The selecting statement may have started before another sender committed. With the
 // opportunity/settings locks now held, use a fresh snapshot before reserving or sending.
 const gate=(await db.query(`SELECT EXISTS(SELECT 1 FROM intelligence_alerts WHERE opportunity_id=$1) AS already,
 EXISTS (SELECT 1 FROM intelligence_opportunities o WHERE o.id=$1 AND ${requesterDeclined}) AS blocked,
 (SELECT count(*) FROM intelligence_alerts WHERE workspace_id=$2 AND (created_at AT TIME ZONE 'America/New_York')::date=($3::timestamptz AT TIME ZONE 'America/New_York')::date) AS today`,[o.id,o.workspace_id,now.toISOString()])).rows[0];
 if(gate.blocked||gate.already||Number(gate.today)>=5)return null;
 if(freshnessBlock(o,now.getTime()))return null;
 const text=opportunityAlertText(o,config.baseUrl,now.getTime());
 if(text.length>600)return null;
 const spend=await reserve(db,o.workspace_id,'sms',500000);if(!spend)return null;
 const id=randomUUID();await db.query(`INSERT INTO intelligence_alerts(id,workspace_id,opportunity_id,recipient_user_id,recipient_phone,status,body,account_sid,sender_phone,spend_id,
   event_at,event_discovered_at,reviewed_at) VALUES($1,$2,$3,$4,$5,'sending',$6,$7,$8,$9,$10,$11,$12)`,
   [id,o.workspace_id,o.id,o.recipient_user_id,o.recipient_phone,text,config.accountSid,config.phoneNumber,spend,o.event_at,o.event_discovered_at,o.reviewed_at]);return {id,phone:o.recipient_phone,text};
 });if(!job)return false;
 try{const r=await createSms({from:config.phoneNumber,to:job.phone,text:job.text,attemptId:job.id});if(r.accountSid!==config.accountSid||r.from!==config.phoneNumber||r.to!==job.phone)throw Error('identity');
 await pool.query(`UPDATE intelligence_alerts SET provider_sid=$2,status=$3,updated_at=now(),
   accepted_at=CASE WHEN $3 IN ('accepted','delivered') THEN COALESCE(accepted_at,now()) ELSE accepted_at END,
   delivered_at=CASE WHEN $3='delivered' THEN COALESCE(delivered_at,now()) ELSE delivered_at END
   WHERE id=$1 AND status IN ('sending','unknown') AND (provider_sid IS NULL OR provider_sid=$2)`,
   [job.id,r.sid,r.status==='delivered'?'delivered':['failed','undelivered'].includes(r.status)?'failed':'accepted']);
 }catch(e){await pool.query("UPDATE intelligence_alerts SET status=$2,error_code='send_unconfirmed',updated_at=now() WHERE id=$1 AND status='sending'",[job.id,e instanceof TwilioProviderError&&e.outcome==='rejected'?'failed':'unknown']);}return true;
}
/** The shared route verifies the Twilio signature before dispatching here. */
export async function receiveIntelligenceAlertStatus(id:string,p:Record<string,string>){
 const pool=getDatabasePool(),a=(await pool.query('SELECT * FROM intelligence_alerts WHERE id=$1',[id])).rows[0];if(!a)return false;
 const sid=p.MessageSid||p.SmsSid,status=p.MessageStatus||p.SmsStatus;
 if(!TWILIO_MESSAGE_SID.test(sid??'')||!['accepted','queued','sending','sent','delivered','undelivered','failed'].includes(status))throw new TwilioWebhookError(400,'invalid_alert_status');
 if(a.account_sid!==p.AccountSid||a.provider_sid&&a.provider_sid!==sid||!['sending','unknown','accepted','delivered','failed'].includes(a.status))throw new TwilioWebhookError(403,'alert_identity_mismatch');
 const identity=p.From&&p.To?{from:p.From,to:p.To,accountSid:p.AccountSid}:await fetchSms(sid);
 if(identity.accountSid!==a.account_sid||identity.from!==a.sender_phone||identity.to!==a.recipient_phone)throw new TwilioWebhookError(403,'alert_identity_mismatch');
 await pool.query(`UPDATE intelligence_alerts SET provider_sid=$2,status=$3,updated_at=now(),
   accepted_at=CASE WHEN $3 IN ('accepted','delivered') THEN COALESCE(accepted_at,now()) ELSE accepted_at END,
   delivered_at=CASE WHEN $3='delivered' THEN COALESCE(delivered_at,now()) ELSE delivered_at END
   WHERE id=$1 AND status IN ('sending','unknown','accepted') AND (provider_sid IS NULL OR provider_sid=$2)`,
   [id,sid,status==='delivered'?'delivered':['failed','undelivered'].includes(status)?'failed':'accepted']);return true;
}
