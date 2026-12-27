import {routineDocumentVisible, type VisionOrigin} from '@/lib/assistant/routine-document-access';
import 'server-only';
import type {DashboardContext} from '@/lib/dashboard/data';
import {getDatabasePool} from '@/lib/dashboard/db';
import {originVisible} from '@/lib/assistant/managed/origin';

// Callers authenticate current Mail access first. Generated replies also require
// their original sources. A receipt cannot turn a withdrawn draft back into text.
export async function privateDraft(context:DashboardContext,mailboxId:string,threadId=''){
 const row=(await getDatabasePool().query<{
  id:string;text:string;to:string;subject:string;replyToMessageId:string|null;updated_at:Date;managed_turn_id:string|null;vision_sources:VisionOrigin[]|null;
 }>(`SELECT id,body AS text,recipient AS "to",subject,reply_to_message_id AS "replyToMessageId",updated_at,managed_turn_id,vision_sources
  FROM inbox_drafts WHERE workspace_id=$1 AND mailbox_id=$2 AND thread_key=$3 AND author_user_id=$4
  AND updated_at>now()-interval '90 days'`,[context.workspace.id,mailboxId,threadId,context.user.id])).rows[0];
 if(!row||row.managed_turn_id&&!await originVisible(context,row.managed_turn_id))return null;
 if(row.vision_sources&&(!row.vision_sources.length||!await routineDocumentVisible(context,row.vision_sources)))return null;
 const {id,text,to,subject,replyToMessageId,updated_at}=row;
 return {id,text,to,subject,replyToMessageId,updatedAt:updated_at.toISOString()};
}
