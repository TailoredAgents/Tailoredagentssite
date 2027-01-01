import "server-only";
import type {PoolClient} from "pg";
export async function currentOutreachDraft(db:PoolClient,ws:string,member:string,user:string,expected:string,phone?:string){
  const m=(await db.query(`SELECT xmin::text AS revision FROM outreach_members WHERE workspace_id=$1 AND id=$2
    AND outcome IS DISTINCT FROM 'Do not contact' AND (assigned_user_id IS NULL OR assigned_user_id=$3) FOR SHARE`,[ws,member,user])).rows[0];
  if(!m)return false;
  const slots=(await db.query(`SELECT id,xmin::text AS version,outreach_phone FROM booking_slots WHERE workspace_id=$1 AND outreach_member_id=$2
    AND status='booked' AND ends_at>now() FOR SHARE`,[ws,member])).rows;
  if(!slots.length)return expected===m.revision;
  const s=slots[0];
  return slots.length===1 && (!phone||phone===s.outreach_phone) && expected===[m.revision,s.id,s.version].join(":");
}
