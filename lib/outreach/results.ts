import {z} from "zod";
import type {PoolClient} from "pg";
import type {DashboardContext} from "@/lib/dashboard/data";
import {lineAccess} from "@/lib/voice/data";

export const linkSchema=z.object({
  callId:z.uuid().optional(),
  answeredBy:z.enum(["Staff","Owner","Decision-maker","Unknown"]).optional(),
  internal:z.boolean().optional(),
});

// Both callers already hold the member lock. Reject stale, foreign and duplicate links.
export async function checkCall(db:PoolClient,c:DashboardContext,member:string,phone:string,callId?:string) {
  if(!callId)return true;
  const row=(await db.query(`SELECT v.line_id FROM outreach_attempts a
    JOIN voice_calls v ON v.id=a.call_id AND v.actor_user_id=a.actor_user_id
    WHERE v.workspace_id=$1 AND a.member_id=$2 AND v.actor_user_id=$3 AND a.call_id=$4
      AND a.tracking_started AND a.phone=$5 AND v.to_phone=$5 AND v.direction='outbound'
      AND NOT EXISTS(SELECT FROM outreach_attempts r WHERE r.source_call_id=v.id)
    FOR SHARE OF v`,[c.workspace.id,member,c.user.id,callId,phone])).rows[0];
  if(!row)return false;
  await lineAccess(db,c,row.line_id);
  return true;
}

export function respondent(outcome:string,role?:string){
  if(["No answer","Wrong number","Voicemail"].includes(outcome))return null;
  return role || (outcome==="Reached owner"?"Owner":outcome==="Reached staff"?"Staff":"Unknown");
}
