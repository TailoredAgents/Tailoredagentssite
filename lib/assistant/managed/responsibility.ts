import 'server-only';
import {createHash,randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {getDatabasePool} from '@/lib/dashboard/db';
import type {DashboardContext} from '@/lib/dashboard/data';
import {InboxAccessError,requireInboxMailbox} from '@/lib/inbox/data';
import {extractDocument} from '../document-processing';
import {downloadMailAttachment,getMailThread,MailProviderError} from '@/lib/inbox/mail-provider';
import {asAssistant,requireScopes} from '../access';
import {AssistantError} from '../config';
import {principal,type Principal} from '../oauth';
import {timezoneSchema} from '../routine-contract';
import {commitment,type Commitment} from './commitments';
import type {RecordView} from './analysis';

const config=z.array(z.object({
 workspace:z.uuid(),employee:z.string(),timezone:timezoneSchema,mailbox:z.string().min(1),thread:z.string().min(1),
 attachments:z.array(z.object({messageId:z.string().min(1),attachmentId:z.string().min(1),
  sha256:z.string().regex(/^[a-f0-9]{64}$/)}).strict()).max(4).default([]),
 emailRef:z.uuid(),snapshots:z.array(z.string().regex(/^[a-f0-9]{64}$/)).min(1),
}).strict()).max(20);
const unavailable=()=>new AssistantError('follow_up_unavailable','Check background access and the authorized sources for this responsibility.',409);
const digest=(value:unknown)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const scopes=['routines:write','meetings:read','conversations:read'] as const;

export type FollowUp={
 commitments?:Commitment[];
 binding:string;hash:string;timezone:string;asOf:string;deadline:string|null;
 trigger:'employee'|'change'|'deadline';revision:number;
};
export type Wake={revision:number;grant:string};
export function enrollment(p:Principal){
 if(!process.env.TA_AGENT_FOLLOW_UP)return;
 const rows=config.parse(JSON.parse(process.env.TA_AGENT_FOLLOW_UP)).filter(r=>r.employee===p.context.user.id&&r.workspace===p.context.workspace.id);
 if(!rows.length)return;
 if(rows.length!==1||!p.context.user.email.endsWith('@example.test'))throw unavailable();
 return rows[0];
}
function authorize(p:Principal){
 requireScopes(p,[...scopes],true);
 if(p.authority!=='background'||!p.directActions||process.env.OPERATIONS_ASSISTANT_DIRECT_ENABLED==='false'||
   process.env.TA_AGENT_MEETING_STOP==='true'||process.env.TA_AGENT_ANALYSIS_ENABLED!=='true'||
   process.env.TA_AGENT_MEETING_ENABLED!=='true'||process.env.ASSISTANT_CHAT_ENABLED==='false')throw unavailable();
 const target=enrollment(p);
 if(!target)throw unavailable();
 const {workspace,employee,timezone,mailbox,thread,emailRef}=target;
 return {target,binding:digest([workspace,employee,timezone,mailbox,thread,emailRef])};
}
export class MailUnavailable extends Error {}
class Unchanged extends Error {}
function mailFailure(error:unknown):never{
 if(error instanceof InboxAccessError||error instanceof MailProviderError&&error.state!=='unavailable')throw unavailable();
 throw new MailUnavailable();
}

async function inspectAttachment(c:DashboardContext,mailboxId:string,messageId:string,
 file:{id:string;size:number;filename:string;contentType:string},sha256:string){
 const extension=/^[^/\\\r\n]{1,120}\.(txt|md)$/i.exec(file.filename)?.[1].toLowerCase();
 if(!extension||!/^text\/(plain|markdown)(;|$)/i.test(file.contentType)||file.size<1||file.size>96_000)throw unavailable();
 const response=await downloadMailAttachment(c,{mailboxId,messageId,attachmentId:file.id}).catch(mailFailure);
 if(!response.ok||!response.body)throw unavailable();
 const reader=response.body.getReader();
 const bytes=Buffer.alloc(file.size);
 let offset=0;
 try{
  while(true){
   const {value,done}=await reader.read().catch(mailFailure);
   if(done)break;
   if(offset+value.length>file.size)throw unavailable();
   bytes.set(value,offset);
   offset+=value.length;
  }
 }finally{await reader.cancel().catch(()=>{});}
 if(offset!==file.size||createHash('sha256').update(bytes).digest('hex')!==sha256)throw unavailable();
 const parsed=await extractDocument(bytes,extension);
 if(parsed.warnings.length||!parsed.chunks.length)throw unavailable();
 return parsed.chunks.map(chunk=>'Attachment '+file.filename+' — '+chunk.text);
}
export async function readFollowUp(p:Principal,previous?:FollowUp,display=false):Promise<RecordView>{
 return asAssistant(p,[...scopes],true,async fresh=>{
  const {target,binding}=authorize(fresh);
  if(previous&&previous.binding!==binding)throw unavailable();
  const box=await requireInboxMailbox(fresh.context,target.mailbox).catch(mailFailure);
  if(!box.email.endsWith('@example.test'))throw unavailable();
  const mail=await getMailThread(fresh.context,target.mailbox,target.thread).catch(mailFailure);
  if(mail.threadId!==target.thread||!mail.messages.length)throw unavailable();
  const messages:string[][]=[];
  const boundaries:unknown[]=[];
  const remaining=new Set(target.attachments);
  for(const m of mail.messages){
   if(m.direction!=='inbound'||!m.from.endsWith('@example.test'))throw unavailable();
   const content=[m.from+' — '+m.subject,...m.text.split(/\r?\n/).map(line=>line.trim()).filter(Boolean)];
   boundaries.push([m.id,content.length,m.attachments.map(a=>a.id)]);
   for(const file of m.attachments){
    const pin=target.attachments.find(a=>a.messageId===m.id&&a.attachmentId===file.id);
    if(!pin||!remaining.delete(pin))throw unavailable();
    content.push(...await inspectAttachment(fresh.context,target.mailbox,m.id,file,pin.sha256));
   }
   messages.push(content);
  }
  const lines=messages.flat();
  // Bind file-bearing snapshots to their message and file boundaries. A pasted
  // copy of an attachment in a cover note cannot replace the original file.
  const snapshot=(text:string[],count:number)=>digest(target.attachments.length?[boundaries.slice(0,count),text]:text);
  const hash=snapshot(lines,messages.length);
  if(lines.join('').length>24000||!target.snapshots.includes(hash))throw unavailable();
  if(previous&&previous.hash!==hash){
   // A new inbound message may extend the thread. Only show an earlier answer if its
   // exact evidence still exists at the same message boundaries and is still allowed.
   if(!display||!target.snapshots.includes(previous.hash))throw unavailable();
   const prefix:string[]=[];
   for(const [index,message] of messages.entries()){
    prefix.push(...message);
    if(snapshot(prefix,index+1)===previous.hash)return {id:target.emailRef,title:'Incoming thread',kind:'email' as const,
     lines:prefix,hash:previous.hash,revision:1,partial:false};
   }
   throw unavailable();
  }
  return {id:target.emailRef,title:'Incoming thread',kind:'email',lines,hash,revision:1,partial:false};
 },true);
}

// The caller already owns the chat thread lock. Every employee correction supersedes the old wake.
export async function prepareFollowUp(db:PoolClient,p:Principal,thread:string,prior?:FollowUp,wake?:Wake,redirected=false):Promise<FollowUp|undefined>{
 if(!prior&&!wake&&!enrollment(p))return;
 const {target,binding}=authorize(p);
 const row=(await db.query('SELECT * FROM assistant_responsibilities WHERE thread_id=$1',[thread])).rows[0];
 if(redirected&&(row?.state!=='checking'||row.revision!==prior?.revision))throw unavailable();
 if(!!row!==!!prior||prior&&prior.binding!==binding||row&&row.grant_id!==p.grantId||
   wake&&(wake.grant!==p.grantId||row?.revision!==wake.revision||row.state!=='waiting'))throw unavailable();
 const {hash}=await readFollowUp(p);
 if(prior&&(!target.snapshots.includes(prior.hash)||target.snapshots.indexOf(hash)<target.snapshots.indexOf(prior.hash)))throw unavailable();
 const now=new Date();
 const due=row?.deadline&&row.deadline<=now;
 if(wake&&!due&&row.source_hash===hash)throw new Unchanged();
 const previous=row?(await db.query(`SELECT r.evidence->'commitments' items FROM assistant_meeting_runs r
  JOIN assistant_managed_turns t ON t.id=r.turn_id WHERE t.thread_id=$1 AND (t.grant_id=$2 OR t.id=$3) AND t.status='completed'
  ORDER BY t.created_at DESC,t.id DESC LIMIT 1`,[thread,p.grantId,row.turn_id])).rows[0]:null;
 const commitments=z.array(commitment).max(20).parse(previous?.items??[]);
 return {binding,hash,commitments,timezone:target.timezone,asOf:now.toISOString(),deadline:row?.deadline?.toISOString()??null,
  trigger:!wake?'employee':due?'deadline':'change',revision:(row?.revision??0)+1};
}
export async function registerCheck(db:PoolClient,p:Principal,thread:string,turn:string,f:FollowUp){
 const result=await db.query(`INSERT INTO assistant_responsibilities(thread_id,turn_id,grant_id,revision,state,timezone,source_hash)
  VALUES($1,$2,$3,$4,'checking',$5,$6) ON CONFLICT(thread_id) DO UPDATE
  SET turn_id=$2,revision=$4,state='checking',source_hash=$6,scan_at=NULL,inconclusive=false,updated_at=now()
  WHERE assistant_responsibilities.revision=$4-1 AND assistant_responsibilities.grant_id=$3`,
  [thread,turn,p.grantId,f.revision,f.timezone,f.hash]);
 if(!result.rowCount)throw unavailable();
}
export async function checkActive(turn:string,f:FollowUp){
 const r=await getDatabasePool().query("SELECT 1 FROM assistant_responsibilities WHERE turn_id=$1 AND revision=$2 AND state='checking'",[turn,f.revision]);
 if(!r.rowCount)throw unavailable();
}
export const disposition=z.object({state:z.enum(['waiting','completed','paused','cancelled']),
 deadline:z.iso.datetime({offset:true}).nullable()}).strict();
export type Decision=z.infer<typeof disposition>;
export function verifyDecision(value:unknown,f:FollowUp){
 const d=disposition.parse(value);
 if(d.state==='waiting'){
  if(!d.deadline||Date.parse(d.deadline)<=Date.parse(f.asOf)||f.trigger==='deadline'||
    f.trigger==='change'&&Date.parse(d.deadline)!==Date.parse(f.deadline!))throw unavailable();
 }else if(d.deadline!==null)throw unavailable();
 if(f.trigger!=='employee'&&['cancelled','paused'].includes(d.state))throw unavailable();
 return d;
}
export async function publishDecision(db:PoolClient,turn:string,grant:string,f:FollowUp,d:Decision){
 const p=await principal((await db.query('SELECT * FROM assistant_grants WHERE id=$1 FOR SHARE',[grant])).rows[0],db);
 if(authorize(p).binding!==f.binding||d.deadline&&Date.parse(d.deadline)>=p.expiresAt.getTime())throw unavailable();
 const result=await db.query(`UPDATE assistant_responsibilities SET state=$3,inconclusive=false,deadline=CASE WHEN $3='paused' THEN deadline ELSE $4 END,
  scan_at=CASE WHEN $3='waiting' THEN least(now()+interval '5 minutes',$4::timestamptz) END,updated_at=now()
  WHERE turn_id=$1 AND revision=$2 AND state='checking' AND grant_id=$5`,[turn,f.revision,d.state,d.deadline,grant]);
 if(!result.rowCount)throw unavailable();
}
// Only an unfinished, previously verified instruction may transfer to a new connection.
const renewable=`r.state IN ('waiting','blocked') AND r.deadline IS NOT NULL
 AND (g.revoked_at IS NOT NULL OR g.expires_at<=now()) AND last_turn.status='completed'
 AND last_turn.thread_id=r.thread_id AND last_turn.id=(SELECT id FROM assistant_chat_turns
 WHERE thread_id=r.thread_id ORDER BY created_at DESC,id DESC LIMIT 1)`;
const owned=`FROM assistant_responsibilities r JOIN assistant_chat_threads t ON t.id=r.thread_id
 JOIN assistant_grants g ON g.id=r.grant_id JOIN assistant_managed_turns last_turn ON last_turn.id=r.turn_id
 WHERE t.workspace_id=$1 AND t.user_id=$2 AND t.id=$3`;
export async function responsibilityState(c:DashboardContext,thread:string,p?:Principal|null){
 const row=(await getDatabasePool().query(`SELECT r.revision,r.state,r.timezone,r.deadline,r.inconclusive,
  (${renewable}) AS "canReauthorize" ${owned}`,[c.workspace.id,c.user.id,thread])).rows[0];
 if(row?.canReauthorize){
  try{if(!p||row.deadline>=p.expiresAt)throw unavailable();authorize(p);}
  catch{row.canReauthorize=false;}
 }
 return row;
}

export async function reauthorizeResponsibility(p:Principal,thread:string,revision:number){
 return asAssistant(p,[...scopes],true,async fresh=>{
  const {binding}=authorize(fresh);
  const args=[fresh.context.workspace.id,fresh.context.user.id,thread,revision];
  const row=(await getDatabasePool().query(`SELECT last_turn.engine_state,r.grant_id ${owned}
   AND r.revision=$4 AND ${renewable}`,args)).rows[0];
  const brief=row?.engine_state?.brief;
  if(brief?.followUp?.binding!==binding)throw unavailable();
  const {readCollection}=await import('./meeting');
  await readCollection(fresh,brief,true);
  const db=await getDatabasePool().connect();
  try{
   await db.query('BEGIN');
   const current=await principal((await db.query('SELECT * FROM assistant_grants WHERE id=$1 FOR SHARE',[fresh.grantId])).rows[0],db);
   if(authorize(current).binding!==binding)throw unavailable();
   const result=await db.query(`UPDATE assistant_responsibilities SET grant_id=$5,revision=revision+1,
    scan_at=now(),state='waiting',inconclusive=false,updated_at=now()
    WHERE thread_id=$3 AND revision=$4 AND grant_id=$6 AND deadline<$7
    AND state IN ('waiting','blocked') AND EXISTS(SELECT 1 ${owned} AND ${renewable})`,
    [...args,current.grantId,row.grant_id,current.expiresAt]);
   if(!result.rowCount)throw unavailable();
   await db.query('COMMIT');
  }catch(e){await db.query('ROLLBACK');throw e;}
  finally{db.release();}
 },true);
}

// Stopping requires only the account owner, even if the original delegation has expired.
export async function stopResponsibility(c:DashboardContext,thread:string,revision:number,action:'paused'|'cancelled'){
 const result=await getDatabasePool().query(`UPDATE assistant_responsibilities r SET state=$5,scan_at=NULL,
  revision=revision+1,inconclusive=false,updated_at=now() FROM assistant_chat_threads t
  WHERE t.id=r.thread_id AND t.workspace_id=$1 AND t.user_id=$2 AND t.id=$3 AND r.revision=$4
  AND (r.state IN ('checking','waiting','blocked') OR (r.state='paused' AND $5='cancelled'))`,
  [c.workspace.id,c.user.id,thread,revision,action]);
 if(!result.rowCount)throw unavailable();
}

// A short scan lease survives crashes. A revision check inside intake arbitrates competing scans.
// No model reservation is made for an unchanged source or a failed read.
export async function wakeResponsibility(){
 if(!process.env.TA_AGENT_FOLLOW_UP||process.env.TA_AGENT_MEETING_STOP==='true')return false;
 const db=getDatabasePool();
 const row=(await db.query(`UPDATE assistant_responsibilities SET scan_at=now()+interval '90 seconds'
  WHERE thread_id=(SELECT r.thread_id FROM assistant_responsibilities r
  JOIN assistant_managed_turns t ON t.id=r.turn_id AND t.thread_id=r.thread_id
  WHERE r.state='waiting' AND r.scan_at<=now()
  ORDER BY r.scan_at LIMIT 1 FOR UPDATE OF r SKIP LOCKED) RETURNING *`)).rows[0];
 if(!row)return false;
 try{
  const p=await principal((await db.query('SELECT * FROM assistant_grants WHERE id=$1',[row.grant_id])).rows[0]);
  const last=(await db.query('SELECT engine_state FROM assistant_managed_turns WHERE id=$1',[row.turn_id])).rows[0];
  const {beginChatTurn}=await import('../chat-store');
  await beginChatTurn(p,row.thread_id,randomUUID(),'Scheduled follow-up',1,[],true,last.engine_state.meetingId,
   {parent:row.turn_id,wake:{revision:row.revision,grant:row.grant_id}});
 }catch(e){
  const unchanged=e instanceof Unchanged;
  const retry=unchanged||e instanceof MailUnavailable;
  await db.query(`UPDATE assistant_responsibilities SET state=CASE WHEN $3 THEN 'waiting' ELSE 'blocked' END,
   scan_at=CASE WHEN $4 THEN least(deadline,now()+interval '5 minutes') WHEN $3 THEN now()+interval '5 minutes' END,
   inconclusive=NOT $4,updated_at=now() WHERE thread_id=$1 AND revision=$2 AND state='waiting'`,
   [row.thread_id,row.revision,retry,unchanged]);
 }
 return true;
}
