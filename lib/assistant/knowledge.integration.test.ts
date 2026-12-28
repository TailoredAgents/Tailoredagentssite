import {beforeAll,beforeEach,afterAll,describe,it,expect,vi} from 'vitest';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import type {Pool} from 'pg';
vi.mock('server-only',()=>({}));
import {getDatabasePool} from '@/lib/dashboard/db';
import {draftKnowledge,controlKnowledge,listKnowledge,readKnowledge} from './knowledge';
import {knowledgeVisible,validateTurnKnowledgeAccess} from './knowledge-lifecycle';
import {storeDocument,processDocuments,controlDocument,documentDownload,exportDocument,expireDocuments} from './documents';
import {knowledgeDraftSchema} from './knowledge-contract';
const url=process.env.ASSISTANT_KNOWLEDGE_TEST_DATABASE_URL,ws='00000000-0000-4000-8000-000000000001';let db:Pool;
const owner={user:{id:'knowledge-owner',name:'Owner',email:'knowledge-owner@example.test'},workspace:{id:ws,name:'Tailored Agents',slug:'tailored-agents'},role:'owner' as const},other={...owner,user:{id:'knowledge-other',name:'Other',email:'knowledge-other@example.test'}};
const input=()=>({title:'Discovery guide',topic:'Discovery',content:'Confirm the business process and employee owner before proposing automation.',provenance:'Confirmed by the operations owner.',effectiveOn:'2026-01-01',reviewOn:'2099-01-01',sources:[] as {id:string;chunk:string}[],replaces:null as string|null});
describe('Knowledge contracts',()=>{it('requires bounded text, real dates and explicit provenance',()=>{expect(knowledgeDraftSchema.safeParse(input()).success).toBe(true);for(const override of [{provenance:''},{content:'x'.repeat(12001)},{reviewOn:'2025-01-01'},{effectiveOn:'2026-02-30'}])expect(knowledgeDraftSchema.safeParse({...input(),...override}).success).toBe(false);});});
describe.skipIf(!url)('Published knowledge permissions, versions and source lifecycle',()=>{
 beforeAll(async()=>{
  const target=new URL(url!);if(!['127.0.0.1','localhost'].includes(target.hostname)||target.pathname!=='/ta_assistant_knowledge_test')throw Error('Use the disposable knowledge database.');
  vi.stubEnv('DATABASE_URL',url);vi.stubEnv('BETTER_AUTH_URL','http://localhost:3162');vi.stubEnv('BETTER_AUTH_SECRET','synthetic-knowledge-only-secret-at-least32');vi.stubEnv('DASHBOARD_AUTH_MODE','password');vi.stubEnv('DASHBOARD_ALLOWED_EMAILS','knowledge-owner@example.test,knowledge-other@example.test');vi.stubEnv('ASSISTANT_KNOWLEDGE_ENABLED','true');
  db=getDatabasePool();await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');for(const f of (await readdir('db/migrations')).filter(x=>x.endsWith('.sql')).sort())await db.query(await readFile('db/migrations/'+f,'utf8'));
  for(const c of [owner,other]){await db.query('INSERT INTO "user"(id,name,email) VALUES($1,$2,$3)',[c.user.id,c.user.name,c.user.email]);await db.query("INSERT INTO workspace_memberships(id,workspace_id,user_id,role,status) VALUES($1,$2,$3,'owner','active')",[randomUUID(),ws,c.user.id]);}
 },30000);
 beforeEach(async()=>{await db.query('TRUNCATE assistant_knowledge,assistant_documents,assistant_chat_threads CASCADE');await db.query("UPDATE workspace_memberships SET status='active',role='owner'");});
 afterAll(async()=>{await db?.end();delete (globalThis as {tailoredAgentsDatabasePool?:Pool}).tailoredAgentsDatabasePool;vi.unstubAllEnvs();});
 async function draft(c=owner,values=input()){return draftKnowledge(c,values,randomUUID());}
 async function publish(id:string,c=owner,audience='workspace',employees:string[]=[]){return controlKnowledge(c,id,{operation:'publish',revision:1,audience,employees,confirm:true});}
 async function file(){const d=await storeDocument(owner,{idempotency:randomUUID(),name:'source.txt',bytes:Buffer.from('Company guidance: confirm the employee owner.')});await processDocuments(1,d.id);return d;}
 async function turn(c=other){const thread=randomUUID(),id=randomUUID(),grant=randomUUID();await db.query("INSERT INTO assistant_clients(id,name,redirect_uris) VALUES('knowledge-tests','Tests','[]') ON CONFLICT DO NOTHING");await db.query(`INSERT INTO "session"(id,"userId",token,"expiresAt") VALUES($1,$2,$3,now()+interval '1 day')`,[id,c.user.id,randomUUID()]);await db.query("INSERT INTO assistant_grants(id,client_id,workspace_id,user_id,session_id,scopes,resource,expires_at) VALUES($1,'knowledge-tests',$2,$3,$4,ARRAY['operations:read'],'http://localhost:3162/api/mcp/operations',now()+interval '1 day')",[grant,ws,c.user.id,id]);await db.query('INSERT INTO assistant_chat_threads(id,workspace_id,user_id,title) VALUES($1,$2,$3,$4)',[thread,ws,c.user.id,'Knowledge work']);await db.query("INSERT INTO assistant_chat_turns(id,thread_id,grant_id,user_message,status,engine_state) VALUES($1,$2,$3,'Use guidance','queued','{\"notes\":\"cached guidance\"}')",[id,thread,grant]);return id;}
 it('keeps drafts private, publishes only after explicit human confirmation, and blocks other authors',async()=>{
  const k=await draft();expect((await listKnowledge(other)).items).toHaveLength(0);await expect(readKnowledge(other,k.id)).rejects.toThrow('unavailable');expect((await readKnowledge(owner,k.id)).status).toBe('draft');await expect(publish(k.id,other)).rejects.toThrow();await expect(controlKnowledge(owner,k.id,{operation:'publish',revision:1,audience:'workspace',employees:[],confirm:false})).rejects.toThrow();await publish(k.id);expect((await listKnowledge(other,'process')).items[0].id).toBe(k.id);expect((await readKnowledge(other,k.id))).toMatchObject({version:1,publisher:'Owner',audience:'workspace'});
 });
 it('rechecks active membership, workspace and write role at the service boundary',async()=>{
  const k=await draft();await publish(k.id);await expect(readKnowledge({...other,workspace:{...other.workspace,id:randomUUID()}},k.id)).rejects.toThrow();await db.query("UPDATE workspace_memberships SET status='suspended' WHERE user_id=$1",[other.user.id]);await expect(listKnowledge(other)).rejects.toThrow();await db.query("UPDATE workspace_memberships SET role='viewer' WHERE user_id=$1",[owner.user.id]);await expect(draft()).rejects.toThrow('cannot publish');await expect(controlKnowledge(owner,k.id,{operation:'archive',revision:2})).rejects.toThrow();
 });
 it('requires every source to already cover the published audience and resolves exact immutable citations',async()=>{
  const d=await file(),k=await draft(owner,{...input(),sources:[{id:d.id,chunk:'c1'}]});await expect(publish(k.id)).rejects.toThrow('Share every source');await controlDocument(owner,d.id,{operation:'share',revision:1,audience:'employees',employees:[other.user.id]});await expect(publish(k.id)).rejects.toThrow();await publish(k.id,owner,'employees',[other.user.id]);const detail=await readKnowledge(other,k.id);expect(detail.sources[0]).toMatchObject({id:d.id,chunk:'c1',hash:d.hash,url:d.url+'#c1'});expect(detail.audience).toBe('employees');
 });
 it('retains published source files beyond the temporary expiry and releases retention on withdrawal',async()=>{
  const d=await file();await controlDocument(owner,d.id,{operation:'share',revision:1,audience:'workspace'});const k=await draft(owner,{...input(),sources:[{id:d.id,chunk:'c1'}]});await publish(k.id);await db.query("UPDATE assistant_documents SET expires_at=now()-interval '1 day' WHERE id=$1",[d.id]);await expireDocuments();expect((await documentDownload(other,d.id)).document.expiresAt).toBeNull();await controlKnowledge(owner,k.id,{operation:'archive',revision:2});await expireDocuments();await expect(documentDownload(owner,d.id)).rejects.toThrow();
 });
 it('withdraws knowledge, cached work and generated results when source sharing changes',async()=>{
  const d=await file();await controlDocument(owner,d.id,{operation:'share',revision:1,audience:'workspace'});const k=await draft(owner,{...input(),sources:[{id:d.id,chunk:'c1'}]});await publish(k.id);const id=await turn();await readKnowledge(other,k.id,id);const result=await exportDocument(other,id,{format:'docx',title:'Guidance brief',body:'Use approved discovery guidance.',columns:[],rows:[],sources:[]});expect(result.status).toBe('ready');const action=randomUUID();await db.query("INSERT INTO assistant_actions(id,grant_id,workspace_id,user_id,tool,input_hash,idempotency_key,status,input) SELECT $1::uuid,grant_id,$2,$3,'prepare_send_email','synthetic',($1::uuid)::text,'awaiting_approval','{}' FROM assistant_chat_turns WHERE id=$4",[action,ws,other.user.id,id]);await db.query("UPDATE assistant_chat_turns SET status='waiting',waiting_action_id=$2 WHERE id=$1",[id,action]);await controlDocument(owner,d.id,{operation:'share',revision:2,audience:'private'});expect((await db.query('SELECT status FROM assistant_actions WHERE id=$1',[action])).rows[0].status).toBe('cancelled');expect((await listKnowledge(other)).items).toHaveLength(0);await expect(validateTurnKnowledgeAccess(other,id)).rejects.toThrow('changed');expect((await db.query('SELECT status,engine_state FROM assistant_chat_turns WHERE id=$1',[id])).rows[0]).toMatchObject({status:'interrupted',engine_state:null});await expect(documentDownload(other,result.id)).rejects.toThrow();
 });
 it('publishes corrections as a new version, stops old work, and rejects stale or older publication',async()=>{
  const first=await draft();await publish(first.id);const id=await turn();await readKnowledge(other,first.id,id);const second=await draft(owner,{...input(),content:'Updated discovery guidance.',replaces:first.id}),third=await draft(owner,{...input(),content:'Current discovery guidance.',replaces:first.id});await publish(third.id);expect((await listKnowledge(other)).items.map(k=>k.id)).toEqual([third.id]);expect((await readKnowledge(owner,first.id)).status).toBe('superseded');await expect(validateTurnKnowledgeAccess(other,id)).rejects.toThrow();await expect(publish(second.id)).rejects.toThrow('newer version');await expect(controlKnowledge(owner,third.id,{operation:'archive',revision:1})).rejects.toThrow('changed');
 });
 it('shows published guidance on its UTC date across database time zones and hides future entries',async()=>{
  const entry=await draft();await publish(entry.id);
  const client=await db.connect();
  try{
   await client.query('BEGIN');
   for(const zone of ['Pacific/Kiritimati','Etc/GMT+12']){
    await client.query("SELECT set_config('TimeZone',$1,true)",[zone]);
    for(const days of [0,1]){
     await client.query("UPDATE assistant_knowledge SET effective_on=(now() AT TIME ZONE 'UTC')::date+$2::int WHERE id=$1",[entry.id,days]);
     const rows=await client.query(`SELECT 1 FROM assistant_knowledge k WHERE ${knowledgeVisible} AND k.id=$3`,[ws,other.user.id,entry.id]);
     expect(rows.rowCount).toBe(days===0?1:0);
    }
   }
  }finally{await client.query('ROLLBACK');client.release();}
 });
 it('flags stale and conflicting topics without mixing drafts into approved answers',async()=>{
  const first=await draft(),second=await draft(other,{...input(),content:'Different discovery process.'});await publish(first.id);await publish(second.id,other);await draft(other);await db.query("UPDATE assistant_knowledge SET effective_on='2020-01-01',review_on='2021-01-01' WHERE id=$1",[first.id]);expect((await readKnowledge(other,first.id))).toMatchObject({stale:true,conflicts:1});expect((await listKnowledge(other)).items).toHaveLength(2);
 });
 it('deletes all versions and derived copies while preserving only an empty audit record',async()=>{
  const first=await draft();await publish(first.id);const second=await draft(owner,{...input(),replaces:first.id});await publish(second.id);await controlKnowledge(owner,second.id,{operation:'delete',revision:2});expect((await listKnowledge(other)).items).toHaveLength(0);expect((await db.query('SELECT content,provenance,status FROM assistant_knowledge')).rows).toEqual([{content:'',provenance:'',status:'archived'},{content:'',provenance:'',status:'archived'}]);
 });
 it('source deletion removes archived and draft copies of extracted guidance as well',async()=>{
  const d=await file(),k=await draft(owner,{...input(),sources:[{id:d.id,chunk:'c1'}]});await controlDocument(owner,d.id,{operation:'delete',revision:1});expect((await readKnowledge(owner,k.id))).toMatchObject({content:'',provenance:'',sources:[],status:'archived'});
 });
 it('does not charge AI for deterministic knowledge search, publication or correction',async()=>{const k=await draft();await publish(k.id);await readKnowledge(other,k.id);expect((await db.query('SELECT count(*)::int n FROM assistant_chat_requests')).rows[0].n).toBe(0);});
});
