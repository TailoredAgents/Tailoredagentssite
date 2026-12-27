import 'server-only';
import type {DashboardContext} from '@/lib/dashboard/data';
import {getDatabasePool} from '@/lib/dashboard/db';
import {principal} from '../oauth';

// An authenticated device can reopen an owner's work only while its original authority
// and pinned sources remain valid. Never treat a missing turn as an ordinary upload.
export async function originVisible(c:DashboardContext,turnId:string){
 try{
  const row=(await getDatabasePool().query(`SELECT t.engine_state->'brief' brief,g.*
   FROM assistant_managed_turns t JOIN assistant_chat_threads h ON h.id=t.thread_id
   JOIN assistant_grants g ON g.id=t.grant_id AND g.user_id=h.user_id AND g.workspace_id=h.workspace_id
   WHERE t.id=$1 AND h.workspace_id=$2 AND h.user_id=$3 AND t.status='completed'`,
   [turnId,c.workspace.id,c.user.id])).rows[0];
  if(!row?.brief?.work)return false;
  const p=await principal(row);
  const {readCollection}=await import('./meeting');
  await readCollection(p,row.brief,true);
  return true;
 }catch{return false;}
}
