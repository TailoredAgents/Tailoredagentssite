import fixture from './hosted-private.json';

// Stand-in for the remote Mail transport on disposable Render builds only.
export function hostedMail(user:string,body:Record<string,unknown>){
 const {employee,mailboxId,threadId,message,name}=fixture;
 const date='2026-12-14T15:00:00Z',box='desk@example.test';
 if(user!==employee)throw Error('Fixture owner required');
 if(body.action==='mailboxes')return {mailboxes:[{id:mailboxId,name:'Demo',email:box,canSend:false,addresses:[]}]};
 if(body.mailboxId!==mailboxId)throw Error('Unknown test mailbox');
 if(body.action==='threads')return {total:1,page:1,pageCount:1,threads:[{
  thread_id:threadId,latest_id:message.id,subject:message.subject,preview:message.text,participants:[{address:message.from,name}],
  message_count:1,is_read:true,has_attachments:false,status:null,created_at:date,
 }]};
 if(body.action==='thread'&&body.threadId===threadId)return {threadId,subject:message.subject,messages:[{
  id:message.id,direction:'inbound',from_addr:message.from,from_name:name,to_addr:box,cc_addr:null,subject:message.subject,
  body_text:message.text,status:null,status_detail:null,is_read:true,created_at:date,reply_target:[message.from],attachments:[],
 }]};
 throw Error('This fixture has no delivery or mutation transport');
}
