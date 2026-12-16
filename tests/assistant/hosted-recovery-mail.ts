import {getDatabasePool} from '@/lib/dashboard/db';
import fixture from './hosted-recovery.json';

export async function hostedMail(user:string,body:Record<string,unknown>){
 const {employee,mailboxId,threadId,messages,from,subject}=fixture;
 const box='desk@example.test';
 if(user!==employee)throw Error('Fixture owner required');
 if(body.action==='mailboxes')return {mailboxes:[{id:mailboxId,name:'Demo',email:box,canSend:false,addresses:[]}]};
 if(body.mailboxId!==mailboxId)throw Error('Unknown test mailbox');
 const trial=(await getDatabasePool().query(`SELECT complete,outage AND EXISTS(
  SELECT 1 FROM assistant_meeting_runs WHERE stage='observing' AND turn_id=$1) offline FROM recovery_trial`,[fixture.request])).rows[0];
 if(trial.offline&&process.env.RENDER_SERVICE_NAME==='ta-agent-rehearsal-1215')throw Error('Temporary Mail outage');
 const visible=messages.slice(0,trial.complete?2:1);
 if(body.action==='thread'&&body.threadId===threadId)return {threadId,subject,messages:visible.map((m,i)=>({
  id:m.id,direction:'inbound',from_addr:from,from_name:'Dana',to_addr:box,cc_addr:null,subject,
  body_text:m.text,status:null,status_detail:null,is_read:true,created_at:'2026-12-15T1'+i+':00:00Z',reply_target:[from],
  attachments:[{id:m.attachment,filename:m.filename,content_type:'text/plain',size_bytes:Buffer.byteLength(m.content)}],
 }))};
 const file=visible.find(m=>m.id===body.messageId&&m.attachment===body.attachmentId);
 if(body.action==='attachment'&&file)return new Response(file.content);
 throw Error('Unsupported operation');
}
