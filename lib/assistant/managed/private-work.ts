import 'server-only';
import {createHash} from 'node:crypto';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {getLead} from '@/lib/operations/data';
import {requireInboxMailbox} from '@/lib/inbox/data';
import {privateDraft} from '@/lib/inbox/private-draft';
import {getMailThread} from '@/lib/inbox/mail-provider';
import {prepareDraftSave} from '@/lib/inbox/service';
import {getDatabasePool} from '@/lib/dashboard/db';
import {principal,type Principal} from '../oauth';
import {asAssistant,requireScopes} from '../access';
import {readMailDraft} from '../drafts';
import {documentDownload,readDocument,storeDocument} from '../documents';
import {documentWorker,extractedDocumentSchema} from '../document-processing';
import type {RecordView,ReadReceipt} from './analysis';
import type {Job} from './queue';

const binding=z.object({
 workspace:z.uuid(),employee:z.string().min(1),lead:z.uuid(),emailRef:z.uuid(),
 mailboxId:z.string().min(1),threadId:z.string().min(1),sha256:z.string().regex(/^[a-f0-9]{64}$/),
}).strict();
type Binding=z.infer<typeof binding>;
type Revision={id:string;updatedAt:string};
export type WorkScope={target:Binding;previousFile?:{id:string;hash:string};previousReply?:Revision};
export type SavedWork={
 file?:{id:string;hash:string;name:string};
 reply?:Revision&{to:string;subject:string;text:string};
};
const proposal=z.object({
 document:z.object({title:z.string().trim().min(1).max(140),format:z.enum(['pdf','docx']),body:z.string().trim().min(1).max(12000)}).strict().nullable(),
 reply:z.object({text:z.string().trim().min(1).max(8000)}).strict().nullable(),
}).strict();
const required=['operations:read','operations:write','conversations:read'] as const;
function check(ok:unknown):asserts ok{if(!ok)throw Error('Private assignment changed or unavailable');}
function digest(value:unknown){return createHash('sha256').update(JSON.stringify(value)).digest('hex');}

