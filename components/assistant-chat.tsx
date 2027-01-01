'use client';
import supportStyles from './assistant-support.module.css';
import {useCallback,useEffect,useLayoutEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {useRouter,useSearchParams} from 'next/navigation';
import {ArrowUp,ArrowUpRight,BriefcaseBusiness,CalendarDays,Files,Clock3,Ellipsis,History,LockKeyhole,MessageSquare,SquarePen,Plus,RefreshCw,Search,Settings2,ShieldCheck,Sparkles,X} from 'lucide-react';
import type {AssistantSection} from './assistant-workspace';
import {TeamUpdate} from './assistant-team';
import {BriefCard,BriefPicker,useBriefSelection} from './assistant-brief';
import {correctionTarget,followUpTarget,type Selection} from '@/lib/assistant/brief-target';
import {briefActive} from '@/lib/assistant/chat-contract';
import {AssistantMessage} from './assistant-message';
import {ReplyPreferences} from './assistant-style';
import {styleIntent} from '@/lib/assistant/style-contract';
import {AssistantWork} from './assistant-work';
import type {ChatState,ChatCapabilities,ChatTurn} from '@/lib/assistant/chat-contract';
import {ACTIVE_WORK} from '@/lib/assistant/assignment-contract';
import {AssistantDocuments} from './assistant-documents';
import {AssistantDictation} from './assistant-dictation';
import {AssistantInlineReview} from './assistant-inline-review';
import {AssistantWorkPlan} from './assistant-work-plan';

class SessionExpired extends Error {}
async function request(payload?:unknown,thread?:string){
 const response=await fetch('/api/assistant/chat'+(thread?'?thread='+encodeURIComponent(thread):''),payload?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)}:{cache:'no-store'});
 if(response.status===401)throw new SessionExpired('Sign in again to use Vision.');
 const result=await response.json();
 if(!response.ok)throw new Error(result.error_description??'The assistant is unavailable. Try refreshing.');
 return result as ChatState;
}
export function AssistantChat({pendingCount=0,firstName='there',section='chat',onNavigate,workContent,activityContent,settingsContent}:{pendingCount?:number;firstName?:string;section?:AssistantSection;onNavigate:(section:AssistantSection)=>void;workContent:{reviews:ReactNode;goals:ReactNode};activityContent:ReactNode;settingsContent:ReactNode}){
 const router=useRouter(),searchParams=useSearchParams();
 const [historyQuery,setHistoryQuery]=useState('');
 const [newReply,setNewReply]=useState(false);
 const options=useRef<HTMLDetailsElement>(null);
 const historyDialog=useRef<HTMLDialogElement>(null),composer=useRef<HTMLTextAreaElement>(null),messages=useRef<HTMLDivElement>(null),followLatest=useRef(true);
 const chatLayout=useRef<HTMLDivElement>(null);
 const [state,setState]=useState<ChatState|null>(null),[thread,setThread]=useState<string>(),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 const [mode,setMode]=useState('review'),[conversations,setConversations]=useState(true),[budget,setBudget]=useState('25'),[uncapped,setUncapped]=useState(false);
 const [capabilities,setCapabilities]=useState<ChatCapabilities>({background:false,meetings:false,research:false,sms:false,email:false,calls:false,routines:false,notificationNumberId:''});
 const [reviewed,setReviewed]=useState<string>();
 const [pilot,setPilot]=useState<string>();
 const [maxCost,setMaxCost]=useState('1'),[fileIds,setFileIds]=useState<string[]>([]);
 const currentThread=useRef<string|undefined>(undefined),bottom=useRef<HTMLDivElement>(null),initialized=useRef(false);
 const pendingSubmission=useRef<{key:string;id:string}|undefined>(undefined);
 const reading=useRef(0);
 const [expired,setExpired]=useState(false),[offline,setOffline]=useState(false);
 const load=useCallback(async(id?:string)=>{
  const generation=++reading.current;
  try{const next=await request(undefined,id);if(currentThread.current===id&&generation===reading.current){setState(next);if(!pendingSubmission.current)setError('');}}
  catch(e){if(currentThread.current===id&&generation===reading.current){
   if(e instanceof SessionExpired)setExpired(true);
   setError(e instanceof Error?e.message:'Unable to load chat.');
  }}
  finally{if(currentThread.current===id)setLoading(false);}
 },[]);
 useEffect(()=>{
  if(expired)return;
  const disconnect=()=>setOffline(true);
  const reconnect=()=>{
   if(document.hidden||!navigator.onLine||busy)return;
   setOffline(false);
   // Reconcile by reading the saved conversation. Never resubmit on reconnect.
   void load(currentThread.current);
  };
  setOffline(!navigator.onLine);
  window.addEventListener('offline',disconnect);
  window.addEventListener('online',reconnect);
  document.addEventListener('visibilitychange',reconnect);
  return()=>{
   window.removeEventListener('offline',disconnect);
   window.removeEventListener('online',reconnect);
   document.removeEventListener('visibilitychange',reconnect);
  };
 },[busy,expired,load]);
 const requestedThread=searchParams.get('thread');
 const focus=useBriefSelection(searchParams.get('lead'),!!state?.connection);
 const briefKey=state?.briefs?.map(b=>b.id+b.status).join(',');
 const briefing=state?.briefs?.some(briefActive);

 useEffect(()=>{
  if(expired||!thread||!briefing)return;
  const events=new EventSource('/api/assistant/chat?progress=1&thread='+encodeURIComponent(thread));
  events.onmessage=()=>void load(thread);
  const fallback=setInterval(()=>void load(thread),8000);
  return()=>{events.close();clearInterval(fallback);};
 },[thread,briefing,load,expired]);
 function chooseBrief(next?:Selection){
  if(searchParams.has('lead'))updateThreadUrl(thread);
  focus.select(next);setError('');composer.current?.focus();
 }
 const outreach=searchParams.get('outreach'),outreachCall=searchParams.get('call');
 const outreachPrompt=outreach&&/^[0-9a-f-]{36}$/i.test(outreach)?`For Outreach contact ${outreach}${outreachCall&&/^[0-9a-f-]{36}$/i.test(outreachCall)?' and call '+outreachCall:''}, `:'';
 const relationshipRequest=searchParams.get('relationship');
 const relationshipPrompt=relationshipRequest&&/^(lead|business|opportunity|client|contact):[0-9a-f-]{36}$/i.test(relationshipRequest)?`Help me draft a solution brief for this CRM relationship: ${relationshipRequest}. Read its relationship overview, discovery notes and existing solution briefs. Use only permitted team-shared meeting sources if available. Identify confirmed needs, unknowns, a practical pilot, human checkpoints, acceptance criteria, delivery responsibility and support scope. Keep unsupported savings and integration promises out. Prepare a draft for us to review; do not mark it reviewed, start a website build, contact anyone, or run paid external research.`:'';

 useEffect(()=>{const id=requestedThread&&/^[0-9a-f-]{36}$/i.test(requestedThread)?requestedThread:undefined;if(initialized.current&&currentThread.current===id)return;initialized.current=true;if(currentThread.current!==id)focus.clear();setPilot(undefined);setMessage(!id&&!outreachPrompt?relationshipPrompt:'');setFileIds([]);followLatest.current=true;currentThread.current=id;setThread(id);setLoading(true);void load(id);},[requestedThread,relationshipPrompt,outreachPrompt,load]);
 const accessKey=JSON.stringify(state?.connection);
 const ready=Boolean(state);
 useLayoutEffect(()=>{
  const element=chatLayout.current;
  if(!element||section!=='chat')return;
  const viewport=window.visualViewport;
  const resize=()=>{
   if(viewport&&viewport.scale!==1)return;
   const top=element.getBoundingClientRect().top+window.scrollY;
   const height=(viewport?.height??window.innerHeight)+(viewport?.offsetTop??0)-top-16;
   element.style.setProperty('--assistant-chat-height',`${Math.max(215,height)}px`);
  };
  resize();
  const observer=new ResizeObserver(resize);
  document.querySelectorAll('.dashboard-sidebar,.dashboard-topbar,.dashboard-readonly,.assistant-workspace-tabs').forEach(node=>observer.observe(node));
  window.addEventListener('resize',resize);viewport?.addEventListener('resize',resize);viewport?.addEventListener('scroll',resize);
  return()=>{observer.disconnect();window.removeEventListener('resize',resize);viewport?.removeEventListener('resize',resize);viewport?.removeEventListener('scroll',resize);};
 },[section,ready]);
 useEffect(()=>{if(state?.connection){setMode(state.connection.mode);setConversations(state.connection.conversations);setCapabilities({background:state.connection.background??false,meetings:state.connection.meetings??false,research:state.connection.research,sms:state.connection.sms,email:state.connection.email,calls:state.connection.calls,routines:state.connection.routines,notificationNumberId:state.connection.notificationNumberId});}},[accessKey]);
 useLayoutEffect(()=>{if(state){setBudget(String(state.monthlyLimit));setUncapped(state.uncapped??false);}},[state?.monthlyLimit,state?.uncapped]);
 const running=state?.turns.find(t=>t.status==='running'||t.status==='queued');
 const activeWork=state?.turns.find(t=>ACTIVE_WORK.includes(t.status));
 useEffect(()=>{if(activeWork?.max_cost_micros)setMaxCost(String(Number(activeWork.max_cost_micros)/1000000));},[activeWork?.id]);
 // The approval response can arrive before the background worker wakes this assignment.
 const handoffKey=state?.handoffs?.map(h=>h.actionId+h.status).join();
 const tracking=state?.handoffs?.some(h=>['pending','accepted','review'].includes(h.status))||state?.turns.some(t=>t.prospectStatus==='Awaiting acceptance'||t.prospectStatus==='Handoff accepted');
 const applying=state?.turns.some(t=>t.prospectStatus==='Applying change');
 const settling=activeWork?.status==='waiting'&&activeWork.id===reviewed;
 useEffect(()=>{
  const watching=state?.responsibility?.state==='waiting'||tracking;
  if(expired||!thread||(!running&&!busy&&!settling&&!watching&&!applying))return;
  const timer=setInterval(()=>void load(thread),watching&&!busy?30000:2500);
  const refresh=()=>{if(watching&&!busy)void load(thread);};
  window.addEventListener('focus',refresh);
  const timeout=settling?setTimeout(()=>setReviewed(undefined),45000):undefined;
  return()=>{window.removeEventListener('focus',refresh);clearInterval(timer);clearTimeout(timeout);};
 },[expired,thread,running?.id,busy,settling,applying,tracking,load,state?.responsibility?.state]);
 useLayoutEffect(()=>{
  const field=composer.current;
  if(field&&section==='chat'){
   field.style.height='auto';
   field.style.height=field.scrollHeight+'px';
  }
 },[message,section,ready]);
 useLayoutEffect(()=>{
  const list=messages.current;
  if(!list||section!=='chat')return;
  if(followLatest.current){list.scrollTop=list.scrollHeight;setNewReply(false);}
  else if(list.scrollHeight-list.clientHeight-list.scrollTop>80)setNewReply(true);
 },[handoffKey,briefKey,state?.turns.length,running?.id,running?.activity.length,section,thread]);
 useEffect(()=>{
  const dismiss=(event:Event)=>{
   if(options.current?.open&&!options.current.contains(event.target as Node))options.current.open=false;
  };
  document.addEventListener('pointerdown',dismiss);
  document.addEventListener('focusin',dismiss);
  return()=>{document.removeEventListener('pointerdown',dismiss);document.removeEventListener('focusin',dismiss);};
 },[]);
 function updateThreadUrl(id?:string){const url=new URL(window.location.href);url.searchParams.delete('outreach');url.searchParams.delete('call');url.searchParams.delete('relationship');url.searchParams.delete('lead');if(id)url.searchParams.set('thread',id);else url.searchParams.delete('thread');window.history.replaceState(null,'',url.pathname+url.search);}
 function select(id?:string){pendingSubmission.current=undefined;focus.clear();setPilot(undefined);setFileIds([]);setMessage('');followLatest.current=true;currentThread.current=id;setThread(id);setLoading(true);setError('');updateThreadUrl(id);void load(id);historyDialog.current?.close();}
 function suggest(prompt:string){setMessage(prompt);composer.current?.focus();}
 function closeOptions(){
  if(options.current){options.current.open=false;options.current.querySelector('summary')?.focus();}
 }
 async function control(payload:unknown){
  setBusy(true);setError('');
  try{await request(payload);await load(currentThread.current);if((payload as {operation?:string}).operation!=='budget')router.refresh();}catch(e){if(e instanceof SessionExpired)setExpired(true);setError(e instanceof Error?e.message:'The change could not be saved.');}finally{setBusy(false);}
 }
 async function send(e:FormEvent){
  e.preventDefault();if(!message.trim()||disabled)return;
  if(!briefTarget&&activeWork?.status==='waiting_input'){await control({operation:'assignment',id:activeWork.id,threadId:thread,action:'resume',message:message.trim(),...(!activeWork.budget_managed?{maxCostDollars:Number(maxCost)}:{})});setMessage('');return;}
  const meetingId=state?.analysisContext?.meetingId??pilot;
  const id=thread??crypto.randomUUID(),text=(!thread&&!briefTarget&&!pilot?outreachPrompt:'')+message.trim();
  let requestId=crypto.randomUUID();
  const target=briefTarget;
  if(target==='choose'){setError('Which brief should I change? Choose Revise brief on the one you mean.');return;}
  const key=JSON.stringify([id,text,target,fileIds,meetingId,state?.analysisContext?.parent]);
  if(pendingSubmission.current?.key===key)requestId=pendingSubmission.current.id;
  else pendingSubmission.current={key,id:requestId};
  followLatest.current=true;currentThread.current=id;setThread(id);updateThreadUrl(id);setBusy(true);setMessage('');setError('');
  try{const next=await request(target?{operation:'brief',threadId:id,requestId,leadId:target.id,sources:target.sources,message:text,replaces:target.replaces}:{operation:'send',threadId:id,requestId,message:text,fileIds,meetingId,analysisParent:state?.analysisContext?.parent,redirect:state?.analysisContext?.redirect});pendingSubmission.current=undefined;setFileIds([]);if(currentThread.current===id){if(target)focus.clear();reading.current++;setPilot(undefined);setState(next);}router.refresh();}
  catch(e){if(e instanceof SessionExpired)setExpired(true);if(currentThread.current===id){setMessage(text);if(target)focus.select(target);}if(meetingId&&currentThread.current===id){currentThread.current=thread;setThread(thread);updateThreadUrl(thread);setMessage(text);}setError((e instanceof Error?e.message:'Connection interrupted.')+' Refresh the conversation before repeating the request.');}
  finally{setBusy(false);}
 }
 if(expired)return <section className="assistant-panel" role="alert"><h2>Sign in again</h2>
  <p>Your session ended. Any unsent text will be cleared when you sign in.</p>
  <a href={thread?'/vision?thread='+encodeURIComponent(thread):'/vision'}>Sign in to Vision</a></section>;
 if(!state){
  const placeholder=<section className="assistant-panel assistant-loading"><span className="assistant-brand-icon"><Sparkles size={24} aria-hidden="true"/></span><h2>Your assistant</h2><p role="status">{loading?'Getting your workspace ready…':error}</p>{!loading&&<button className="dashboard-secondary-button" onClick={()=>void load(currentThread.current)}>Try again</button>}</section>;
  return <>{(['chat','work','files','activity','settings'] as const).map(view=><section key={view} id={'assistant-view-'+view} role="tabpanel" aria-labelledby={'assistant-tab-'+view} hidden={section!==view}>{view==='activity'?activityContent:view==='settings'?settingsContent:view==='work'?<>{workContent.reviews}{section==='work'&&<AssistantWork/>}{workContent.goals}</>:placeholder}</section>)}</>;
 }

 const responsibility=state.responsibility;
 const meetingThread=state.turns.some(t=>t.managed);
 const finishedPilot=meetingThread&&!state.analysisContext;
 const redirecting=!!(running&&state.analysisContext?.redirect&&state.analysisContext.parent===running.id);
 const canBrief=state.briefsEnabled&&state.connection&&!meetingThread&&!pilot&&!state.analysisContext&&!fileIds.length;
 const correction=canBrief&&!activeWork&&!focus.selection?.replaces?correctionTarget(message,state.briefs??[]):undefined;
 const followUp=canBrief&&!activeWork&&!focus.selection&&!correction?followUpTarget(message,state.briefs??[],state.turns.at(-1)?.created_at):undefined;
 const briefTarget=canBrief?(correction??focus.selection??followUp):undefined;
 const refreshTeam=()=>{followLatest.current=true;void load(thread);router.refresh();};
 const canShare=state.teamEnabled&&thread&&state.connection&&!state.connection.paused&&state.connection.mode!=='read';
 const timeline=[...state.turns,...(state.briefs??[]),...(state.handoffs??[]).filter(h=>!h.turnId||h.status!=='review')].sort((a,b)=>Date.parse('createdAt' in a?a.createdAt:a.created_at)-Date.parse('createdAt' in b?b.createdAt:b.created_at));
 const disabled=offline||focus.pending||!!focus.problem||!!(focus.selection&&!canBrief)||finishedPilot||!!(pilot&&pilot!==state.meetingPilot?.id)||busy||(!briefTarget&&!redirecting&&(!!running||!!(activeWork&&activeWork.status!=='waiting_input')))||!state.connection||!state.configured||(!state.uncapped&&state.monthlyLimit===0)||loading;
 const accessLabel=!state.connection?'Set up access':state.connection.paused?'Changes paused':state.connection.mode==='direct'?'Direct actions enabled':state.connection.mode==='review'?'Changes need your review':'Read-only access';
 const threadTitle=state.threads.find(t=>t.id===thread)?.title??'New conversation';
 const recent=state.threads.filter(t=>t.title.toLowerCase().includes(historyQuery.toLowerCase()));
 const showTools=!meetingThread&&!state.analysisContext;
 const sendLabel=briefTarget&&briefTarget!=='choose'&&briefTarget.replaces?'Update brief':redirecting?'Update instructions':busy||running?'Working…':activeWork?.status==='waiting_input'?'Reply and resume':'Send';
 function history(){return <><button type="button" disabled={busy} className="assistant-new-chat" onClick={()=>select()}><Plus size={17} aria-hidden="true"/>New conversation</button><label className="assistant-history-search"><Search size={15} aria-hidden="true"/><input aria-label="Search conversations" value={historyQuery} onChange={e=>setHistoryQuery(e.target.value)} placeholder="Search conversations"/></label><p className="assistant-history-label">Recent conversations</p><nav aria-label="Conversation history">{recent.map(t=><button key={t.id} disabled={busy} aria-current={thread===t.id?'page':undefined} onClick={()=>select(t.id)}><MessageSquare size={15} aria-hidden="true"/><span>{t.follow_up?'Follow-up '+t.follow_up+' · ':''}{t.title}</span></button>)}</nav>{!recent.length&&<p className="assistant-history-empty">{historyQuery?'No conversations match your search.':'Your conversations will appear here. Start with a question or a task.'}</p>}{state!.hasMore&&<p className="assistant-chat-meta">Your 100 most recent conversations.</p>}<span className="assistant-history-private"><LockKeyhole size={13} aria-hidden="true"/>Private to your account</span></>;}
 return <>
  <section id="assistant-view-chat" role="tabpanel" aria-labelledby="assistant-tab-chat" hidden={section!=='chat'}>
   <section className="assistant-chat" aria-label="Employee assistant">
    <div className="assistant-chat-layout" ref={chatLayout}>
     <div className="assistant-chat-main">
      <header className="agent-head">
       <h1><span className="agent-mark"><Sparkles size={18} aria-hidden="true"/></span>Vision</h1>
       <div className="agent-actions">
        {pendingCount>0&&<button type="button" className="agent-reviews" onClick={()=>onNavigate('work')}>{pendingCount} to review</button>}
        <button type="button" className="assistant-icon-button" aria-label="New conversation" title="New conversation" disabled={busy} onClick={()=>{select();composer.current?.focus();}}><SquarePen size={19}/></button>
        <button type="button" className="assistant-icon-button" aria-label="Conversations" title="Conversations" onClick={()=>{setHistoryQuery('');historyDialog.current?.showModal();}}><History size={20}/></button>
        <details ref={options} className="agent-options" onKeyDown={e=>{if(e.key==='Escape')closeOptions();}}>
         <summary id="assistant-options" className="assistant-icon-button" aria-label="Assistant options" title="Assistant options"><Ellipsis size={22}/></summary>
         <div className="agent-menu" onClick={e=>{if((e.target as Element).closest('button'))closeOptions();}}>
          <small><ShieldCheck size={15}/>{accessLabel}</small>
          <button type="button" onClick={()=>onNavigate('work')}><BriefcaseBusiness size={17}/>My work</button>
          <button type="button" onClick={()=>onNavigate('files')}><Files size={17}/>Files</button>
          <button type="button" onClick={()=>onNavigate('activity')}><Clock3 size={17}/>Activity</button>
          <button type="button" onClick={()=>onNavigate('settings')}><Settings2 size={17}/>Settings</button>
          <button type="button" onClick={()=>void load(thread)} disabled={busy}><RefreshCw size={17}/>Refresh conversation</button>
         </div>
        </details>
       </div>
      </header>
      {(!state.configured||(!state.uncapped&&state.monthlyLimit===0)||!state.connection)&&<div className="assistant-chat-alert" role="status"><span>{!state.configured?'The server’s OpenAI connection needs to be enabled.':!state.connection?'Choose what your assistant may access to start a conversation.':state.canManageBudget?'Set a monthly company allowance to begin.':'An owner or administrator needs to set the monthly company allowance.'}</span><button type="button" onClick={()=>onNavigate('settings')}>Open settings <ArrowUpRight size={14} aria-hidden="true"/></button></div>}
      {offline&&<p className="assistant-notice" role="status">You’re offline. Keep this page open to keep your draft. I’ll check for replies when you reconnect.</p>}
      {error&&<p role="alert" className="assistant-notice">{error}</p>}
      {responsibility&&<div className="assistant-chat-alert" role="status">
       <span>Follow-up · {responsibility.state}{responsibility.inconclusive?' · Unable to confirm the latest information.':''}
        {responsibility.state==='waiting'&&responsibility.deadline?' · Due '+new Date(responsibility.deadline).toLocaleString(undefined,{timeZone:responsibility.timezone,timeZoneName:'short'}):''}
        {responsibility.state==='paused'?' · Tell me when to resume.':''}</span>
       {responsibility.canReauthorize&&<button type="button" disabled={busy} onClick={()=>void control({operation:'responsibility',threadId:thread,revision:responsibility.revision,action:'reauthorize'})}>Resume with current access</button>}
       {['checking','waiting'].includes(responsibility.state)&&<button type="button" disabled={busy} onClick={()=>void control({operation:'responsibility',threadId:thread,revision:responsibility.revision,action:'paused'})}>Pause</button>}
       {!['cancelled','completed'].includes(responsibility.state)&&<button type="button" disabled={busy} onClick={()=>void control({operation:'responsibility',threadId:thread,revision:responsibility.revision,action:'cancelled'})}>Cancel follow-up</button>}
      </div>}
      <div ref={messages} onScroll={e=>{const el=e.currentTarget;followLatest.current=el.scrollHeight-el.scrollTop-el.clientHeight<80;if(followLatest.current)setNewReply(false);}} className="assistant-chat-messages" aria-label={threadTitle} aria-busy={!!running||busy}>
       {loading?<p role="status">Loading conversation…</p>:timeline.length===0?<div className="assistant-chat-empty"><h2>What’s on your mind{firstName==='there'?'':', '+firstName}?</h2>{focus.selection?<button type="button" className="agent-starter" onClick={()=>suggest('What should I know before I talk to them? Flag anything still open.')}>Prepare me for the conversation</button>:<button type="button" className="agent-starter" disabled={busy} onClick={()=>suggest('Help me prepare for my next meeting using the client details and history I can access.')}><CalendarDays size={17} aria-hidden="true"/>Prepare for my next meeting</button>}</div>:timeline.map(t=>'actionId' in t?<TeamUpdate key={t.actionId} item={t} onChanged={refreshTeam}/>:'leadId' in t?<BriefCard key={t.id} work={state.connection?.conversations?{canWrite:!state.connection.paused&&state.connection.mode!=='read'}:undefined} handoff={canShare&&thread?{threadId:thread,onSaved:refreshTeam}:undefined} brief={t} busy={busy} choose={chooseBrief} stop={()=>{if(focus.selection?.replaces===t.id)focus.clear();void control({operation:'stopBrief',threadId:thread,requestId:t.id});}}/>:<article className="assistant-chat-turn" key={t.id}>
        {t.automatic?<p className="assistant-chat-meta"><span>Background check</span>{t.checkTime&&
         ' · Due '+new Date(t.checkTime.deadline).toLocaleString(undefined,{timeZone:t.checkTime.timezone,timeZoneName:'short'})+
         ' · Checked '+new Date(t.checkTime.asOf).toLocaleString(undefined,{timeZone:t.checkTime.timezone,timeZoneName:'short'})}</p>:<div className="assistant-chat-message assistant-chat-user"><span className="assistant-sr-only">You</span><p>{t.user_message}</p>{t.file_ids?.map((id,i)=><a key={id} href={'/dashboard/assistant/documents/'+id}>Attachment {i+1}{' · '}</a>)}</div>}
        <div className="assistant-chat-message assistant-chat-reply"><div className="assistant-message-author"><span className="assistant-message-avatar"><Sparkles size={15} aria-hidden="true"/></span><strong className="assistant-sr-only">Assistant</strong><span hidden={t.status==='completed'&&!t.prospectStatus} className="assistant-status" data-tone={t.prospectStatus&&!['Delivered','Saved and verified','Booked and verified','Rescheduled and verified','Handoff accepted','Handoff completed'].includes(t.prospectStatus)?'warning':t.status==='completed'?'success':['waiting','waiting_input','blocked','outcome_unknown','failed','interrupted'].includes(t.status)?'warning':'neutral'}>{t.prospectStatus??(t.privateWork?'Results':({waiting:'Needs your review',waiting_input:'Needs your input',outcome_unknown:'Check the outcome',completed:'Completed',queued:'Queued',running:'Working',failed:'Needs attention',interrupted:'Interrupted',blocked:'Blocked',paused:'Paused'} as Record<string,string>)[t.status])}</span></div>{t.privateWork&&<PrivateResults work={t.privateWork}/>}<AssistantMessage text={t.assistant_message||(['queued','running'].includes(t.status)?'Working in the background. You can leave this page.':'No reply was saved.')}/>{!t.automatic&&t.status==='completed'&&t.id===state.turns.at(-1)?.id&&styleIntent(t.user_message)&&<ReplyPreferences message={t.user_message}/>}{t.commitments?.length?<ul className="assistant-turn-activity" aria-label="Commitments">{t.commitments.map(item=><li key={item.label}><span>{item.label}</span> <strong>{item.status==='done'?'Done':item.status==='open'?'Open':'Cancelled'}</strong></li>)}</ul>:null}{t.citations?.length?<details><summary>Sources · {t.citations.length}</summary>{t.citations.map((c,i)=><blockquote key={i}>{c.quote} {c.kind==='lead'?<a href={'/dashboard/leads/'+c.id}>Open lead</a>:c.kind==='teammate'?'Teammate':c.kind==='handoff'?'Handoff at time of check':c.kind==='receipt'?'Mail status at time of check':c.kind==='email'?'Incoming email':c.kind==='booking'||c.kind==='availability'?'Calendar at time of check':c.kind==='calendar'?'Calendar entry':c.kind==='opportunity'?'Opportunity at time of check':c.kind==='service'?'Service incident':c.kind==='statement'?'Statement':<a href={'/dashboard/meetings/'+c.id}>Open meeting</a>}</blockquote>)}</details>:null}{t.meetingEvidence&&<div>{t.meetingEvidence.quotes.map(q=><blockquote key={q}>{q}</blockquote>)}<p className="assistant-chat-meta">{t.meetingEvidence.partial?'Some audio is missing. ':''}Check speaker names in the machine transcript. <a href={'/dashboard/meetings/'+t.meetingEvidence.id}>Open meeting</a></p></div>}<AssistantWorkPlan steps={t.work_plan??[]}/>{!state.handoffs?.some(h=>h.turnId===t.id&&h.status!=='review')&&(t.waiting_action_id||t.activity.some(a=>a.reviewUrl))&&<AssistantInlineReview key={t.prospectStatus} id={t.waiting_action_id??(t.activity.filter(a=>a.reviewUrl).at(-1)!.reviewUrl!.match(/action=([0-9a-f-]{36})/i)?.[1]??'')} onChanged={resolved=>{if(resolved)setReviewed(t.id);void load(thread);}}/>}{t.employee_replies?.map((r,i)=><p className="assistant-clarification" key={i}><strong>Your clarification:</strong> {r.text}</p>)}{t.activity.length>0&&<details className="assistant-turn-activity" open={['queued','running','failed','interrupted'].includes(t.status)}><summary>Activity · {t.activity.length} {t.activity.length === 1 ? 'update' : 'updates'}</summary><ul>{t.activity.map((a,i)=><li key={i}>{a.label}: {a.status.replaceAll('_',' ')}{a.reviewUrl&&<>{' · '}<a href={a.reviewUrl}>View action</a></>}</li>)}</ul></details>}</div>
       </article>)}{state.historyLimited&&<p className="assistant-chat-meta">Showing the latest 100 turns. The assistant uses recent conversation context.</p>}<div ref={bottom}/>
      </div>
      {newReply&&<button type="button" className="agent-jump" onClick={()=>{followLatest.current=true;setNewReply(false);bottom.current?.scrollIntoView({block:'nearest'});}}>Latest reply ↓</button>}
      <form className="assistant-chat-composer" onSubmit={send}>
       {!canBrief&&focus.selection&&<button className="assistant-chat-meta" type="button" onClick={focus.clear}>Clear lead selection</button>}
       {focus.problem&&<p role="alert">{focus.problem} <button type="button" onClick={focus.clear}>Clear selection</button></p>}
       {canBrief&&<BriefPicker busy={busy||focus.pending} value={focus.selection} canRead={!!state.connection?.conversations} onChange={chooseBrief}/>}
       {!thread&&outreachPrompt&&!briefTarget&&!pilot&&<p className="assistant-composer-note">Selected Outreach contact{outreachCall?" and call":""} · Vision will check the record first. <button type="button" className="dashboard-secondary-button" onClick={()=>select()}>Clear</button></p>}
       {followUp&&<p className="assistant-composer-note">Following up on {followUp.label} · Read only</p>}
       {correction&&correction!=='choose'&&<p className="assistant-composer-note">Updating the brief for {correction.label}</p>}
       {!thread&&!focus.selection&&state.meetingPilot&&<label className="assistant-chat-meta"><input type="checkbox" checked={!!pilot} disabled={busy||fileIds.length>0} onChange={e=>setPilot(e.target.checked?state.meetingPilot?.id:undefined)}/> Ask about this meeting · {state.meetingPilot.title} · Read-only pilot for fictional questions</label>}
       {state.analysisContext&&<p className="assistant-chat-meta">{state.analysisContext.reviewReplies?'Fictional email pilot · Sending requires your review. A new message cancels a pending email proposal.':state.analysisContext.prospects?'Prospect pilot · Fictional data only. A new message replaces a pending proposal in this chat.':state.analysisContext.style?'Private writing preference pilot · Use fictional examples. Each request starts fresh with your saved preference.':state.analysisContext.followUp?'Follow-up pilot · Fictional records only. Updates stay in this chat.':state.analysisContext.privateWork?'Private pilot · Fictional records only. Files and replies stay private. Nothing is sent.':'Read-only pilot · Use fictional questions only. I can compare the approved meeting records.'}</p>}
       {finishedPilot&&!running?<button type="button" className="dashboard-secondary-button" onClick={()=>select()}>Start a new chat</button>:<div className="agent-compose" data-tools={showTools}>
        {showTools&&<AssistantDocuments selected={fileIds} onChange={setFileIds} disabled={!!focus.selection||!!pilot||busy||!!activeWork||state.viewer}/>}
        <label className="assistant-sr-only" htmlFor="assistant-message">Message your assistant</label>
        <textarea ref={composer} id="assistant-message" rows={1} maxLength={8000-(!thread?outreachPrompt.length:0)} value={message} onChange={e=>setMessage(e.target.value)}
         onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&(e.ctrlKey||e.metaKey||!window.matchMedia('(pointer: coarse)').matches)){e.preventDefault();e.currentTarget.form?.requestSubmit();}}}
         placeholder={briefTarget?'Ask about this lead…':redirecting?'Update the instructions…':!thread&&outreachPrompt?'What should we do after this call?':'Ask your agent…'} disabled={busy||!!running&&!redirecting&&!briefTarget}/>
        {showTools&&<AssistantDictation key={thread??'new'} disabled={disabled||state.dictationAvailable===false||section!=='chat'} onUse={text=>{const combined=message?message+'\n'+text:text;if(combined.length>8000)return false;setMessage(combined);composer.current?.focus();return true;}}/>}
        <button type="submit" className="agent-send" aria-label={sendLabel} title={sendLabel} disabled={disabled||!message.trim()}><ArrowUp size={21} aria-hidden="true"/></button>
       </div>}
       {activeWork&&<div className="assistant-controls assistant-work-controls">{running&&!meetingThread&&<button type="button" className="dashboard-secondary-button" disabled={busy} onClick={()=>void control({operation:'assignment',threadId:thread,id:running.id,action:'pause'})}>Pause</button>}{['paused','blocked'].includes(activeWork.status)&&<button type="button" className="dashboard-secondary-button" disabled={busy} onClick={()=>void control({operation:'assignment',threadId:thread,id:activeWork.id,action:'resume',message:message.trim(),...(!activeWork.budget_managed?{maxCostDollars:Number(maxCost)}:{})})}>Resume saved work</button>}<button type="button" className="dashboard-secondary-button" disabled={busy} onClick={()=>void control({operation:'stop',threadId:thread,requestId:activeWork.id})}>Stop</button><button type="button" className="assistant-text-button" onClick={()=>onNavigate('work')}>View my work <ArrowUpRight size={14} aria-hidden="true"/></button></div>}
       {redirecting&&<p className="assistant-composer-note">Sending replaces the current instructions.</p>}
      </form>
     </div>
    </div>
    <dialog ref={historyDialog} className="assistant-history-dialog" aria-labelledby="assistant-history-title"><div className="assistant-heading"><h2 id="assistant-history-title">Conversations</h2><button type="button" className="assistant-icon-button" aria-label="Close conversations" onClick={()=>historyDialog.current?.close()}><X size={20} aria-hidden="true"/></button></div>{history()}</dialog>
   </section>
  </section>
  <section id="assistant-view-work" role="tabpanel" aria-labelledby="assistant-tab-work" hidden={section!=='work'}>
   <div className="assistant-view-heading"><h2>Keep work moving</h2><p>Your assignments, reviews, and goals in one place.</p></div>
   {workContent.reviews}{section==='work'&&<AssistantWork/>}{workContent.goals}<section className="assistant-panel assistant-routines"><div className="assistant-section-title"><Clock3 size={20} aria-hidden="true"/><h2>Recurring work</h2></div>   <section><p>Choose <a href="/dashboard/assistant/routines">routine templates and follow-up settings</a>, or ask for recurring work in chat. Times use each routine’s saved time zone. Results appear in your conversations.</p>{state.routines.length===0?<p>No routines yet.</p>:state.routines.map(r=><details key={r.id}><summary>{r.title} · {r.enabled?'Active':'Paused'}</summary><p>{r.instruction}</p><p>{r.template==='watch'?'Checks about every five minutes':r.cadence+' at '+r.local_time.slice(0,5)} {r.timezone} · Next: {new Date(r.next_run_at).toLocaleString()}</p>{r.last_error&&<p role="status">{r.last_error}</p>}<button className="dashboard-secondary-button" disabled={busy} onClick={()=>void control({operation:'routine',id:r.id,revision:r.revision,enabled:!r.enabled})}>{r.enabled?'Pause':'Resume'}</button></details>)}</section>
