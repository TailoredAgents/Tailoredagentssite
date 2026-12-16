import 'server-only';
import type {PoolClient} from 'pg';
import {z} from 'zod';
import {getDatabasePool} from '@/lib/dashboard/db';
import {requireScopes} from '../access';
import {principal,type Principal} from '../oauth';
import {forgetMemory,saveMemory} from '../memory';
import type {RecordView} from './analysis';

export type StyleVersion={id:string|null;revision:number};
export type StyleChange={action:'save'|'forget'|'none';quote:string};
const unavailable=()=>new Error('Private preference changed or unavailable');
function authorize(p:Principal){
 requireScopes(p,['memory:read','memory:write'],true);
 if(!p.directActions||process.env.OPERATIONS_ASSISTANT_DIRECT_ENABLED==='false'||process.env.TA_AGENT_MEETING_STOP==='true'||
   process.env.TA_AGENT_ANALYSIS_ENABLED!=='true'||process.env.TA_AGENT_MEETING_ENABLED!=='true'||
   process.env.ASSISTANT_CHAT_ENABLED==='false'||!p.context.user.email.endsWith('@example.test')||
   !enrolled(p))throw unavailable();
}
export function enrolled(p:Principal){
 return !!process.env.TA_AGENT_STYLE_PILOT&&z.array(z.object({workspace:z.uuid(),employee:z.string()}).strict()).max(20)
  .parse(JSON.parse(process.env.TA_AGENT_STYLE_PILOT)).some(e=>e.workspace===p.context.workspace.id&&e.employee===p.context.user.id);
}
async function current(p:Principal,db:Pick<PoolClient,'query'>,lock=false){
 authorize(p);
 const result=await db.query<{id:string;revision:number;body:string}>(`SELECT id,revision,body FROM assistant_memories
  WHERE workspace_id=$1 AND user_id=$2 AND managed_style AND archived_at IS NULL${lock?' FOR UPDATE':''}`,[p.context.workspace.id,p.context.user.id]);
 return result.rows[0];
}
export async function styleVersion(p:Principal,db:PoolClient):Promise<StyleVersion|undefined>{
 if(!enrolled(p))return;
 const note=await current(p,db);
 return {id:note?.id??null,revision:note?.revision??0};
}
function matches(expected:StyleVersion,note?:StyleVersion){
 if(expected.id!==(note?.id??null)||expected.revision!==(note?.revision??0))throw unavailable();
}
export async function styleRecord(p:Principal,version:StyleVersion):Promise<RecordView>{
 const note=await current(p,getDatabasePool());
 matches(version,note);
 return {id:'personal-style',kind:'style',title:'Private writing preference',partial:false,
  lines:note?[note.body]:[],revision:version.revision,hash:version.id??'absent'};
}
export function styleChange(raw:unknown,message:string,version:StyleVersion):StyleChange{
 const change=z.object({action:z.enum(['save','forget','none']),quote:z.string().trim().max(1000)}).strict().parse(raw);
 if(change.action==='save'?(!change.quote||!message.includes(change.quote)):change.quote!=='')throw unavailable();
 if(change.action==='forget'&&!version.id)throw unavailable();
 return change;
}
export async function commitStyle(db:PoolClient,grant:string,version:StyleVersion,change:StyleChange){
 const p=await principal((await db.query('SELECT * FROM assistant_grants WHERE id=$1 FOR SHARE',[grant])).rows[0],db);
 await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[p.context.workspace.id+':style:'+p.context.user.id]);
 matches(version,await current(p,db,true));
 if(change.action==='forget'&&version.id)await forgetMemory(p,version.id,version.revision,db);
 if(change.action==='save'){
  const saved=await saveMemory(p,{title:'Writing preference',body:change.quote,
   ...(version.id?{id:version.id,expectedRevision:version.revision}:{})},db);
  if(!version.id)await db.query('UPDATE assistant_memories SET managed_style=true WHERE id=$1',[saved.id]);
 }
}
