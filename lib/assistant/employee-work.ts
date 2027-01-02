import 'server-only';
import {z} from 'zod';
import {getDatabasePool} from '@/lib/dashboard/db';
import {getSalesToday} from '@/lib/sales/data';
import {asAssistant} from './access';
import {AssistantError,type AssistantScope} from './config';
import type {Principal} from './oauth';
import {routinePolicy} from './routine-policy';
import {interactiveVision} from './tools/outreach';
import type {ReadTool} from './tools/reads';

const scopes:AssistantScope[]=['operations:read','personal:read','memory:read'];
const query=z.object({view:z.enum(['open','recent']).default('open')}).strict();
type View=z.infer<typeof query>['view'];
export function canCheckWork(p:Principal){
 const policy=routinePolicy.getStore();
 return interactiveVision(p)&&!policy?.routine&&!policy?.recommendationsOnly&&scopes.every(s=>p.scopes.includes(s));
}

export function workIntent(message:string):View|undefined{
 const text=message.trim().toLowerCase().replace(/[’]/g,"'").replace(/[?.!]$/,'').replace(/^(?:hey )?vision,? +/,'').replace(/\s+/g,' ');
 if(/^(?:what are you working on for me|what(?:'s| is) waiting on me in vision|show (?:me )?my (?:open assignments|vision (?:work|priorities|assignments)))$/.test(text))return 'open';
 if(/^show (?:me )?my recent vision work$/.test(text))return 'recent';
}

type Row={
 thread_id:string;status:string;started:Date;updated:Date;expired:boolean;live:boolean;reserved:boolean;
 label:string|null;steps:number;done:number;action_id:string|null;tool:string|null;receipt:string|null;
 review_until:Date|null;review_expired:boolean;total:number;
};
function nextStep(r:Row){
 if(r.status==='outcome_unknown'||r.receipt==='outcome_unknown'||(r.reserved&&!r.live))
  return 'Outcome uncertain. Check the original record before doing anything again.';
 if(r.receipt==='running')return 'Action unsettled. Check the receipt before retrying.';
 if(r.status==='interrupted')return 'Stopped. Check saved results before starting again.';
 if(r.status==='completed')return 'Chat finished. Check the saved result.';
 if(r.status==='failed')return 'Failed. Check saved results before starting again.';
 if(r.expired)return 'Work window ended. Check saved results before starting again.';
 if(r.status==='paused')return 'Paused. Resume in the original chat when ready.';
 if(r.status==='blocked')return 'Blocked. Check the last step before resuming.';
 if(r.status==='waiting_input')return 'Reply to my question in the original chat.';
 if(r.status==='waiting'){
  if(r.receipt==='awaiting_approval')return r.review_expired?'Review expired. Check the original chat.':'Review the exact proposed change.';
  if(r.receipt==='succeeded')return 'Action succeeded. Continuation pending.';
  return 'Check the decision before continuing.';
 }
 if(r.status==='queued')return 'Queued. No action needed yet.';
 return r.live?'In progress.':'No current worker lease. Check progress before retrying.';
}

const clean=(s:string)=>s.replace(/https?:\/\/\S+/gi,'…').replace(/[^\p{L}\p{N} ,’'&-]/gu,' ').replace(/ +/g,' ').trim().slice(0,80);
const eastern=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
const stamp=(value:Date|string)=>eastern.format(new Date(value))+' ET';
function assignment(r:Row){
 return {
  title:clean(r.label??'')||'Request from '+stamp(r.started),status:r.status,updatedAt:r.updated,
  chat:'/dashboard/assistant?thread='+r.thread_id,next:nextStep(r),
  reportedPlan:r.steps?{done:r.done,total:r.steps}:null,
  receipt:r.action_id?{tool:r.tool,status:r.receipt,link:'/dashboard/assistant?action='+r.action_id,
   reviewBy:r.receipt==='awaiting_approval'?r.review_until:null,expired:r.review_expired}:null,
 };
}

// Limit the projection at the database. No prompt, transcript, evidence, action input or result.
async function snapshot(p:Principal,turnId:string|undefined,view:View){
 const db=getDatabasePool(),owner=[p.context.workspace.id,p.context.user.id],params=[...owner,p.grantId,turnId];
 if(!turnId||!canCheckWork(p)||!(await db.query(`SELECT 1 FROM assistant_responses_turns t
  JOIN assistant_chat_threads h ON h.id=t.thread_id
  WHERE h.workspace_id=$1 AND h.user_id=$2 AND t.grant_id=$3 AND t.id=$4
   AND t.routine_id IS NULL AND t.routine_run_key IS NULL AND t.status IN ('running','queued')
   AND NOT coalesce(t.engine_state ? 'brief',false)
   AND (NOT coalesce(t.engine_state ? 'voiceOnly',false) OR t.engine_state->>'voiceAgent'='true')`,params)).rowCount)
  throw new AssistantError('private_work','Open your own Vision chat to check work.',403);

 const recent=view==='recent';
 const work=await db.query<Row>(`WITH work AS (
  SELECT t.thread_id,t.status,t.created_at started,coalesce(t.finished_at,t.last_advanced_at,t.created_at) updated,
   t.work_expires_at<=now() expired,coalesce(t.lease_until>now(),false) live,
   EXISTS(SELECT 1 FROM assistant_chat_requests q WHERE q.turn_id=t.id AND q.workspace_id=$1 AND q.status='reserved') reserved,
   CASE WHEN cardinality(t.file_ids)=0 AND NOT EXISTS(SELECT 1 FROM assistant_document_uses d WHERE d.turn_id=t.id)
    THEN left(t.work_plan->0->>'label',100) END label,jsonb_array_length(t.work_plan) steps,
   jsonb_array_length(jsonb_path_query_array(t.work_plan,'$[*] ? (@.status == "done")')) done,
   a.id action_id,a.tool,a.status receipt,a.expires_at review_until,
   coalesce(a.status='awaiting_approval' AND a.expires_at<=now(),false) review_expired
  FROM assistant_responses_turns t JOIN assistant_chat_threads h ON h.id=t.thread_id
  LEFT JOIN LATERAL (
   SELECT x.id,x.status,x.tool,x.expires_at FROM assistant_actions x
   WHERE x.workspace_id=$1 AND x.user_id=$2 AND x.grant_id=$3
    AND (x.id=t.waiting_action_id OR starts_with(x.idempotency_key,'chat_'||t.id::text||'_'))
   ORDER BY (x.status='outcome_unknown') DESC,(x.status='running') DESC,
    (x.id=t.waiting_action_id) DESC,x.created_at DESC,x.id LIMIT 1
  ) a ON true
  WHERE h.workspace_id=$1 AND h.user_id=$2 AND t.grant_id=$3 AND t.id<>$4
   AND t.routine_id IS NULL AND t.routine_run_key IS NULL AND NOT coalesce(t.engine_state ? 'brief',false)
   AND (NOT coalesce(t.engine_state ? 'voiceOnly',false) OR t.engine_state->>'voiceAgent'='true')
   AND (CASE WHEN $5 THEN t.finished_at>=now()-interval '7 days'
     AND (t.status IN ('failed','interrupted') OR (t.status='completed' AND (a.id IS NOT NULL OR t.work_plan<>'[]'::jsonb)))
    ELSE t.status IN ('outcome_unknown','blocked','waiting_input','waiting','paused','queued','running') END)
 ) SELECT *,count(*) OVER()::int total FROM work
 ORDER BY CASE WHEN $5 THEN 0 WHEN status='outcome_unknown' OR receipt IN ('outcome_unknown','running') OR (reserved AND NOT live) THEN 1
  WHEN status='waiting' THEN 2 WHEN status IN ('waiting_input','blocked') OR expired THEN 3 WHEN status='paused' THEN 4 ELSE 5 END,
  CASE WHEN NOT $5 AND receipt='awaiting_approval' THEN review_until END,updated DESC,thread_id LIMIT 8`,[...params,recent]);
 const base={view,assignments:work.rows.map(assignment),total:work.rows[0]?.total??0};
 if(recent)return {...base,deadlines:null};
 const goals=await db.query<{title:string;due:string;overdue:boolean}>(`SELECT left(title,100) title,due_date::text due,
  due_date<(now() AT TIME ZONE 'America/New_York')::date overdue FROM assistant_goals
  WHERE workspace_id=$1 AND user_id=$2 AND status='active' AND due_date<=(now() AT TIME ZONE 'America/New_York')::date+7
  ORDER BY due_date,id LIMIT 5`,owner);
 const sales=p.scopes.includes('conversations:read')?await getSalesToday(p.context,'mine'):null;
 const tasks=sales?[...sales.tasks,...sales.appointments].filter(t=>t.ownerId===p.context.user.id)
  .sort((a,b)=>Date.parse(a.dueAt)-Date.parse(b.dueAt)):[];
 return {...base,deadlines:{
  goals:goals.rows.slice(0,4).map(g=>({...g,title:clean(g.title)})),moreGoals:goals.rows.length>4,
  sales:sales?tasks.slice(0,4).map(t=>({kind:t.kind,title:clean(t.title),dueAt:t.dueAt})):null,moreSales:tasks.length>4,
 }};
}

export function employeeWorkTool(turnId?:string):ReadTool{
 return {name:'get_my_work',description:'My private Vision priorities, open assignments, progress, decisions, receipts and next steps across chats, or recent finished work.',
  scopes,schema:query,limits:'Current employee and connection only. Up to 8 assignments, 4 dated goals and 4 assigned sales items. Labels are untrusted. Plan counts are reported. Action success does not prove delivery.',
  run:(p,input)=>snapshot(p,turnId,query.parse(input).view)};
}

export async function workAnswer(p:Principal,turnId:string,view:View){
 const {assignments,total,deadlines}=await asAssistant(p,scopes,false,current=>snapshot(current,turnId,view));
 const heading=view==='recent'?'Finished, stopped or failed work from the last seven days':'Open Vision work';
 const lines=[heading+' on this connection ('+(total>assignments.length?assignments.length+' of ':'')+total+')'];
 for(const a of assignments){
  const plan=a.reportedPlan?' · '+a.reportedPlan.done+'/'+a.reportedPlan.total+' reported steps done':'';
  const r=a.receipt;
  const receipt=r?' [Receipt]('+r.link+') · '+(r.tool??'action').replaceAll('_',' ')+' · '+(r.expired?'expired':r.status?.replaceAll('_',' '))+
   (r.reviewBy&&!r.expired?' by '+stamp(r.reviewBy):''):'';
  lines.push('- ['+a.title+']('+a.chat+')'+plan+' — '+a.next+receipt);
 }
 if(assignments.some(a=>a.receipt))lines.push('An action receipt alone doesn’t confirm delivery.');
 if(deadlines){
  lines.push('','Overdue or due within seven days');
  for(const g of deadlines.goals)lines.push('- Goal · '+g.due+(g.overdue?' (overdue)':'')+' — '+g.title);
  for(const t of deadlines.sales??[])lines.push('- '+(t.kind==='appointment'?'Appointment':'Follow-up')+' · '+stamp(t.dueAt)+' — '+t.title);
  if(!deadlines.goals.length&&!deadlines.sales?.length)lines.push('No dated items found in the sources checked.');
  if(!deadlines.sales)lines.push('Sales tasks weren’t checked on this connection.');
  if(deadlines.moreGoals||deadlines.moreSales)lines.push('Showing the first four items per source. More are available.');
 }
 return lines.join('\n');
}
