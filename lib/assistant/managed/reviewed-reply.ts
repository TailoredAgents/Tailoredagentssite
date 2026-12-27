import 'server-only';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {getDatabasePool} from '@/lib/dashboard/db';
import {getMailReplyContext} from '@/lib/inbox/mail-provider';
import {AssistantError} from '../config';
import {emailOutcome} from '../email-contract';
import {requireScopes} from '../access';
import type {Principal} from '../oauth';
import {originVisible} from './origin';
import type {WorkScope} from './private-work';

export const reviewReply=z.object({text:z.string().trim().min(1).max(8000),attachPreviousFile:z.boolean()}).strict();
export type ReplyHistory={id:string;status:string;label:string};
const changed=()=>new AssistantError('reply_changed','The source or permission changed. Ask for a fresh reply.',409);
const prefix='managed-reply-';
export function managedKey(key:string){return key.startsWith(prefix);}

// Review IDs are generated in the worker transaction and never supplied by the model.
export async function previousReview(db:PoolClient,p:Principal,thread:string){
 requireScopes(p,['mail:send','conversations:read'],true);
 const row=(await db.query(`SELECT a.id,a.status,a.result FROM assistant_managed_turns t
  JOIN assistant_meeting_runs r ON r.turn_id=t.id
  JOIN assistant_actions a ON a.id::text=r.evidence#>>'{work,reviewId}' AND a.grant_id=t.grant_id
  WHERE t.thread_id=$1 AND t.grant_id=$2 AND a.user_id=$3 AND a.workspace_id=$4 AND a.tool='send_email'
  ORDER BY t.created_at DESC,t.id DESC LIMIT 1`,[thread,p.grantId,p.context.user.id,p.context.workspace.id])).rows[0];
 if(!row)return;
 // Intake holds the thread lock. A correction retires a pending review atomically.
 if(row.status==='awaiting_approval'){
  const cancelled=await db.query("UPDATE assistant_actions SET status='cancelled',error_code='superseded',updated_at=now() WHERE id=$1 AND status='awaiting_approval'",[row.id]);
  if(!cancelled.rowCount)throw changed();
  row.status='cancelled';
 }
 if(['outcome_unknown','succeeded','running'].includes(row.status)){
  const {checkInlineEmail}=await import('../inline-review');
  // Receipt lookup only. If Mail is unavailable preserve the last durable evidence.
  await checkInlineEmail(p.context,row.id).catch(()=>undefined);
  const {readAction}=await import('../actions');
  const saved=await readAction(p,row.id);
  row.status=saved.status;
  row.result=saved.result;
 }
 return {id:row.id,status:row.status,label:emailOutcome(row.status,row.result)} as ReplyHistory;
}

export async function reviewText(p:Principal,prior:ReplyHistory,db:Pick<PoolClient,'query'>=getDatabasePool()){
 const row=(await db.query(`SELECT input->>'text' body,status,result FROM assistant_actions
  WHERE id=$1 AND grant_id=$2 AND user_id=$3 AND workspace_id=$4 AND tool='send_email'`,
  [prior.id,p.grantId,p.context.user.id,p.context.workspace.id])).rows[0];
 if(!row||row.status!==prior.status||emailOutcome(row.status,row.result)!==prior.label)throw changed();
 return row.body as string;
}

export async function stageReply(db:PoolClient,p:Principal,turn:string,work:WorkScope,
 message:{id:string;from:string},proposal:z.infer<typeof reviewReply>){
 const {target,previousFile}=work;
 if(!target.reviewRef||!message.from.endsWith('@example.test')||proposal.attachPreviousFile&&!previousFile)throw changed();
 // Serialize competing chats and grants for the same mailbox and inbound message.
 await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',
  [JSON.stringify([target.workspace,target.mailboxId,target.threadId,message.id])]);
 const duplicate=await db.query(`SELECT 1 FROM assistant_actions WHERE workspace_id=$1 AND tool='send_email'
  AND input->>'mailboxId'=$2 AND input->>'threadId'=$3 AND input->>'replyToMessageId'=$4
  AND (status IN ('running','outcome_unknown','succeeded') OR (status='awaiting_approval' AND expires_at>now()))`,
  [target.workspace,target.mailboxId,target.threadId,message.id]);
 if(duplicate.rowCount)throw new AssistantError('reply_exists','Check the existing email review or send receipt before continuing.',409);
 const reply=await getMailReplyContext(p.context,target.mailboxId,target.threadId);
 if(reply.messageId!==message.id||reply.reply.to.length!==1||reply.reply.to[0]!==message.from||
    reply.reply.cc.length||reply.reply.bcc.length)throw changed();
 const {prepareAction}=await import('../actions');
 const action=await prepareAction(p,'send_email',{
  mailboxId:target.mailboxId,threadId:target.threadId,replyToMessageId:message.id,threadRevision:reply.revision,
  replyMode:'reply',to:message.from,subject:reply.subject,text:proposal.text,requestId:randomUUID(),
  attachments:proposal.attachPreviousFile?[previousFile]:[],
 },prefix+turn,db);
 return action.id;
}

// The normal email checks cover the envelope, draft and file hashes. A managed
// reply must also retain access to the original CRM, meeting and email evidence.
export async function requireReplyOrigin(p:Principal,id:string,key:string){
 if(!managedKey(key))return;
 const turn=z.uuid().parse(key.slice(prefix.length));
 if(process.env.TA_AGENT_MEETING_STOP==='true'||process.env.TA_AGENT_MEETING_ENABLED!=='true'||
  process.env.TA_AGENT_ANALYSIS_ENABLED!=='true'||process.env.ASSISTANT_CHAT_ENABLED==='false')throw changed();
 const bound=await getDatabasePool().query(`SELECT 1 FROM assistant_managed_turns t JOIN assistant_meeting_runs r ON r.turn_id=t.id
  WHERE t.id=$1 AND t.grant_id=$2 AND r.evidence#>>'{work,reviewId}'=$3 AND t.engine_state#>>'{brief,work,target,reviewRef}' IS NOT NULL`,
  [turn,p.grantId,id]);
 if(!bound.rowCount||!await originVisible(p.context,turn))throw changed();
}
