import "server-only";
import {z} from "zod";
import type {DashboardContext} from "@/lib/dashboard/data";
import {getDatabasePool} from "@/lib/dashboard/db";
import {authorizeSales} from "@/lib/sales/data";
import {getVoiceConfiguration} from "@/lib/voice-provider/config";

export type Entry={
  resultId?:string; name:string; list:string; at:string; kind:"call"|"callback"|"booking"|"manual";
  status:string|null; answered:boolean; seconds:number|null; outcome:string|null; role:string|null;
  booked:boolean; cancelled:boolean; internal:boolean; business:string|null; member:string; result:string|null;
};

export async function performanceReport(c:DashboardContext,input:unknown){
  await authorizeSales(c);
  const {start,end,list}=z.object({start:z.iso.date(),end:z.iso.date(),list:z.uuid().optional()}).parse(input);
  if(end<start || Date.parse(end)-Date.parse(start)>365*86400000)throw Error("Invalid reporting range");
  const v=getVoiceConfiguration();
  // Manual outcomes and bookings are independent events. Conversion uses only
  // a wrap linked to a verified dial, grouped by the dial's Eastern day.
  const rows=(await getDatabasePool().query<Entry>(`
    WITH scoped AS (
      SELECT a.*,m.business_id,m.details,l.name AS list,
        coalesce(a.prospect_started,a.occurred_at) AS event_time
      FROM outreach_attempts a JOIN outreach_members m ON m.id=a.member_id
      JOIN outreach_lists l ON l.id=m.list_id AND l.workspace_id=m.workspace_id
      WHERE m.workspace_id=$1 AND a.actor_user_id=$2 AND a.tracking_started
        AND ($3::uuid IS NULL OR l.id=$3)
    ), events AS (
      SELECT a.*, e.kind,e.at FROM scoped a CROSS JOIN LATERAL (VALUES
        ('call',CASE WHEN a.call_id IS NOT NULL THEN event_time END),
        ('callback',a.callback_due),
        ('booking',CASE WHEN event_key LIKE 'book:%' THEN occurred_at END),
        ('manual',CASE WHEN event_key LIKE 'wrap:%' AND source_call_id IS NULL AND NOT internal_test THEN occurred_at END)
      ) e(kind,at)
      WHERE e.at >= ($4::date::timestamp AT TIME ZONE 'America/New_York')
        AND e.at < (($5::date + 1)::timestamp AT TIME ZONE 'America/New_York')
    )
    SELECT coalesce(nullif(a.details->>'businessName',''),a.details->>'contactName','Contact') AS name,
      r.id AS "resultId",a.list,a.member_id AS member,a.business_id AS business,a.kind,to_char(a.at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at,
      a.prospect_status AS status,a.prospect_answered IS NOT NULL AS answered,a.prospect_seconds AS seconds,
      coalesce(r.outcome,a.outcome) AS outcome,r.answered_by AS role,
      b.status='booked' AS booked,b.status='cancelled' AS cancelled,
      coalesce(r.internal_test,a.internal_test) AS internal,
      CASE WHEN a.kind='callback' THEN CASE
        WHEN f.first_dial<=a.callback_due THEN 'On time'
        WHEN f.first_dial IS NOT NULL THEN 'Late'
        WHEN EXISTS(SELECT FROM outreach_attempts n WHERE n.member_id=a.member_id AND n.occurred_at>a.occurred_at
          AND n.occurred_at<a.callback_due AND (n.event_key LIKE 'wrap:%' OR n.event_key LIKE 'book:%')) THEN 'Replaced'
        WHEN a.callback_due>now() THEN 'Upcoming' ELSE 'Overdue' END END AS result
    FROM events a
    LEFT JOIN outreach_attempts r ON r.source_call_id=a.call_id AND r.member_id=a.member_id AND r.actor_user_id=$2
    LEFT JOIN booking_slots b ON b.workspace_id=$1 AND b.outreach_member_id=a.member_id
      AND (b.id=r.booking_id OR (a.kind='booking' AND b.id=a.booking_id))
    LEFT JOIN LATERAL (SELECT min(n.prospect_started) AS first_dial FROM outreach_attempts n
      WHERE n.follows_up=a.id AND NOT EXISTS(SELECT FROM outreach_attempts test WHERE test.source_call_id=n.call_id AND test.internal_test)) f ON true
    WHERE coalesce(a.call_id,a.source_call_id) IS NULL OR EXISTS(
      SELECT FROM voice_calls vc JOIN voice_lines vl ON vl.id=vc.line_id AND vl.workspace_id=vc.workspace_id
      JOIN voice_conversations t ON t.id=vc.voice_conversation_id AND t.deleted_at IS NULL
      JOIN voice_line_grants g ON g.workspace_id=vl.workspace_id AND g.line_id=vl.id AND g.user_id=$2 AND g.can_read
      WHERE vc.id=coalesce(a.call_id,a.source_call_id) AND vc.workspace_id=$1 AND vc.actor_user_id=$2
        AND vc.direction='outbound' AND vl.account_sid=$6 AND vl.phone=$7)
    ORDER BY a.at DESC,a.id LIMIT 10001
  `,[c.workspace.id,c.user.id,list,start,end,v.webhookReady?v.accountSid:null,v.phoneNumber])).rows;
  if(rows.length>10000)throw Error("Narrow the date range");
  return {rows,asOf:new Date().toISOString()};
}
