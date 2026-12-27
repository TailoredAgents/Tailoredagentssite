'use client';
import {BUSINESS_TIME_ZONE} from '@/lib/time';
import {useEffect,useState} from 'react';
import {emailOutcome} from '@/lib/assistant/email-contract';
import type {AssistantEmail,EmailEnvelope} from '@/lib/assistant/email-contract';
const bookingRange=new Intl.DateTimeFormat('en-US',{timeZone:BUSINESS_TIME_ZONE,month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'});
function timeRange(start:unknown,end:unknown){
 return bookingRange.formatRange(new Date(String(start)),new Date(String(end)));
}
type Review={managedReply?:boolean;id:string;tool:string;status:string;inputHash:string;input:Record<string,unknown>;review:Record<string,unknown>;result:unknown;stale:boolean;canApprove:boolean};
type MailReview={sender:{email:string};recipient?:string;envelope?:EmailEnvelope;subject:string;text:string;notice:string};
export function AssistantInlineReview({id,onChanged}:{id:string;onChanged:(resolved:boolean)=>void}){
 const [value,setValue]=useState<Review|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false),[editing,setEditing]=useState(false),[draft,setDraft]=useState<AssistantEmail|null>(null);
 async function request(payload?:unknown){const response=await fetch('/api/assistant/reviews'+(payload?'':'?id='+encodeURIComponent(id)),payload?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}:{cache:'no-store'});const data=await response.json();if(!response.ok)throw new Error(data.error_description??'This review is unavailable.');return data as Review;}
 useEffect(()=>{let active=true;request().then(v=>{if(active){setValue(v);setConfirmed(false);}}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[id]);
 async function act(operation:'approve'|'reject'|'status'|'edit'){
  if(!value)return;setBusy(true);setError('');try{const payload=operation==='edit'&&draft?{operation,id:value.id,inputHash:value.inputHash,text:draft.text,subject:draft.subject,to:draft.to,cc:draft.cc??[],bcc:draft.bcc??[],attachments:draft.attachments??[]}:{operation,id:value.id,...(operation==='status'?{}:{inputHash:value.inputHash})};const next=await request(payload);setValue(next);setConfirmed(false);setEditing(false);onChanged(next.status!=='awaiting_approval');}catch(e){setError(e instanceof Error?e.message:'The review could not finish.');}finally{setBusy(false);}
 }
 const rename=value?.tool==='rename_managed_opportunity';
 const booking=value?.tool==='schedule_prospect_consultation';
 const relationship=value?.tool==='request_relationship_handoff'?value.review.relationship as {kind:string;id:string;name:string}:undefined;
 const handoff=!!relationship||value?.tool==='share_prospect_handoff';
 const prospect=value?.tool==='set_prospect_next_step';
 const email=value?.tool==='send_email'?value.review.email as MailReview:undefined,pending=value?.status==='awaiting_approval';
 if(value?.status==='succeeded'&&!email&&!prospect&&!handoff&&!booking&&!rename&&!error){
  return <details className="assistant-turn-activity"><summary>Completed · View receipt</summary>
   <pre>{JSON.stringify({action:value.tool,context:value.review,change:value.input,outcome:value.result},null,2)}</pre>
  </details>;
 }
 return <section className="assistant-inline-review" aria-label="Action review"><h3>{rename?'Rename opportunity':booking?(value.input.previousSlotId?'Reschedule phone consultation':'Book phone consultation'):handoff?'Team handoff':prospect?'Prospect next step':email?'Email review':'Action review'}</h3>{error&&<p role="alert">{error}</p>}{!value&&!error&&<p>Loading review…</p>}{value&&<>
  <p role="status">{email?emailOutcome(value.status,value.result):booking?({succeeded:'Change saved',failed:'Not applied',cancelled:'Cancelled',outcome_unknown:'Check the calendar before retrying',awaiting_approval:'Needs your review'} as Record<string,string>)[value.status]??value.status:value.status.replaceAll('_',' ')}</p>
  {rename?<div>
   <p><strong>{String(value.review.customer)}</strong> · {String(value.review.currentStage)}</p>
   <p><strong>From</strong> {String(value.review.opportunity)}</p>
   <p><strong>To</strong> {String(value.input.title)}</p>
   <p>Only the opportunity title changes.</p>
  </div>:booking?<div>
   <p><a href={'/dashboard/leads/'+String(value.input.leadId)}>{String(value.review.name)} · {String(value.review.lead)}</a> with {String(value.input.host)}</p>
   {value.input.previousSlotId?<p><strong>From</strong> {timeRange(value.input.previousStart,value.input.previousEnd)}</p>:null}
   <p><strong>{value.input.previousSlotId?'Move to':'Time'}</strong> {timeRange(value.input.startsAt,value.input.endsAt)}</p>
   <p>{String(value.review.notice)}</p>
  </div>:handoff?<div>
   <p><strong>{String(value.review.assignedTeammate)}</strong>{value.review.recipientEmail?' · '+String(value.review.recipientEmail):''} · {relationship?<a href={'/dashboard/relationships/'+relationship.kind+'/'+relationship.id}>{relationship.name}</a>:<a href={'/dashboard/leads/'+String(value.input.leadId)}>{String(value.review.lead)}</a>}</p>
   <p style={{whiteSpace:'pre-wrap'}}><strong>Task</strong> {String(value.input.nextAction)}</p>
   <p style={{whiteSpace:'pre-wrap'}}><strong>Shared context</strong> {String(value.input.context||'None')}</p>
   <p><strong>Due</strong> {new Date(String(value.input.dueAt)).toLocaleString(undefined,{timeZone:'America/New_York',timeZoneName:'short'})}</p>
   <p>{String(value.review.notice)}</p>
  </div>:prospect?<div>
   <p><a href={'/dashboard/leads/'+String(value.input.leadId)}>{String(value.review.lead)}</a></p>
   <p><strong>Previous step</strong> {String(value.review.currentStep||'None')} {value.review.currentDue?' · '+String(value.review.currentDue).slice(0,10):''}</p>
   <p><strong>Proposed step</strong> {String(value.input.nextAction)}</p>
   <p><strong>Due</strong> {String(value.input.nextActionAt)}</p>
  </div>:email?<><p><strong>From:</strong> {email.sender.email}</p><p><strong>To:</strong> {email.envelope?.to.join(', ')??email.recipient}</p><p><strong>CC:</strong> {email.envelope?.cc.join(', ')||'None'}</p><p><strong>BCC:</strong> {email.envelope?.bcc.join(', ')||'None'}</p><p><strong>Subject:</strong> {email.subject}</p><p className="assistant-email-body">{email.text}</p>{email.envelope?.attachments.map(file=><p key={file.id}><a href={'/api/assistant/documents/'+file.id+'?download=1'}>{file.name}</a> · {(file.bytes/1000).toFixed(0)} KB<small className="assistant-file-hash">SHA-256: {file.hash}</small></p>)}<p>{email.notice} Your standard Mail signature is appended by Mail.</p></>:<details open><summary>Exact proposed change</summary><pre>{JSON.stringify({action:value.tool,context:value.review,change:value.input},null,2)}</pre></details>}
  {value.stale&&pending&&<p role="alert">The source or permission changed. Cancel this proposal and ask for a fresh one.</p>}
  {booking&&value.status==='failed'&&<p role="alert">{String((value.result as {message?:string}|null)?.message||'Check the calendar and request a new time.')}</p>}
  {email&&value.managedReply&&pending&&<p>Ask for changes in this chat to replace the proposal.</p>}
  {email&&value.status==='failed'&&<p role="alert">{String((value.result as {message?:string}|null)?.message||'Check the source and request a fresh review.')}</p>}
  {!email&&!booking&&(!(rename||prospect||handoff)||value.status!=='succeeded')&&value.result!==null&&value.result!==undefined&&<details open><summary>Saved outcome</summary><pre>{JSON.stringify(value.result,null,2)}</pre></details>}
  {pending&&<>{editing&&draft?<form onSubmit={e=>{e.preventDefault();void act('edit');}}><label>To<input value={draft.to} disabled={draft.replyMode!=='new'} onChange={e=>setDraft({...draft,to:e.target.value})}/></label>{(['cc','bcc'] as const).map(field=><label key={field}>{field.toUpperCase()}<input value={(draft[field]??[]).join(', ')} disabled={draft.replyMode!=='new'} onChange={e=>setDraft({...draft,[field]:e.target.value.split(',').map(s=>s.trim()).filter(Boolean)})}/></label>)}<label>Subject<input value={draft.subject} disabled={draft.replyMode!=='new'} onChange={e=>setDraft({...draft,subject:e.target.value})}/></label><label>Email message<textarea aria-label="Email message" rows={7} maxLength={12000} value={draft.text} onChange={e=>setDraft({...draft,text:e.target.value})}/></label>{(draft.attachments??[]).map(file=><label key={file.id}><input type="checkbox" checked onChange={()=>setDraft({...draft,attachments:draft.attachments.filter(a=>a.id!==file.id)})}/>Include {email?.envelope?.attachments.find(a=>a.id===file.id)?.name??'attachment'}</label>)}<p>Saving creates a new proposal for your review. It does not send.</p><button className="dashboard-secondary-button" disabled={busy}>Save edited proposal</button><button type="button" className="dashboard-secondary-button" onClick={()=>setEditing(false)}>Cancel editing</button></form>:<><label className="assistant-chat-check"><input type="checkbox" checked={confirmed} disabled={busy||!value.canApprove} onChange={e=>setConfirmed(e.target.checked)}/>I reviewed the exact {email?'recipients, message and files':'change'} above.</label><div className="assistant-controls"><button type="button" className="dashboard-button" disabled={busy||!confirmed||!value.canApprove} onClick={()=>void act('approve')}>{booking?(value.input.previousSlotId?'Approve and reschedule':'Approve and book'):handoff?'Approve and share handoff':email?'Approve and send email':'Approve this change'}</button>{email&&!value.managedReply&&<button type="button" className="dashboard-secondary-button" disabled={busy||value.stale} onClick={()=>{setDraft(value.input as AssistantEmail);setEditing(true);setConfirmed(false);}}>Edit email</button>}<button type="button" className="dashboard-secondary-button" disabled={busy} onClick={()=>void act('reject')}>Cancel proposal</button></div></>}</>}
  {email&&['running','outcome_unknown','succeeded','failed'].includes(value.status)&&<button type="button" className="dashboard-secondary-button" disabled={busy} onClick={()=>void act('status')}>Check send status</button>}
 </>}</section>;
}
