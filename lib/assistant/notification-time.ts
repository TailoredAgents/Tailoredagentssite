import 'server-only';
import type {Pool} from 'pg';

// Compare employee-local wall time. Start is inclusive, end is exclusive.
// Equal endpoints disable quiet hours. Use the statement clock even in a transaction.
const localTime='(statement_timestamp() AT TIME ZONE p.timezone)::time';
export const outsideQuietHours=`(CASE
 WHEN p.quiet_start=p.quiet_end THEN true
 WHEN p.quiet_start<p.quiet_end THEN ${localTime}<p.quiet_start OR ${localTime}>=p.quiet_end
 ELSE ${localTime}>=p.quiet_end AND ${localTime}<p.quiet_start END)`;

// If the quiet interval began while checking access, release only this unsent
// claim. The normal selector can pick it up after quiet hours if still relevant.
export async function deliveryTimeAllowed(pool:Pool,attempt:string){
 const result=await pool.query(`WITH pending AS (
  SELECT d.id,${outsideQuietHours} allowed FROM assistant_notification_deliveries d
  JOIN assistant_employee_notifications n ON n.id=d.notification_id
  JOIN assistant_notification_preferences p ON p.user_id=n.user_id AND p.workspace_id=n.workspace_id
  WHERE d.id=$1 AND d.status='sending' FOR UPDATE OF d
 ), deferred AS (
  DELETE FROM assistant_notification_deliveries d USING pending
  WHERE d.id=pending.id AND NOT pending.allowed
 ) SELECT allowed FROM pending`,[attempt]);
 return result.rows[0]?.allowed===true;
}
