import 'server-only';
import {randomUUID} from 'node:crypto';
import type {DashboardContext} from '@/lib/dashboard/data';
import {getDatabasePool} from '@/lib/dashboard/db';
import {AssistantError,resourceUri,type AssistantScope} from './config';
import {principal,type Principal} from './oauth';
import {asAssistant} from './access';
import type {ChatActivity,ChatState,ChatTurn} from './chat-contract';
import {chatLease} from './chat-lease';
import {requireSmsNumber} from '@/lib/sms/data';
import {searchMemories} from './memory';
import {listRoutines} from './routines';
import {listBookingNotifications} from './booking-notifications';
import {BACKGROUND_CLIENT,authorizeBackgroundIdentity,releaseBackgroundIdentity,revokeBackgroundIdentity,type BackgroundIdentity} from './background-identity';
import {validateDocumentAttachments,validateTurnDocumentAccess} from './documents';
import {validateRoutineWork} from './routine-policy';
import {validateTurnKnowledgeAccess} from './knowledge-lifecycle';
import {registerCheck,responsibilityState,type Wake} from './managed/responsibility';
import {buildBrief,enqueueMeeting,pilotOption,runtimeName,showMeetingAnswer} from './managed/meeting';
import {teamHistory,teamEnabled} from './team-handoffs';
import {briefsEnabled,briefHistory} from './lead-brief';
import {workCostSchema,WORK_MAX_STEPS} from './assignment-contract';