// Only the operator can enroll a fictional owner, CRM record and reply thread. No model-supplied addresses.
export function bindingFor(p:Principal){
 const raw=process.env.TA_AGENT_PRIVATE_WORK;
 if(!raw)return;
 const entries=z.array(binding).max(20).parse(JSON.parse(raw)).filter(b=>
  b.employee===p.context.user.id&&b.workspace===p.context.workspace.id);
 if(!entries.length)return;
 check(entries.length===1&&p.context.user.email.endsWith('@example.test'));
 return entries[0];
}
export async function workScope(db:PoolClient,p:Principal,thread:string,history:{engine_state:{brief:{work?:WorkScope}}}[]){
 const target=bindingFor(p);
 check(history.every(h=>digest(h.engine_state.brief.work?binding.parse(h.engine_state.brief.work.target):null)===digest(target??null)));
 if(!target)return;
 const work:WorkScope={target};
 const rows=await db.query(`SELECT r.evidence->'work' saved FROM assistant_meeting_runs r
  JOIN assistant_chat_turns t ON t.id=r.turn_id JOIN assistant_chat_threads c ON c.id=t.thread_id
  WHERE c.id=$1 AND c.user_id=$2 AND c.workspace_id=$3 AND t.status='completed' ORDER BY t.created_at DESC`,
  [thread,p.context.user.id,p.context.workspace.id]);
 for(const row of rows.rows){
  const saved=row.saved as SavedWork|undefined;
  if(saved?.file&&!work.previousFile)work.previousFile={id:saved.file.id,hash:saved.file.hash};
  if(saved?.reply&&!work.previousReply)work.previousReply={id:saved.reply.id,updatedAt:saved.reply.updatedAt};
 }
 await businessRecords(p,work);
 return work;
}
export function businessDigest(lead:{name:string;organization:string;description:string|null;nextAction:string|null;email:string|null},
 message:{id:string;subject:string;text:string;from:string}){
 return digest([lead.name,lead.organization,lead.description,lead.nextAction,lead.email,message.id,message.subject,message.text,message.from]);
}
async function context(p:Principal,target:Binding){
 const scope=bindingFor(p);
 check(scope&&digest(scope)===digest(binding.parse(target)));
 const lead=await getLead(p.context,target.lead);
 const mailbox=await requireInboxMailbox(p.context,target.mailboxId);
 const mail=await getMailThread(p.context,target.mailboxId,target.threadId);
 const message=mail.messages.at(-1);
 check(lead&&lead.email?.endsWith('@example.test')&&mailbox.email.endsWith('@example.test')&&
  mail.threadId===target.threadId&&message?.direction==='inbound'&&message.from===lead.email&&
  message.replyTargets.length===1&&message.replyTargets[0]===lead.email&&
  businessDigest(lead,message)===target.sha256);
 return {lead,message};
}
export async function businessRecords(p:Principal,work:WorkScope,display=false){
 return asAssistant(p,[...required],true,async fresh=>{
  const {target,previousFile,previousReply}=work;
  const {lead,message}=await context(fresh,target);
  const records:RecordView[]=[];
  function add(kind:'lead'|'email'|'previous',id:string,title:string,lines:string[]){
   check(lines.join('').length<=24000);
   records.push({id,title,lines,kind,partial:false,hash:digest(lines),revision:1});
  }
  add('lead',target.lead,'CRM lead',[lead.organization,lead.name,lead.email,lead.description,lead.nextAction].filter((v):v is string=>!!v));
  add('email',target.emailRef,'Latest incoming email',[message.subject,...message.text.split(/\r?\n/)].filter(Boolean));
  if(!display){
   const draft=await privateDraft(fresh.context,target.mailboxId,target.threadId);
   check(previousReply?draft&&draft.id===previousReply.id&&draft.updatedAt===previousReply.updatedAt:!draft);
   if(previousFile){
    const lines:string[]=[];
    let offset=0;
    for(;;){
     const doc=await readDocument(fresh.context,previousFile.id,{offset});
     check(doc.document.hash===previousFile.hash&&doc.document.owned&&doc.document.audience==='private');
     lines.push(...doc.chunks.map(c=>c.text));
     if(!doc.hasMore){add('previous',previousFile.id,doc.document.name,lines);break;}
     check(doc.nextOffset>offset&&lines.join('').length<=24000);
     offset=doc.nextOffset;
    }
   }
   if(draft)add('previous',draft.id,'Earlier unsent reply',[draft.text]);
  }
  return records;
 },true);
}

export async function renderPrivateDocument(document:NonNullable<z.infer<typeof proposal>['document']>){
 // The exporter supplies a title paragraph. Some models repeat it at the top of the body.
 const lines=document.body.split(/\r?\n/);
 const title=document.title.trim().replace(/\s+/g,' ');
 let heading='',body=document.body;
 for(const [index,line] of lines.entries()){
  heading=(heading+' '+line).trim().replace(/\s+/g,' ');
  if(!title.startsWith(heading))break;
  if(heading===title){body=lines.slice(index+1).join('\n').trim();break;}
 }
 check(body);
 const rendered=await documentWorker({operation:'export',input:{...document,body,columns:[],rows:[],sources:[]}}) as
  {bytes:Uint8Array;extracted:unknown};
 const extracted=extractedDocumentSchema.parse(rendered.extracted);
 const normalize=(s:string)=>s.normalize('NFKC').replace(/\s/g,'');
 check(normalize(extracted.chunks.map(c=>c.text).join('')).includes(normalize(body)));
 return {bytes:rendered.bytes,extracted};
}