</section>
  </section>
  <section id="assistant-view-files" role="tabpanel" aria-labelledby="assistant-tab-files" hidden={section!=='files'}><div className="assistant-view-heading"><h2>Your files & results</h2><p>Keep source material and assistant-created documents close to the conversation.</p></div>{section==='files'&&<section className="assistant-panel"><AssistantDocuments library selected={fileIds} onChange={setFileIds} disabled={busy||!!activeWork||state.viewer}/>{fileIds.length>0&&<button type="button" className="dashboard-primary-button" onClick={()=>onNavigate('chat')}>Use {fileIds.length} selected {fileIds.length===1?'file':'files'} in chat <ArrowUpRight size={16} aria-hidden="true"/></button>}</section>}</section>
  <section id="assistant-view-activity" role="tabpanel" aria-labelledby="assistant-tab-activity" hidden={section!=='activity'}><div className="assistant-view-heading"><h2>A clear record of your assistant’s work</h2><p>Review what happened, what changed, and anything that needs attention.</p></div>{activityContent}</section>
  <section className={supportStyles.settings} id="assistant-view-settings" role="tabpanel" aria-labelledby="assistant-tab-settings" hidden={section!=='settings'}>
   <div className="assistant-view-heading"><h2>Make it work your way</h2><p>Manage your access, notifications, and assistant preferences.</p></div><nav className={supportStyles.settingsNav} aria-label="Assistant settings sections"><a href="#assistant-access">Access & allowance</a><a href="#assistant-notifications">Notifications</a><a href="#assistant-memory">Private memory</a><a href="#assistant-connections-title">Connections</a></nav>{error&&<p role="alert" className="assistant-notice">{error}</p>}<section id="assistant-access" className="assistant-panel"><div className="assistant-section-title"><ShieldCheck size={20} aria-hidden="true"/><h2>Access & allowance</h2></div><p className="assistant-chat-meta">{accessLabel}. Permissions apply to the dashboard assistant; other connections are managed separately below.</p><div className="assistant-chat-settings">   <form onSubmit={e=>{e.preventDefault();void control({operation:'connect',mode:state.viewer?'read':mode,conversations,...capabilities,notificationNumberId:mode!=='read'&&conversations&&capabilities.sms?capabilities.notificationNumberId:''});}}>
    <h3>Your access</h3><label>How should the assistant work?<select value={state.viewer?'read':mode} disabled={state.viewer||busy} onChange={e=>setMode(e.target.value)}><option value="read">Read and plan only</option><option value="review">Prepare changes for my review</option><option value="direct">Make changes when I ask</option></select></label>
    <fieldset><legend>Context the assistant can read</legend><label className="assistant-chat-check"><input type="checkbox" checked={conversations} onChange={e=>setConversations(e.target.checked)}/>Use customer conversations I’m allowed to access</label>
    <label className="assistant-chat-check"><input type="checkbox" checked={capabilities.meetings??false} onChange={e=>setCapabilities(c=>({...c,meetings:e.target.checked}))}/>Read my private meetings and team-shared meeting transcripts</label>
    </fieldset><fieldset><legend>Tools & recurring work</legend>{([['research','Research the public web and run sandbox calculations'],['sms','Send customer texts (standard SMS charges)'],['email','Prepare emails for my exact review before sending'],['calls','Connect calls through my saved employee phone (standard calling charges)'],['routines','Run recurring work while I’m away']] as const).map(([key,label])=><label key={key} className="assistant-chat-check"><input type="checkbox" checked={capabilities[key]} disabled={key!=='research'&&(state.viewer||mode==='read'||(['sms','email','calls'].includes(key)&&!conversations))} onChange={e=>setCapabilities(c=>({...c,[key]:e.target.checked}))}/>{label}</label>)}
    {capabilities.sms&&conversations&&mode!=='read'&&<label>Automatically text customers when the assistant books, moves or cancels a consultation<select value={capabilities.notificationNumberId} onChange={e=>setCapabilities(c=>({...c,notificationNumberId:e.target.value}))}><option value="">Choose a sending number</option>{state.numbers.map(n=><option key={n.id} value={n.id}>{n.phone}</option>)}</select><small>Required for assistant booking changes. Calendar’s other manual changes do not send these texts.</small></label>}
    </fieldset><fieldset><legend>Work after you leave</legend>{state.backgroundAvailable&&<label className="assistant-chat-check"><input type="checkbox" checked={capabilities.background??false} disabled={busy} onChange={e=>setCapabilities(c=>({...c,background:e.target.checked}))}/>Authorize these permissions for 30 days, including after I sign out</label>}
    <p>{capabilities.background?'Background work keeps these permissions after ordinary sign-out. Password changes, lost access, expiry or Disconnect stop it.':'Work continues after you close the page while this sign-in remains valid.'} Update access to renew, then resume paused routines. Disconnect below stops reading and changes. External apps are not enabled.</p>
    {state.connection?.expiresAt&&<p>Current access expires {new Date(state.connection.expiresAt).toLocaleString()}.</p>}
    </fieldset><button className="dashboard-primary-button" disabled={busy} type="submit">{state.connection?'Update my access':'Enable my assistant'}</button>
   </form>
   {state.canManageBudget&&<form onSubmit={e=>{e.preventDefault();void control({operation:'budget',dollars:Number(budget),uncapped});}}><h3>Models & usage</h3><p>Estimated company AI use this month: <strong>${state.monthlyUsed.toFixed(2)}</strong>. Includes uncertain requests reserved at their upper estimate.</p><details><summary>Models, usage breakdown & cost estimates</summary><p><strong>GPT-6.1 Sol</strong> handles everyday work, with reasoning adjusted to each task. GPT-6 Astra is reserved for exceptionally difficult analysis after Sol, up to two requests per assignment.</p><p>Estimated AI spending this month: <strong>${state.monthlyUsed.toFixed(2)}</strong>, including uncertain requests reserved at their upper estimate. Includes voice transcription. Shared by all employees; separate from website builds, SMS, and calls. OpenAI bills API usage separately from ChatGPT subscriptions.</p>{!!state.modelUsage?.length&&<ul>{state.modelUsage.map(row=><li key={row.model}>{row.model}: {row.requests} requests · ${row.estimated.toFixed(2)} estimated completed usage · ${row.reserved.toFixed(2)} reserved{row.completed>0&&<> · ${(row.estimated/row.completed).toFixed(3)} average per completed request</>}</li>)}</ul>}<p>For illustration, 10,000 input and 2,000 output tokens cost about $0.04 on Sol or $0.20 on Astra at standard rates, before tools. Reasoning tokens count as output; actual use varies. The ledger conservatively allows for cache-write costs, so these estimates are not an invoice.</p></details><label className="assistant-chat-check"><input type="checkbox" disabled={busy} checked={uncapped} onChange={e=>setUncapped(e.target.checked)}/>No monthly assistant spending cap</label><p>{uncapped?'Paid AI use can continue without a monthly dollar ceiling. Usage remains tracked; permissions, duplicate-action protection, and task step limits still apply.':'New chats use the shared monthly allowance without a separate per-message budget.'}</p><label>Monthly limit in US dollars<input type="number" min="0" max="1000" step="1" required disabled={busy||uncapped} value={budget} onChange={e=>setBudget(e.target.value)}/></label><p>To pause paid use, turn off uncapped spending and set the monthly limit to 0. Scheduled routines retain their own spending limits.</p><button className="dashboard-secondary-button" disabled={busy} type="submit">Save allowance</button></form>}{activeWork&&!activeWork.budget_managed&&<section><h3>Earlier assignment limit</h3><label>Maximum AI cost for this assignment (US dollars)<input type="number" min="0.25" max="25" step="0.25" value={maxCost} onChange={e=>setMaxCost(e.target.value)}/></label><p>This earlier assignment keeps its original limit. Adjust here, then return to Chat and resume saved work.</p></section>}
