import {saveProgram,approveProgram} from '@/lib/revenue-share/service';
import {signAndSend} from '@/lib/revenue-share/signing';
import {starterTemplates} from '@/lib/revenue-share/templates';
import {beforeAll,beforeEach,afterAll,describe,it,expect,vi} from 'vitest';
import {randomUUID,createHash,randomBytes} from 'node:crypto';
import {readdir,readFile} from 'node:fs/promises';
import type {Pool} from 'pg';
vi.mock('server-only',()=>({}));
import {StripeInvoiceClient} from '@/lib/billing/stripe-invoice-actions';
import {billingChanges} from './tools/billing-changes';
import {getDatabasePool} from '@/lib/dashboard/db';
import {registerClient,validateAuthorization,createConsent,finishConsent,exchange,authenticate,hash} from './oauth';
import {prepareAction,executeAction,reviewAction,manageConnection,listActions,readAction} from './actions';
import {listGoals} from './goals';
import {POST} from '@/app/api/mcp/operations/route';
import {GET as metadata} from '@/app/.well-known/oauth-protected-resource/api/mcp/operations/route';
import {readTools} from './tools/reads';
import {asAssistant} from './access';
import {getLead,getClient,getContact,getSite,getProject} from '@/lib/operations/data';
import {saveClient} from '@/lib/operations/service';
import {availableSlots} from '@/lib/booking/calendar';
import {getCalendarEntry} from '@/lib/booking/staff';
import {getSalesRecord} from '@/lib/sales/data';
import {getManagedProfile,getManagedCard,getCardAiSettings,changeCardSettings} from '@/lib/smart-cards/settings';
import {resolveCard,getCardProfile} from '@/lib/smart-cards/data';
const url=process.env.ASSISTANT_TEST_DATABASE_URL;
const workspace='00000000-0000-4000-8000-000000000001';
const owner={user:{id:'assistant-owner',name:'Owner',email:'owner@example.test'},workspace:{id:workspace,name:'Tailored Agents',slug:'tailored-agents'},role:'owner' as const};
const other={...owner,user:{id:'assistant-other',name:'Other',email:'other@example.test'}};
const origin='http://localhost:3162',resource=origin+'/api/mcp/operations',callback='https://chatgpt.com/connector_platform/oauth/callback';
const allScopes=['operations:read','operations:write','conversations:read','conversations:send','personal:read','personal:write'];
let pool:Pool;
async function authorization(scopes=allScopes,direct=false){
 const client=await registerClient({client_name:'Synthetic ChatGPT',redirect_uris:[callback]});
 const verifier=randomBytes(32).toString('base64url');
 const request=await validateAuthorization({client_id:client.client_id,redirect_uri:callback,response_type:'code',resource,scope:scopes.join(' '),state:'test-state',code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});
 const nonce=await createConsent(request,owner,'owner-session');
 const location=new URL(await finishConsent(nonce,owner,'owner-session',scopes,true,direct));
 return {client,verifier,code:location.searchParams.get('code')!,location};
}
async function connection(scopes=allScopes,direct=false){
 const c=await authorization(scopes,direct),tokens=await exchange({grant_type:'authorization_code',client_id:c.client.client_id,code:c.code,redirect_uri:callback,code_verifier:c.verifier,resource});
 const request=new Request(resource,{headers:{authorization:'Bearer '+tokens.access_token}});
 const p=await authenticate(request);return {...c,tokens,p,request};
}
function rpc(token:string,method:string,params?:unknown){return POST(new Request(resource,{method:'POST',headers:{authorization:'Bearer '+token,accept:'application/json, text/event-stream','content-type':'application/json','mcp-protocol-version':'2025-03-26'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}));}
describe.skipIf(!url)('Operations OAuth and execution integration',()=>{
 beforeAll(async()=>{
  const target=new URL(url!);if(!['localhost','127.0.0.1'].includes(target.hostname)||target.pathname!=='/ta_assistant_test')throw new Error('Use only the dedicated local disposable assistant database.');
  vi.stubEnv('DATABASE_URL',url);vi.stubEnv('BETTER_AUTH_URL',origin);vi.stubEnv('DASHBOARD_AUTH_MODE','password');vi.stubEnv('DASHBOARD_ALLOWED_EMAILS','owner@example.test,other@example.test');vi.stubEnv('BETTER_AUTH_SECRET','synthetic-assistant-only-secret-at-least32');vi.stubEnv('OPERATIONS_ASSISTANT_ENABLED','true');vi.stubEnv('OPERATIONS_ASSISTANT_WRITES_ENABLED','true');
  pool=getDatabasePool();await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await pool.query('CREATE TABLE schema_migrations(filename text PRIMARY KEY,applied_at timestamptz DEFAULT now())');
  for(const filename of (await readdir('db/migrations')).filter(x=>x.endsWith('.sql')).sort()){await pool.query(await readFile('db/migrations/'+filename,'utf8'));await pool.query('INSERT INTO schema_migrations(filename) VALUES($1)',[filename]);}
  for(const u of [owner,other]){await pool.query('INSERT INTO "user"(id,name,email) VALUES($1,$2,$3)',[u.user.id,u.user.name,u.user.email]);await pool.query("INSERT INTO workspace_memberships(id,workspace_id,user_id,role,status) VALUES($1,$2,$3,'owner','active')",[randomUUID(),workspace,u.user.id]);}
 },30000);
 beforeEach(async()=>{
  await pool.query('TRUNCATE assistant_actions,assistant_tokens,assistant_codes,assistant_consents,assistant_grants,assistant_clients,assistant_goals,request_rate_limits CASCADE');
  await pool.query("UPDATE workspace_memberships SET role='owner',status='active' WHERE user_id=$1",[owner.user.id]);
  await pool.query(`INSERT INTO "session"(id,"userId",token,"expiresAt") VALUES('owner-session',$1,'synthetic-session-token',now()+interval '2 days') ON CONFLICT(id) DO UPDATE SET "expiresAt"=EXCLUDED."expiresAt"`,[owner.user.id]);
 });
 it('creates all three draft types via OAuth, then delivers only a personal release once with the exact recipient and version',async()=>{
  const basic=await connection(allScopes,true);
  const basicList=await (await rpc(basic.tokens.access_token,'tools/list')).json();
  expect(basicList.result.tools.map((t:{name:string})=>t.name)).not.toContain('prepare_send_agreement');
  const scopes=['agreements:read','agreements:write','agreements:send'];
  const direct=await connection(scopes,true),reviewed=await connection(scopes,false);
  const call=async(name:string,args:unknown={})=>{
   const response=await (await rpc(direct.tokens.access_token,'tools/call',{name,arguments:args})).json();
   expect(response.result?.isError,JSON.stringify(response.result?.content?.[0]?.text)).not.toBe(true);
   return response.result.structuredContent.data;
  };
  const transport=vi.fn<typeof fetch>(async()=>Response.json({id:'fixture-provider-accepted'}));
  vi.stubGlobal('fetch',transport);
  vi.stubEnv('REVENUE_SHARE_ARTIFACT_KEY',Buffer.alloc(32,7).toString('base64'));
  vi.stubEnv('REVENUE_SHARE_EMAIL_ENABLED','true');vi.stubEnv('RESEND_API_KEY','fixture');vi.stubEnv('REVENUE_SHARE_FROM_EMAIL','finance@example.test');
  try{
   const settings={company:{legalName:'Test Co',address:'1 Fiction St',jurisdiction:'Test state',contactEmail:'contracts@example.test'},
    partnerRateBps:1100,recruiterRateBps:255,partnerMonths:7,departureMonths:4,payoutDay:8};
   const program=await saveProgram(owner,{requestId:randomUUID(),mode:'test',settings,templates:starterTemplates});
   const {fingerprint}=(await pool.query('SELECT fingerprint FROM crm_agent_programs WHERE id=$1',[program.id])).rows[0];
   await approveProgram(owner,{id:program.id,fingerprint,confirm:true});
   const client=randomUUID(),partner=randomUUID();
   await pool.query("INSERT INTO clients(id,workspace_id,name) VALUES($1,$2,'MCP customer')",[client,workspace]);
   await pool.query("INSERT INTO crm_referral_partners(id,workspace_id,name) VALUES($1,$2,'MCP partner')",[partner,workspace]);
   for(const [kind,entityId,recipient] of [['customer_service',client,'customer@example.test'],['internal_commission',other.user.id,other.user.email],['external_referral',partner,'partner@example.test']]){
    const directory=await call('get_agreement_directory',{kind,mode:'test',q:entityId});
    expect(directory.items[0]).toMatchObject({entityId,identityId:null,blocked:false});
    const change={kind,entityId,identityId:null,recipient,requestId:randomUUID(),programId:directory.programs[0].id,mode:'test',
     representativeId:owner.user.id,representativeLegalName:'Test Representative',representativeTitle:'Director',
     fields:{legalName:'Synthetic Party',address:'1 Synthetic St',signerName:'Named Signer',signerTitle:'Owner',effectiveOn:'2026-12-01',
      scope:'Provide the agreed services.',cancellation:'Notice in writing.',taxEvidence:'Private tax check',taxTreatment:'not_taxable',
      interval:'month',recurringCents:kind==='customer_service'?45000:0,setupCents:0}};
    const op={idempotencyKey:randomUUID(),operation:{action:'draft_agreement',change}};
    const receipt=await call('execute_action',op);
    expect(receipt).toMatchObject({status:'succeeded',result:{status:'draft',invitationQueued:false}});
    expect((await call('execute_action',op)).result.id).toBe(receipt.result.id);
    const id=receipt.result.id,doc=await call('get_agreement',{id});
    expect(doc.body).toContain('Named Signer');expect(JSON.stringify(doc)).not.toContain('Private tax check');
    expect((await call('list_agreements',{kind,q:id,stage:'draft'})).items[0].id).toBe(id);
    const exact={id,mode:doc.mode,digest:doc.digest,recipient};
    await expect(executeAction(direct.p,'send_agreement',exact,randomUUID())).rejects.toThrow(/released/);
    await signAndSend(owner,id,{digest:doc.digest,name:change.representativeLegalName,consent:true,releaseTo:recipient});
    expect((await call('get_agreement',{id})).releasedToMyAccount).toBe(true);
    expect((await call('list_agreements',{kind,q:id,stage:'released'})).total).toBe(1);
    for(const wrong of [{mode:'live'},{recipient:'changed@example.test'},{digest:'a'.repeat(64)}])
     await expect(executeAction(direct.p,'send_agreement',{...exact,...wrong},randomUUID())).rejects.toThrow(/released/);
    const proposal=await prepareAction(reviewed.p,'send_agreement',exact,randomUUID());
    expect(proposal.status).toBe('awaiting_approval');
    expect(transport).not.toHaveBeenCalled();
    const send={idempotencyKey:randomUUID(),operation:{action:'send_agreement',change:exact}};
    const issued=await call('execute_action',send);
    expect(issued).toMatchObject({status:'succeeded',result:{invitation:'provider_accepted',inboxDeliveryConfirmed:false}});
    await call('execute_action',send);
    expect((await reviewAction(owner,proposal.id,'approve')).status).toBe('failed');
    expect(transport).toHaveBeenCalledTimes(1);expect(JSON.parse(String(transport.mock.calls[0][1]?.body)).to).toBe(recipient);
    transport.mockClear();
   }
   await pool.query("UPDATE workspace_memberships SET role='member' WHERE user_id=$1",[owner.user.id]);
   await expect(readTools.find(t=>t.name==='list_agreements')!.run(direct.p,{})).rejects.toThrow(/Finance/);
  }finally{
   vi.unstubAllGlobals();vi.stubEnv('REVENUE_SHARE_EMAIL_ENABLED','false');vi.stubEnv('RESEND_API_KEY','');
   await pool.query("UPDATE workspace_memberships SET role='owner' WHERE user_id=$1",[owner.user.id]);
  }
 },30000);
 it('requires separate meeting consent, filters tools and enforces private meeting ownership',async()=>{
  const id=randomUUID();await pool.query("INSERT INTO meetings(id,workspace_id,owner_user_id,title,source,status,transcript) VALUES($1,$2,$3,'Private discovery','upload','review','Private fixture transcript')",[id,workspace,other.user.id]);
  const ordinary=await connection(['operations:read']);
  const denied=await rpc(ordinary.tokens.access_token,'tools/call',{name:'get_meeting',arguments:{id}});expect(await denied.text()).not.toContain('Private fixture transcript');
  const granted=await connection(['operations:read','meetings:read']);
  const tool=readTools.find(t=>t.name==='get_meeting_transcript')!;expect(tool.scopes).toEqual(['meetings:read']);
  await expect(tool.run(granted.p,{id,offset:0})).rejects.toThrow('unavailable');
  await pool.query("UPDATE meetings SET visibility='team' WHERE id=$1",[id]);
  const before=(await pool.query('SELECT updated_at FROM meetings WHERE id=$1',[id])).rows[0].updated_at;
  expect(await tool.run(granted.p,{id,offset:0})).toMatchObject({text:'Private fixture transcript',complete:true,nextOffset:null});
  expect((await pool.query('SELECT updated_at FROM meetings WHERE id=$1',[id])).rows[0].updated_at).toEqual(before);
  await pool.query('DELETE FROM meetings WHERE id=$1',[id]);
 });
 async function relationshipLead(){const id=randomUUID();await pool.query("INSERT INTO leads(id,workspace_id,name,organization,email,source) VALUES($1,$2,'Relationship fixture','','person@example.test','manual')",[id,workspace]);return id;}
 it('denies relationship writes to read-only grants and preserves passive overview reads',async()=>{
  const id=await relationshipLead(),c=await connection(['operations:read']);
  const result=await (await rpc(c.tokens.access_token,'tools/call',{name:'get_relationship_overview',arguments:{kind:'lead',id}})).json();expect(result.result.isError).not.toBe(true);
  const v={kind:'lead',id,requestId:randomUUID(),recipientUserId:owner.user.id,nextAction:'Review this relationship',context:'Synthetic only',dueAt:'2026-11-12T15:00:00Z'};
  await expect(prepareAction(c.p,'request_relationship_handoff',v,'read-only-handoff')).rejects.toThrow();
  expect((await pool.query('SELECT id FROM crm_relationship_handoffs WHERE lead_id=$1',[id])).rowCount).toBe(0);
 });
 it('requires configured review and deduplicates approved relationship handoffs',async()=>{
  const id=await relationshipLead(),c=await connection(),v={kind:'lead',id,requestId:randomUUID(),recipientUserId:owner.user.id,nextAction:'Prepare discovery questions',context:'No customer contact',dueAt:'2026-11-12T15:00:00Z'};
  const proposal=await prepareAction(c.p,'request_relationship_handoff',v,'review-handoff-001');expect(proposal.status).toBe('awaiting_approval');expect((await pool.query('SELECT id FROM crm_relationship_handoffs WHERE id=$1',[v.requestId])).rowCount).toBe(0);
  const results=await Promise.all([reviewAction(owner,proposal.id,'approve'),reviewAction(owner,proposal.id,'approve')]);expect(results.some(r=>r.status==='succeeded')).toBe(true);expect((await pool.query('SELECT id FROM crm_relationship_handoffs WHERE id=$1',[v.requestId])).rowCount).toBe(1);
  const handoff=readTools.find(t=>t.name==='get_relationship_handoff')!;expect(await handoff.run(c.p,{id:v.requestId})).toMatchObject({status:'pending',revision:1});
 });
 it('supports explicitly delegated discovery and introductions without upgrading read-only access',async()=>{
  const id=await relationshipLead(),c=await connection(allScopes,true);
  const v={kind:'lead',id,fields:{problems:'Duplicate data entry',opportunities:'Explore an agent'}};
  const first=await executeAction(c.p,'save_business_discovery',v,'discovery-direct-001');expect(first.status).toBe('succeeded');await executeAction(c.p,'save_business_discovery',v,'discovery-direct-001');expect((await pool.query('SELECT id FROM crm_discovery_notes WHERE lead_id=$1',[id])).rowCount).toBe(1);
  const introduction=await executeAction(c.p,'record_introduction',{kind:'lead',id,partnerId:'',name:'Synthetic introducer',organization:'',note:'User supplied attribution'},'introduction-direct-001');expect(introduction.status).toBe('succeeded');expect((await pool.query('SELECT id FROM crm_introductions WHERE lead_id=$1',[id])).rowCount).toBe(1);
 });
 it('keeps meeting metadata out of relationship reads without a meeting scope',async()=>{
  const id=await relationshipLead(),meeting=randomUUID(),c=await connection(['operations:read']);await pool.query("INSERT INTO meetings(id,workspace_id,owner_user_id,title,source,status,visibility,lead_id) VALUES($1,$2,$3,'Team meeting fixture','upload','review','team',$4)",[meeting,workspace,owner.user.id,id]);
  expect(await readTools.find(t=>t.name==='get_relationship_overview')!.run(c.p,{kind:'lead',id})).toMatchObject({meetings:[]});
 });
 afterAll(async()=>{await pool?.end();delete (globalThis as {tailoredAgentsDatabasePool?:Pool}).tailoredAgentsDatabasePool;vi.unstubAllEnvs();});
 it('keeps operating-model writes unavailable to read-only grants',async()=>{
  const id=await relationshipLead(),c=await connection(['operations:read']);
  await expect(prepareAction(c.p,'save_solution_brief',{requestId:randomUUID(),kind:'lead',id,title:'Read-only draft',status:'draft',fields:{workflow:'Synthetic workflow'}},'readonly-solution')).rejects.toThrow();
  await expect(prepareAction(c.p,'capture_encounter',{requestId:randomUUID(),notes:'Read-only encounter',channel:'meetup',ownerUserId:owner.user.id},'readonly-capture')).rejects.toThrow();
  expect((await pool.query('SELECT id FROM crm_solution_briefs WHERE lead_id=$1',[id])).rowCount).toBe(0);
  expect(await readTools.find(t=>t.name==='get_company_operating_guide')!.run(c.p,{})).toMatchObject({version:'2026-11-10'});
 });
 it('reviews exact solution drafts before writing and preserves their sources and version',async()=>{
  const id=await relationshipLead(),c=await connection(),v={requestId:randomUUID(),kind:'lead',id,title:'Synthetic automation pilot',status:'draft',fields:{workflow:'Known manual document intake',assumptions:'Volume unknown'}};
  const proposal=await prepareAction(c.p,'save_solution_brief',v,'review-solution-001');expect(proposal.status).toBe('awaiting_approval');
  expect((await pool.query('SELECT id FROM crm_solution_briefs WHERE lead_id=$1',[id])).rowCount).toBe(0);
  expect((await reviewAction(owner,proposal.id,'approve')).status).toBe('succeeded');
  const result=await readTools.find(t=>t.name==='get_solution_briefs')!.run(c.p,{kind:'lead',id});expect(result).toMatchObject({briefs:[{title:v.title,status:'draft',revision:1}]});
 });
 it('allows explicitly delegated sparse capture with duplicate-safe receipts and no implicit messaging',async()=>{
  const c=await connection(allScopes,true),v={requestId:randomUUID(),channel:'meetup',notes:'Synthetic prospect known only from a meetup',ownerUserId:owner.user.id};
  const first=await executeAction(c.p,'capture_encounter',v,'capture-direct-001');expect(first.status).toBe('succeeded');
  await executeAction(c.p,'capture_encounter',v,'capture-direct-001');
  const rows=(await pool.query('SELECT e.id,l.source,l.email,l.phone,l.delivery_status FROM crm_encounters e JOIN leads l ON l.id=e.lead_id WHERE e.notes=$1',[v.notes])).rows;expect(rows).toHaveLength(1);expect(rows[0]).toMatchObject({source:'manual',email:null,phone:null,delivery_status:'not_configured'});
 });
 it('does not turn Operations write scope or job descriptions into finance privileges',async()=>{
  const c=await connection(allScopes,true);await pool.query("UPDATE workspace_memberships SET role='member' WHERE user_id=$1",[owner.user.id]);
  await expect(executeAction(c.p,'create_referral_partner',{requestId:randomUUID(),name:'Unauthorized private partner'},'no-finance-access')).rejects.toThrow();
  expect((await pool.query("SELECT id FROM crm_referral_partners WHERE name='Unauthorized private partner'")).rowCount).toBe(0);
  expect(await readTools.find(t=>t.name==='list_referral_partners')!.run(c.p,{})).toMatchObject({full:false,partners:[]});
 });
 it('binds OAuth to exact callback, resource, identity and scopes; stores only token hashes',async()=>{
  const c=await connection();expect(c.location.searchParams.get('state')).toBe('test-state');expect(c.p.context.user.id).toBe(owner.user.id);expect(c.p.scopes).toEqual(allScopes);
  const saved=(await pool.query('SELECT * FROM assistant_tokens')).rows;expect(saved).toHaveLength(2);expect(JSON.stringify(saved)).not.toContain(c.tokens.access_token);expect(saved.some(t=>t.token_hash===hash(c.tokens.access_token))).toBe(true);
  await expect(validateAuthorization({client_id:c.client.client_id,redirect_uri:'https://evil.example',response_type:'code',resource,scope:'operations:read',state:'s',code_challenge:'a'.repeat(43),code_challenge_method:'S256'})).rejects.toThrow();
  await expect(exchange({grant_type:'refresh_token',client_id:c.client.client_id,refresh_token:c.tokens.refresh_token,resource:origin+'/api/mail'})).rejects.toThrow();
 });
 it('requires one-time direct authority and executes through the real MCP handler without dashboard approval',async()=>{
  const c=await connection();expect(c.p.directActions).toBe(false);
  const args={idempotencyKey:'direct-goal-001',operation:{action:'save_goal',change:{title:'A goal saved directly'}}};
  const denied=await (await rpc(c.tokens.access_token,'tools/call',{name:'execute_action',arguments:args})).json();expect(denied.result.isError).toBe(true);expect((await listGoals(owner)).total).toBe(0);
  await expect(manageConnection(other,c.p.grantId,'direct')).rejects.toThrow();
  await manageConnection(owner,c.p.grantId,'direct');
  const responses=await Promise.all([rpc(c.tokens.access_token,'tools/call',{name:'execute_action',arguments:args}),rpc(c.tokens.access_token,'tools/call',{name:'execute_action',arguments:args})]);
  const receipts=await Promise.all(responses.map(async r=>(await r.json()).result.structuredContent.data));
  expect(receipts.some(r=>r.status==='succeeded'&&r.executionAuthority==='delegated')).toBe(true);expect((await listGoals(owner)).total).toBe(1);
  const row=(await pool.query('SELECT approved_at,execution_authority FROM assistant_actions WHERE id=$1',[receipts[0].id])).rows[0];expect(row).toEqual({approved_at:null,execution_authority:'delegated'});
  await manageConnection(owner,c.p.grantId,'reviewed');
  await expect(executeAction(c.p,'save_goal',{title:'Blocked'},'direct-goal-002')).rejects.toThrow('Enable direct');
  expect((await listGoals(owner)).total).toBe(1);
 });
 it('binds direct consent to selected scopes and still honors pause, revoke and live roles',async()=>{
  const c=await connection(['personal:write','personal:read'],true);expect(c.p.directActions).toBe(true);
  await expect(executeAction(c.p,'create_opportunity',{businessName:'Denied',title:'No access'},'direct-no-scope')).rejects.toThrow();
  await manageConnection(owner,c.p.grantId,'pause');await expect(executeAction(c.p,'save_goal',{title:'Paused'},'direct-paused')).rejects.toThrow();
  await manageConnection(owner,c.p.grantId,'resume');
  await pool.query("UPDATE workspace_memberships SET role='viewer' WHERE user_id=$1",[owner.user.id]);
  await expect(executeAction(c.p,'save_goal',{title:'Read only'},'direct-viewer')).rejects.toThrow();
  await expect(authorization(['personal:write'],true)).rejects.toThrow();
  await pool.query("UPDATE workspace_memberships SET role='owner' WHERE user_id=$1",[owner.user.id]);
  await expect(authorization(['operations:read'],true)).rejects.toThrow('change permission');
  await manageConnection(owner,c.p.grantId,'revoke');await expect(executeAction(c.p,'save_goal',{title:'Revoked'},'direct-revoked')).rejects.toThrow();
  expect((await listGoals(owner)).total).toBe(0);
 });
 it('rechecks direct authority for nested delivery work and the direct-mode stop switch',async()=>{
  const c=await connection(allScopes,true);let ran=false;
  await asAssistant(c.p,['personal:write'],true,async fresh=>{
   await manageConnection(owner,c.p.grantId,'reviewed');
   await expect(asAssistant(fresh,['personal:write'],true,async()=>{ran=true;})).rejects.toThrow('Enable direct');
  },true);
  expect(ran).toBe(false);
  await manageConnection(owner,c.p.grantId,'direct');vi.stubEnv('OPERATIONS_ASSISTANT_DIRECT_ENABLED','false');
  try{await expect(executeAction(c.p,'save_goal',{title:'Stopped'},'direct-switch')).rejects.toThrow('paused by the administrator');}finally{vi.stubEnv('OPERATIONS_ASSISTANT_DIRECT_ENABLED','true');}
  expect((await listGoals(owner)).total).toBe(0);
 });
 it('rejects wrong PKCE and client without consuming a valid code',async()=>{
  const c=await authorization();const args={grant_type:'authorization_code',client_id:c.client.client_id,code:c.code,redirect_uri:callback,code_verifier:c.verifier,resource};
  await expect(exchange({...args,code_verifier:'b'.repeat(43)})).rejects.toThrow();await expect(exchange({...args,client_id:'wrong-client'})).rejects.toThrow();expect((await exchange(args)).access_token).toMatch(/^ta_ops_/);
 });
 it('consumes consent once and blocks a forged user, session or expanded scopes',async()=>{
  const client=await registerClient({client_name:'test',redirect_uris:[callback]});const request=await validateAuthorization({client_id:client.client_id,redirect_uri:callback,response_type:'code',resource,state:'s',scope:'operations:read',code_challenge:'a'.repeat(43),code_challenge_method:'S256'});const nonce=await createConsent(request,owner,'owner-session');
  await expect(finishConsent(nonce,other,'owner-session',['operations:read'],true)).rejects.toThrow();await expect(finishConsent(nonce,owner,'wrong-session',['operations:read'],true)).rejects.toThrow();await expect(finishConsent(nonce,owner,'owner-session',['operations:write'],true)).rejects.toThrow();
  expect(new URL(await finishConsent(nonce,owner,'owner-session',['operations:read'],true)).searchParams.has('code')).toBe(true);await expect(finishConsent(nonce,owner,'owner-session',['operations:read'],true)).rejects.toThrow();
 });
 it('rotates refresh tokens, prevents expansion and revokes a replayed family',async()=>{
  const c=await connection(['operations:read']);const args={grant_type:'refresh_token',client_id:c.client.client_id,refresh_token:c.tokens.refresh_token,resource};
  await expect(exchange({...args,scope:'operations:write'})).rejects.toThrow();const fresh=await exchange(args);expect(fresh.refresh_token).not.toBe(c.tokens.refresh_token);await expect(exchange(args)).rejects.toThrow();await expect(authenticate(new Request(resource,{headers:{authorization:'Bearer '+fresh.access_token}}))).rejects.toThrow();
 });
 it('blocks expired, revoked, suspended, signed-out and wrong-workspace identities',async()=>{
  const c=await connection();await pool.query("UPDATE workspace_memberships SET status='suspended' WHERE user_id=$1",[owner.user.id]);await expect(authenticate(c.request)).rejects.toThrow();await pool.query("UPDATE workspace_memberships SET status='active' WHERE user_id=$1",[owner.user.id]);
  await pool.query('UPDATE assistant_grants SET expires_at=now()-interval \'1 second\' WHERE id=$1',[c.p.grantId]);await expect(authenticate(c.request)).rejects.toThrow();await pool.query('UPDATE assistant_grants SET expires_at=now()+interval \'1 day\' WHERE id=$1',[c.p.grantId]);
  await pool.query('DELETE FROM "session" WHERE id=$1',['owner-session']);await expect(authenticate(c.request)).rejects.toThrow();
 });
 it('requires a live editor role and exact granted scopes for proposals',async()=>{
  const c=await connection(['operations:read']);await expect(prepareAction(c.p,'save_goal',{title:'Private'},'request-0001')).rejects.toThrow();
  const full=await connection();await pool.query("UPDATE workspace_memberships SET role='viewer' WHERE user_id=$1",[owner.user.id]);await expect(prepareAction(full.p,'save_goal',{title:'Private'},'request-0001')).rejects.toThrow();await expect(authorization()).rejects.toThrow();
  await expect(authorization(['conversations:read','conversations:send'])).rejects.toThrow();
 });
 it('prepares without changing data, requires the same human owner, and executes once despite concurrent approvals',async()=>{
  const c=await connection();const requests=await Promise.all([prepareAction(c.p,'save_goal',{title:'Weekly target'},'request-0001'),prepareAction(c.p,'save_goal',{title:'Weekly target'},'request-0001')]);expect(requests[0].id).toBe(requests[1].id);expect((await listGoals(owner)).total).toBe(0);
  await expect(prepareAction(c.p,'save_goal',{title:'Different target'},'request-0001')).rejects.toThrow('original content');await expect(reviewAction(other,requests[0].id,'approve')).rejects.toThrow();
  await Promise.all([reviewAction(owner,requests[0].id,'approve'),reviewAction(owner,requests[0].id,'approve')]);expect((await listGoals(owner)).total).toBe(1);expect((await readAction(c.p,requests[0].id)).status).toBe('succeeded');expect((await listGoals(other)).total).toBe(0);
 });
 it('rejects stale goal changes and never overwrites another user’s goal',async()=>{
  const c=await connection(),a=await prepareAction(c.p,'save_goal',{title:'Initial'},'goal-create');await reviewAction(owner,a.id,'approve');const goal=(await listGoals(owner)).items[0];
  const b=await prepareAction(c.p,'save_goal',{id:goal.id,expectedRevision:1,title:'Stale'},'goal-change');await pool.query('UPDATE assistant_goals SET revision=2,title=\'Human edit\' WHERE id=$1',[goal.id]);expect((await reviewAction(owner,b.id,'approve')).status).toBe('failed');expect((await listGoals(owner)).items[0].title).toBe('Human edit');
 });
 it('honors pause, revoke, expiry and reject before approval',async()=>{
  const c=await connection(),a=await prepareAction(c.p,'save_goal',{title:'Target'},'request-0001');await manageConnection(owner,c.p.grantId,'pause');await expect(reviewAction(owner,a.id,'approve')).rejects.toThrow();await manageConnection(owner,c.p.grantId,'resume');
  await pool.query("UPDATE assistant_actions SET expires_at=now()-interval '1 second' WHERE id=$1",[a.id]);await expect(reviewAction(owner,a.id,'approve')).rejects.toThrow('expired');expect((await reviewAction(owner,a.id,'reject')).status).toBe('cancelled');
  await manageConnection(owner,c.p.grantId,'revoke');await expect(authenticate(c.request)).rejects.toThrow();expect((await listGoals(owner)).total).toBe(0);
 });
 it('isolates receipts to a single grant and provides stateless MCP discovery and structured output',async()=>{
  const c=await connection(),otherConnection=await connection();const a=await prepareAction(c.p,'save_goal',{title:'One connection'},'request-0001');await expect(readAction(otherConnection.p,a.id)).rejects.toThrow();expect((await listActions(otherConnection.p)).items).toHaveLength(0);
  const discovery=await metadata();expect((await discovery.json()).resource).toBe(resource);
  expect((await POST(new Request(resource,{method:'POST',headers:{'content-type':'application/json'},body:'{}'}))).status).toBe(401);
  const init=await rpc(c.tokens.access_token,'initialize',{protocolVersion:'2025-03-26',capabilities:{},clientInfo:{name:'test',version:'1'}});expect(init.status).toBe(200);
  const list=await rpc(c.tokens.access_token,'tools/list');const listed=await list.json();expect(listed.result.tools.length).toBeGreaterThan(30);
  for(const removed of ['list_factory_projects','get_factory_project','get_build_status']) expect(listed.result.tools).not.toContainEqual(expect.objectContaining({name:removed}));
  expect(listed.result.tools.find((t:{name:string})=>t.name==='prepare_save_goal').inputSchema.properties.change).toBeDefined();
  const sms=listed.result.tools.find((t:{name:string})=>t.name==='prepare_send_sms');expect(sms.inputSchema.properties.change.properties.to).toBeDefined();expect(sms.annotations.openWorldHint).toBe(true);
  const who=await rpc(c.tokens.access_token,'tools/call',{name:'whoami',arguments:{}});const result=await who.json();expect(result.result.structuredContent.data.user.id).toBe(owner.user.id);expect(result.result.isError).not.toBe(true);
  const rejected=await POST(new Request(resource,{method:'POST',headers:{origin:'https://evil.example',authorization:'Bearer '+c.tokens.access_token,'content-type':'application/json'},body:'{}'}));expect(rejected.status).toBe(403);
 });
 it('returns only granted tools and refuses an unlisted mutation',async()=>{
  const c=await connection(['operations:read']);const listed=await (await rpc(c.tokens.access_token,'tools/list')).json();expect(listed.result.tools.some((t:{name:string})=>t.name==='list_goals')).toBe(false);expect(listed.result.tools.some((t:{name:string})=>t.name.startsWith('prepare_'))).toBe(false);
  const result=await (await rpc(c.tokens.access_token,'tools/call',{name:'prepare_save_goal',arguments:{idempotencyKey:'test-key',change:{title:'No'}}})).json();expect(result.result?.isError??!!result.error).toBe(true);
 });
 it('runs reviewed sales notes, follow-ups and mockup requests through shared services',async()=>{
  const c=await connection();const created=await prepareAction(c.p,'create_opportunity',{businessName:'Synthetic company',title:'Website consultation',email:'synthetic@example.test',ownerUserId:owner.user.id},'create-sales');
  const saved=await reviewAction(owner,created.id,'approve');expect(saved.status).toBe('succeeded');const opportunityId=saved.result as string;
  const note=await prepareAction(c.p,'log_activity',{opportunityId,body:'The user confirmed these needs.'},'sales-note');expect((await reviewAction(owner,note.id,'approve')).status).toBe('succeeded');
  const task=await prepareAction(c.p,'create_follow_up',{opportunityId,title:'Prepare consultation',ownerUserId:other.user.id,dueAt:new Date(Date.now()+86400000).toISOString()},'sales-task');
  const reviewed=(await pool.query('SELECT review_context FROM assistant_actions WHERE id=$1',[task.id])).rows[0].review_context;expect(reviewed.customer).toBe('Synthetic company');expect(reviewed.assignedTo).toBe('Other');
  expect((await reviewAction(owner,task.id,'approve')).status).toBe('succeeded');await reviewAction(owner,task.id,'approve');expect((await pool.query('SELECT id FROM crm_tasks WHERE opportunity_id=$1',[opportunityId])).rowCount).toBe(1);
  const mockup=await prepareAction(c.p,'request_mockup',{opportunityId,brief:'Prepare a website demonstrating the agreed service.'},'sales-mockup');expect((await reviewAction(owner,mockup.id,'approve')).status).toBe('succeeded');expect((await pool.query('SELECT id FROM factory_build_requests')).rowCount).toBe(0);
  const stale=await prepareAction(c.p,'log_activity',{opportunityId,body:'Another user-confirmed note.'},'sales-stale');await pool.query("UPDATE crm_opportunities SET title='Changed by a teammate' WHERE id=$1",[opportunityId]);expect((await reviewAction(owner,stale.id,'approve')).status).toBe('failed');
 });
 it('creates a reviewed time block without booking or contacting a visitor',async()=>{
  const c=await connection();const a=await prepareAction(c.p,'block_time',{profile:'austin',startsAt:new Date(Date.now()+86400000).toISOString(),minutes:60},'block-calendar');
  expect((await reviewAction(owner,a.id,'approve')).status).toBe('succeeded');expect((await pool.query("SELECT id FROM booking_slots WHERE status='blocked'")).rowCount).toBe(1);expect((await pool.query("SELECT id FROM booking_slots WHERE status='booked'")).rowCount).toBe(0);
 });
 it('creates client delivery records through review, returning usable IDs and revisions',async()=>{
  const c=await connection();
  const perform=async(tool:string,input:unknown,key:string)=>{
   const action=await prepareAction(c.p,tool,input,key);
   const result=await reviewAction(owner,action.id,'approve');expect(result.status).toBe('succeeded');
   await reviewAction(owner,action.id,'approve');
   return (result.result as {recordId:string}).recordId;
  };
  const clientId=await perform('save_client',{name:'Delivery customer'},'delivery-client');
  const contactId=await perform('save_contact',{clientId,name:'Customer contact',email:'delivery@example.test',isPrimary:true},'delivery-contact');
  expect((await getContact(owner,clientId,contactId))?.is_primary).toBe(true);
  const siteId=await perform('save_site',{name:'Delivery website',url:'https://delivery.example.test'},'delivery-site');
  const projectId=await perform('save_project',{clientId,siteId,name:'Delivery project',ownerUserId:owner.user.id},'delivery-project');
  expect((await getSite(owner,siteId))?.client_id).toBe(clientId);
  const milestoneId=await perform('add_milestone',{projectId,title:'Review first draft',dueAt:'2026-12-01'},'delivery-milestone');
  const recordId=await perform('add_project_record',{projectId,kind:'decision',title:'Approved color direction',body:'Customer supplied blue.'},'delivery-decision');
  const project=await getProject(owner,projectId);expect(project?.records.map(r=>r.id)).toContain(recordId);expect(project?.milestones).toHaveLength(1);
  const milestone=project!.milestones.find(m=>m.id===milestoneId)!;
  await perform('update_milestone_status',{projectId,milestoneId,status:'completed',expectedUpdatedAt:milestone.updatedAt},'delivery-complete');
  expect((await getProject(owner,projectId))?.milestones[0].status).toBe('completed');
  expect((await getClient(owner,clientId))?.contacts).toHaveLength(1);
 });
 it('rejects stale edits inside the domain transaction and preserves newer changes',async()=>{
  const c=await connection(),created=await prepareAction(c.p,'save_client',{name:'Revision customer'},'revision-create');
  const clientId=((await reviewAction(owner,created.id,'approve')).result as {recordId:string}).recordId;
  const client=(await getClient(owner,clientId))!;
  await expect(prepareAction(c.p,'save_client',{clientId,name:'Missing revision'},'revision-missing')).rejects.toThrow();
  const proposal=await prepareAction(c.p,'save_client',{clientId,name:'Stale change',expectedUpdatedAt:client.updatedAt},'revision-stale');
  // Preserve the reviewed identity to exercise CAS rather than label comparison.
  await pool.query("UPDATE clients SET notes='A teammate added this',updated_at=updated_at+interval '1 second' WHERE id=$1",[clientId]);
  expect((await reviewAction(owner,proposal.id,'approve')).status).toBe('failed');
  expect((await getClient(owner,clientId))?.notes).toBe('A teammate added this');
  const fresh=(await getClient(owner,clientId))!;
  const changes=await Promise.all(['First edit','Second edit'].map((name,i)=>prepareAction(c.p,'save_client',{clientId,name,expectedUpdatedAt:fresh.updatedAt},'revision-race-'+i)));
  const results=await Promise.all(changes.map(a=>reviewAction(owner,a.id,'approve')));
  expect(results.filter(r=>r.status==='succeeded')).toHaveLength(1);expect(results.filter(r=>r.status==='failed')).toHaveLength(1);
 });
 it('authorizes the shared service against current membership rather than a supplied role',async()=>{
  const form=new FormData();form.set('name','Denied customer');
  await pool.query("UPDATE workspace_memberships SET role='viewer' WHERE user_id=$1",[owner.user.id]);
  expect((await saveClient(owner,form)).status).toBe('error');
  expect((await pool.query("SELECT id FROM clients WHERE name='Denied customer'")).rowCount).toBe(0);
 });
 it('reviews appointment edits, rejects concurrent overlaps and completes with a real outcome',async()=>{
  const c=await connection();
  const proposal=await prepareAction(c.p,'create_opportunity',{businessName:'Calendar customer',title:'Discovery',email:'calendar@example.test'},'calendar-opportunity');
  const opportunityId=(await reviewAction(owner,proposal.id,'approve')).result as string;
  const dueAt=new Date(Date.now()+10*86400000).toISOString();
  const input={opportunityId,ownerUserId:owner.user.id,title:'Discovery appointment',kind:'appointment',dueAt};
  const first=await prepareAction(c.p,'save_sales_task',input,'appointment-first');
  const second=await prepareAction(c.p,'save_sales_task',input,'appointment-second');
  const results=await Promise.all([reviewAction(owner,first.id,'approve'),reviewAction(owner,second.id,'approve')]);
  expect(results.filter(r=>r.status==='succeeded')).toHaveLength(1);expect(results.filter(r=>r.status==='failed')).toHaveLength(1);
  let task=(await getSalesRecord(owner,opportunityId))!.tasks[0];
  // Updating its own notes must not conflict with the appointment itself.
  const edit=await prepareAction(c.p,'save_sales_task',{...input,taskId:task.id,expectedUpdatedAt:task.updatedAt,notes:'Customer requested a website discussion.'},'appointment-edit');
  expect((await reviewAction(owner,edit.id,'approve')).status).toBe('succeeded');
  const stale=await prepareAction(c.p,'complete_sales_task',{opportunityId,taskId:task.id,expectedUpdatedAt:task.updatedAt,status:'completed',outcome:'Discussion finished.'},'appointment-stale');
  expect((await reviewAction(owner,stale.id,'approve')).status).toBe('failed');
  task=(await getSalesRecord(owner,opportunityId))!.tasks[0];
  const done=await prepareAction(c.p,'complete_sales_task',{opportunityId,taskId:task.id,expectedUpdatedAt:task.updatedAt,status:'completed',outcome:'User confirmed the discussion finished.'},'appointment-complete');
  expect((await reviewAction(owner,done.id,'approve')).status).toBe('succeeded');
  expect((await getSalesRecord(owner,opportunityId))!.tasks[0].status).toBe('completed');
 });
 it.each([false,true])('changes a prospect next step once and preserves other fields (direct %s)',async direct=>{
  const {p}=await connection(allScopes,direct);
  const leadId=randomUUID();
  await pool.query(`INSERT INTO leads(id,workspace_id,submission_id,fingerprint,source,status,name,organization,email,phone,
   description,owner_user_id,next_action,outcome_summary)
   VALUES($1,$2,$5,$3,'manual','qualified','Jules','Archive','jules@example.test','+16785550123',
   'Document indexing',$4,'Confirm dates','Needs a sample')`,[leadId,workspace,leadId,other.user.id,leadId]);
  const lead=(await getLead(owner,leadId))!;
  const input={leadId,expectedUpdatedAt:lead.updatedAt,status:lead.status,ownerUserId:lead.ownerUserId,
   outcomeSummary:lead.outcomeSummary,nextAction:'Review sample with Jules',nextActionAt:'2026-12-21'};
  const key='next-step-'+leadId;
  const stale=await prepareAction(p,'update_lead',{...input,nextAction:'Old plan'},'stale-'+leadId);
  const run=direct?()=>executeAction(p,'update_lead',input,key):async()=>{
   const proposal=await prepareAction(p,'update_lead',input,key);
   return reviewAction(owner,proposal.id,'approve');
  };
  const results=await Promise.all([run(),run()]);
  expect(new Set(results.map(r=>r.id)).size).toBe(1);
  expect(results.some(r=>r.status==='succeeded')).toBe(true);
  expect((await reviewAction(owner,stale.id,'approve')).status).toBe('failed');
  expect(await getLead(owner,leadId)).toMatchObject({nextAction:input.nextAction,nextActionAt:'2026-12-21T12:00:00.000Z',status:'qualified',
   ownerUserId:other.user.id,outcomeSummary:'Needs a sample'});
  const audit=await pool.query("SELECT actor_user_id FROM audit_logs WHERE workspace_id=$1 AND target_id=$2 AND action='lead.updated'",[workspace,leadId]);
  expect(audit.rows).toEqual([{actor_user_id:owner.user.id}]);
 });
 it('books and moves a lead through shared availability, rejects stale cancellation and sends nothing',async()=>{
  const c=await connection(),leadId=randomUUID();
  await pool.query("INSERT INTO leads(id,workspace_id,submission_id,fingerprint,source,status,name,organization,email,phone,description) VALUES($1,$2,$3,'fixture','manual','new','Booking visitor','Example','booking@example.test','+16785550123','User requested a consultation.')",[leadId,workspace,leadId]);
  const revision=(await pool.query('SELECT updated_at FROM leads WHERE id=$1',[leadId])).rows[0].updated_at.toISOString();
  const day=new Date(Date.now()+21*86400000).toISOString().slice(0,10),slots=await availableSlots('austin',undefined,day);
  const book=await prepareAction(c.p,'book_consultation',{leadId,expectedLeadUpdatedAt:revision,profile:'austin',slotId:slots[0].id},'consultation-book');
  const result=await reviewAction(owner,book.id,'approve');expect(result.status).toBe('succeeded');expect(result.result).toMatchObject({notificationSent:false,id:slots[0].id});
  const original=(await getCalendarEntry(owner,slots[0].id))!;
  const move=await prepareAction(c.p,'reschedule_consultation',{bookingId:original.id,expectedUpdatedAt:original.updatedAt,profile:'austin',slotId:slots[2].id},'consultation-move');
  expect((await reviewAction(owner,move.id,'approve')).status).toBe('succeeded');
  expect((await getCalendarEntry(owner,original.id))?.status).toBe('open');
  expect((await getCalendarEntry(owner,slots[2].id))?.leadId).toBe(leadId);
  await expect(prepareAction(c.p,'cancel_consultation',{id:slots[2].id,expectedUpdatedAt:original.updatedAt,visitorAlreadyContacted:false},'consultation-denied')).rejects.toThrow();
  const stale=await prepareAction(c.p,'cancel_consultation',{id:slots[2].id,expectedUpdatedAt:original.updatedAt,visitorAlreadyContacted:true},'consultation-stale');
  expect((await reviewAction(owner,stale.id,'approve')).status).toBe('failed');
  const moved=(await getCalendarEntry(owner,slots[2].id))!;
  const cancel=await prepareAction(c.p,'cancel_consultation',{id:moved.id,expectedUpdatedAt:moved.updatedAt,visitorAlreadyContacted:true},'consultation-cancel');
  expect((await reviewAction(owner,cancel.id,'approve')).status).toBe('succeeded');
  expect((await getCalendarEntry(owner,moved.id))?.status).toBe('cancelled');
 });
 it('reviews Smart Card profile edits and stable link changes with exact prior state',async()=>{
  const c=await connection(),profile=(await getManagedProfile(owner,'jeffrey'))!;
  const edit=await prepareAction(c.p,'save_card_profile',{...profile,expectedUpdatedAt:profile.updatedAt,intro:'A reviewed introduction to our team.'},'card-profile-edit');
  expect((await getCardProfile('jeffrey'))?.intro).toBe(profile.intro);
  expect((await reviewAction(owner,edit.id,'approve')).status).toBe('succeeded');
  const stale=await prepareAction(c.p,'save_card_profile',{...profile,expectedUpdatedAt:profile.updatedAt},'card-profile-stale');
  expect((await reviewAction(owner,stale.id,'approve')).status).toBe('failed');
  const create=await prepareAction(c.p,'create_card_link',{profile:'devon',label:'Synthetic event batch',kind:'giveaway'},'card-link-create');
  const results=await Promise.all([reviewAction(owner,create.id,'approve'),reviewAction(owner,create.id,'approve')]);
  const result=results.find(r=>r.status==='succeeded')!.result as {code:string;nfcUrl:string;qrUrl:string};
  expect(result.nfcUrl).toContain('/go/'+result.code+'?via=nfc');expect(result.qrUrl).toContain('?via=qr');
  expect((await pool.query("SELECT code FROM smart_cards WHERE label='Synthetic event batch'")).rowCount).toBe(1);
  const move=await prepareAction(c.p,'update_card_link',{code:result.code,profile:'jeffrey',active:true,expectedProfile:'devon',expectedActive:true},'card-link-move');
  expect((await reviewAction(owner,move.id,'approve')).status).toBe('succeeded');
  expect((await resolveCard(result.code))?.profile_slug).toBe('jeffrey');
  expect((await getManagedCard(owner,result.code))?.nfcUrl).toBe(result.nfcUrl);
  const pause=await prepareAction(c.p,'update_card_link',{code:result.code,profile:'jeffrey',active:false,expectedProfile:'jeffrey',expectedActive:true},'card-link-pause');
  expect((await reviewAction(owner,pause.id,'approve')).status).toBe('succeeded');expect(await resolveCard(result.code)).toBeNull();
  await pool.query('UPDATE smart_card_profiles SET intro=$1 WHERE slug=$2',[profile.intro,'jeffrey']);
 });
 it('preserves the public assistant budget and blocks changed settings or non-admin card management',async()=>{
  const c=await connection(),settings=(await getCardAiSettings(owner))!;
  const input={enabled:false,expectedEnabled:settings.enabled,expectedBudgetMicros:settings.budgetMicros};
  const stale=await prepareAction(c.p,'set_card_assistant',input,'card-ai-stale');
  await pool.query('UPDATE smart_card_ai_settings SET monthly_limit_micros=24000000');
  expect((await reviewAction(owner,stale.id,'approve')).status).toBe('failed');
  await pool.query('UPDATE smart_card_ai_settings SET monthly_limit_micros=$1',[settings.budgetMicros]);
  const pause=await prepareAction(c.p,'set_card_assistant',input,'card-ai-pause');
  expect((await reviewAction(owner,pause.id,'approve')).status).toBe('succeeded');
  expect(await getCardAiSettings(owner)).toMatchObject({enabled:false,budgetMicros:settings.budgetMicros});
  await pool.query('UPDATE smart_card_ai_settings SET enabled=$1',[settings.enabled]);
  await pool.query("UPDATE workspace_memberships SET role='member' WHERE user_id=$1",[owner.user.id]);
  await expect(prepareAction(c.p,'create_card_link',{profile:'austin',label:'Denied',kind:'personal'},'card-denied')).rejects.toThrow();
  const form=new FormData();form.set('operation','assistant');form.set('enabled','on');
  expect((await changeCardSettings(owner,form)).ok).toBe(false);
 });
 it('keeps client search and record lookup isolated across workspaces',async()=>{
  const c=await connection(),workspaceId=randomUUID(),clientId=randomUUID();
  await pool.query("INSERT INTO workspaces(id,slug,name,kind) VALUES($1,$2,'Another company','client')",[workspaceId,workspaceId]);
  await pool.query("INSERT INTO clients(id,workspace_id,name) VALUES($1,$2,'Secret other client')",[clientId,workspaceId]);
  const search=readTools.find(t=>t.name==='search_clients')!;const get=readTools.find(t=>t.name==='get_client')!;
  expect(JSON.stringify(await search.run(c.p,{q:'Secret other'}))).not.toContain('Secret other client');
  expect(await get.run(c.p,{id:clientId})).toBeNull();
  await pool.query('UPDATE assistant_grants SET workspace_id=$2 WHERE id=$1',[c.p.grantId,workspaceId]);
  await expect(authenticate(c.request)).rejects.toThrow();
 });
 it('records access without contents and retires expired/uncertain work without rerunning',async()=>{
  const c=await connection();await rpc(c.tokens.access_token,'tools/call',{name:'whoami',arguments:{}});
  const event=(await pool.query('SELECT * FROM assistant_activity WHERE grant_id=$1',[c.p.grantId])).rows[0];expect(event.tool).toBe('whoami');expect(event).not.toHaveProperty('result');
  const a=await prepareAction(c.p,'save_goal',{title:'Expired'},'expiry-test');
  const b=await prepareAction(c.p,'save_goal',{title:'Interrupted'},'crash-test');
  await pool.query("UPDATE assistant_actions SET expires_at=now()-interval '1 second' WHERE id=$1",[a.id]);
  await pool.query("UPDATE assistant_actions SET status='running',updated_at=now()-interval '16 minutes' WHERE id=$1",[b.id]);
  await pool.query('SELECT perform_assistant_retention()');
  expect((await readAction(c.p,a.id)).status).toBe('cancelled');expect((await readAction(c.p,b.id)).status).toBe('outcome_unknown');
  expect((await listGoals(owner)).total).toBe(0);
 });
 it('keeps workspace reading scoped and sanitized',async()=>{
  const c=await connection();for(const name of ['search_leads','search_clients','list_sites','list_projects','list_goals','get_seo_status','get_integration_health']){
   const t=readTools.find(t=>t.name===name)!;const result=await t.run(c.p,{});expect(JSON.stringify(result)).not.toContain('synthetic-assistant-only-secret');
  }
 });
 it('invoice proposals require exact human approval even with direct actions enabled',async()=>{
  const {p}=await connection(allScopes,true),client=randomUUID();await pool.query('INSERT INTO clients(id,workspace_id,name) VALUES($1,$2,$3)',[client,workspace,'Synthetic invoice customer']);
  const input={requestId:randomUUID(),clientId:client,title:'Synthetic support invoice',details:{currency:'USD',dueOn:'2026-12-20',recipientEmail:'billing@example.test',lines:[{description:'Synthetic support',classification:'recurring',amountCents:15200,startsOn:'2026-12-01',endsOn:'2026-12-31'}],notes:''}};
  const proposal=await executeAction(p,'draft_customer_invoice',input,'invoice-proposal-one');expect(proposal.status).toBe('awaiting_approval');expect((await pool.query('SELECT 1 FROM crm_commercial_documents WHERE client_id=$1',[client])).rowCount).toBe(0);
  const hash=(await pool.query('SELECT input_hash FROM assistant_actions WHERE id=$1',[proposal.id])).rows[0].input_hash;
  await expect(reviewAction(owner,proposal.id,'approve','incorrect-hash')).rejects.toThrow(/changed/);
  expect((await reviewAction(owner,proposal.id,'approve',hash)).status).toBe('succeeded');await reviewAction(owner,proposal.id,'approve',hash);
  const docs=(await pool.query('SELECT status FROM crm_commercial_documents WHERE client_id=$1',[client])).rows;expect(docs).toEqual([{status:'draft'}]);
 });
 it('invoice proposals become stale when the reviewed customer changes',async()=>{
  const {p}=await connection(),client=randomUUID();await pool.query('INSERT INTO clients(id,workspace_id,name) VALUES($1,$2,$3)',[client,workspace,'Synthetic initial identity']);
  const input={requestId:randomUUID(),clientId:client,title:'Synthetic invoice',details:{currency:'USD',dueOn:'2026-12-20',recipientEmail:'billing@example.test',lines:[{description:'Synthetic setup',classification:'upfront',amountCents:10000,startsOn:null,endsOn:null}],notes:''}};
  const proposal=await prepareAction(p,'draft_customer_invoice',input,'invoice-proposal-stale');await pool.query('UPDATE clients SET name=$2,updated_at=now() WHERE id=$1',[client,'Changed synthetic customer']);
  expect((await reviewAction(owner,proposal.id,'approve')).status).toBe('failed');expect((await pool.query('SELECT 1 FROM crm_commercial_documents WHERE client_id=$1',[client])).rowCount).toBe(0);
 });

 async function invoiceActionFixture(){
  const client=randomUUID(),document=randomUUID(),family=randomUUID(),con=randomUUID(),exportId=randomUUID(),account='acct_'+con.replaceAll('-','');
  await pool.query("INSERT INTO clients(id,workspace_id,name) VALUES($1,$2,'Synthetic action customer')",[client,workspace]);
  await pool.query("INSERT INTO crm_billing_connections(id,workspace_id,account_id,mode,api_version) VALUES($1,$2,$3,'test','2026-10-28.endive')",[con,workspace,account]);
  await pool.query("INSERT INTO crm_billing_customer_maps(connection_id,customer_id,workspace_id,client_id,evidence) VALUES($1,'cus_Synthetic',$2,$3,'Synthetic reviewed mapping')",[con,workspace,client]);
  const details={currency:'USD',dueOn:'2028-12-01',recipientEmail:'billing@example.test',lines:[{description:'Synthetic support',classification:'upfront',amountCents:10000,startsOn:null,endsOn:null}],notes:''};
  await pool.query("INSERT INTO crm_commercial_documents(id,workspace_id,family_id,version,kind,client_id,title,details,status,revision) VALUES($1,$2,$3,1,'invoice',$4,'Synthetic reviewed invoice',$5,'reviewed',2)",[document,workspace,family,client,details]);
  await pool.query("INSERT INTO crm_billing_draft_exports(id,workspace_id,connection_id,document_id,family_id,document_revision,customer_id,status,provider_invoice_id) VALUES($1,$2,$3,$4,$5,2,'cus_Synthetic','ready','in_Synthetic')",[exportId,workspace,con,document,family]);
  vi.stubEnv('BILLING_STRIPE_DRAFT_WRITES_ENABLED','true');vi.stubEnv('BILLING_STRIPE_INVOICE_ISSUE_ENABLED','true');vi.stubEnv('BILLING_STRIPE_MODE','test');vi.stubEnv('BILLING_STRIPE_ACCOUNT_ID',account);vi.stubEnv('BILLING_STRIPE_WORKSPACE_ID',workspace);vi.stubEnv('BILLING_STRIPE_WRITE_KEY','rk_test_SYNTHETIC');
  return {exportId,operation:'issue',fingerprint:'e'.repeat(64)};
 }
 it('requires human approval for every provider billing action including direct-action connections',async()=>{
  for(const t of billingChanges)expect(t.reviewRequired).toBe(true);
  const {p}=await connection(allScopes,true),v=await invoiceActionFixture(),inspect=vi.spyOn(StripeInvoiceClient.prototype,'inspect').mockResolvedValue({terms:{recipient:'billing@example.test'} as never,fingerprint:v.fingerprint}),write=vi.spyOn(StripeInvoiceClient.prototype,'perform').mockResolvedValue({providerAccepted:true} as never);
  try{const a=await executeAction(p,'perform_stripe_invoice_action',v,'reviewed-stripe-issue');expect(a.status).toBe('awaiting_approval');expect(write).not.toHaveBeenCalled();await expect(reviewAction(other,a.id,'approve')).rejects.toThrow(/unavailable/);expect((await reviewAction(owner,a.id,'approve')).status).toBe('succeeded');await reviewAction(owner,a.id,'approve');expect(write).toHaveBeenCalledTimes(1);}finally{inspect.mockRestore();write.mockRestore();}
 });
 it('blocks stale provider invoice approval before a request is claimed or sent',async()=>{
  const {p}=await connection(allScopes,true),v=await invoiceActionFixture(),inspect=vi.spyOn(StripeInvoiceClient.prototype,'inspect').mockResolvedValue({terms:{recipient:'billing@example.test'} as never,fingerprint:v.fingerprint}),write=vi.spyOn(StripeInvoiceClient.prototype,'perform');
  try{const a=await executeAction(p,'perform_stripe_invoice_action',v,'reviewed-stripe-stale');inspect.mockResolvedValue({terms:{recipient:'different@example.test'} as never,fingerprint:v.fingerprint});expect((await reviewAction(owner,a.id,'approve')).status).toBe('failed');expect(write).not.toHaveBeenCalled();expect((await pool.query('SELECT 1 FROM crm_billing_invoice_actions WHERE export_id=$1',[v.exportId])).rowCount).toBe(0);}finally{inspect.mockRestore();write.mockRestore();}
 });

 it('keeps uncertain invoice actions out of success status and requires communication consent',async()=>{
  const v=await invoiceActionFixture(),inspect=vi.spyOn(StripeInvoiceClient.prototype,'inspect').mockResolvedValue({terms:{} as never,fingerprint:v.fingerprint}),write=vi.spyOn(StripeInvoiceClient.prototype,'perform').mockRejectedValue(Error('Synthetic timeout'));
  try{const restricted=await connection(['operations:read','operations:write'],true);await expect(executeAction(restricted.p,'perform_stripe_invoice_action',v,'stripe-no-send-consent')).rejects.toThrow();const {p}=await connection(allScopes,true),a=await executeAction(p,'perform_stripe_invoice_action',v,'stripe-uncertain-outcome');const result=await reviewAction(owner,a.id,'approve');expect(result.status).toBe('outcome_unknown');expect(result.result).toMatchObject({status:'needs_review'});await reviewAction(owner,a.id,'approve');expect(write).toHaveBeenCalledTimes(1);}finally{inspect.mockRestore();write.mockRestore();}
 });

});