export async function prepareWork(job:Job,output:string,reads:ReadReceipt[]){
 const work=job.brief!.work!;
 const {document,reply}=proposal.parse(JSON.parse(output).deliverables);
 const {target}=work;
 // Never accept a reply without a read of the actual thread or an edit without the prior version.
 const seen=new Set(reads.flatMap(r=>r.records.map(v=>v.id)));
 check(!reply||seen.has(target.emailRef)&&(!work.previousReply||seen.has(work.previousReply.id)));
 check(!document||!work.previousFile||seen.has(work.previousFile.id));
 const rendered=document?await renderPrivateDocument(document):null;
 const grant=await principal((await getDatabasePool().query('SELECT * FROM assistant_grants WHERE id=$1',[job.grant_id])).rows[0]);
 return asAssistant(grant,[...required],true,async p=>{
  const {message}=await context(p,target);
  const subject=/^re:/i.test(message.subject)?message.subject:'Re: '+message.subject;
  const persist=reply?await prepareDraftSave(p.context,{
   mailboxId:target.mailboxId,threadId:target.threadId,replyToMessageId:message.id,
   to:message.from,subject,text:reply.text,expectedDraft:work.previousReply??null,
  }):null;
  return async(db:PoolClient):Promise<SavedWork>=>{
   const locked=(await db.query('SELECT * FROM assistant_grants WHERE id=$1 FOR SHARE',[job.grant_id])).rows[0];
   const current=await principal(locked,db);
   requireScopes(current,[...required],true);
   check(current.directActions&&process.env.OPERATIONS_ASSISTANT_DIRECT_ENABLED!=='false'&&
    process.env.TA_AGENT_MEETING_STOP!=='true'&&job.expires_at>new Date()&&
    current.context.workspace.id===target.workspace&&current.context.user.id===target.employee);
   const saved:SavedWork={};
   if(document&&rendered){
    const file=await storeDocument(current.context,{idempotency:'managed:'+job.turn_id,
     name:document.title+'.'+document.format,bytes:rendered.bytes,generated:true,turnId:job.turn_id,extracted:rendered.extracted},db);
    check(file.status==='ready'&&file.audience==='private'&&file.owned&&
     file.hash===createHash('sha256').update(rendered.bytes).digest('hex'));
    await db.query("UPDATE assistant_documents SET routine_sources=routine_sources||$2::jsonb WHERE id=$1",
     [file.id,JSON.stringify([{kind:'managed',id:job.turn_id}])]);
    saved.file={id:file.id,hash:file.hash,name:file.name};
   }
   if(reply&&persist){
    const result=await persist(db);
    const draft=(await db.query(`UPDATE inbox_drafts SET managed_turn_id=$6 WHERE id=$1 AND workspace_id=$2 AND author_user_id=$3
     AND mailbox_id=$4 AND thread_key=$5 RETURNING *`,[result.id,target.workspace,target.employee,target.mailboxId,target.threadId,job.turn_id])).rows[0];
    check(draft&&draft.recipient===message.from&&draft.body===reply.text&&draft.subject===subject&&
     draft.reply_to_message_id===message.id&&draft.updated_at.toISOString()===result.updatedAt);
    saved.reply={id:result.id,updatedAt:result.updatedAt,to:message.from,subject,text:reply.text};
   }
   return saved;
  };
 },true);
}

export async function displayWork(p:Principal,scope:WorkScope,work:SavedWork){
 const {file,reply}=work;
 if(file){
  const opened=await documentDownload(p.context,file.id);
  check(opened.document.owned&&opened.document.audience==='private'&&
   createHash('sha256').update(opened.bytes).digest('hex')===file.hash);
 }
 const {mailboxId,threadId}=scope.target;
 const url='/dashboard/inbox?'+new URLSearchParams({channel:'email',mailbox:mailboxId,thread:threadId});
 const draft=reply?await asAssistant(p,['conversations:read'],false,async fresh=>
  (await readMailDraft(fresh,{mailboxId,threadId})).draft):null;
 const current=!!reply&&draft?.id===reply.id&&draft.updatedAt===reply.updatedAt&&draft.text===reply.text&&draft.to===reply.to;
 return {file,reply:reply?{...reply,current,url}:undefined};
}