</div></section>
   {section==='settings'&&<><ReplyPreferences/><AssistantWork settingsOnly/></>}<section id="assistant-memory" className="assistant-panel assistant-memory">   <section><h3>Private memory</h3><p>Ask the assistant to remember or update a fact. It can search older chats. Forget removes this saved note; the original conversation and action history remain.</p>{state.memories.length===0?<p>No saved notes yet.</p>:state.memories.map(m=><details key={m.id}><summary>{m.title}</summary><p>{m.body}</p><button className="dashboard-secondary-button" disabled={busy} onClick={()=>void control({operation:'forget',id:m.id,revision:m.revision})}>Forget note</button></details>)}</section>
</section><details className="assistant-panel"><summary>Customer booking notifications</summary>   <section><p>Queued means waiting to send. Accepted means the SMS provider accepted it; check the Inbox for delivery. Failed or unknown needs your attention.</p>{state.notifications.map(n=><p key={n.id}>{n.phone}: {n.status} · <a href="/dashboard/inbox?channel=sms">Open Inbox</a></p>)}</section>
</details>{settingsContent}
  </section>
 </>;
}

function PrivateResults({work}:{work:NonNullable<ChatTurn['privateWork']>}){
 const {file,reply}=work;
 return <section aria-label="Private results">
  <p>{file?<a href={'/dashboard/assistant/documents/'+file.id}>{file.name}</a>:'No file created in this turn.'}</p>
  {reply?<details>
   <summary>{reply.current?'Private draft':'Earlier draft'} · {reply.subject}</summary>
   <p>To {reply.to}</p>
   <p style={{whiteSpace:'pre-wrap'}}>{reply.text}</p>
   <a href={reply.url}>Open conversation</a>
  </details>:<p>No reply drafted in this turn.</p>}
  <p className="assistant-chat-meta">Nothing sent.</p>
 </section>;
}
