import "server-only";
import type { DashboardContext } from "@/lib/dashboard/data";
import { getDatabasePool } from "@/lib/dashboard/db";
import { getTwilioConfiguration } from "@/lib/twilio/config";
import { getVoiceConfiguration } from "@/lib/voice-provider/config";
import { requireSmsNumber,readPrivateSmsDraft } from "@/lib/sms/data";
import { lineAccess,readCalls } from "@/lib/voice/data";
import type { SmsNumber } from "@/lib/sms/types";

export async function channelHistory(c: DashboardContext, memberId: string, phones:string[]) {
  const db=getDatabasePool(),ws=c.workspace.id,user=c.user.id;
  const sms=getTwilioConfiguration(),voice=getVoiceConfiguration();
  const args=[ws,user,sms.accountSid,sms.phoneNumber];
  const line=sms.ready ? (await db.query(`SELECT n.id FROM sms_numbers n JOIN sms_number_grants g ON g.number_id=n.id AND g.workspace_id=n.workspace_id
    WHERE n.workspace_id=$1 AND g.user_id=$2 AND n.account_sid=$3 AND n.phone=$4`,args)).rows[0] : null;
  let number:SmsNumber|null=null;
  if(line){
    const n=await requireSmsNumber(c,line.id);
    number={id:n.id,label:"Business SMS",phone:n.phone,status:n.status,canSend:n.canSend,sendUnavailableReason:n.sendUnavailableReason};
  }
  const messages=number ? (await db.query<{id:string;phone:string;thread:string;text:string;direction:string;status:string;at:string}>(`
    SELECT m.id,c.remote_phone AS phone,c.id AS thread,CASE WHEN m.body_removed_at IS NULL AND m.body_expires_at>now() THEN m.body ELSE '[Expired message]' END AS text,
      m.direction,m.status,m.created_at::text AS at FROM sms_conversations c JOIN sms_messages m ON m.conversation_id=c.id AND m.workspace_id=c.workspace_id
      JOIN sms_number_grants g ON g.number_id=c.number_id AND g.workspace_id=c.workspace_id AND g.user_id=$4
      WHERE c.workspace_id=$1 AND c.number_id=$2 AND c.remote_phone=ANY($3) AND c.deleted_at IS NULL ORDER BY m.created_at DESC,m.id DESC LIMIT 50`,[ws,number.id,phones,user])).rows : [];
  const threads=[...new Set(messages.map(m=>m.thread))];
  const drafts=Object.fromEntries(await Promise.all(threads.map(async id=>[id,await readPrivateSmsDraft(c,number!.id,id)] as const)));
  const voiceLine=voice.webhookReady ? (await db.query(`SELECT l.id FROM voice_lines l JOIN voice_line_grants g ON g.line_id=l.id AND g.workspace_id=l.workspace_id
    WHERE l.workspace_id=$1 AND g.user_id=$2 AND l.account_sid=$3 AND l.phone=$4 AND g.can_read`,[ws,user,voice.accountSid,voice.phoneNumber])).rows[0] : null;
  const calls=[];
  const pending:{id:string;phone:string;at:string;unanswered:boolean}[]=[];
  if(voiceLine){
    const access=await lineAccess(db,c,voiceLine.id);
    pending.push(...(await db.query(`SELECT v.id,a.phone,a.occurred_at::text AS at,
      a.prospect_answered IS NULL AND a.prospect_status IN ('no-answer','busy') AS unanswered FROM outreach_attempts a
      JOIN voice_calls v ON v.id=a.call_id JOIN voice_conversations t ON t.id=v.voice_conversation_id
      WHERE a.member_id=$1 AND v.workspace_id=$2 AND v.actor_user_id=$3 AND v.line_id=$4 AND t.deleted_at IS NULL
      AND a.prospect_started IS NOT NULL AND v.ended_at IS NOT NULL AND a.occurred_at>now()-interval '24 hours'
      AND NOT EXISTS (SELECT FROM outreach_attempts r WHERE r.source_call_id=v.id)
      ORDER BY a.occurred_at DESC LIMIT 10`,[memberId,ws,user,voiceLine.id])).rows);
    const ids=await db.query(`SELECT v.id FROM voice_calls v JOIN voice_conversations t ON t.id=v.voice_conversation_id
      LEFT JOIN outreach_attempts a ON a.call_id=v.id WHERE v.workspace_id=$1 AND v.line_id=$2 AND t.deleted_at IS NULL
      AND (a.member_id=$3 OR (a.id IS NULL AND t.remote_phone=ANY($4))) ORDER BY v.created_at DESC LIMIT 20`,[ws,voiceLine.id,memberId,phones]);
    calls.push(...await readCalls(db,ws,ids.rows.map(r=>r.id),access.role!=="viewer" && access.row.can_manage_voicemail));
  }
  const blocks=(await db.query<{phone:string;channel:string}>("SELECT normalized_address AS phone,channel FROM crm_channel_preferences WHERE workspace_id=$1 AND normalized_address=ANY($2) AND status='blocked'",[ws,phones])).rows;
  const notes=(await db.query<{id:string;outcome:string;note:string;phone:string;at:string;actor:string}>(`SELECT a.id,a.outcome,a.note,a.phone,a.occurred_at::text AS at,u.name AS actor
    FROM outreach_attempts a JOIN outreach_members m ON m.id=a.member_id LEFT JOIN "user" u ON u.id=a.actor_user_id WHERE a.member_id=$1 AND m.workspace_id=$2 AND a.outcome IS NOT NULL ORDER BY a.occurred_at DESC LIMIT 30`,[memberId,ws])).rows;
  return {number,messages,drafts,calls,blocks,notes,user,pending};
}