export const NATIVE_CLIENT='ta_native_dashboard';
function voiceAgentAvailable(p:Principal|null){
 return !!p&&p.context.role!=='viewer'&&!p.writesPaused&&p.scopes.includes('operations:read')&&
  process.env.ASSISTANT_VOICE_AGENT_ENABLED==='true'&&!!process.env.OPENAI_API_KEY?.trim()&&
  process.env.ASSISTANT_CHAT_ENABLED!=='false'&&process.env.OPERATIONS_ASSISTANT_ENABLED!=='false';
}
const owner=(c:DashboardContext)=>[c.workspace.id,c.user.id];
const unavailable=()=>new AssistantError('not_found','This conversation is unavailable.',404);
export async function nativePrincipal(c:DashboardContext,sessionId:string):Promise<Principal>{
 const row=(await getDatabasePool().query(`SELECT * FROM assistant_grants WHERE workspace_id=$1 AND user_id=$2 AND ((session_id=$3 AND client_id=$4) OR (authority='background' AND client_id=$5)) AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1`,[...owner(c),sessionId,NATIVE_CLIENT,BACKGROUND_CLIENT])).rows[0];
 if(!row)throw new AssistantError('connect_required','Enable your dashboard assistant to start chatting.',403);
 return principal(row);
}
export async function connectNative(c:DashboardContext,sessionId:string,mode:'read'|'review'|'direct',conversations:boolean,options:{onlyIfMissing?:boolean;background?:boolean;meetings?:boolean;research?:boolean;sms?:boolean;email?:boolean;calls?:boolean;routines?:boolean;notificationNumberId?:string}={}){
 if(c.role==='viewer'&&(options.onlyIfMissing||mode!=='read'))throw new AssistantError('read_only','Your account is read-only.',403);
 const scopes:AssistantScope[]=['operations:read','personal:read','memory:read','routines:read'];
 if(conversations)scopes.push('conversations:read');
 if(options.meetings)scopes.push('meetings:read');
 if(mode!=='read')scopes.push('operations:write','personal:write','memory:write');
 if(options.research)scopes.push('research:use');
 if(options.notificationNumberId){if(mode==='read'||!options.sms||!conversations)throw new AssistantError('notification_setup','Enable text sending to use booking notifications.',409);await requireSmsNumber(c,options.notificationNumberId,true);}
 if(mode!=='read'){
  if(options.sms&&conversations)scopes.push('conversations:send');
  if(options.email&&conversations)scopes.push('mail:send');
  if(options.calls&&conversations)scopes.push('voice:send');
  if(options.routines)scopes.push('routines:write');
 }
 const db=await getDatabasePool().connect();let identity:BackgroundIdentity|undefined;const grantId=randomUUID();
 try{
  await db.query('BEGIN');
  await db.query("INSERT INTO assistant_clients(id,name,redirect_uris) VALUES($1,'Dashboard assistant','[]') ON CONFLICT DO NOTHING",[NATIVE_CLIENT]);
  // Serialize explicit reconnects. A revoked connection is only replaced by this human action.
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[`${c.workspace.id}:${c.user.id}:native`]);
  // Initial setup shares the reconnect lock, but never retires an existing
  // authority. Even a paused or temporarily unverifiable grant must survive.
  const key=[...owner(c),sessionId,NATIVE_CLIENT,BACKGROUND_CLIENT];
  if(options.onlyIfMissing){
   const current=await db.query(`SELECT 1 FROM assistant_grants WHERE workspace_id=$1 AND user_id=$2 AND ((session_id=$3 AND client_id=$4) OR client_id=$5) AND revoked_at IS NULL LIMIT 1`,key);
   if(current.rowCount)throw new AssistantError('connection_changed','Vision access already exists. Refresh to check your connection.',409);
  }
  const retired=options.onlyIfMissing?{rows:[]}:await db.query(`UPDATE assistant_grants SET revoked_at=now() WHERE workspace_id=$1 AND user_id=$2 AND ((session_id=$3 AND client_id=$4) OR client_id=$5) AND revoked_at IS NULL RETURNING id`,key);
  if(options.background)identity=await authorizeBackgroundIdentity(c,sessionId,grantId,scopes,db);
  const inserted=identity?await db.query(`INSERT INTO assistant_grants(id,client_id,workspace_id,user_id,session_id,scopes,resource,expires_at,direct_actions,authority,identity_kind,identity_credential,consented_session_id)
   SELECT $1,$2,$3,$4,NULL,$6,$7,$8,$9,'background',$10,$11,s.id FROM "session" s JOIN workspace_memberships m ON m.user_id=s."userId" AND m.workspace_id=$3 AND m.status='active' JOIN workspaces w ON w.id=m.workspace_id AND w.status='active' WHERE s.id=$5 AND s."userId"=$4 AND s."expiresAt">now() AND (m.role<>'viewer' OR $12='read') RETURNING *`,[grantId,BACKGROUND_CLIENT,...owner(c),sessionId,scopes,resourceUri(),identity.expires_at,mode==='direct',identity.identity_kind,identity.identity_credential,mode]):await db.query(`INSERT INTO assistant_grants(id,client_id,workspace_id,user_id,session_id,scopes,resource,expires_at,direct_actions)
   SELECT $1,$2,$3,$4,s.id,$6,$7,s."expiresAt",$8 FROM "session" s
   JOIN workspace_memberships m ON m.user_id=s."userId" AND m.workspace_id=$3 AND m.status='active'
   JOIN workspaces w ON w.id=m.workspace_id AND w.status='active'
   WHERE s.id=$5 AND s."userId"=$4 AND s."expiresAt">now() AND (m.role<>'viewer' OR $9='read') RETURNING *`,
   [grantId,NATIVE_CLIENT,...owner(c),sessionId,scopes,resourceUri(),mode==='direct',mode]);
  if(!inserted.rows[0])throw unavailable();
  const fresh=await principal(inserted.rows[0],db);
  if(options.onlyIfMissing&&fresh.context.role==='viewer')throw new AssistantError('read_only','Your account is read-only.',403);
  await db.query('UPDATE assistant_grants SET notification_number_id=$2 WHERE id=$1',[inserted.rows[0].id,options.notificationNumberId||null]);
  await db.query('COMMIT');
  for(const g of retired.rows)await revokeBackgroundIdentity(g.id,c).catch(()=>{});
 }catch(e){await db.query('ROLLBACK');if(identity)await releaseBackgroundIdentity(identity).catch(()=>{});throw e;}finally{db.release();}
}
export async function saveChatBudget(c:DashboardContext,dollars:number,uncapped=false){
 const r=await getDatabasePool().query(`INSERT INTO assistant_chat_settings(workspace_id,monthly_limit_micros,updated_by,uncapped)
  SELECT w.id,$3,u.id,$4 FROM workspaces w JOIN workspace_memberships m ON m.workspace_id=w.id JOIN "user" u ON u.id=m.user_id
  WHERE w.id=$1 AND u.id=$2 AND w.status='active' AND m.status='active' AND m.role IN ('owner','admin')
  ON CONFLICT(workspace_id) DO UPDATE SET uncapped=EXCLUDED.uncapped,monthly_limit_micros=EXCLUDED.monthly_limit_micros,updated_by=EXCLUDED.updated_by,updated_at=now() RETURNING workspace_id`,[...owner(c),dollars*1000000,uncapped]);
 if(!r.rowCount)throw new AssistantError('forbidden','Only an owner or administrator can set the company allowance.',403);
}
export async function chatState(c:DashboardContext,sessionId:string,threadId?:string):Promise<ChatState>{
 const db=getDatabasePool();
 let turns:ChatTurn[]=[];
 if(threadId){
  if(!(await db.query('SELECT id FROM assistant_chat_threads WHERE workspace_id=$1 AND user_id=$2 AND id=$3 AND runtime_route IN (\'responses\',\'managed-meeting-v1\')',[...owner(c),threadId])).rowCount)throw unavailable();
  turns=(await db.query<ChatTurn>('SELECT id,(engine_state->\'brief\'->\'followUp\'->>\'trigger\' IN (\'change\',\'deadline\')) AS automatic,(engine_state ? \'brief\') AS analysis,(engine_state->>\'runtime\'=\'managed-meeting-v1\') AS managed,waiting_action_id,file_ids,user_message,assistant_message,status,activity,created_at,work_plan,employee_replies,budget_managed,max_cost_micros,blocked_reason,(SELECT COALESCE(sum(amount_micros),0) FROM assistant_chat_requests r WHERE r.turn_id=t.id) used_micros FROM assistant_owned_turns t WHERE thread_id=$1 ORDER BY created_at DESC,id DESC LIMIT 101',[threadId])).rows;
 }
 const [threads,settings,connection]=await Promise.all([
  db.query<ChatState['threads'][number]>(`SELECT h.id,h.title,CASE WHEN r.inconclusive THEN 'inconclusive' ELSE r.state END AS follow_up
   FROM assistant_chat_threads h LEFT JOIN assistant_responsibilities r ON h.id=r.thread_id
   WHERE h.workspace_id=$1 AND h.user_id=$2 AND h.runtime_route IN ('responses','managed-meeting-v1') ORDER BY h.updated_at DESC,h.id DESC LIMIT 101`,owner(c)),
  db.query<{monthly_limit_micros:string;uncapped:boolean;used:string}>(`SELECT s.monthly_limit_micros,s.uncapped,COALESCE(u.amount_micros,0) used FROM assistant_chat_settings s LEFT JOIN assistant_chat_usage u ON u.workspace_id=s.workspace_id AND u.month=date_trunc('month',now() AT TIME ZONE 'America/New_York')::date WHERE s.workspace_id=$1`,[c.workspace.id]),
  nativePrincipal(c,sessionId).catch(()=>null),
 ]);
 for(const turn of turns)if(turn.managed)await showMeetingAnswer(connection,turn);
 const candidates=(await db.query<{id:string}>('SELECT number_id id FROM sms_number_grants WHERE workspace_id=$1 AND user_id=$2 AND can_send=true',owner(c))).rows;
 const numbers=(await Promise.all(candidates.map(n=>requireSmsNumber(c,n.id,true).then(r=>({id:r.id,phone:r.phone})).catch(()=>null)))).filter((n):n is {id:string;phone:string}=>!!n);
 const [memories,routines,notifications]=connection?await Promise.all([searchMemories(connection),listRoutines(connection),connection.scopes.includes('conversations:read')?listBookingNotifications(connection):{items:[]}]):[{items:[]},{items:[]},{items:[]}];
 const notificationNumberId=connection?(await db.query('SELECT notification_number_id FROM assistant_grants WHERE id=$1',[connection.grantId])).rows[0]?.notification_number_id??'':'';
 const modelUsage=['owner','admin'].includes(c.role)?(await db.query(`SELECT model,count(*)::int requests,count(*) FILTER(WHERE status='completed')::int completed,COALESCE(sum(amount_micros) FILTER(WHERE status='completed'),0)::float8/1000000 estimated,COALESCE(sum(amount_micros) FILTER(WHERE status='reserved'),0)::float8/1000000 reserved FROM assistant_chat_requests WHERE workspace_id=$1 AND month=date_trunc('month',now() AT TIME ZONE 'America/New_York')::date GROUP BY model ORDER BY model`,[c.workspace.id])).rows:[];
 // Turns are loaded newest first and reversed only for presentation.
 const last=turns[0];
 const responsibility=threadId?await responsibilityState(c,threadId,connection):undefined;
 const redirect=!!(last?.analysis&&connection&&['queued','running'].includes(last.status)&&
  (!responsibility||responsibility.state==='checking')&&(await db.query(`SELECT 1 FROM assistant_owned_turns
  WHERE id=$1 AND grant_id=$2 AND engine_state->'brief'->'style' IS NULL`,[last.id,connection.grantId])).rowCount);
 const pilot=!threadId||redirect||(last?.analysis&&(last.status==='completed'||responsibility&&!['queued','running'].includes(last.status)))?await pilotOption(connection):undefined;
 const analysisContext=pilot&&process.env.TA_AGENT_ANALYSIS_ENABLED==='true'?{redirect:redirect||undefined,reviewReplies:pilot.reviewReplies,prospects:pilot.prospects,style:pilot.style,followUp:pilot.followUp,privateWork:pilot.privateWork,meetingId:pilot.id,parent:last?.id??null}:undefined;
 const briefs=threadId&&connection?await briefHistory(connection,threadId):[];
 const handoffs=threadId&&connection?await teamHistory(connection,threadId):[];
 const voiceConversation=!!connection&&!connection.writesPaused&&c.role!=='viewer'&&!analysisContext&&!last?.managed;
 return {voiceConversation,voiceAgent:voiceConversation&&voiceAgentAvailable(connection),handoffs,teamEnabled:teamEnabled(),briefs,briefsEnabled:briefsEnabled(),analysisContext,responsibility,meetingPilot:!threadId&&!analysisContext?pilot:undefined,uncapped:settings.rows[0]?.uncapped??false,modelUsage,numbers,memories:memories.items,routines:routines.items,notifications:notifications.items,threads:threads.rows.slice(0,100),hasMore:threads.rows.length>100,turns:turns.slice(0,100).reverse(),historyLimited:turns.length>100,
  backgroundAvailable:process.env.ASSISTANT_BACKGROUND_ENABLED==='true',dictationAvailable:process.env.ASSISTANT_DICTATION_ENABLED!=='false',
  connection:connection?{background:connection.authority==='background',expiresAt:connection.expiresAt.toISOString(),mode:connection.directActions?'direct':connection.scopes.includes('operations:write')?'review':'read',paused:connection.writesPaused,conversations:connection.scopes.includes('conversations:read'),meetings:connection.scopes.includes('meetings:read'),research:connection.scopes.includes('research:use'),sms:connection.scopes.includes('conversations:send'),email:connection.scopes.includes('mail:send'),calls:connection.scopes.includes('voice:send'),routines:connection.scopes.includes('routines:write'),notificationNumberId}:null,
  configured:(!!analysisContext||!!last?.managed||!!process.env.OPENAI_API_KEY?.trim())&&process.env.ASSISTANT_CHAT_ENABLED!=='false'&&process.env.OPERATIONS_ASSISTANT_ENABLED!=='false',
  monthlyLimit:Number(settings.rows[0]?.monthly_limit_micros??0)/1000000,monthlyUsed:Number(settings.rows[0]?.used??0)/1000000,canManageBudget:['owner','admin'].includes(c.role),viewer:c.role==='viewer'};
}
export async function beginChatTurn(p:Principal,threadId:string,id:string,message:string,maxCostDollars=1,fileIds:string[]=[],budgetManaged=false,meetingId?:string,analysis?:{parent:string|null;wake?:Wake;redirect?:boolean},voiceOnly:boolean|'agent'=false){
 workCostSchema.parse(maxCostDollars);
 return asAssistant(p,[],false,async fresh=>{
  if(voiceOnly&&(fresh.writesPaused||fresh.context.role==='viewer'||fileIds.length||meetingId||analysis||!budgetManaged||
   (voiceOnly==='agent'&&!voiceAgentAvailable(fresh))))
   throw new AssistantError('voice_unavailable','Voice conversation is unavailable for this account.',403);
  const db=await getDatabasePool().connect();
  try{
   await db.query('BEGIN');
   await db.query(`INSERT INTO assistant_chat_threads(id,workspace_id,user_id,title,runtime_route) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[threadId,...owner(fresh.context),message.slice(0,100),meetingId?runtimeName:"responses"]);
   const thread=(await db.query('SELECT runtime_route FROM assistant_chat_threads WHERE workspace_id=$1 AND user_id=$2 AND id=$3 FOR UPDATE',[...owner(fresh.context),threadId])).rows[0];
   if(!thread||(await db.query('SELECT 1 FROM assistant_lead_briefs WHERE id=$1',[id])).rowCount)throw unavailable();
   if((await db.query('SELECT 1 FROM assistant_chat_turns t WHERE thread_id=$1 AND NOT EXISTS (SELECT 1 FROM assistant_owned_turns o WHERE o.id=t.id) LIMIT 1',[threadId])).rowCount)throw unavailable();
   const existing=(await db.query('SELECT thread_id,user_message,max_cost_micros,file_ids,budget_managed,engine_state FROM assistant_owned_turns WHERE id=$1',[id])).rows[0];
   if(existing){if((existing.engine_state&&(!!existing.engine_state.voiceOnly!==!!voiceOnly||!!existing.engine_state.voiceAgent!==(voiceOnly==='agent')))||existing.engine_state?.parent!==analysis?.parent||existing.engine_state?.meetingId!==meetingId||existing.budget_managed!==budgetManaged||JSON.stringify(existing.file_ids)!==JSON.stringify(fileIds)||existing.thread_id!==threadId||existing.user_message!==message||Number(existing.max_cost_micros)!==Math.round(maxCostDollars*1000000))throw new AssistantError('conflict','This request identifier already belongs to another message.',409);await db.query('COMMIT');return false;}
   if(thread.runtime_route!==(meetingId?runtimeName:'responses'))throw new AssistantError('new_thread','Start a new chat for another question.',409);
   if(analysis?.redirect){
    if(!meetingId||!analysis.parent||analysis.wake)throw unavailable();
    // A correction and its replacement reservation commit together. Preserve the old provider journal for cleanup.
    const old=await db.query(`UPDATE assistant_owned_turns SET status='interrupted',finished_at=now(),
     assistant_message='Superseded by your new instructions.',engine_state=engine_state||'{"redirected":true}'::jsonb
     WHERE id=$1 AND thread_id=$2 AND grant_id=$3 AND status IN ('queued','running')
      AND engine_state->>'runtime'=$4 AND engine_state->>'meetingId'=$5
      AND engine_state ? 'brief' AND engine_state->'brief'->'style' IS NULL
      AND (engine_state->'brief'->'followUp' IS NULL OR EXISTS(
       SELECT 1 FROM assistant_responsibilities WHERE turn_id=$1 AND state='checking'))`,
     [analysis.parent,threadId,fresh.grantId,runtimeName,meetingId]);
    if(!old.rowCount)throw new AssistantError('stale_correction','This assignment changed. Refresh before updating it.',409);
   }
   if((await db.query("SELECT id FROM assistant_owned_turns WHERE thread_id=$1 AND status IN ('queued','running','waiting','waiting_input','paused','blocked','outcome_unknown')",[threadId])).rowCount)throw new AssistantError('busy','Wait for the current reply, resume it, or stop it first.',409);
   if(analysis&&!meetingId)throw unavailable();
   const brief=analysis?await buildBrief(db,fresh,threadId,analysis.parent,analysis.wake):undefined;
   if(!analysis&&(await db.query(`SELECT 1 FROM assistant_owned_turns WHERE thread_id=$1 AND ($2 OR engine_state->>'runtime'=$3) LIMIT 1`,[threadId,!!meetingId,runtimeName])).rowCount)
    throw new AssistantError('new_thread','Start a new chat for another question.',409);
   if(meetingId&&(fileIds.length||maxCostDollars!==1))throw new AssistantError('pilot_input','Ask one meeting question without attachments or custom limits.');
   await validateDocumentAttachments(fresh.context,fileIds,db);
   await db.query("INSERT INTO assistant_chat_turns(id,thread_id,grant_id,user_message,status,max_cost_micros,file_ids,budget_managed,engine_state) VALUES($1,$2,$3,$4,'queued',$5,$6,$7,$8)",[id,threadId,p.grantId,message,Math.round(maxCostDollars*1000000),fileIds,budgetManaged,voiceOnly?{voiceOnly:true,...(voiceOnly==='agent'?{voiceAgent:true}:{}),step:WORK_MAX_STEPS,input:[],instructions:''}:meetingId?{runtime:runtimeName,meetingId,brief,parent:analysis?.parent}:null]);
   if(brief?.followUp)await registerCheck(db,fresh,threadId,id,brief.followUp);
   if(meetingId)await enqueueMeeting(db,fresh,id,meetingId,brief);
   if(fileIds.length)await db.query('INSERT INTO assistant_document_uses(document_id,turn_id) SELECT unnest($1::uuid[]),$2',[fileIds,id]);
   await db.query('UPDATE assistant_chat_threads SET updated_at=now() WHERE id=$1',[threadId]);
   await db.query('COMMIT');return true;
  }catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}
 });
}
export async function assertTurnActive(p:Principal,id:string){
 await asAssistant(p,[],false,async fresh=>{
  if(process.env.ASSISTANT_CHAT_ENABLED==='false')throw new AssistantError('paused','Dashboard chat is paused.',503);
  const lease=chatLease.getStore();
  const r=await getDatabasePool().query(`SELECT t.id,t.engine_state->>'voiceAgent' AS spoken FROM assistant_owned_turns t JOIN assistant_chat_threads c ON c.id=t.thread_id WHERE t.id=$1 AND t.grant_id=$2 AND c.workspace_id=$3 AND c.user_id=$4 AND t.status IN ('queued','running') AND (t.routine_id IS NULL OR EXISTS(SELECT 1 FROM assistant_routines r WHERE r.id=t.routine_id AND r.enabled AND r.grant_id=t.grant_id)) AND ($5::uuid IS NULL OR (t.lease_token=$5 AND t.lease_until>now()))`,[id,p.grantId,...owner(p.context),lease?.turnId===id?lease.token:null]);
  if(!r.rowCount)throw new AssistantError('stopped','This reply stopped. Check its activity before repeating work.',409);
  if(r.rows[0]?.spoken==='true'&&!voiceAgentAvailable(fresh))
   throw new AssistantError('voice_unavailable','Voice access changed. Refresh Vision.',403);
  await validateTurnDocumentAccess(p.context,id);
  await validateTurnKnowledgeAccess(p.context,id);
  await validateRoutineWork(p,id);
 });
}
export async function stopChatTurn(c:DashboardContext,threadId:string,id:string){
 await getDatabasePool().query(`UPDATE assistant_owned_turns t SET status='interrupted',engine_state=CASE WHEN engine_state->>'runtime'='managed-meeting-v1' THEN engine_state END,finished_at=now(),assistant_message='Stopped. An action already in progress may still finish; check the activity and action receipts.' FROM assistant_chat_threads c WHERE c.id=t.thread_id AND c.workspace_id=$1 AND c.user_id=$2 AND c.id=$3 AND t.id=$4 AND t.status IN ('queued','running','waiting','waiting_input','paused','blocked','outcome_unknown')`,[...owner(c),threadId,id]);
}
export async function recordChatActivity(id:string,activity:ChatActivity){
 await getDatabasePool().query('UPDATE assistant_responses_turns SET activity=activity || $2::jsonb WHERE id=$1',[id,JSON.stringify([activity])]);
}
export async function finishChatTurn(id:string,message:string,status:'completed'|'failed'){
 const lease=chatLease.getStore();
 const finished=await getDatabasePool().query("UPDATE assistant_responses_turns SET assistant_message=$2,status=$3,finished_at=now(),engine_state=NULL,lease_token=NULL,lease_until=NULL WHERE id=$1 AND status IN ('queued','running') AND ($4::uuid IS NULL OR lease_token=$4) RETURNING routine_id",[id,message,status,lease?.turnId===id?lease.token:null]);
 if(finished.rows[0]?.routine_id)await getDatabasePool().query('UPDATE assistant_routines SET last_error=$2 WHERE id=$1',[finished.rows[0].routine_id,status==='failed'?message:null]);
}
export async function chatHistory(p:Principal,threadId:string){
 const r=await getDatabasePool().query<{user_message:string;assistant_message:string;status:string;file_ids:string[];employee_replies:{text:string}[]}>(`SELECT t.user_message,t.assistant_message,t.status,t.file_ids,t.employee_replies FROM assistant_responses_turns t JOIN assistant_chat_threads c ON c.id=t.thread_id WHERE c.workspace_id=$1 AND c.user_id=$2 AND c.id=$3 ORDER BY t.created_at DESC,t.id DESC LIMIT 20`,[...owner(p.context),threadId]);
 const items: {role:'user'|'assistant';content:string}[]=[];
 let bytes=0;
 for(const t of r.rows){
  const content=t.assistant_message+(t.status==='completed'?'':`\n[Turn status: ${t.status}. Check action receipts before retrying any work.]`);
  const request=t.user_message+(t.file_ids?.length?'\nEmployee attached file IDs (read with document tools): '+t.file_ids.join(', '):'')+(t.employee_replies?.length?'\nEmployee clarifications:\n'+t.employee_replies.map(r=>r.text).join('\n'):'');
  const size=Buffer.byteLength(request+content);if(bytes+size>32000)break;bytes+=size;
  items.unshift({role:'user',content:request},...(t.assistant_message?[{role:'assistant' as const,content}]:[]));
 }
 return items;
}
