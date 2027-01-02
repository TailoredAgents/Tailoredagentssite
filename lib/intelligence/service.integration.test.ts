import {doorBuild,doorId,selectedScope} from './thedoor';
import * as aliasCases from './alias-incidents';
import * as doorModule from './thedoor';
import {doorScope} from './contract';
import {ReviewFailure} from './review-error';
const receiptLog=vi.hoisted(()=>vi.fn());
import {observationPlan} from './observation-plan';
import * as cadence from './adaptive';
import * as holiday from './holiday';
import * as incident from './timing-incident';
import * as opening from './resolved-opening';
import * as trailing from './trailing-pages';
import {reconcileUndercharge} from './price-adjustment';
const paid=(amount:number)=>({usageTotalUsd:amount,chargedEventCounts:{start:1},eventUsage:{start:{eventTotalUsd:amount}}});
import {cohort} from './cohort';
import {qualification,normalizePost} from './contract';
import {replaceCore} from './core-import';
import {prepareGrokHandoffs} from './grok-handoff';
import {manageGrok,runGrokDelivery} from './grok-delivery';
import {ApifyError} from './apify-error';
import {createHash,randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {beforeAll,beforeEach,afterEach,afterAll,describe,it,expect,vi} from 'vitest';
import type {DashboardContext} from '@/lib/dashboard/data';
import {getDatabasePool} from '@/lib/dashboard/db';
const fixture=vi.hoisted(()=>({context:null as DashboardContext|null,start:vi.fn(),apify:vi.fn(),qualify:vi.fn(),sms:vi.fn(),fetchSms:vi.fn(),cost:vi.fn(),config:{enabled:true,ready:true,accountSid:'AC'+'a'.repeat(32),phoneNumber:'+15005550006',baseUrl:'https://www.tailoredagents.com'}}));
vi.mock('server-only',()=>({}));
vi.mock('@/lib/dashboard/data',()=>({getOptionalDashboardContext:async()=>fixture.context}));
vi.mock('@/lib/twilio/config',()=>({getTwilioConfiguration:()=>fixture.config,TWILIO_MESSAGE_SID:/^SM[0-9a-f]{32}$/i}));
vi.mock('@/lib/twilio/provider',()=>({createSms:fixture.sms,fetchSms:fixture.fetchSms,fetchSmsCost:fixture.cost,TwilioProviderError:class extends Error{outcome='unknown';}}));
vi.mock('./provider',()=>({startCollection:(targets:{url:string;scope:string}[],plan:unknown)=>{
 if(targets.some(t=>t.scope!==selectedScope()))throw Error('unexpected scope');
 return fixture.start(targets.map(t=>t.url),plan);
},apify:fixture.apify,qualifyPost:fixture.qualify,readRunLog:receiptLog}));
import {workspace,saveSettings,source,updateOpportunity,prospect,transaction,reserve,defaults} from './service';
import {runIntelligenceWorker,importPost} from './worker';
import {runAlert,receiveIntelligenceAlertStatus} from './alerts';
import {reconcileSmsCosts} from './sms-costs';
import {GET,POST} from '@/app/api/intelligence/route';
const url=process.env.TEST_INTELLIGENCE_DATABASE_URL,ws='00000000-0000-4000-8000-000000000001',ws2='a07b7fd3-886e-432a-8abb-16d06180a889';
function context(id:string,workspaceId=ws,role:DashboardContext['role']='owner'):DashboardContext{return {user:{id,name:id,email:id+'@example.test'},workspace:{id:workspaceId,slug:'test',name:'Synthetic'},role};}
const owner=context('intel-owner'),member=context('intel-member',ws,'member'),viewer=context('intel-viewer',ws,'viewer'),other=context('intel-other',ws2);
const group='https://www.facebook.com/groups/12345/',raw={inputUrl:group,groupPrivacy:'Public group',url:group+'posts/777/',text:'Need invoice automation.',user:{id:'42',name:'Synthetic owner'},time:null,topComments:[]};
const q={title:'Invoice automation',score:92,category:'ai_automation',reason:'Asked for help.',evidence:raw.text,budget:'Unknown',suggestedComment:'Which invoice system do you use?',uncertainties:['Scope unknown'],assessment:{buyerContext:'operator_need',postPurpose:'owner_need',purposeEvidence:raw.text,signal:'operational_pain',solutionFit:92,buyingIntent:0,confidence:'high',problem:'Invoice entry takes staff time.',possibleHelp:'Explore document extraction with human review.',discoveryQuestion:'Which invoice system is used?',sourceCommentId:null}};
describe.skipIf(!url)('Lead Intelligence isolated database',()=>{
 let db:ReturnType<typeof getDatabasePool>,src:{id:string;url:string};
 beforeAll(async()=>{const u=new URL(url!);if(!['localhost','127.0.0.1'].includes(u.hostname)||u.pathname!=='/ta_intelligence_test'||u.search||u.hash)throw Error('Only local ta_intelligence_test is allowed.');vi.stubEnv('DATABASE_URL',url!);vi.stubEnv('BETTER_AUTH_URL','http://localhost:3100');vi.stubEnv('BETTER_AUTH_SECRET','synthetic-secret-'.repeat(4));vi.stubEnv('NODE_ENV','test');db=getDatabasePool();await db.query('CREATE TABLE IF NOT EXISTS schema_migrations(filename text PRIMARY KEY)');for(const f of (await readdir('db/migrations')).filter(f=>f.endsWith('.sql')).sort()){if((await db.query('SELECT 1 FROM schema_migrations WHERE filename=$1',[f])).rowCount)continue;await db.query(await readFile('db/migrations/'+f,'utf8'));await db.query('INSERT INTO schema_migrations(filename) VALUES($1)',[f]);}},30000);
 beforeEach(async()=>{
 await db.query('TRUNCATE intelligence_spend,intelligence_settings,intelligence_sources,"user",leads,audit_logs,sms_numbers,request_rate_limits CASCADE');await db.query("INSERT INTO workspaces(id,slug,name,kind,status) VALUES($1,'intel-other','Other','internal','active') ON CONFLICT DO NOTHING",[ws2]);
 for(const c of [owner,member,viewer,other]){await db.query('INSERT INTO "user"(id,name,email) VALUES($1,$2,$3)',[c.user.id,c.user.name,c.user.email]);await db.query("INSERT INTO workspace_memberships(id,workspace_id,user_id,role,status) VALUES($1,$2,$3,$4,'active')",[randomUUID(),c.workspace.id,c.user.id,c.role]);}
 vi.stubEnv('LEAD_INTELLIGENCE_ENABLED','true');vi.stubEnv('APIFY_API_TOKEN','synthetic-only');vi.stubEnv('OPENAI_API_KEY','synthetic-only');fixture.cost.mockReset();fixture.context=owner;fixture.start.mockReset().mockResolvedValue({id:'run12345',defaultDatasetId:'dataset12345'});fixture.apify.mockReset();fixture.qualify.mockReset().mockResolvedValue({qualification:q,costMicros:2000});fixture.sms.mockReset().mockResolvedValue({sid:'SM'+'b'.repeat(32),status:'queued',accountSid:fixture.config.accountSid,from:fixture.config.phoneNumber,to:'+15005550009'});
 await source(owner,{url:group,name:'Synthetic group',enabled:true});src=(await workspace(owner)).sources[0];await approveTestGroups();await saveSettings(owner,{...defaults,enabled:true,recipient_user_id:owner.user.id,recipient_phone:'+15005550009'});
 });
 afterAll(async()=>{await db?.end();delete (globalThis as {tailoredAgentsDatabasePool?:unknown}).tailoredAgentsDatabasePool;vi.unstubAllEnvs();});
 async function approveTestGroups(){await db.query("UPDATE intelligence_sources SET approval_ref='fictional public approval',approved_until=now()+interval '1 day' WHERE workspace_id=$1",[ws]);}
 async function opportunity(){await importPost(ws,src,raw);return (await workspace(owner)).items[0];}
 it('denies unauthenticated requests, wrong origins and viewer/admin bypass',async()=>{fixture.context=null;expect((await GET(new Request('http://localhost:3100/api/intelligence'))).status).toBe(401);fixture.context=owner;expect((await POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',headers:{origin:'https://evil.test'},body:'{}'}))).status).toBe(403);await expect(source(member,{url:group,name:'no',enabled:true})).rejects.toThrow();const o=await opportunity();await expect(updateOpportunity(viewer,{...o,status:'contacted'})).rejects.toThrow();});
 it('does not leak another workspace or stale membership',async()=>{const o=await opportunity();expect((await workspace(other,1,'all',o.id)).detail).toBeNull();expect((await workspace(other)).items).toHaveLength(0);await expect(prospect(other,{id:o.id,name:'No'})).rejects.toThrow();await db.query("UPDATE workspace_memberships SET status='suspended' WHERE user_id=$1",[owner.user.id]);await expect(workspace(owner)).rejects.toThrow();});
 it('deduplicates posts and preserves reviewed draft/status on another import',async()=>{const o=await opportunity();await updateOpportunity(member,{...o,status:'contacted',draft:'My own words',notes:'I posted'});await importPost(ws,src,raw);const data=await workspace(owner);expect(data.items).toHaveLength(1);expect(data.items[0]).toMatchObject({status:'contacted',draft:'My own words'});await expect(updateOpportunity(member,{...o,status:'dismissed'})).rejects.toThrow('Refresh');expect((await db.query('SELECT 1 FROM leads')).rowCount).toBe(0);});
 it('atomically shares the budget across paid lanes',async()=>{await db.query('UPDATE intelligence_settings SET monthly_limit_micros=500000 WHERE workspace_id=$1',[ws]);const results=await Promise.all(Array.from({length:4},()=>transaction(d=>reserve(d,ws,'collection',500000))));expect(results.filter(Boolean)).toHaveLength(1);expect((await workspace(owner)).used).toBe(.5);});
 it('enforces one daily allowance atomically across collection, AI and SMS and resets on Eastern date',async()=>{
  const boundary=(await db.query("SELECT date_trunc('day','2026-11-30T16:00:00Z'::timestamptz,'America/New_York') winter,date_trunc('day','2026-07-01T16:00:00Z'::timestamptz,'America/New_York') summer")).rows[0];
  expect(boundary.winter.toISOString()).toBe('2026-11-30T05:00:00.000Z');
  expect(boundary.summer.toISOString()).toBe('2026-07-01T04:00:00.000Z');
  const results=await Promise.all(['collection','ai','sms','collection'].map(kind=>transaction(d=>reserve(d,ws,kind as 'collection'|'ai'|'sms',500000))));
  expect(results.filter(Boolean)).toHaveLength(3);
  expect((await workspace(owner)).dailyUsed).toBe(1.5);
  expect(await transaction(d=>reserve(d,ws,'ai',10000))).toBeNull();
  await db.query("UPDATE intelligence_spend SET created_at=date_trunc('day',now(),'America/New_York')-interval '1 second'");
  expect((await workspace(owner)).dailyUsed).toBe(0);
  expect(await transaction(d=>reserve(d,ws,'ai',10000))).toBeTruthy();
  await db.query('UPDATE intelligence_settings SET monthly_limit_micros=1510000');
  expect(await transaction(d=>reserve(d,ws,'ai',10000))).toBeNull();
 });
 it('uses one provider POST under concurrent workers, then imports and qualifies',async()=>{await Promise.all([runIntelligenceWorker(),runIntelligenceWorker()]);expect(fixture.start).toHaveBeenCalledTimes(1);fixture.apify.mockResolvedValueOnce({data:{id:'run12345',defaultDatasetId:'dataset12345',status:'SUCCEEDED',actId:'k2EGGSGLdqsrWoS6q',finishedAt:new Date(Date.now()-12000).toISOString(),...paid(.02)}});await runIntelligenceWorker();fixture.apify.mockResolvedValueOnce(dataset([raw]));await runIntelligenceWorker();await runIntelligenceWorker();const o=(await workspace(owner)).items[0];expect(o.qualification?.title).toBe(q.title);expect(fixture.qualify).toHaveBeenCalledTimes(1);expect((await workspace(owner)).used).toBe(.022);});
 it('accepts the daytime schedule and makes an interval change due without altering alert limits',async()=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  await saveSettings(owner,{...defaults,enabled:true,interval_minutes:30});
  const settings=(await db.query('SELECT *,next_run_at<=now() due FROM intelligence_settings WHERE workspace_id=$1',[ws])).rows[0];
  expect(settings).toMatchObject({interval_minutes:30,due:true,minimum_score:80,monthly_limit_micros:'50000000',alerts_enabled:false});
 });
 let logTotal=0;
 const dataset=(rows:unknown[],total=rows.length,offset=0)=>{
   logTotal=total;
   return {rows,total,count:rows.length,offset};
 };
 beforeEach(()=>{
   receiptLog.mockReset().mockImplementation(async(id:string)=>{
     const {n}=(await db.query("SELECT jsonb_array_length(source_snapshot) n FROM intelligence_runs WHERE provider_id=$1",[id])).rows[0];
     return ['ACTOR: Pulling container image of build build1234 from registry.',
       '[GROUP_FEED] Processed '+n+'/'+n+' group(s).','Crawl finished.',
       '[MAIN] Dataset item count: '+logTotal,'✓ '+logTotal+' row(s) delivered.']
       .map(text=>new Date().toISOString()+' '+text).join('\n');
   });
 });
 async function completeRun(rows:unknown[],cost=.02){
  await runIntelligenceWorker();fixture.apify.mockResolvedValueOnce({data:{id:'run12345',defaultDatasetId:'dataset12345',status:'SUCCEEDED',actId:'k2EGGSGLdqsrWoS6q',finishedAt:new Date(Date.now()-12000).toISOString(),...paid(cost)}});await runIntelligenceWorker();fixture.apify.mockResolvedValueOnce(dataset(rows));await runIntelligenceWorker();
 }
 it('rejects out-of-scope receipt data before import and handoff, preserving the settled charge',async()=>{
   await runIntelligenceWorker();
   await db.query(`UPDATE intelligence_runs SET source_snapshot=jsonb_set(source_snapshot,'{0,scope}','"posts_only"')`);
   fixture.apify.mockResolvedValueOnce({data:{id:'run12345',defaultDatasetId:'dataset12345',status:'SUCCEEDED',
     actId:'k2EGGSGLdqsrWoS6q',finishedAt:new Date(Date.now()-12000).toISOString(),...paid(.02)}});
   await runIntelligenceWorker();
   fixture.apify.mockResolvedValueOnce(dataset([{...raw,topComments:[{commentId:'21',text:'private detail',commentUrl:raw.url+'?comment_id=21'}]}]));
   await runIntelligenceWorker();
   expect((await workspace(owner)).confirmed).toBe(.02);
   expect(fixture.apify).toHaveBeenCalledTimes(1);
   expect(receiptLog).not.toHaveBeenCalled();
   expect((await db.query('SELECT error_code FROM intelligence_runs')).rows[0].error_code).toBe('unsupported_collection_scope');
   expect((await db.query('SELECT checkpoint_at FROM intelligence_sources')).rows[0].checkpoint_at).toBeNull();
   expect((await db.query('SELECT 1 FROM intelligence_opportunities')).rowCount).toBe(0);
   expect((await db.query('SELECT 1 FROM intelligence_grok_handoffs')).rowCount).toBe(0);
   expect(fixture.qualify).not.toHaveBeenCalled();
   expect(fixture.start).toHaveBeenCalledTimes(1);
 });
 async function startNextRun(){
  fixture.start.mockResolvedValue({id:'run67890',defaultDatasetId:'dataset67890'});await db.query('UPDATE intelligence_settings SET next_run_at=now()');
  // SKIP LOCKED can defer collection while qualification reserves its allowance.
  for(let i=0;i<12&&fixture.start.mock.calls.length<2;i++)await runIntelligenceWorker();
  expect(fixture.start).toHaveBeenCalledTimes(2);
 }
 it('narrows the next scan after a complete import, counts duplicates and never requalifies them',async()=>{
  await completeRun([story()]);await runIntelligenceWorker();expect(fixture.qualify).toHaveBeenCalledTimes(1);
  expect((await workspace(owner)).runs[0]).toMatchObject({new_posts:1,duplicate_posts:0,lookback_hours:48});
  await startNextRun();
  expect(fixture.start.mock.calls[1][1]).toBe(2);
  fixture.apify.mockResolvedValueOnce({data:{id:'run67890',defaultDatasetId:'dataset67890',status:'SUCCEEDED',actId:'k2EGGSGLdqsrWoS6q',finishedAt:new Date(Date.now()-12000).toISOString(),...paid(.01)}});await runIntelligenceWorker();fixture.apify.mockResolvedValueOnce(dataset([raw]));await runIntelligenceWorker();await runIntelligenceWorker();
  expect(fixture.qualify).toHaveBeenCalledTimes(1);expect((await workspace(owner)).runs[0]).toMatchObject({new_posts:0,duplicate_posts:1});
 });
 it('records group-level scan evidence without inventing results for empty groups',async()=>{
  await source(owner,{url:'https://www.facebook.com/groups/98765/',name:'Empty group',enabled:true});await approveTestGroups();
  await completeRun([raw,raw,{...raw,url:group+'posts/888/',text:''}]);
  const h=(await workspace(owner)).health;
  expect(h.groups.find(g=>g.id===src.id)).toMatchObject({measured_scans:1,returned:3,new_posts:1,duplicates:1,rejected_rows:1});
  expect(h.groups.find(g=>g.name==='Empty group')).toMatchObject({measured_scans:1,returned:0,new_posts:0});
  expect(h.runs[0].cost).toBe(.02);expect(h.runs[0].error).toBe('some_rows_rejected');
  expect(h.lastWorkerAt).toBeTruthy();expect(h.lastCollectionCheck).toBeTruthy();
  expect((await workspace(other)).health.groups).toHaveLength(0);
  expect((await workspace(other)).health.runs).toHaveLength(0);
  expect((await workspace(viewer)).health.groups).toHaveLength(2);
 });
 it('rolls back posts and counters together when page accounting fails',async()=>{
  await runIntelligenceWorker();
  fixture.apify.mockResolvedValueOnce({data:{id:'run12345',defaultDatasetId:'dataset12345',status:'SUCCEEDED',actId:'k2EGGSGLdqsrWoS6q',finishedAt:new Date(Date.now()-12000).toISOString(),...paid(.02)}});await runIntelligenceWorker();
  await db.query("CREATE FUNCTION synthetic_intel_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic counter failure'; END $$");
  await db.query('CREATE TRIGGER synthetic_intel_failure BEFORE UPDATE ON intelligence_run_sources FOR EACH ROW EXECUTE FUNCTION synthetic_intel_failure()');
  try{
   fixture.apify.mockResolvedValueOnce(dataset([raw]));await runIntelligenceWorker();
   expect((await workspace(owner)).items).toHaveLength(0);
   expect((await workspace(owner)).health.runs[0]).toMatchObject({status:'failed',imported:0,newPosts:0});
   expect((await workspace(owner)).health.groups[0]).toMatchObject({returned:0,new_posts:0});
   expect((await db.query('SELECT item_offset FROM intelligence_runs')).rows[0].item_offset).toBe(0);
  }finally{await db.query('DROP TRIGGER synthetic_intel_failure ON intelligence_run_sources');await db.query('DROP FUNCTION synthetic_intel_failure()');}
 });
 it('keeps a protected reservation decision atomic and lets AI and SMS use the room',async()=>{
  await db.query('UPDATE intelligence_settings SET alerts_enabled=true WHERE workspace_id=$1',[ws]);
  const results=await Promise.all(Array.from({length:3},()=>transaction(d=>reserve(d,ws,'collection',500000))));
  expect(results.filter(Boolean)).toHaveLength(1);
  expect((await workspace(owner)).health.collectionBlock).toContain('protected');
  expect(await transaction(d=>reserve(d,ws,'ai',10000))).toBeTruthy();
  expect(await transaction(d=>reserve(d,ws,'sms',500000))).toBeTruthy();
  expect((await workspace(owner)).dailyUsed).toBe(1.01);
 });
 it('shows review filters and a truthful alert reason without changing post state',async()=>{
  const o=await opportunity();
  await db.query("UPDATE intelligence_opportunities SET qualification_status='completed',qualification=$2::jsonb,score=92,event_at=now(),draft='Which invoice system?' WHERE id=$1",[o.id,JSON.stringify(q)]);
  expect((await workspace(owner)).items[0].alert_reason).toBe('SMS alerts are switched off');
  await db.query("UPDATE intelligence_opportunities SET qualification=$2::jsonb,score=0 WHERE id=$1",[o.id,JSON.stringify({...q,category:'irrelevant'})]);
  expect((await workspace(owner,1,'irrelevant')).count).toBe(1);
  expect((await workspace(owner,1,'active')).count).toBe(0);
  await db.query("UPDATE intelligence_opportunities SET qualification_status='failed' WHERE id=$1",[o.id]);
  expect((await workspace(owner,1,'failed')).items[0].alert_reason).toContain('AI review failed');
  expect((await db.query('SELECT status FROM intelligence_opportunities WHERE id=$1',[o.id])).rows[0].status).toBe('new');
  expect(fixture.sms).not.toHaveBeenCalled();
 });
 it('preserves a two-day initial window for a newly added group',async()=>{
  await completeRun([raw]);await source(owner,{url:'https://www.facebook.com/groups/98765/',name:'New group',enabled:true});await approveTestGroups();
  await startNextRun();expect(fixture.start.mock.calls[1][1]).toBe(48);
 });
 it.each(['charge','post limit','invalid row'])('preserves the checkpoint after %s coverage warning',async reason=>{
  const rows=reason==='post limit'?Array.from({length:20},(_,i)=>({...raw,url:group+'posts/'+(800+i)+'/'})):reason==='invalid row'?[{...raw,inputUrl:'https://evil.test/'}]:[raw];
  await completeRun(rows,reason==='charge'?.5:.02);expect((await workspace(owner)).runs[0].error_code).toBeTruthy();
  await startNextRun();expect(fixture.start.mock.calls[1][1]).toBe(48);
 });
 it('qualifies fresh posts before older backlog and preserves duplicate assessments',async()=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  for(let i=0;i<5;i++)await importPost(ws,src,{...raw,url:group+'posts/'+(900+i)+'/'});
  await db.query("UPDATE intelligence_opportunities SET time_verified=true,posted_at=now()-interval '1 day'");
  await db.query("UPDATE intelligence_opportunities SET posted_at=now()-interval '1 minute' WHERE post_url=$1",[group+'posts/904/']);
  await runIntelligenceWorker();expect(fixture.qualify.mock.calls.some(([post])=>post.url===group+'posts/904/')).toBe(true);
 });
 it('holds uncertain collection charges and does not create another run',async()=>{fixture.start.mockRejectedValueOnce(Error('timeout'));await runIntelligenceWorker();await db.query('UPDATE intelligence_settings SET next_run_at=now()');await runIntelligenceWorker();expect(fixture.start).toHaveBeenCalledTimes(1);expect((await workspace(owner)).runs[0].status).toBe('unknown');expect((await workspace(owner)).used).toBe(.5);});
 it('reconciles a proven absent old start without sending or launching a replacement while paused',async()=>{
  fixture.start.mockRejectedValueOnce(Error('timeout'));await runIntelligenceWorker();
  await db.query("UPDATE intelligence_runs SET created_at=now()-interval '2 hours' WHERE status='unknown'");
  await db.query('UPDATE intelligence_settings SET enabled=false');
  fixture.apify.mockResolvedValue({data:{total:0,items:[]}});
  await runIntelligenceWorker();
  expect((await workspace(owner)).runs[0]).toMatchObject({status:'failed',error_code:'collection_start_not_created'});
  expect((await workspace(owner)).used).toBe(0);
  expect(fixture.start).toHaveBeenCalledTimes(1);
  expect(fixture.sms).not.toHaveBeenCalled();
 });
 it('does not retry expired AI jobs or call providers when disabled',async()=>{const o=await opportunity();await db.query("UPDATE intelligence_opportunities SET qualification_status='working',lease_until=now()-interval '1 minute' WHERE id=$1",[o.id]);await runIntelligenceWorker();expect(fixture.qualify).not.toHaveBeenCalled();expect((await workspace(owner)).items[0].error_code).toBe('qualification_unknown');vi.stubEnv('LEAD_INTELLIGENCE_ENABLED','false');fixture.start.mockClear();await runIntelligenceWorker();expect(fixture.start).not.toHaveBeenCalled();});
 it('creates an idempotent manual prospect without an automatic introduction',async()=>{const o=await opportunity();const ids=await Promise.all([prospect(member,{id:o.id,name:'Confirmed person'}),prospect(member,{id:o.id,name:'Confirmed person'})]);expect(ids[0]).toBe(ids[1]);const lead=(await db.query('SELECT * FROM leads')).rows[0];expect(lead.source).toBe('manual');expect(lead.description).toContain(o.post_url);expect((await db.query('SELECT 1 FROM lead_intro_jobs')).rowCount).toBe(0);});
 it('links only an existing same-workspace prospect and hides recipient details from members',async()=>{const o=await opportunity();const id=await prospect(owner,{id:o.id,name:'Person'});await importPost(ws,src,{...raw,url:group+'posts/888/'});const next=(await workspace(owner)).items[0];expect(await prospect(member,{id:next.id,leadId:id})).toBe(id);expect((await workspace(member)).settings.recipient_phone).toBe('');});
 it('removes linked source content when the prospect is anonymized',async()=>{const o=await opportunity(),id=await prospect(owner,{id:o.id,name:'Person'});await db.query('UPDATE leads SET anonymized_at=now() WHERE id=$1',[id]);expect((await workspace(owner,1,'all')).items).toHaveLength(0);});
 it('hides irrelevant posts from the open queue without silently deleting evidence',async()=>{const o=await opportunity();await db.query("UPDATE intelligence_opportunities SET qualification_status='completed',qualification=$2::jsonb,score=0 WHERE id=$1",[o.id,JSON.stringify({...q,category:'irrelevant',score:0})]);expect((await workspace(owner)).items).toHaveLength(0);expect((await workspace(owner,1,'all')).items).toHaveLength(1);});
 it('refuses linking another workspace’s lead and duplicate reviewed contact channels',async()=>{const a=await opportunity(),lead=await prospect(owner,{id:a.id,name:'Person',email:'test@example.test'});await importPost(ws,src,{...raw,url:group+'posts/999/'});const b=(await workspace(owner)).items[0];await expect(prospect(owner,{id:b.id,name:'Duplicate',email:'test@example.test'})).rejects.toThrow('already');await source(other,{url:group,name:'Other',enabled:true});const src2=(await workspace(other)).sources[0];await importPost(ws2,src2,raw);const o=(await workspace(other)).items[0];await expect(prospect(other,{id:o.id,leadId:lead})).rejects.toThrow('unavailable');});
 it.each(['Looking to hire an office assistant. We are getting really busy.','Documents have been stacking up in our office. What do you recommend?'])('allows a medium-confidence discovery alert at 65 without purchase intent: %s',async text=>{
  // Synthetic model assessment: verifies eligibility/delivery safeguards, not model judgment.
  await importPost(ws,src,{...raw,text});const o=(await workspace(owner)).items[0];
  const discovery={...q,score:70,evidence:text,assessment:{...q.assessment,purposeEvidence:text,solutionFit:70,buyingIntent:0,confidence:'medium'}};
  await db.query("UPDATE intelligence_opportunities SET qualification_status='completed',score=70,qualification=$2::jsonb,draft=$3 WHERE id=$1",[o.id,JSON.stringify(discovery),'What work is taking the most time right now?']);
  await saveSettings(owner,{...defaults,enabled:true,alerts_enabled:true,minimum_score:65,recipient_user_id:owner.user.id,recipient_phone:'+15005550009'});
  await db.query("INSERT INTO sms_numbers(id,workspace_id,phone,account_sid,provider_sid,status) VALUES($1,$2,$3,$4,'PNaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','active')",[randomUUID(),ws,fixture.config.phoneNumber,fixture.config.accountSid]);
  const night=(await db.query("SELECT ((now() AT TIME ZONE 'America/New_York')::date+time '01:00') AT TIME ZONE 'America/New_York' AS time")).rows[0].time;
  await db.query("UPDATE intelligence_opportunities SET event_at=$1",[night]);
  await runAlert(night);await db.query("UPDATE intelligence_spend SET reserved_micros=24900,actual_micros=24900 WHERE kind='sms'");expect(fixture.sms).toHaveBeenCalledTimes(1);expect(fixture.sms.mock.calls[0][0].text).toContain(raw.url);await runAlert(night);expect(fixture.sms).toHaveBeenCalledTimes(1);
  // Quiet hours are removed; the workspace's daily ceiling and shared budget remain.
  for(let i=0;i<5;i++){
   await importPost(ws,src,{...raw,url:group+'posts/'+(2000+i)+'/'});
   await db.query("UPDATE intelligence_opportunities SET qualification_status='completed',score=70,qualification=$2::jsonb,draft='What work takes the most time?' WHERE post_url=$1",[group+'posts/'+(2000+i)+'/',JSON.stringify(discovery)]);
  }
  await db.query("UPDATE intelligence_opportunities SET event_at=$1",[night]);
  for(let i=0;i<6;i++){await runAlert(night);await db.query("UPDATE intelligence_spend SET reserved_micros=24900,actual_micros=24900 WHERE kind='sms'");}
  expect(fixture.sms).toHaveBeenCalledTimes(5);
 });
 it('alerts on high fit despite zero buying intent, validates callbacks and never replays unknown sends',async()=>{const o=await opportunity();await db.query("UPDATE intelligence_opportunities SET qualification_status='completed',score=92,qualification=$2::jsonb,draft=$3 WHERE id=$1",[o.id,JSON.stringify(q),q.suggestedComment]);await saveSettings(owner,{...defaults,enabled:true,alerts_enabled:true,recipient_user_id:owner.user.id,recipient_phone:'+15005550009'});
 await db.query("INSERT INTO sms_numbers(id,workspace_id,phone,account_sid,provider_sid,status) VALUES($1,$2,$3,$4,'PNaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','active')",[randomUUID(),ws,fixture.config.phoneNumber,fixture.config.accountSid]);
 const noon=new Date();noon.setUTCHours(17);await db.query("UPDATE intelligence_opportunities SET event_at=$1",[noon]);await Promise.all([runAlert(noon),runAlert(noon)]);expect(fixture.sms).toHaveBeenCalledTimes(1);const alert=(await db.query('SELECT * FROM intelligence_alerts')).rows[0];await expect(receiveIntelligenceAlertStatus(alert.id,{MessageSid:'SM'+'b'.repeat(32),MessageStatus:'delivered',AccountSid:'wrong',From:fixture.config.phoneNumber,To:'+15005550009'})).rejects.toThrow();
 await receiveIntelligenceAlertStatus(alert.id,{MessageSid:'SM'+'b'.repeat(32),MessageStatus:'delivered',AccountSid:fixture.config.accountSid,From:fixture.config.phoneNumber,To:'+15005550009'});await receiveIntelligenceAlertStatus(alert.id,{MessageSid:'SM'+'b'.repeat(32),MessageStatus:'sent',AccountSid:fixture.config.accountSid,From:fixture.config.phoneNumber,To:'+15005550009'});expect((await db.query('SELECT status FROM intelligence_alerts')).rows[0].status).toBe('delivered');
 await db.query("UPDATE intelligence_alerts SET status='unknown'");await runAlert(noon);expect(fixture.sms).toHaveBeenCalledTimes(1);
 });
 it('deduplicates post aliases, ignores reactions and reviews a meaningful late comment only once',async()=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  src={...src,url:'https://www.facebook.com/groups/business/'};
  await db.query("UPDATE intelligence_sources SET url=$1 WHERE id=$2",[src.url,src.id]);
  const p={...raw,inputUrl:src.url,url:src.url+'posts/777/',time:new Date(Date.now()-20*3600000).toISOString(),timeSource:'story'};
  await importPost(ws,src,p);
  await runIntelligenceWorker();
  expect(fixture.qualify).toHaveBeenCalledTimes(1);
  const alias={...p,inputUrl:src.url,facebookId:'98765',url:'https://www.facebook.com/groups/98765/permalink/777/'};
  expect(await importPost(ws,src,alias)).toBe(false);
  const comment={commentId:'99',text:'Our team keeps missing calls.',commentUrl:p.url+'?comment_id=99',timeSource:'comment',time:new Date(Date.now()-90000).toISOString()};
  const thanks={...comment,commentId:'88',text:'Thank you!',commentUrl:p.url+'?comment_id=88'};
  await importPost(ws,src,{...p,topComments:[thanks]});
  await runIntelligenceWorker();expect(fixture.qualify).toHaveBeenCalledTimes(1);
  const late={...p,topComments:[thanks,comment]};
  fixture.qualify.mockResolvedValueOnce({qualification:{...q,evidence:comment.text,assessment:{...q.assessment,sourceCommentId:comment.commentId,purposeEvidence:comment.text}},costMicros:1000});
  await importPost(ws,src,late);await runIntelligenceWorker();
  await importPost(ws,src,p);await importPost(ws,src,late);await runIntelligenceWorker();
  expect(fixture.qualify).toHaveBeenCalledTimes(2);
  const rows=(await db.query('SELECT * FROM intelligence_opportunities')).rows;
  expect(rows).toHaveLength(1);
  expect(rows[0].event_at.toISOString()).toBe(comment.time);
  expect(rows[0].event_discovered_at>=rows[0].event_at).toBe(true);
  expect(rows[0].reviewed_at>=rows[0].event_discovered_at).toBe(true);
 });
 it('blocks stale, undated and already acknowledged threads, even on a fresh CRM import',async()=>{
  const o=await opportunity();
  await saveSettings(owner,{...defaults,enabled:true,alerts_enabled:true,recipient_user_id:owner.user.id,recipient_phone:'+15005550009'});
  await db.query("INSERT INTO sms_numbers(id,workspace_id,phone,account_sid,provider_sid,status) VALUES($1,$2,$3,$4,'PNaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','active')",[randomUUID(),ws,fixture.config.phoneNumber,fixture.config.accountSid]);
  await db.query("UPDATE intelligence_opportunities SET qualification_status='completed',score=92,qualification=$2::jsonb,draft=$3 WHERE id=$1",[o.id,JSON.stringify(q),q.suggestedComment]);
  expect(await runAlert()).toBe(false);
  await db.query("UPDATE intelligence_opportunities SET event_at=now()-interval '19 hours'");
  expect(await runAlert()).toBe(false);
  await db.query("UPDATE intelligence_opportunities SET event_at=now()-interval '2 minutes'");
  await db.query("INSERT INTO intelligence_sales_events(workspace_id,opportunity_id,kind,actor_user_id) VALUES ($1,$2,'acknowledged',$3)",[ws,o.id,owner.user.id]);
  expect(await runAlert()).toBe(false);
  expect(fixture.sms).not.toHaveBeenCalled();
 });
 async function costAlert(legacy=false){
  const o=await opportunity(),id=randomUUID();
  const spend=await transaction(async d=>{
   const spend=await reserve(d,ws,'sms',500000);
   await d.query(`INSERT INTO intelligence_alerts(id,workspace_id,opportunity_id,recipient_user_id,recipient_phone,status,body,account_sid,sender_phone,provider_sid,spend_id)
    VALUES($1,$2,$3,$4,'+15005550009','delivered','Synthetic',$5,$6,$7,$8)`,[id,ws,o.id,owner.user.id,fixture.config.accountSid,fixture.config.phoneNumber,'SM'+'b'.repeat(32),legacy?null:spend]);return spend;
  });
  fixture.cost.mockResolvedValue({sid:'SM'+'b'.repeat(32),accountSid:fixture.config.accountSid,from:fixture.config.phoneNumber,to:'+15005550009',status:'delivered',costMicros:24000});
  return {id,spend};
 }
 it('reconciles linked and exact-match historical SMS holds with no new sends, even when paused',async()=>{
  const a=await costAlert(true);await db.query('UPDATE intelligence_settings SET enabled=false');
  expect((await workspace(owner))).toMatchObject({used:.5,confirmed:0,pending:.5});
  await Promise.all([reconcileSmsCosts(),reconcileSmsCosts()]);
  expect(fixture.cost).toHaveBeenCalledTimes(1);expect(fixture.sms).not.toHaveBeenCalled();
  expect((await workspace(owner))).toMatchObject({used:.024,confirmed:.024,pending:0});
  expect((await db.query('SELECT spend_id FROM intelligence_alerts WHERE id=$1',[a.id])).rows[0].spend_id).toBe(a.spend);
  await reconcileSmsCosts();expect(fixture.cost).toHaveBeenCalledTimes(1);
 });
 it.each([null,0])('keeps unavailable costs reserved and accepts confirmed zero: %s',async costMicros=>{
  await costAlert();fixture.cost.mockResolvedValue({...await fixture.cost(),costMicros});fixture.cost.mockClear();
  await reconcileSmsCosts();expect((await workspace(owner)).used).toBe(costMicros===null?.5:0);
  expect((await workspace(owner)).pending).toBe(costMicros===null?.5:0);
 });
 it.each(['sid','accountSid','from','to'])('does not release costs for a mismatched %s',async field=>{
  await costAlert();fixture.cost.mockResolvedValue({...await fixture.cost(),[field]:'wrong'});
  await reconcileSmsCosts();expect((await workspace(owner)).used).toBe(.5);
  expect((await db.query('SELECT cost_error_code FROM intelligence_alerts')).rows[0].cost_error_code).toBe('price_check_failed');
 });
 it('retains holds after provider failures and retries reads after the backoff without resending',async()=>{
  const a=await costAlert();fixture.cost.mockRejectedValueOnce(Error('offline'));
  await reconcileSmsCosts();await reconcileSmsCosts();expect(fixture.cost).toHaveBeenCalledTimes(1);expect((await workspace(owner)).pending).toBe(.5);
  await db.query("UPDATE intelligence_alerts SET cost_checked_at=now()-interval '16 minutes' WHERE id=$1",[a.id]);
  await reconcileSmsCosts();expect((await workspace(owner)).used).toBe(.024);expect(fixture.sms).not.toHaveBeenCalled();
 });
 it('keeps ambiguous historical reservations intact instead of guessing a link',async()=>{
  const a=await costAlert(true);
  await db.query("INSERT INTO intelligence_spend(id,workspace_id,month,kind,reserved_micros,created_at) SELECT $2,workspace_id,month,kind,reserved_micros,created_at FROM intelligence_spend WHERE id=$1",[a.spend,randomUUID()]);
  await reconcileSmsCosts();expect(fixture.cost).not.toHaveBeenCalled();expect((await workspace(owner)).pending).toBe(1);
 });
 it('settles the original accounting month and cannot link another workspace spend',async()=>{
  const a=await costAlert();await db.query("UPDATE intelligence_spend SET month=(month-interval '1 month')::date WHERE id=$1",[a.spend]);
  await reconcileSmsCosts();expect((await workspace(owner)).used).toBe(0);
  expect(Number((await db.query('SELECT actual_micros FROM intelligence_spend WHERE id=$1',[a.spend])).rows[0].actual_micros)).toBe(24000);
  const otherSpend=await transaction(async d=>{await d.query('UPDATE intelligence_settings SET enabled=true WHERE workspace_id=$1',[ws2]);return reserve(d,ws2,'sms',500000);});
  // lockSettings created disabled settings if absent; create the other reservation explicitly for the FK check.
  const bad=randomUUID();await db.query("INSERT INTO intelligence_spend(id,workspace_id,month,kind,reserved_micros) VALUES($1,$2,current_date,'sms',1)",[bad,ws2]);
  await expect(db.query('UPDATE intelligence_alerts SET spend_id=$1 WHERE id=$2',[otherSpend||bad,a.id])).rejects.toThrow();
 });
 it('records actual charges above the hold and pauses new spending if over the cap',async()=>{
  await costAlert();fixture.cost.mockResolvedValue({...await fixture.cost(),costMicros:600000});await db.query('UPDATE intelligence_settings SET monthly_limit_micros=500000');
  await reconcileSmsCosts();expect((await workspace(owner))).toMatchObject({used:.6,confirmed:.6,pending:0});expect((await workspace(owner)).settings.enabled).toBe(false);
 });


 async function adaptive(){
  await db.query('UPDATE intelligence_settings SET adaptive=true');
  await db.query('UPDATE intelligence_sources SET next_due_at=now()');
 }
 const story=()=>({...raw,timeSource:'story',time:new Date(Date.now()-60000).toISOString()});
 describe('paused core replacement',()=>{
  function request(){
   const groups=Array.from({length:42},(_,i)=>({key:'G'+String(i+1).padStart(4,'0'),rank:i+1,
    name:'Example '+i,url:i?'https://www.facebook.com/groups/sample'+i+'/':group,
    cases:2,weeks:1,rules:'Education only',visibility:'public',enabled:false}));
   return {operation:'replaceCore',list:{tier:'A · Core',expected:42,pass:68,groups},current:[src.id],confirmPaused:true};
  }
  it('retains original IDs, archives history, and cannot spend or send on replacement',async()=>{
   const original=await opportunity();
   const next=request();
   await db.query('UPDATE intelligence_sources SET approval_ref=NULL, approved_until=NULL');
   await replaceCore(owner,next);
   const first=await workspace(owner);
   expect(first.sources).toHaveLength(42);
   expect(first.sources[0]).toMatchObject({id:src.id,research_rank:1,research_key:'G0001'});
   expect(first.sources.every(g=>!g.enabled&&!g.authorized)).toBe(true);
   expect(first.settings).toMatchObject({enabled:false,adaptive:true});
   expect(first.health.capacity.hypothetical).toMatchObject({groups:42,batches:7,totalMicros:3136000});
   next.current=first.sources.map(s=>s.id);
   await expect(replaceCore(owner,next)).rejects.toThrow(/pass/);
   next.list.pass++;
   next.list.groups[0]={...next.list.groups[0],url:'https://www.facebook.com/groups/999/'};
   await expect(replaceCore(owner,next)).rejects.toThrow(/disagree/);
   next.list.groups[0].key='G1000';
   await replaceCore(owner,next);
   const after=await workspace(owner);
   expect(after.sources.some(s=>s.id===src.id)).toBe(false);
   expect(after.health.groups).toHaveLength(42);
   expect(after.items[0].id).toBe(original.id);
   expect((await db.query('SELECT archived_at FROM intelligence_sources WHERE id=$1',[src.id])).rows[0].archived_at).toBeTruthy();
   await runIntelligenceWorker();
   expect(fixture.start).not.toHaveBeenCalled();
   expect(fixture.qualify).not.toHaveBeenCalled();
   expect(fixture.sms).not.toHaveBeenCalled();
  });
  it('fails closed on unauthorized, stale, malformed, partially approved and private lists',async()=>{
   const next=request();
   await expect(replaceCore(member,next)).rejects.toThrow();
   await expect(replaceCore(other,next)).rejects.toThrow();
   await expect(replaceCore(owner,next)).rejects.toThrow(/pause authorized/);
   await db.query('UPDATE intelligence_sources SET approval_ref=NULL, approved_until=NULL');
   await expect(replaceCore(owner,{...next,current:[]})).rejects.toThrow();
   await expect(replaceCore(owner,{...next,confirmPaused:false})).rejects.toThrow();
   await expect(replaceCore(owner,{...next,list:{...next.list,expected:100}})).rejects.toThrow();
   for(const change of [{visibility:'private'},{enabled:true},{rank:2},{url:next.list.groups[1].url},{key:'G0002'},{approval_ref:'bad'}]){
    const modified=request();
    Object.assign(modified.list.groups[0],change);
    await expect(replaceCore(owner,modified)).rejects.toThrow();
   }
   expect((await workspace(owner)).sources).toHaveLength(1);
  });
 });
 describe('Grok Bot webhook',()=>{
  const url='https://api2.cursor.sh/automations/webhook/12345678-abcd-5000-8000-123456789abc';
  const key='secret-fictional-test-key';
  const fetchMock=vi.fn();
  beforeEach(async()=>{
   vi.stubGlobal('fetch',fetchMock.mockReset().mockImplementation(async()=>new Response('ignored',{status:200})));
   await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  });
  afterEach(()=>vi.unstubAllGlobals());
  const state=async()=>(await workspace(owner)).grokAdmin!;
  const save=async(revision:string|null=null)=>manageGrok(owner,{kind:'save',url,key,revision});
  const test=async(revision:string)=>manageGrok(owner,{kind:'test',revision,approveUsage:true});
  async function activate(summary=false,dailyLimit=2) {
    await save();await test((await state()).revision!);
    const saved=await state();
    await manageGrok(owner,{kind:'activate',revision:saved.revision,testId:saved.attempts[0].id,confirmed:true,summary,dailyLimit});
    // Put activation between the simulated old and new publications,
    // independent of database microsecond vs. provider millisecond precision.
    await db.query("UPDATE intelligence_grok_connections SET activated_at=now()-interval '10 seconds'");
    fetchMock.mockClear();
  }
  async function fresh(id:string,comment=false,age=1000){
    const post={...story(),time:new Date(Date.now()-age).toISOString(),url:group+'posts/'+id+'/'};
    const commentUrl=post.url+'?comment_id=21';
    const input=comment?{...post,topComments:[{commentId:'21',profileId:'71',commentUrl,text:raw.text,time:post.time,timeSource:'comment'}]}:post;
    await importPost(ws,src,input);
    await db.query(`UPDATE intelligence_opportunities SET qualification_status='completed',score=92,qualification=$2,
      reviewed_at=clock_timestamp(),event_at=posted_at,event_discovered_at=created_at,draft='private human draft',
      notes='private notes' WHERE canonical_post_id=$1`,[id,JSON.stringify({...q,assessment:{...q.assessment,sourceCommentId:comment?'21':null}})]);
    await prepareGrokHandoffs(db);
    return post;
  }
  it.each([
    [65,0,1,'owner_need',0],[70,0,1,'owner_need',0],[74,100,1,'owner_need',0],
    [75,0,1,'owner_need',1],[79,0,29,'owner_need',1],[79,100,31,'owner_need',0],
    [79,100,1,'general_discussion',0],[79,100,1,'vendor_promotion',0],
  ] as const)('audit fit %i intent %i age %i purpose %s',async(fit,intent,minutes,purpose,expected)=>{
    await db.query("UPDATE intelligence_settings SET minimum_score=75,adaptive=true,pilot_reviewed_at=now(),alerts_enabled=false");
    await db.query("UPDATE intelligence_sources SET watch_opened_at=now()-interval '1 hour'");
    const text='My team spends every morning copying invoices between systems.';
    const post={...story(),text,time:new Date(Date.now()-minutes*60000).toISOString()};
    const result=qualification({...q,evidence:text,assessment:{...q.assessment,postPurpose:purpose,
      confidence:'medium',solutionFit:fit,buyingIntent:intent,purposeEvidence:text}},normalizePost(post,group),true);
    await importPost(ws,src,post);
    await db.query(`UPDATE intelligence_opportunities SET qualification_status='completed',score=$1,qualification=$2,
      reviewed_at=clock_timestamp(),event_at=posted_at,event_discovered_at=created_at,draft=$3`,
      [result.score,JSON.stringify(result),result.suggestedComment]);
    expect(await prepareGrokHandoffs(db)).toBe(expected);
    expect(await prepareGrokHandoffs(db)).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(fixture.start).not.toHaveBeenCalled();
    expect(fixture.qualify).not.toHaveBeenCalled();
  });
  describe('ongoing private summary window',()=>{
    const ago=(minutes:number)=>new Date(Date.now()-minutes*60000).toISOString();
    async function ongoing(){
      await activate(true,10);
      await db.query("UPDATE intelligence_settings SET adaptive=true,pilot_reviewed_at=now(),alerts_enabled=false,minimum_score=75");
      await db.query("UPDATE intelligence_sources SET watch_opened_at=now()-interval '4 hours',next_due_at=now()+interval '2 hours'");
      await db.query("UPDATE intelligence_grok_connections SET activated_at=now()-interval '4 hours',summary_window_started_at=now()-interval '3 hours'");
    }
    const ready=async()=>(await workspace(owner)).health.grok.ready;
    it.each([
      ['We are hiring an experienced full-time administrator.', 'operator_need', 'direct_request', false],
      ['Our shop needs more leads. We sell exclusive leads.', 'lead_sale', 'operational_pain', false],
      ['We offer discounted packages for growing teams.', 'seller', 'operational_pain', false],
      ['Big payouts every week. Message for details.', 'template_offer', 'direct_request', false],
      ['Here are my tips for keeping the office organized.', 'advice', 'direct_request', false],
      ['Hiring inventory administrators. Track stock, send your CV.', 'operator_need', 'repetitive_hiring', false],
      ['Our company is hiring a receptionist. Apply now!', 'operator_need', 'direct_request', false],
      ['We sell exclusive leads to crews. DM for pricing.', 'operator_need', 'operational_pain', false],
      ['I help owners stop missing calls. Book a free demo.', 'operator_need', 'direct_request', false],
      ['Guaranteed earnings from home. Pay a registration fee to start.', 'operator_need', 'direct_request', false],
      ['What CRM does everyone use?', 'operator_need', 'direct_request', false],
      ['A platform discount cost us money on a single booking.', 'uncertain', 'operational_pain', false],
      ['Calendars show blocked dates. Any ideas?', 'uncertain', 'integration_gap', false],
      ['My print shop quotes each file separately. Is there a faster way?', 'operator_need', 'direct_request', true],
      ['My boss asked me to fix our booking sync. We keep losing availability.', 'assigned_need', 'integration_gap', true],
      ['Our crews are missing calls while on jobs.', 'operator_need', 'operational_pain', true],
      ['We are hiring, but our dispatchers still lose work orders. Can anyone connect our systems?', 'operator_need', 'integration_gap', true],
    ] as const)('keeps private routing separate from discovery for %s',async(text,buyerContext,signal,allowed)=>{
      await ongoing();
      const body={...story(),time:ago(12),text};
      await importPost(ws,src,body);
      fixture.qualify.mockImplementationOnce(async p=>({qualification:qualification({...q,evidence:text,
        assessment:{...q.assessment,purposeEvidence:text,buyerContext,signal,solutionFit:92,buyingIntent:0}},p,true),costMicros:800}));
      await runIntelligenceWorker();
      const item=(await workspace(owner)).items[0];
      expect(item).toMatchObject({score:92,qualification_status:'completed',draft:q.suggestedComment,qualification:{evidence:text}});
      expect(['operator_need','assigned_need'].includes(item.qualification?.assessment?.buyerContext??'')).toBe(allowed);
      expect((await db.query('SELECT sum(actual_micros)::int AS cost FROM intelligence_spend')).rows[0].cost).toBe(800);
      expect(await runGrokDelivery()).toBe(false);
      expect(await prepareGrokHandoffs(db)).toBe(0);
      expect(fixture.qualify).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledTimes(Number(allowed));
      expect(fixture.start).not.toHaveBeenCalled();
      expect(fixture.sms).not.toHaveBeenCalled();
      expect((await db.query('SELECT * FROM intelligence_grok_handoffs')).rowCount).toBe(Number(allowed));
      expect((await db.query('SELECT * FROM intelligence_grok_attempts WHERE handoff_id IS NOT NULL')).rowCount).toBe(Number(allowed));
      expect((await db.query('SELECT original_text FROM intelligence_opportunities')).rows[0].original_text).toBe(text);
    });
    it.each([12,65])('requires the same buyer evidence at stage and send at %i minutes',async minutes=>{
      await ongoing();
      await fresh('6117',false,minutes*60000);
      expect(await ready()).toBe(1);
      await db.query("UPDATE intelligence_opportunities SET qualification=qualification #- '{assessment,buyerContext}'");
      expect(await ready()).toBe(0);
      expect(await runGrokDelivery()).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(fixture.qualify).not.toHaveBeenCalled();
      expect((await db.query('SELECT * FROM intelligence_grok_handoffs')).rowCount).toBe(1);
    });
    it.each([[29.9,75,true],[30.1,75,true],[119.9,75,true],[120.1,99,false],[55,74,false]] as const)(
      'reviews a verified need at %i minutes and fit %i without buying language',async(age,fit,allowed)=>{
        await ongoing();
        const body={...story(),time:ago(age),text:'My team is stuck copying invoices by hand.'};
        await importPost(ws,src,body);
        fixture.qualify.mockImplementationOnce(async p=>({qualification:qualification({...q,evidence:body.text,
          assessment:{...q.assessment,purposeEvidence:body.text,solutionFit:fit,confidence:'medium',buyingIntent:0}},p,true),costMicros:800}));
        await runIntelligenceWorker();
        expect(fetchMock).toHaveBeenCalledTimes(Number(allowed));
        expect(fixture.start).not.toHaveBeenCalled();
        expect(await runGrokDelivery()).toBe(false);
        expect((await state()).used).toBe(Number(allowed));
        expect(fixture.sms).not.toHaveBeenCalled();
        const timeline=await db.query(`SELECT h.event_at<=h.discovered_at AND h.discovered_at<=h.reviewed_at
          AND h.reviewed_at<=h.prepared_at AND h.prepared_at<=a.started_at AS ordered
          FROM intelligence_grok_handoffs h JOIN intelligence_grok_attempts a ON a.handoff_id=h.id`);
        expect(timeline.rows).toEqual(allowed?[{ordered:true}]:[]);
      });
    it('sets the effective boundary only on regular worker start and never drains known posts',async()=>{
      await ongoing();
      await db.query('UPDATE intelligence_grok_connections SET summary_window_started_at=NULL');
      await fresh('6111',false,65*60000);
      await runIntelligenceWorker(randomUUID());
      const fence=async()=>(await db.query('SELECT summary_window_started_at::text AS t FROM intelligence_grok_connections')).rows[0].t;
      expect(await fence()).toBeNull();
      await runIntelligenceWorker();
      const first=await fence();
      expect(first).toBeTruthy();
      await runIntelligenceWorker();
      expect(await fence()).toEqual(first);
      expect(await ready()).toBe(0);
      expect(fetchMock).not.toHaveBeenCalled();
    });
    it('stages a delayed paid receipt once and defers delivery until ordinary dispatch',async()=>{
      await ongoing();
      await db.query("UPDATE intelligence_sources SET next_due_at=now(),checkpoint_at=now()-interval '90 minutes'");
      await runIntelligenceWorker();
      const receipt=(await workspace(owner)).health.runs[0].id;
      const data={id:'run12345',defaultDatasetId:'dataset12345',actId:'k2EGGSGLdqsrWoS6q',status:'RUNNING'};
      fixture.apify.mockResolvedValueOnce({data});
      expect((await runIntelligenceWorker(receipt)).receipt).toBe(receipt);
      fixture.apify.mockResolvedValueOnce({data:{...data,status:'SUCCEEDED',...paid(.023),
        startedAt:new Date(Date.now()-102000).toISOString(),finishedAt:new Date(Date.now()-12000).toISOString()}})
        .mockResolvedValueOnce(dataset([{...story(),time:ago(65)}]));
      await runIntelligenceWorker(receipt);
      await runIntelligenceWorker(receipt);
      expect(await ready()).toBe(1);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(fixture.start).toHaveBeenCalledTimes(1);
      expect(fixture.qualify).toHaveBeenCalledTimes(1);
      expect(await runGrokDelivery()).toBe(true);
      expect(await runGrokDelivery()).toBe(false);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    it('keeps a staged new need eligible when dispatch crosses the urgent cutoff',async()=>{
      await ongoing();
      await fresh('6118',false,29*60000);
      const published=ago(31);
      await db.query('UPDATE intelligence_opportunities SET posted_at=$1,event_at=$1',[published]);
      await db.query('UPDATE intelligence_grok_handoffs SET event_at=$1',[published]);
      expect(await runGrokDelivery()).toBe(true);
      expect(JSON.parse(fetchMock.mock.calls[0][1].body).published_at).toBe(published);
    });
    it('keeps newly staged urgent needs ahead of older needs and sends each only once',async()=>{
      await ongoing();
      await fresh('6112',false,90*60000);
      await fresh('6113',false,5*60000);
      expect(await ready()).toBe(2);
      await runGrokDelivery();await runGrokDelivery();await runGrokDelivery();
      expect(fetchMock.mock.calls.map(c=>JSON.parse(c[1].body).source_url)).toEqual(
        [group+'posts/6113/',group+'posts/6112/']);
      expect((await workspace(owner)).health.grok.delivered).toBe(0);
    });
    it.each(['activation','watch','release','summary off','prior review','future review','unverified','future event','discovery','mismatch','claim','permission','hold','withdrawal','refusal','expired'] as const)(
      'rechecks %s on the staged version',async reason=>{
        await ongoing();
        const post=await fresh('6114',false,85*60000);
        expect(await ready()).toBe(1);
        const updates={
          activation:'UPDATE intelligence_grok_connections SET activated_at=now()',
          watch:'UPDATE intelligence_sources SET watch_opened_at=now()',
          release:'UPDATE intelligence_grok_connections SET summary_window_started_at=now()',
          'summary off':'UPDATE intelligence_grok_connections SET include_summary=false',
          'prior review':"UPDATE intelligence_opportunities SET reviewed_at=event_discovered_at-interval '2 minutes'",
          'future review':"UPDATE intelligence_opportunities SET reviewed_at=now()+interval '2 minutes'",
          unverified:'UPDATE intelligence_opportunities SET time_verified=false',
          'future event':"UPDATE intelligence_opportunities SET event_at=now()+interval '1 hour'",
          discovery:"UPDATE intelligence_opportunities SET event_discovered_at=event_at-interval '1 minute'",
          mismatch:"UPDATE intelligence_opportunities SET posted_at=event_at-interval '1 minute'",
          claim:"INSERT INTO intelligence_sales_events(workspace_id,opportunity_id,kind) SELECT workspace_id,id,'acknowledged' FROM intelligence_opportunities",
          permission:"UPDATE intelligence_sources SET approved_until=now()-interval '1 minute'",
          hold:'UPDATE intelligence_sources SET coverage_hold=gen_random_uuid()',
          refusal:'UPDATE intelligence_opportunities SET post_contact_declined=true',
        };
        if(reason==='withdrawal')await importPost(ws,src,{...post,text:'Found someone. Please stop contacting us.'});
        else if(reason==='expired'){
          const old=ago(120.1);
          await db.query('UPDATE intelligence_opportunities SET posted_at=$1,event_at=$1',[old]);
          await db.query('UPDATE intelligence_grok_handoffs SET event_at=$1',[old]);
        }else await db.query(updates[reason]);
        expect(await ready()).toBe(0);
        expect(await runGrokDelivery()).toBe(false);
        expect(fetchMock).not.toHaveBeenCalled();
      });
    it.each([true,false])('checks an independent reply to an old parent with verified time %s',async verified=>{
      await ongoing();
      const post={...story(),time:ago(3000),topComments:[{commentId:'21',profileId:'71',
        commentUrl:raw.url+'?comment_id=21',text:'I need help entering invoices manually.',time:verified?ago(70):null,timeSource:'comment'}]};
      await importPost(ws,src,post);
      fixture.qualify.mockResolvedValueOnce({qualification:{...q,assessment:{...q.assessment,sourceCommentId:'21'}},costMicros:800});
      await runIntelligenceWorker();
      expect(fetchMock).toHaveBeenCalledTimes(Number(verified));
      if(verified)expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({signal:'comment',published_at:post.topComments[0].time});
    });
    it('leaves SMS at 30 minutes and blocks late delivery after a comment opt-out',async()=>{
      await ongoing();
      await fresh('6115',true,60*60000);
      expect(await ready()).toBe(1);
      await db.query('UPDATE intelligence_settings SET alerts_enabled=true');
      expect(await runAlert()).toBe(false);
      expect(fixture.sms).not.toHaveBeenCalled();
      await db.query("UPDATE intelligence_seen_comments SET contact_declined=true WHERE comment_id='21'");
      expect(await runGrokDelivery()).toBe(false);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
  async function manualPair(){
    await save();await test((await state()).revision!);
    const connection=await state();
    const testId=connection.attempts[0].id;
    fetchMock.mockClear();
    await db.query(`UPDATE intelligence_settings SET adaptive=true,batch_started_at=now()-interval '2 minutes',
      batch_until=now()+interval '28 minutes',batch_sources=ARRAY[$1::uuid,$2::uuid],batch_test_id=$3`,
      [src.id,randomUUID(),testId]);
    await fresh('4301');
    await db.query("UPDATE intelligence_opportunities SET draft=qualification->>'suggestedComment'");
    const o=(await workspace(owner)).items[0];
    return {kind:'reviewedPair',revision:connection.revision,testId,opportunityId:o.id,
      opportunityRevision:o.revision,reviewedAt:o.reviewed_at,approved:true};
  }
  async function cohortDraft(){
    const send=await manualPair();
    await db.query(`UPDATE intelligence_settings SET previous_pair='{}',batch_sources=batch_sources||$1::uuid[],
      minimum_score=90,alex_minimum_score=75`,[Array.from({length:4},()=>randomUUID())]);
    await db.query(`UPDATE intelligence_opportunities SET score=75,
      qualification=jsonb_set(qualification,'{assessment,buyingIntent}','40')`);
    return send;
  }
  it('uses the exact private preview and requires a human open-need check even when SMS threshold is higher',async()=>{
    const send=await cohortDraft();
    await db.query("UPDATE intelligence_opportunities SET event_at=now()-interval '3 hours',posted_at=now()-interval '3 hours'");
    const preview=(await workspace(owner)).items[0].alexPreview;
    // Re-stage changed evidence exactly as a worker review would.
    expect(preview).toBeUndefined();
    await db.query('UPDATE intelligence_opportunities SET evidence_version=evidence_version+1');
    await prepareGrokHandoffs(db);
    const {payload,digest}=(await workspace(owner)).items[0].alexPreview!;
    expect(payload).toMatchObject({review_only:true,score:75,signal:'post',potential_solution:q.assessment.possibleHelp});
    expect((await workspace(member)).items[0].alexPreview).toBeUndefined();
    await expect(manageGrok(owner,{...send,digest})).rejects.toThrow();
    await expect(manageGrok(owner,{...send,digest:'b'.repeat(64),verifiedOpen:true})).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
    await manageGrok(owner,{...send,digest,verifiedOpen:true});
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(payload);
    await expect(manageGrok(owner,{...send,digest,verifiedOpen:true})).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('enforces buyer, verified identity, score and age bands without allowing old edits to renew a post',async()=>{
    await cohortDraft();
    for(const [minutes,score,intent,allowed] of [
      [1,74,99,false],[29,75,10,true],[31,75,10,true],[359,75,1,true],[361,89,98,false],[361,90,79,false],
      [1439,90,80,true],[1441,100,100,false],[1,90,0,false],[-2,99,90,false],
    ] as const){
      await db.query(`UPDATE intelligence_opportunities SET event_at=now()-$1*interval '1 minute',posted_at=now()-$1*interval '1 minute',
        score=$2,evidence_version=evidence_version+1,qualification=jsonb_set(qualification,'{assessment,buyingIntent}',to_jsonb($3::int))`,[minutes,score,intent]);
      await prepareGrokHandoffs(db);
      expect(!!(await workspace(owner)).items[0].alexPreview,'age '+minutes+' fit '+score).toBe(allowed);
    }
    for(const part of ["time_verified=false","post_contact_declined=true",`qualification=jsonb_set(qualification,'{assessment,postPurpose}','"vendor_promotion"')`,`qualification=jsonb_set(qualification,'{assessment,confidence}','"medium"')`,"score=74","draft=''"]){
      await db.query(`UPDATE intelligence_opportunities SET time_verified=true,post_contact_declined=false,score=95,draft=$1,
        qualification=$2,event_at=now()-interval '1 minute',posted_at=now()-interval '1 minute',evidence_version=evidence_version+1`,
        [q.suggestedComment,JSON.stringify({...q,assessment:{...q.assessment,buyingIntent:85}})]);
      await db.query('UPDATE intelligence_opportunities SET '+part);
      await prepareGrokHandoffs(db);
      expect((await workspace(owner,1,'all')).items[0].alexPreview).toBeUndefined();
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('requires an independently verified new commenter on a day-old thread',async()=>{
    await cohortDraft();
    const at=new Date(Date.now()-30000).toISOString();
    for(const [authorId,timeVerified,allowed] of [['42',true,false],['',true,false],['77',false,false],['77',true,true]] as const){
      const comment={id:'21',url:group+'posts/4301/?comment_id=21',text:raw.text,authorId,timeVerified,postedAt:at,firstSeenAt:new Date().toISOString()};
      await db.query(`UPDATE intelligence_opportunities SET posted_at=now()-interval '2 days',event_at=$1,
        qualification=jsonb_set(qualification,'{assessment,sourceCommentId}',to_jsonb('21'::text)),comments=$2,evidence_version=evidence_version+1`,[at,JSON.stringify([comment])]);
      await prepareGrokHandoffs(db);
      const preview=(await workspace(owner)).items[0].alexPreview;
      expect(!!preview).toBe(allowed);
      if(allowed)expect(preview?.payload.source_url).toBe(comment.url);
    }
  });
  it('requires one explicit admin-approved current draft without arming the live sender',async()=>{
    const send=await manualPair();
    await expect(manageGrok(member,send)).rejects.toThrow();
    await expect(manageGrok(owner,{...send,approved:false})).rejects.toThrow();
    await expect(manageGrok(owner,{...send,opportunityRevision:99})).rejects.toThrow();
    await expect(manageGrok(owner,{...send,testId:randomUUID()})).rejects.toThrow();
    await expect(manageGrok(owner,{...send,payload:'untrusted'})).rejects.toThrow();
    expect(await runGrokDelivery()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    const attempts=await Promise.allSettled([manageGrok(owner,send),manageGrok(owner,send)]);
    expect(attempts.filter(a=>a.status==='fulfilled')).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body=JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({score:92,suggested_reply:q.suggestedComment,pain:q.assessment.problem});
    expect(JSON.stringify(body)).not.toContain('private notes');
    expect((await state()).activeSince).toBeFalsy();
    expect((await workspace(owner)).health.grok.delivered).toBe(0);
  });
  it('blocks unapproved, declined or stale drafts and never retries an uncertain manual handoff',async()=>{
    const send=await manualPair();
    await db.query("UPDATE intelligence_settings SET batch_test_id=NULL");
    await expect(manageGrok(owner,send)).rejects.toThrow();
    await db.query("UPDATE intelligence_settings SET batch_test_id=$1",[send.testId]);
    await db.query("UPDATE intelligence_opportunities SET post_contact_declined=true");
    await expect(manageGrok(owner,send)).rejects.toThrow();
    await db.query("UPDATE intelligence_opportunities SET post_contact_declined=false,score=84");
    await expect(manageGrok(owner,send)).rejects.toThrow();
    await db.query("UPDATE intelligence_opportunities SET score=92");
    await db.query("UPDATE intelligence_settings SET batch_until=now()-interval '1 minute',batch_started_at=now()-interval '31 minutes'");
    await expect(manageGrok(owner,send)).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
    await db.query("UPDATE intelligence_settings SET batch_until=now()+interval '28 minutes',batch_started_at=now()-interval '2 minutes'");
    fetchMock.mockRejectedValueOnce(new Error('fictional uncertainty'));
    expect(await manageGrok(owner,send)).toMatchObject({status:'unknown'});
    await expect(manageGrok(owner,send)).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('restricts access, never echoes secrets, and cannot send with save or a forged payload',async()=>{
    const data={kind:'save',revision:null,url,key};
    await expect(manageGrok(member,data)).rejects.toThrow();
    await expect(manageGrok(other,data)).rejects.toThrow();
    await expect(manageGrok(owner,{...data,url:'https://untrusted.example.test/'})).rejects.toThrow();
    await save();
    const revision=(await state()).revision!;
    await expect(manageGrok(owner,{kind:'test',revision,approveUsage:true,payload:raw})).rejects.toThrow();
    await expect(manageGrok(owner,{kind:'test',revision,approveUsage:false})).rejects.toThrow();
    await expect(manageGrok(owner,{kind:'activate',revision,confirmed:true,testId:randomUUID(),dailyLimit:1,summary:false})).rejects.toThrow();
    expect((await workspace(member)).grokAdmin).toBeNull();
    expect((await workspace(member)).grokConnected).toBe(true);
    const visible=JSON.stringify([await workspace(owner),(await db.query('SELECT * FROM audit_logs')).rows,
      (await db.query('SELECT * FROM intelligence_grok_connections')).rows]);
    for(const secret of [key,url])expect(visible).not.toContain(secret);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('uses the admin API for one fictional request even with processing off and two clicks',async()=>{
    await db.query("UPDATE intelligence_settings SET enabled=false");
    vi.stubEnv('LEAD_INTELLIGENCE_ENABLED','false');
    await save();
    const connection={kind:'test',revision:(await state()).revision,approveUsage:true};
    const send=()=>POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',headers:{
     origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify({operation:'grok',connection})}));
    const calls=await Promise.all([send(),send()]);
    expect(calls.map(x=>x.status).sort()).toEqual([200,409]);
    const updated=await state();
    expect(updated.activeSince).toBeFalsy();
    expect(updated.attempts).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({event:'connection.test',test_only:true,
       test_id:updated.attempts[0].id,message:'Tailored Agents connection test'});
    expect(updated.attempts[0]).toMatchObject({status:'accepted',http:200,test:true});
    expect((await db.query('SELECT * FROM intelligence_spend')).rowCount).toBe(0);
    expect(fixture.sms).not.toHaveBeenCalled();
  });
  it('requires proof from the latest saved destination and discards old activation on rotation',async()=>{
    await save();
    await test((await state()).revision!);
    const prev=await state();
    await save(prev.revision);
    const next=await state();
    expect(next.attempts).toHaveLength(0);
    await expect(manageGrok(owner,{kind:'activate',revision:next.revision,confirmed:true,testId:prev.attempts[0].id,dailyLimit:1,summary:false})).rejects.toThrow();
    fetchMock.mockRejectedValueOnce(new Error('simulated timeout'));
    await test(next.revision!);
    const timeout=await state();
    expect(timeout.attempts[0].status).toBe('unknown');
    await expect(manageGrok(owner,{kind:'activate',revision:timeout.revision,confirmed:true,testId:timeout.attempts[0].id,dailyLimit:1,summary:false})).rejects.toThrow();
    await manageGrok(owner,{kind:'disconnect',revision:timeout.revision});
    expect((await state()).revision).toBeNull();
    expect((await db.query('SELECT 1 FROM intelligence_grok_connections')).rowCount).toBe(0);
  });
  it.each([false,true])('checks refusal again on a previously staged handoff (comment %s)',async comment=>{
    await activate();
    await fresh('4028',comment);
    expect((await workspace(owner)).health.grok.ready).toBe(1);
    // Simulate a retained request classified before the new phrase was recognized.
    // Re-observation repairs the flag without changing the old evidence version.
    const body=raw.text+' Please take me off your list.';
    if(comment){
      await db.query("UPDATE intelligence_seen_comments SET contact_declined=false WHERE comment_id='21'");
      await db.query("UPDATE intelligence_opportunities SET comments=jsonb_set(comments,'{0,text}',to_jsonb($1::text))",[body]);
    }else{
      await db.query('UPDATE intelligence_opportunities SET original_text=$1,post_contact_declined=false',[body]);
    }
    const current=(await db.query('SELECT original_text,posted_at,evidence_version FROM intelligence_opportunities')).rows[0];
    await importPost(ws,src,{...story(),text:current.original_text,url:group+'posts/4028/',time:current.posted_at.toISOString()});
    expect((await db.query('SELECT evidence_version FROM intelligence_opportunities')).rows[0].evidence_version).toBe(current.evidence_version);
    expect((await workspace(owner)).health.grok.ready).toBe(0);
    expect(await runGrokDelivery()).toBe(false);
    expect(await runGrokDelivery()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await state()).used).toBe(0);
  });
  it('excludes staged backlog, deduplicates concurrent workers, and separates acceptance from delivery',async()=>{
    await fresh('4001',false,60000);
    await activate(false,1);
    expect(await runGrokDelivery()).toBe(false);
    await fresh('4002');
    const sends=await Promise.all([runGrokDelivery(),runGrokDelivery()]);
    expect(sends.sort()).toEqual([false,true]);
    const body=JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body).toMatchObject({event:'opportunity.qualified',test_only:false,signal:'post',evidence_version:1});
    expect(body.review_url).toContain('/dashboard/intelligence?opportunity=');
    expect(body).not.toHaveProperty('source_url');
    expect(body).not.toHaveProperty('pain');
    expect((await state())).toMatchObject({accepted:1,used:1,limit:1});
    expect((await workspace(owner)).health.outcomes.stages[7]).toMatchObject({count:1,within:1});
    expect((await workspace(owner)).health.grok.delivered).toBe(0);
    expect((await workspace(owner)).health.outcomes.stages[8].count).toBe(0);
    await fresh('4003');await runIntelligenceWorker();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fixture.sms).not.toHaveBeenCalled();
  });
  it('sends only approved fields on the correct comment and holds unknown attempts without retry',async()=>{
    await activate(true);
    const post=await fresh('4100',true);
    let committed=false;
    fetchMock.mockImplementationOnce(async()=>{
      committed=(await db.query("SELECT 1 FROM intelligence_grok_attempts WHERE status='sending'")).rowCount===1;
      throw Error('timeout');
    });
    await runIntelligenceWorker();await runIntelligenceWorker();
    expect(committed).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const payload=JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload).toMatchObject({source_url:post.url+'?comment_id=21',signal:'comment',pain:q.assessment.problem,suggested_reply:q.suggestedComment});
    for(const secret of ['private human draft','private notes',key,url,raw.user.name])expect(JSON.stringify(payload)).not.toContain(secret);
    const result=await state();
    expect(result.activeSince).toBeFalsy();
    expect(result.attempts[0].status).toBe('unknown');
    expect((await workspace(owner)).health.grok.ready).toBe(0);
  });
  it('pauses after a crashed sender without replaying or draining another live handoff', async () => {
    await activate();
    await fresh('4180');
    const claim = await db.query(`INSERT INTO intelligence_grok_attempts
      (workspace_id,connection_id,handoff_id,evidence_version,started_at)
      SELECT c.workspace_id,c.id,h.id,h.evidence_version,now()-interval '2 minutes'
      FROM intelligence_grok_connections c JOIN intelligence_grok_handoffs h USING(workspace_id)
      RETURNING handoff_id`);
    await fresh('4181');
    expect(await runGrokDelivery()).toBe(false);
    const saved = await state();
    expect(saved.activeSince).toBeFalsy();
    expect(saved.attempts).toContainEqual(expect.objectContaining({
      handoff: claim.rows[0].handoff_id, status: 'unknown', test: false,
    }));
    expect(await runGrokDelivery()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('pauses on a rejected live POST and holds the attempt against the limit', async () => {
    await activate();
    await fresh('4190');
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    expect(await runGrokDelivery()).toBe(false);
    await fresh('4191');
    expect(await runGrokDelivery()).toBe(false);
    const saved = await state();
    expect(saved.activeSince).toBeFalsy();
    expect(saved.used).toBe(1);
    expect(saved.attempts[0]).toMatchObject({ status: 'rejected', http: 401, test: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('rechecks edits, age, claims, permission and pause at dispatch',async()=>{
    await activate();
    const post=await fresh('4200');
    await importPost(ws,src,{...post,text:'Found someone.'});
    expect(await runGrokDelivery()).toBe(false);
    await fresh('4201');
    await db.query("UPDATE intelligence_opportunities SET event_at=now()-interval '31 minutes' WHERE canonical_post_id='4201'");
    expect(await runGrokDelivery()).toBe(false);
    await fresh('4202');
    await db.query("INSERT INTO intelligence_sales_events(workspace_id,opportunity_id,kind) SELECT workspace_id,id,'acknowledged' FROM intelligence_opportunities WHERE canonical_post_id='4202'");
    expect(await runGrokDelivery()).toBe(false);
    await fresh('4203');
    await db.query("UPDATE intelligence_sources SET approved_until=now()-interval '1 minute'");
    expect(await runGrokDelivery()).toBe(false);
    await approveTestGroups();
    await manageGrok(owner,{kind:'pause',revision:(await state()).revision});
    expect(await runGrokDelivery()).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
 });
 async function scan(rows:unknown[],i=1,overrides:Record<string,unknown>={}){
  const amount=Number(overrides.usageTotalUsd??.02);
  const fee=rows.length?amount/2:amount;
  const receipt={id:'run1000'+i,defaultDatasetId:'dataset1000'+i,status:'SUCCEEDED',actId:'k2EGGSGLdqsrWoS6q',
   eventUsage:{'actor-start':{eventTotalUsd:fee},...(rows.length?{post:{eventTotalUsd:amount-fee}}:{})},
   startedAt:new Date(Date.now()-24000).toISOString(),finishedAt:new Date(Date.now()-11000).toISOString(),usageTotalUsd:.02,
   chargedEventCounts:{'actor-start':1,post:rows.length},buildId:'build1234',...overrides};
  fixture.start.mockResolvedValueOnce(receipt);
  fixture.apify.mockResolvedValueOnce({data:receipt}).mockResolvedValueOnce(dataset(rows));
  await runIntelligenceWorker();
 }
 describe('ongoing pace',()=>{
   it.each(['eligible','warning','unsettled','other','expired','mixed','unexpected cost'])('bounded trailing pages · %s',async mode=>{
     const url='https://www.facebook.com/groups/'+(mode==='other'?'123999':'742459974008355')+'/';
     await db.query("UPDATE intelligence_sources SET url=$1,watch_opened_at=now()-interval '6 hours'",[url]);
     await db.query("UPDATE intelligence_settings SET expanded_budget=true,budget_revision=$1",[randomUUID()]);
     fixture.qualify.mockResolvedValue({qualification:{...q,score:50,assessment:{...q.assessment,solutionFit:50}},costMicros:1000});
     const row={...story(),inputUrl:url,url:url+'posts/777/'};
     const price={usageTotalUsd:.0095};
     await scan([row],1,price);
     const previous=(await db.query("UPDATE intelligence_runs SET created_at=now()-interval '31 minutes' RETURNING id")).rows[0].id;
     await db.query("UPDATE intelligence_run_sources SET gap_from=NULL");
     await db.query("UPDATE intelligence_sources SET checkpoint_at=r.created_at,last_dispatch_at=r.created_at,next_due_at=now()-interval '1 minute' FROM intelligence_runs r");
     if(mode==='warning')await db.query('UPDATE intelligence_run_sources SET access_issue=true');
     if(mode==='unsettled')await db.query("UPDATE intelligence_spend SET actual_micros=NULL WHERE kind='collection'");
     if(mode==='unexpected cost')await db.query("UPDATE intelligence_spend SET actual_micros=10000,reserved_micros=10000 WHERE kind='collection'");
     if(mode==='mixed')await db.query(`INSERT INTO intelligence_sources
       (id,workspace_id,url,name,enabled,tier,approval_ref,approved_until,watch_opened_at,next_due_at,checkpoint_at)
       SELECT $1,workspace_id,$2,'Other',true,tier,approval_ref,approved_until,watch_opened_at,next_due_at,checkpoint_at FROM intelligence_sources LIMIT 1`,
       [randomUUID(),url.replace('742459974008355','888555')]);
     vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','true');
     const window=vi.spyOn(trailing,'comparisonWindow').mockReturnValue(mode!=='expired');
     const info=vi.spyOn(console,'info').mockImplementation(()=>{});
     try{
       await scan([row],2,price);
       expect(fixture.start).toHaveBeenCalledTimes(2);
       expect(fixture.start.mock.calls[1][1].trailingPages).toBe(mode==='eligible'?10:undefined);
       if(mode==='mixed')expect(fixture.start.mock.calls[1][0]).toHaveLength(2);
       if(mode==='eligible'){
         const summary=info.mock.calls.find(c=>c[0]==='Trailing page sample');
         expect(JSON.parse(String(summary?.[1])).map((s:{pages:number})=>s.pages)).toEqual([5,10]);
         const saved=await db.query("SELECT source_snapshot FROM intelligence_runs WHERE id<>$1",[previous]);
         expect(saved.rows[0].source_snapshot[0]).toMatchObject({trailingPages:10,controlRun:previous});
         await db.query("UPDATE intelligence_sources SET next_due_at=now()-interval '1 minute'");
         await db.query("UPDATE intelligence_runs SET created_at=now()-interval '6 minutes' WHERE id<>$1",[previous]);
         await db.query("UPDATE intelligence_sources SET checkpoint_at=r.created_at,last_dispatch_at=r.created_at FROM intelligence_runs r WHERE r.id<>$1",[previous]);
         await scan([row],3,price);
         expect(fixture.start).toHaveBeenCalledTimes(3);
         expect(fixture.start.mock.calls[2][1].trailingPages).toBeUndefined();
       }
     }finally{window.mockRestore();info.mockRestore();vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','false');}
   });
   it.each(['clean','warning','held','unsettled','later','expired'])('aligns only a regular slower appointment without starting early (%s)',async mode=>{
     const url='https://www.facebook.com/groups/1374768984707436/';
     await db.query("UPDATE intelligence_sources SET url=$1,watch_opened_at=now()-interval '1 hour'",[url]);
     fixture.qualify.mockResolvedValue({qualification:{...q,score:50,assessment:{...q.assessment,solutionFit:50}},costMicros:1000});
     await scan([{...story(),inputUrl:url,url:url+'posts/777/'}]);
     const minutes=mode==='later'?240:180;
     await db.query(`UPDATE intelligence_sources g SET cadence_minutes=180,
       next_due_at=last_dispatch_at+make_interval(mins=>$1)`,[minutes]);
     if(mode==='warning') await db.query('UPDATE intelligence_run_sources SET access_issue=true');
     if(mode==='unsettled') await db.query("UPDATE intelligence_spend SET actual_micros=NULL WHERE kind='collection'");
     if(mode==='expired') await db.query("UPDATE intelligence_sources SET approved_until=now()");
     if(mode==='held') await db.query('UPDATE intelligence_sources SET coverage_hold=(SELECT id FROM intelligence_runs)');
     vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','true');
     try {
       await runIntelligenceWorker();
       await runIntelligenceWorker();
       const state=(await db.query(`SELECT extract(epoch FROM next_due_at-last_dispatch_at)/60 delay,
         checkpoint_at=last_dispatch_at unchanged,extract(hour FROM now() AT TIME ZONE 'America/New_York') BETWEEN 9 AND 21 daytime
         FROM intelligence_sources WHERE id=$1`,[src.id])).rows[0];
       expect(state.unchanged).toBe(true);
       expect(Number(state.delay)).toBe(mode==='clean'&&state.daytime?30:minutes);
       expect(fixture.start).toHaveBeenCalledTimes(1);
     }finally{vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','false');}
   });
   it.each(['clean','warning','unsettled','identity','hold','revoked','checkpoint','watch'])('verifies targeted cadence on the last settled receipt (%s)',async mode=>{
     const url='https://www.facebook.com/groups/621837677543651/';
     await db.query("UPDATE intelligence_sources SET url=$1,watch_opened_at=now()-interval '2 hours'",[url]);
     fixture.qualify.mockResolvedValue({qualification:{...q,score:50,assessment:{...q.assessment,solutionFit:50}},costMicros:1000});
     const row={...story(),inputUrl:url,url:url+'posts/777/',topComments:[{commentId:'21',profileId:'71',
       commentUrl:url+'posts/777/?comment_id=21',text:'Can you share the workflow?',time:new Date(Date.now()-30000).toISOString(),timeSource:'comment'}]};
     await scan([row]);
     const prior=(await db.query('SELECT id FROM intelligence_runs')).rows[0].id;
     await db.query("UPDATE intelligence_runs SET created_at=now()-interval '31 minutes'");
     await db.query("UPDATE intelligence_sources SET checkpoint_at=r.created_at,last_dispatch_at=r.created_at,next_due_at=now()-interval '1 minute' FROM intelligence_runs r");
     if(mode==='warning')await db.query('UPDATE intelligence_run_sources SET access_issue=true');
     if(mode==='unsettled')await db.query("UPDATE intelligence_spend SET actual_micros=NULL WHERE kind='collection'");
     if(mode==='identity')await db.query("UPDATE intelligence_runs SET source_snapshot='[]'");
     if(mode==='hold')await db.query('UPDATE intelligence_sources SET coverage_hold=$1',[prior]);
     if(mode==='revoked')await db.query('UPDATE intelligence_sources SET approved_until=now()');
     if(mode==='checkpoint')await db.query("UPDATE intelligence_sources SET checkpoint_at=now()-interval '32 minutes'");
     if(mode==='watch')await db.query("UPDATE intelligence_sources SET watch_opened_at=now()");
     vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','true');
     try {
       await scan([row],2);
       const h=(await (await GET(new Request('http://localhost:3100/api/intelligence'))).json()).health;
       expect(h.outcomes.stages[9].count).toBe(1);
       expect(h.outcomes.stages[10].count).toBe(1);
       const inactive=mode==='revoked'||mode==='hold';
       expect(fixture.start).toHaveBeenCalledTimes(inactive?1:2);
       expect(fixture.qualify).toHaveBeenCalledTimes(1);
       if(inactive)return;
       const state=(await db.query(`SELECT x.cadence_minutes cadence,x.duplicate_posts repeats,
         extract(hour from r.created_at at time zone 'America/New_York') as hour,
         sp.actual_micros paid,sp.reserved_micros reserved FROM intelligence_runs r
         JOIN intelligence_run_sources x ON x.run_id=r.id JOIN intelligence_spend sp ON sp.id=r.spend_id
         WHERE r.id<>$1`,[prior])).rows[0];
       const active=Number(state.hour)>=9&&Number(state.hour)<22;
       expect(state.cadence).toBe(mode==='clean'&&active?30:active&&Number(state.hour)<18?60:180);
       expect(state.repeats).toBe(1);
       expect(Number(state.paid)).toBe(20000);
       expect(state.reserved).toBe(state.paid);
       if(mode==='clean'&&active)expect(h.groups[0].cadenceReason).toBe('Priority after verified coverage');
     }finally{vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','false');}
   });
   beforeEach(async()=>{
     await db.query("UPDATE intelligence_settings SET adaptive=true,pilot_reviewed_at=now(),alerts_enabled=false");
     await db.query("UPDATE intelligence_sources SET tier='standard',watch_opened_at=now()-interval '10 minutes'");
   });
   const pace=async()=>(await db.query(`SELECT next_due_at<=last_dispatch_at+interval '10 minutes' quick,
     extract(hour FROM now() AT TIME ZONE 'America/New_York') BETWEEN 9 AND 21 daytime
     FROM intelligence_sources WHERE id=$1`,[src.id])).rows[0];
   it('brings a covered burst forward without making a second start or claiming pre-opening activity',async()=>{
     await scan(Array.from({length:5},(_,i)=>({...story(),url:group+'posts/'+(5000+i)+'/'})));
     const state=await pace();
     expect(state.quick).toBe(state.daytime);
     expect(fixture.start).toHaveBeenCalledTimes(1);
     const feed=(await (await GET(new Request('http://localhost:3100/api/intelligence'))).json()).health.groups[0];
     expect(feed.cadenceReason).toMatch(/Assigned priority|Off-hours/);
   });
   it('does not promote a burst of pre-opening imports',async()=>{
     await scan(Array.from({length:5},(_,i)=>({...story(),time:new Date(Date.now()-1200000).toISOString(),url:group+'posts/'+(6000+i)+'/'})));
     expect((await pace()).quick).toBe(false);
   });
   it.each(['fresh','before opening','old receipt','gap','unsettled','denied','different watch','different source','over budget'])('remembers a clipped burst after a deeper complete check (%s)',async kind=>{
     await db.query("UPDATE intelligence_sources SET checkpoint_at=now()-interval '60 minutes',watch_opened_at=now()-interval '2 hours'");
     fixture.qualify.mockResolvedValue({qualification:{...q,score:50,assessment:{...q.assessment,solutionFit:50}},costMicros:1000});
     const rows=Array.from({length:16},(_,i)=>({...story(),url:group+'posts/'+(8300+i)+'/'}));
     if(kind==='before opening')await db.query("UPDATE intelligence_sources SET watch_opened_at=now()-interval '30 seconds'");
     await scan(rows);
     const first=(await workspace(owner)).health.runs[0];
     expect(first.groups[0].coverage).toBe('limited');
     expect((await db.query('SELECT new_posts-before_open AS n FROM intelligence_run_sources')).rows[0].n)
       .toBe(kind==='before opening'?0:16);
     if(kind==='old receipt')await db.query("UPDATE intelligence_runs SET created_at=now()-interval '50 minutes'");
     if(kind==='gap')await db.query("UPDATE intelligence_run_sources SET since_at=since_at-interval '5 minutes'");
     if(kind==='unsettled')await db.query("UPDATE intelligence_spend SET actual_micros=NULL WHERE kind='collection'");
     if(kind==='denied')await db.query('UPDATE intelligence_run_sources SET access_issue=true');
     if(kind==='different watch')await db.query("UPDATE intelligence_sources SET watch_opened_at=now()");
     if(kind==='different source'){
       const id=randomUUID();
       await db.query("INSERT INTO intelligence_sources(id,workspace_id,url,name) VALUES($1,$2,$3,'Other owners')",
         [id,ws,group.replace('12345','343434')]);
       await db.query("UPDATE intelligence_run_sources SET source_id=$1",[id]);
     }
     await db.query("UPDATE intelligence_sources SET next_due_at=now()-interval '1 minute'");
     // Changing the watch or source removes the old depth history too.
     const repeats=kind.startsWith('different')?10:16;
     await scan([...rows.slice(0,repeats),{...story(),url:group+'posts/9911/'}],2);
     const h=(await (await GET(new Request('http://localhost:3100/api/intelligence'))).json()).health;
     expect(h.runs[0].groups[0]).toMatchObject({coverage:'covered',returned:repeats+1});
     expect((await db.query('SELECT new_posts,duplicate_posts FROM intelligence_runs ORDER BY created_at DESC LIMIT 1')).rows[0])
       .toMatchObject({new_posts:1,duplicate_posts:repeats});
     expect(fixture.start).toHaveBeenCalledTimes(2);
     expect(fixture.sms).not.toHaveBeenCalled();
     const timing=await pace();
     expect(timing.quick).toBe(['fresh','over budget'].includes(kind) && timing.daytime);
     if(kind==='over budget'){
       await db.query('UPDATE intelligence_settings SET monthly_limit_micros=40000');
       await db.query("UPDATE intelligence_sources SET next_due_at=now()-interval '1 minute'");
       await runIntelligenceWorker();
       expect(fixture.start).toHaveBeenCalledTimes(2);
     }
     if(kind==='fresh' && timing.daytime){
       await db.query("UPDATE intelligence_sources SET next_due_at=now()-interval '1 minute'");
       await scan([rows[0]],3);
       const feed=(await workspace(owner)).health.groups[0];
       expect(feed.cadenceReason).toBe('Recent burst of new posts');
       expect(fixture.start).toHaveBeenCalledTimes(3);
     }
   });
   it('moves the next check forward after a current qualified need',async()=>{
     await scan([story()]);
     await runIntelligenceWorker();
     const state=await pace();
     expect(state.quick).toBe(state.daytime);
     expect(fixture.start).toHaveBeenCalledTimes(1);
   });
 });
 describe('timed observation',()=>{
   afterEach(()=>vi.restoreAllMocks());
   const send=(input:unknown)=>POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',
     headers:{origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify(input)}));
   const charge=(kind:'collection'|'ai'|'sms',amount:number)=>transaction(tx=>reserve(tx,ws,kind,amount));
   async function setup(){
     vi.spyOn(cadence,'staffed').mockReturnValue(true);
     await db.query("UPDATE intelligence_settings SET enabled=false,adaptive=true,pilot_reviewed_at=now(),minimum_score=75");
     await db.query("UPDATE intelligence_sources SET enabled=false,approval_ref=NULL,approved_until=NULL");
     const groups=[];
     for(const [key,rank,slug,tier] of observationPlan){
       const id=randomUUID(),url='https://www.facebook.com/groups/'+slug+'/';
       await db.query(`INSERT INTO intelligence_sources(id,workspace_id,url,name,research_key,research_rank,research_pass,enabled,checkpoint_at)
         VALUES($1,$2,$3,$4,$4,$5,68,false,now()-interval '5 hours')`,[id,ws,url,key,rank]);
       groups.push({id,url,tier,permitted:true});
     }
     return {operation:'startObservation',groups,previous:null,minutes:90,ceilingMicros:750000,paid:true,evidence:'Fictional public permissions'};
   }
   async function start(){
     const payload=await setup();
     const res=await send(payload);
     expect(res.status,await res.text()).toBe(200);
     return payload;
   }
   const expire=()=>db.query("UPDATE intelligence_observations SET started_at=now()-interval '91 minutes',deadline=now()-interval '1 minute'");
   it('allows exactly one concurrent activation and no stale restart or expanded grants',async()=>{
     const payload=await setup();
     const attempts=await Promise.all([send(payload),send(payload)]);
     expect(attempts.map(r=>r.status).sort()).toEqual([200,409]);
     const view=await workspace(owner),o=view.observation!;
     expect(o).toMatchObject({ceiling:750000,committed:0,closed:false});
     expect(Date.parse(o.until)-Date.parse(o.start)).toBe(5400000);
     expect(view.health.authorizedGroups).toBe(10);
     expect(view.sources.filter(s=>s.authorized&&s.tier==='fast').map(s=>s.research_key).sort()).toEqual(['G0152','G0787']);
     expect(view.sources.filter(s=>s.authorized).every(s=>s.approved_until===o.until)).toBe(true);
     expect(view.settings).toMatchObject({minimum_score:75,monthly_limit_micros:50000000,alerts_enabled:false});
     expect(await charge('sms',1000)).toBeNull();
     await expect(saveSettings(owner,{...defaults,enabled:true})).rejects.toThrow('Stop the observation');
     await expect(source(owner,{...src,enabled:true})).rejects.toThrow('Stop the observation');
     expect((await send({operation:'stopObservation',id:o.id})).status).toBe(200);
     expect((await send(payload)).status).toBe(409);
     const end=await workspace(owner);
     expect(end.settings.enabled).toBe(false);
     expect(end.health.authorizedGroups).toBe(0);
     expect(end.observation?.reason).toBe('manual');
     expect(fixture.start).not.toHaveBeenCalled();
   });
   it('refuses wrong identity, scope, owner, hours, delivery, excess limits and old work',async()=>{
     const payload=await setup();
     const groups=payload.groups;
     for(const change of [{groups:groups.slice(1)},{groups:[groups[1],...groups.slice(1)]},
         {groups:[{...groups[0],tier:'standard'},...groups.slice(1)]},{groups:[{...groups[0],permitted:false},...groups.slice(1)]},
         {minutes:91},{ceilingMicros:750001},{paid:false},{alerts_enabled:true}]){
       expect((await send({...payload,...change})).ok).toBe(false);
     }
     fixture.context=member;
     expect((await send(payload)).status).toBe(403);
     fixture.context=owner;
     vi.mocked(cadence.staffed).mockReturnValueOnce(true).mockReturnValueOnce(false);
     expect((await send(payload)).status).toBe(409);
     await db.query('UPDATE intelligence_settings SET alerts_enabled=true');
     expect((await send(payload)).status).toBe(409);
     await db.query('UPDATE intelligence_settings SET alerts_enabled=false,monthly_limit_micros=749999');
     expect((await send(payload)).status).toBe(409);
     await db.query('UPDATE intelligence_settings SET monthly_limit_micros=50000000');
     await db.query("INSERT INTO intelligence_spend(id,workspace_id,month,kind,reserved_micros) VALUES($1,$2,current_date,'ai',10000)",[randomUUID(),ws]);
     expect((await send(payload)).status).toBe(409);
     expect((await workspace(owner)).health.authorizedGroups).toBe(0);
   });
   it('serializes both lanes at the exact limit, retains unknowns and releases unused reservations only on settlement',async()=>{
     await start();
     const paid=await charge('collection',500000);
     const results=await Promise.all(Array.from({length:28},()=>charge('ai',10000)));
     expect(results.filter(Boolean)).toHaveLength(25);
     expect(await charge('ai',1)).toBeNull();
     expect((await workspace(owner)).observation).toMatchObject({pending:750000,committed:750000});
     await db.query('UPDATE intelligence_spend SET reserved_micros=400000,actual_micros=400000 WHERE id=$1',[paid]);
     expect(await charge('collection',100001)).toBeNull();
     expect(await charge('collection',100000)).toBeTruthy();
     await db.query('UPDATE intelligence_spend SET actual_micros=reserved_micros');
     await runIntelligenceWorker();
     expect((await workspace(owner)).observation).toMatchObject({closed:true,reason:'budget',committed:750000,pending:0});
     expect(fixture.start).not.toHaveBeenCalled();
   });
   it('blocks a delayed reservation at expiry and settles only the original run after a worker restart',async()=>{
     await start();
     await runIntelligenceWorker();
     const first=await workspace(owner);
     const id=first.health.runs[0].id;
     expect(first.observation?.pending).toBeGreaterThan(0);
     await expire();
     expect(await charge('ai',10000)).toBeNull();
     fixture.apify.mockResolvedValueOnce({data:{id:'run12345',actId:'k2EGGSGLdqsrWoS6q',defaultDatasetId:'dataset12345',
       status:'SUCCEEDED',startedAt:new Date(Date.now()-90000).toISOString(),finishedAt:new Date(Date.now()-60000).toISOString(),...paid(.021)}});
     await runIntelligenceWorker(id);
     await runIntelligenceWorker();
     const view=await workspace(owner);
     expect(view.health.runs[0]).toMatchObject({status:'failed',cost:.021,error:'observation_closed'});
     expect(view.observation).toMatchObject({reason:'expired',committed:21000,pending:0});
     expect(view.health.authorizedGroups).toBe(0);
     expect(fixture.start).toHaveBeenCalledTimes(1);
     expect(fixture.qualify).not.toHaveBeenCalled();
     expect(fixture.apify).toHaveBeenCalledTimes(1);
   });
   it('keeps an uncertain start reserved after expiry without replay or counter reset',async()=>{
     const payload=await start();
     fixture.start.mockRejectedValueOnce(new Error('unknown'));
     await runIntelligenceWorker();
     const before=(await workspace(owner)).observation!;
     expect(before.pending).toBeGreaterThan(0);
     expect(before.reason).toBe('uncertain_charge');
     await expire();
     await runIntelligenceWorker();
     const end=await workspace(owner);
     expect(end.observation).toMatchObject({pending:before.pending,committed:before.pending,closed:true});
     expect((await send({...payload,previous:end.observation!.id})).status).toBe(409);
     expect(fixture.start).toHaveBeenCalledTimes(1);
   });
   it('pauses on unknown AI usage and retains its full review reservation',async()=>{
     const payload=await start();
     fixture.qualify.mockRejectedValueOnce(new Error('AI timeout'));
     const url=payload.groups[0].url;
     await scan([{...story(),inputUrl:url,url:url+'posts/98111/'}]);
     await runIntelligenceWorker();
     const view=await workspace(owner);
     expect(view.observation).toMatchObject({closed:true,reason:'uncertain_charge',committed:30000,pending:10000});
     expect(view.health.authorizedGroups).toBe(0);
     expect(fixture.start).toHaveBeenCalledTimes(1);
     expect(fixture.qualify).toHaveBeenCalledTimes(1);
   });
   it('preserves prior holds and checkpoints while a compatible fast batch and its AI share one budget',async()=>{
     const payload=await setup();
     const held=payload.groups[7].id;
     const hold=randomUUID();
     await db.query('UPDATE intelligence_sources SET coverage_hold=$1 WHERE id=$2',[hold,held]);
     const previous=await db.query('SELECT checkpoint_at FROM intelligence_sources WHERE id=$1',[held]);
     const approved=await send(payload);
     expect(approved.status,await approved.text()).toBe(200);
     const urls=payload.groups.slice(0,2).map(g=>g.url);
     await scan(urls.map((url,i)=>({...story(),inputUrl:url,url:url+'posts/9191'+i+'/'})));
     expect(fixture.start).toHaveBeenCalledTimes(1);
     expect(fixture.start.mock.calls[0][0]).toEqual(urls);
     expect((await db.query('SELECT count(*)::int n FROM intelligence_run_sources WHERE gap_from IS NOT NULL')).rows[0].n).toBe(2);
     expect(fixture.qualify).toHaveBeenCalledTimes(2);
     expect((await workspace(owner)).observation).toMatchObject({committed:24000,pending:0});
     expect((await db.query('SELECT coverage_hold,checkpoint_at FROM intelligence_sources WHERE id=$1',[held])).rows[0])
       .toEqual({coverage_hold:hold,checkpoint_at:previous.rows[0].checkpoint_at});
     expect(fixture.sms).not.toHaveBeenCalled();
   });
 });
 const budgetRequest=(revision:string|null=null,choice='12/day-250/month',extra:Record<string,unknown>={})=>
   POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',
     headers:{origin:'http://localhost:3100','content-type':'application/json'},
     body:JSON.stringify({operation:'budget',revision,choice,confirm:true,...extra})}));
 async function expand(){
   await db.query("UPDATE intelligence_settings SET enabled=false,adaptive=true,pilot_reviewed_at=now() WHERE workspace_id=$1",[ws]);
   expect((await budgetRequest()).status).toBe(200);
   const {settings}=await workspace(owner);
   expect(settings.enabled).toBe(false);
   await saveSettings(owner,{...settings,enabled:true});
   return settings.budget_revision!;
 }
 describe('optional budget',()=>{
   const charge=(kind:'collection'|'ai',amount:number)=>transaction(tx=>reserve(tx,ws,kind,amount));
   it('rejects bypasses, stale owner access, other workspaces and unreviewed settings',async()=>{
     const initial=await workspace(owner);
     expect(initial).toMatchObject({monthlyLimit:50,dailyLimit:1.5,canManageBudget:true,settings:{expanded_budget:false}});
     expect((await budgetRequest()).status).toBe(409);
     await expect(saveSettings(owner,{...defaults,monthly_limit_micros:250_000_000})).rejects.toThrow();
     await db.query('UPDATE intelligence_settings SET enabled=false,adaptive=true');
     expect((await budgetRequest()).status).toBe(409);
     await db.query('UPDATE intelligence_settings SET pilot_reviewed_at=now(),monthly_limit_micros=49000000');
     expect((await budgetRequest()).status).toBe(409);
     await db.query('UPDATE intelligence_settings SET monthly_limit_micros=50000000');
     for(const bad of [{confirm:false},{choice:'unlimited'},{amount:250}])expect((await budgetRequest(null,undefined,bad)).ok).toBe(false);
     fixture.context=other;
     expect((await budgetRequest()).status).toBe(403);
     fixture.context=owner;
     await db.query("UPDATE workspace_memberships SET role='admin' WHERE user_id=$1",[owner.user.id]);
     expect((await budgetRequest()).status).toBe(403);
     expect(await workspace(owner)).toMatchObject({canManageBudget:false,monthlyLimit:50});
     expect(fixture.start).not.toHaveBeenCalled();
   });
   it('serializes owner changes, rejects stale saves and logs both decisions with the original pending spend',async()=>{
     await db.query("UPDATE intelligence_settings SET enabled=false,adaptive=true,pilot_reviewed_at=now()");
     await db.query(`INSERT INTO intelligence_spend(id,workspace_id,month,kind,reserved_micros)
       VALUES(gen_random_uuid(),$1,date_trunc('month',now() AT TIME ZONE 'America/New_York')::date,'ai',20000)`,[ws]);
     const before=await workspace(owner);
     const results=await Promise.all([budgetRequest(),budgetRequest()]);
     expect(results.map(r=>r.status).sort()).toEqual([200,409]);
     const view=await (await GET(new Request('http://localhost:3100/api/intelligence'))).json();
     expect(view).toMatchObject({monthlyLimit:250,dailyLimit:12,dailyUsed:.02,pending:.02,used:.02,
       settings:{enabled:false,alerts_enabled:false,monthly_limit_micros:50000000,expanded_budget:true}});
     expect(view.health.capacity.roomMicros).toBe(11750000);
     expect(view.sources).toEqual(before.sources);
     await expect(saveSettings(owner,{...before.settings,enabled:true})).rejects.toThrow(/Refresh/);
     await expect(saveSettings(owner,{...view.settings,alerts_enabled:true})).rejects.toThrow(/Restore/);
     await expect(saveSettings(owner,{...view.settings,adaptive:false})).rejects.toThrow(/Restore/);
     expect((await budgetRequest(view.settings.budget_revision,'restore')).status).toBe(200);
     expect((await budgetRequest()).status).toBe(409);
     expect(await workspace(owner)).toMatchObject({monthlyLimit:50,dailyLimit:before.dailyLimit,used:.02,pending:.02,settings:{enabled:false}});
     const audit=await db.query("SELECT actor_user_id,metadata FROM audit_logs WHERE action='intelligence.budget_changed'");
     expect(audit.rows).toHaveLength(2);
     for(const row of audit.rows)expect(row).toMatchObject({actor_user_id:owner.user.id,metadata:{pendingMicros:20000}});
     expect(audit.rows.map(r=>r.metadata.dailyMicros).sort((a,b)=>a-b)).toEqual([before.dailyLimit*1e6,12000000]);
     expect(fixture.start).not.toHaveBeenCalled();
   });
   it('reserves to the exact daily edge under contention, then rolls back without erasing holds or replaying',async()=>{
     const revision=await expand();
     const requests=await Promise.all([charge('collection',11750000),charge('collection',11750000)]);
     expect(requests.filter(Boolean)).toHaveLength(1);
     expect(await charge('collection',1)).toBeNull();
     expect(await transaction(tx=>reserve(tx,ws,'sms',1))).toBeNull();
     expect(await charge('ai',250000)).toBeTruthy();
     expect(await charge('ai',1)).toBeNull();
     const active=await workspace(owner);
     expect(active).toMatchObject({dailyUsed:12,used:12,pending:12,confirmed:0});
     expect((await budgetRequest(revision,'restore')).status).toBe(200);
     await expect(saveSettings(owner,active.settings)).rejects.toThrow(/Refresh/);
     const after=await workspace(owner);
     expect(after).toMatchObject({monthlyLimit:50,dailyUsed:12,pending:12,settings:{enabled:false}});
     await saveSettings(owner,{...after.settings,enabled:true});
     expect(await charge('ai',1)).toBeNull();
     expect((await db.query('SELECT 1 FROM intelligence_spend')).rowCount).toBe(2);
   });
   it('rejects a reservation delayed past Eastern midnight, then starts new daily and monthly periods',async()=>{
     await expand();
     // Substitute fixed timestamps only in this test connection's SQL. Exercise
     // real Postgres time-zone conversion, settings lock and ledger insertion.
     const at=(start:string,wall=start)=>transaction(tx=>{
       const client=new Proxy(tx,{get(target,key){
         if(key!=='query')return Reflect.get(target,key);
         return (sql:string,values:unknown[])=>target.query(sql
           .replaceAll('now()',`TIMESTAMPTZ '${start}'`)
           .replaceAll('clock_timestamp()',`TIMESTAMPTZ '${wall}'`),values);
       }});
       return reserve(client,ws,'ai',12000000);
     });
     const last='2027-01-01T04:59:59Z',first='2027-01-01T05:00:00Z';
     expect(await at(last,first)).toBeNull();
     expect(await at(last)).toBeTruthy();
     expect(await at(last)).toBeNull();
     expect(await at(first)).toBeTruthy();
     expect(await at('2027-01-02T05:00:00Z')).toBeTruthy();
     expect((await db.query("SELECT month::text FROM intelligence_spend ORDER BY created_at")).rows)
       .toEqual([{month:'2026-12-01'},{month:'2027-01-01'},{month:'2027-01-01'}]);
   });
   it('claims and settles concurrent reviews once each without locking against another reviewer',async()=>{
     await expand();
     await db.query("UPDATE intelligence_sources SET next_due_at=now()+interval '1 day'");
     for(let i=0;i<12;i++)await importPost(ws,src,{...story(),url:group+'posts/'+(8000+i)+'/'});
     const results=await Promise.all(Array.from({length:4},()=>runIntelligenceWorker()));
     expect(results.map(r=>r.failed)).toEqual([0,0,0,0]);
     expect(fixture.qualify).toHaveBeenCalledTimes(12);
     expect(fixture.start).not.toHaveBeenCalled();
     expect(new Set(fixture.qualify.mock.calls.map(([post])=>post.url)).size).toBe(12);
     expect(await workspace(owner)).toMatchObject({pending:0,confirmed:.024,dailyUsed:.024});
   });
   it('renders the same limits in the dashboard, owner control and health view',async()=>{
     const {createElement}=await import('react');
     const {renderToStaticMarkup}=await import('react-dom/server');
     const {BudgetOption,IntelligenceWorkspace}=await import('@/components/intelligence/workspace');
     const {IntelligenceHealth}=await import('@/components/intelligence/health');
     const check=async(daily:string,monthly:string)=>{
       const data=await workspace(owner);
       const ownerForm=renderToStaticMarkup(createElement(BudgetOption,{data,busy:false,action:async()=>null}));
       expect(ownerForm).toContain(daily+' daily / '+monthly+' monthly');
       const dashboard=renderToStaticMarkup(createElement(IntelligenceWorkspace,{initial:data}));
       expect(dashboard).toContain(daily);
       expect(dashboard).toContain(monthly);
       const health=renderToStaticMarkup(createElement(IntelligenceHealth,{data,action:async()=>null,review:()=>{}}));
       expect(health).toContain(daily);
       expect(health).toContain(monthly);
     };
     await check('$1.50','$50.00');
     await expand();
     await check('$12.00','$250.00');
   });
   it('keeps the smaller monthly room and AI protection, retaining unknown prior-month receipts',async()=>{
     await expand();
     await db.query(`INSERT INTO intelligence_spend(id,workspace_id,month,kind,reserved_micros,created_at)
       SELECT gen_random_uuid(),$1,date_trunc('month',at_time AT TIME ZONE 'America/New_York')::date,'collection',cost,at_time
       FROM (VALUES (date_trunc('month',now(),'America/New_York')-interval '1 second',20000),
         (date_trunc('day',now(),'America/New_York'),249500000)) AS t(at_time,cost)`,[ws]);
     // Move the current-month commitment out of today's window, keeping its original billing month.
     await db.query("UPDATE intelligence_spend SET created_at=created_at-interval '1 second' WHERE reserved_micros=249500000");
     expect(await workspace(owner)).toMatchObject({used:249.5,pending:249.5,dailyUsed:0,health:{capacity:{roomMicros:250000}}});
     expect(await charge('collection',250001)).toBeNull();
     expect(await charge('collection',250000)).toBeTruthy();
     expect(await charge('ai',250000)).toBeTruthy();
     expect(await charge('ai',1)).toBeNull();
     expect((await db.query("SELECT 1 FROM intelligence_spend WHERE reserved_micros=20000 AND actual_micros IS NULL")).rowCount).toBe(1);
   });
   it.each([null,325])('settles only known failed AI costs under the higher limits (%s)',async cost=>{
     await expand();
     const spy=vi.spyOn(console,'warn').mockImplementation(()=>{});
     try {
       fixture.qualify.mockRejectedValueOnce(new ReviewFailure('review_output_invalid',cost));
       await scan([story()]);await runIntelligenceWorker();
       expect(fixture.qualify).toHaveBeenCalledTimes(1);
       expect(fixture.start).toHaveBeenCalledTimes(1);
       expect(await workspace(owner)).toMatchObject({dailyLimit:12,monthlyLimit:250,pending:cost===null ? .01 : 0,
         confirmed:(20000+(cost??0))/1e6,used:(20000+(cost??10000))/1e6});
     } finally {spy.mockRestore()}
   });
 });
 describe('optional serial slots',()=>{
   beforeEach(async()=>{
     vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','true');
     await db.query("UPDATE intelligence_settings SET adaptive=true,pilot_reviewed_at=now(),alerts_enabled=false");
     await db.query(`INSERT INTO intelligence_sources(id,workspace_id,name,url,enabled)
       SELECT gen_random_uuid(),$1,'Synthetic '||n,'https://www.facebook.com/groups/'||(20000+n)||'/',true
       FROM generate_series(1,99)n`,[ws]);
     await approveTestGroups();
     let index=0;
     fixture.start.mockImplementation(async(urls:string[])=>{
       const i=++index;
       const posts=urls.map((url,j)=>({...story(),inputUrl:url,url:url+'posts/'+(100000+i*100+j)+'/'}));
       const run={id:'run5000'+i,defaultDatasetId:'dataset5000'+i,actId:'k2EGGSGLdqsrWoS6q',
         status:'SUCCEEDED',finishedAt:new Date(Date.now()-40000).toISOString(),
         startedAt:new Date(Date.now()-50000).toISOString(),...paid(.02)};
       fixture.apify.mockResolvedValueOnce({data:run}).mockResolvedValueOnce(dataset([...posts,posts[0]]));
       return run;
     });
   });
   afterEach(()=>vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','false'));
   async function first(){
     const result=await runIntelligenceWorker();
     expect(fixture.start).toHaveBeenCalledTimes(1);
     const id=(await db.query('SELECT id FROM intelligence_runs')).rows[0].id;
     expect(result).toMatchObject({firstBatch:id});
     return id as string;
   }
   async function carryover(){
     fixture.start.mockResolvedValueOnce({id:'run70001',defaultDatasetId:'dataset70001'});
     const id=await first();
     // Move the exact accepted run and its dispatch markers to the previous
     // scheduler slot. Nothing has been billed, imported or reviewed yet.
     await db.query(`UPDATE intelligence_runs SET created_at=date_bin(interval '5 minutes',now(),timestamptz 'epoch')-interval '1 minute'
       WHERE id=$1`,[id]);
     await db.query(`UPDATE intelligence_sources SET last_dispatch_at=(SELECT created_at FROM intelligence_runs WHERE id=$1)
       WHERE id IN (SELECT source_id FROM intelligence_run_sources WHERE run_id=$1)`,[id]);
     const posts=fixture.start.mock.calls[0][0].map((url:string,i:number)=>({...story(),inputUrl:url,url:url+'posts/'+(99000+i)+'/'}));
     const bill={id:'run70001',defaultDatasetId:'dataset70001',actId:'k2EGGSGLdqsrWoS6q',
       status:'SUCCEEDED',finishedAt:new Date(Date.now()-40000).toISOString(),
       startedAt:new Date(Date.now()-50000).toISOString(),...paid(.02)};
     fixture.apify.mockResolvedValueOnce({data:bill}).mockResolvedValueOnce(dataset(posts));
     return id;
   }
   it('recovers a slot after carryover settlement without duplicating the original start or its groups',async()=>{
     const id=await carryover();
     const resumed=await runIntelligenceWorker();
     expect(fixture.start).toHaveBeenCalledTimes(1);
     expect(resumed).toMatchObject({firstBatch:id,failed:0});
     expect((await db.query('SELECT status FROM intelligence_runs WHERE id=$1',[id])).rows[0].status).toBe('completed');
     await Promise.all([runIntelligenceWorker(undefined,id),runIntelligenceWorker(undefined,id)]);
     await runIntelligenceWorker(undefined,id);
     await runIntelligenceWorker();
     const urls=fixture.start.mock.calls.flatMap(c=>c[0]);
     expect(fixture.start).toHaveBeenCalledTimes(2);
     expect(new Set(urls).size).toBe(urls.length);
     expect((await db.query("SELECT count(*)::int n FROM intelligence_spend WHERE kind='collection' AND actual_micros=20000 AND reserved_micros=actual_micros")).rows[0].n).toBe(2);
     expect(fixture.sms).not.toHaveBeenCalled();
   });
   it.each(['older','unsettled','budget','expired','replay','missing','paused','unknown'])('blocks unsafe carryover %s',async kind=>{
     const id=await carryover();
     await runIntelligenceWorker();
     if(kind==='older')await db.query("UPDATE intelligence_runs SET updated_at=created_at");
     if(kind==='unsettled')await db.query("UPDATE intelligence_spend SET actual_micros=NULL WHERE kind='collection'");
     if(kind==='budget')await db.query('UPDATE intelligence_settings SET monthly_limit_micros=20000');
     if(kind==='expired')await db.query("UPDATE intelligence_sources SET approved_until=now()-interval '1 minute'");
     if(kind==='replay')await runIntelligenceWorker();
     if(kind==='missing')await db.query("UPDATE intelligence_sources SET last_dispatch_at=NULL");
     if(kind==='paused')await db.query("UPDATE intelligence_settings SET enabled=false");
     if(kind==='unknown')await db.query("UPDATE intelligence_runs SET status='unknown'");
     await runIntelligenceWorker(undefined,id);
     expect(fixture.start).toHaveBeenCalledTimes(kind==='replay'?2:1);
   });
   it('covers all 100 distinct eligible sources in four compressed cycles and leaves 49 holds untouched',async()=>{
     await db.query(`INSERT INTO intelligence_sources(id,workspace_id,name,url,enabled,coverage_hold,approval_ref,approved_until)
       SELECT gen_random_uuid(),$1,'Held '||n,'https://www.facebook.com/groups/'||(30000+n)||'/',true,
         gen_random_uuid(),'Synthetic held',now()+interval '1 day' FROM generate_series(1,49)n`,[ws]);
     for (let cycle=0;cycle<4;cycle++) {
       // Compress slot time alone. Dispatched sources retain their future due
       // dates so the live scheduler and budget must reach the untouched ones.
       await db.query("UPDATE intelligence_runs SET created_at=created_at-interval '5 minutes'");
       const result=await runIntelligenceWorker();
       if (!('firstBatch' in result) || typeof result.firstBatch!=='string') throw Error('expected first batch');
       await runIntelligenceWorker(undefined,result.firstBatch);
     }
     expect(fixture.start).toHaveBeenCalledTimes(8);
     const urls=fixture.start.mock.calls.flatMap(c=>c[0]);
     expect(urls.length).toBe(100);
     expect(new Set(urls).size).toBe(100);
     expect((await db.query("SELECT count(*)::int n FROM intelligence_sources WHERE coverage_hold IS NOT NULL AND last_dispatch_at IS NULL")).rows[0].n).toBe(49);
     expect((await db.query("SELECT count(*)::int n FROM intelligence_sources WHERE checkpoint_at IS NOT NULL")).rows[0].n).toBe(100);
     expect((await db.query("SELECT count(*)::int n FROM intelligence_opportunities")).rows[0].n).toBe(100);
     expect((await db.query("SELECT sum(actual_micros)::int cost FROM intelligence_spend WHERE kind='collection'")).rows[0].cost).toBe(160000);
   });
   // Fictional, source-addressed terminal samples. The second batch ends in a
   // recovered opening timeout after two productive and seven quiet siblings.
   function rotationLog(urls:string[],active:number,total:number,batch:number){
     const lines=['ACTOR: Pulling container image of build build1234 from registry.'];
     const feed=(text:string)=>lines.push('[GROUP_FEED] '+text);
     const old=new Date(Date.now()-12*3600000).toISOString();
     if(batch===4)feed('Group page request failed (primary login wall for '+urls[0]+'); retrying');
     if(active<urls.length){
       for(const u of urls)feed('Opening '+u);
       urls.forEach((u,i)=>{
         const id=u.split('/')[4],late=batch===2 && i===urls.length-1;
         if(late){
           feed('Group page request failed (Request timeout (45000 ms) exceeded. (TimeoutException(Some(45000)))); retrying '+u);
           feed('Group page retry also failed (Failed to connect to the server.) for '+u);
           feed('Initial fetch failed (Failed to connect to the server.); retrying, attempt 2/5');
         }
         feed('Group page loaded (attempt '+(late?2:1)+'/5)');
         feed('Read the group page for '+u+'.');
         const pages=i<active?6:5;
         for(let page=0;page<pages;page++){
           feed('fetching page for '+id+' with cursor: '+(page?'cursor000'+page:'null'));
           feed('Page payload length: 587655 (Processing: 1) fetched in 500 ms');
           feed('Page parsed into 4 lines');
           if(page>=pages-5)for(let j=0;j<3;j++)feed('Skipping post older than 1 hour');
         }
         feed('Hit 5 consecutive pages outside the requested window (newer than 1 hour). Stopping pagination.');
         feed(i<active?'Waiting for final 1 items to push for group '+id+'...':
           'Group '+id+': fetched 15 post(s) covering '+old+' → '+old+', but none survived the active filter(s): newer-than=1 hour.');
       });
     }
     feed('Processed '+urls.length+'/'+urls.length+' group(s).');
     lines.push('Crawl finished.','[MAIN] Dataset item count: '+total,total?'✓ '+total+' row(s) delivered.':'[MAIN] zeroReason=filtered_out');
     const start=Date.now()-2000;
     return lines.map((line,i)=>new Date(start+i).toISOString()+' '+line).join('\n');
   }
   it('counts only regular appointments before the permission deadline',async()=>{
     await expand();
     await db.query("UPDATE intelligence_sources SET approved_until=now()+interval '5 minutes',next_due_at=now()+interval '25 minutes'");
     const h=(await (await GET(new Request('http://localhost:3100/api/intelligence'))).json()).health;
     expect(h).toMatchObject({authorizedGroups:100,schedulableGroups:0,nextRunAt:null});
     expect(h.groups.every((g:{expiresBeforeCheck:boolean})=>g.expiresBeforeCheck)).toBe(true);
     expect(fixture.start).not.toHaveBeenCalled();
   });

   it.each(['forward','approved','changed grant','private sibling','login','wrong post','wrong source','blank','changed counts','reassigned','unpaid','after opening','expired','incomplete'] as const)
   ('Charleston six-row isolation (%s)',async mode=>{
     const revision=await expand();
     vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','thedoor');
     const gid='521960291577669',known=aliasCases.aliasIncident(gid)!;
     const start=Date.now(),until=new Date(start+24*3600000).toISOString();
     // Same time offsets as 09:20:28 publication, 09:26 opening, 09:30 dispatch.
     const t=Math.floor(start/1000)*1000-572000;
     const groups=Object.keys(known.counts!).map(id=>({name:'Fixture '+id,
       url:'https://www.facebook.com/groups/'+id+'/',tier:'standard',previous:null}));
     const request=(body:unknown)=>POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',
       headers:{origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify(body)}));
     const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
     const id='fixtureCharleston1',defaultDatasetId='syntheticDataset1',post='11223344';
     const incident=vi.spyOn(aliasCases,'aliasIncident');
     try{
       const add=await request({operation:'authorizeGroups',groups,scope:doorScope,revision,reference:'Fictional group rights',
         publicAndAuthorized:true,approvePaidCollection:true,verifiedDistinct:true,until});
       expect(add.status).toBe(200);
       const url='https://www.facebook.com/groups/'+gid+'/';
       const source=(await db.query('SELECT id FROM intelligence_sources WHERE url=$1',[url])).rows[0].id;
       await db.query("UPDATE intelligence_sources SET watch_opened_at=now()-interval '20 minutes',thedoor_approved_at=now()-interval '20 minutes' WHERE thedoor_approved_at IS NOT NULL AND id<>$1",[source]);
       await db.query("UPDATE intelligence_sources SET watch_opened_at=now()-interval '4 minutes' WHERE id=$1",[source]);
       const receipt={id,defaultDatasetId,actId:doorId,buildId:doorBuild,status:'SUCCEEDED',
         startedAt:new Date(start-58000).toISOString(),finishedAt:new Date(start-40000).toISOString(),
         usageTotalUsd:.014,chargedEventCounts:{'apify-actor-start':1,result:6},
         eventUsage:{'apify-actor-start':{eventTotalUsd:.005},result:{eventTotalUsd:.009}}};
       const link='https://www.facebook.com/groups/'+known.alias+'/permalink/'+post+'/';
       const item={group_url:url,group_id:gid,post_id:post,text:'Fictional earlier business need',
         post_url:mode==='forward'?link:link.replace(known.alias,'unknown'),creation_time:new Date(t).toUTCString(),creation_timestamp:t};
       function sibling(groupId:string,n:number,blank=false){
         const group_url='https://www.facebook.com/groups/'+groupId+'/';
         return {...item,group_url,group_id:groupId,post_id:String(n),post_url:group_url+'posts/'+n+'/',text:blank?'':'Fictional opportunity '+n};
       }
       const builder='755309385792411',junk='1139245375947974';
       const rows=[sibling(builder,900,true),sibling(builder,901),sibling(builder,902),
         sibling('571469132654516',903),sibling(junk,904,true),item];
       const peer=(await db.query('SELECT id,url FROM intelligence_sources WHERE url=$1',[rows[0].group_url])).rows[0];
       for(const row of rows.slice(1,3))await importPost(ws,peer,{...raw,inputUrl:peer.url,url:row.post_url,
         time:new Date(t).toISOString(),timeSource:'story',text:row.text});
       await db.query("UPDATE intelligence_opportunities SET status='dismissed',qualification_status='completed'");
       const log=['ACTOR: Pulling container image of build '+doorBuild+' from registry.',
         ...Object.entries(known.counts!).map(([key,n],i)=>'[Group '+(i+1)+'/9] Fixture ('+key+') fetched=12 in_timeframe='+n+' out_timeframe='+(12-n)),
         'INFO [Status message]: Done: 6 posts from 4 of 9 links.'].map(l=>new Date().toISOString()+' '+l).join('\n');
       receiptLog.mockResolvedValue(log);
       fixture.start.mockResolvedValue(receipt);
       fixture.apify.mockImplementation(async(path:string)=>{
         if(path==='actor-runs/'+id)return {data:receipt};
         if(path==='datasets/'+defaultDatasetId)return {data:{id:defaultDatasetId,actRunId:id,itemCount:6}};
         if(path.startsWith('datasets/'+defaultDatasetId+'/items?'))return dataset(rows);
         throw Error('unexpected read');
       });
       await runIntelligenceWorker();await runIntelligenceWorker();
       const snapshot=async()=> (await db.query('SELECT id,coverage_hold,checkpoint_at,next_due_at FROM intelligence_sources WHERE thedoor_approved_at IS NOT NULL ORDER BY id')).rows;
       const x=(await db.query('SELECT * FROM intelligence_run_sources WHERE source_id=$1',[source])).rows[0];
       expect(x).toMatchObject({coverage:mode==='forward'?'uncertain':'invalid',returned:1,new_posts:0,duplicate_posts:0,covered_at:null});
       expect((await workspace(owner)).health).toMatchObject({schedulableGroups:mode==='forward'?8:7,latestCovered:1});
       expect((await db.query('SELECT 1 FROM intelligence_opportunities')).rowCount).toBe(3);
       expect(fixture.qualify).toHaveBeenCalledTimes(1);
       const handoffs=async()=> (await db.query("SELECT o.canonical_post_id FROM intelligence_grok_handoffs h JOIN intelligence_opportunities o ON o.id=h.opportunity_id")).rows;
       expect(await handoffs()).toEqual([{canonical_post_id:'903'}]);
       expect((await snapshot()).find(g=>g.id===source).checkpoint_at).toBeNull();
       if(mode==='forward'){
         expect((await snapshot()).find(g=>g.id===source).next_due_at.getTime()).toBeGreaterThan(start);
         return;
       }
       await db.query(`UPDATE intelligence_sources SET last_dispatch_at=last_dispatch_at-interval '2 hours',
         next_due_at=next_due_at-interval '2 hours',thedoor_approved_at=thedoor_approved_at-interval '2 hours',
         watch_opened_at=watch_opened_at-interval '2 hours' WHERE thedoor_approved_at IS NOT NULL;
         UPDATE audit_logs SET created_at=created_at-interval '2 hours';
         UPDATE intelligence_runs SET created_at=created_at-interval '2 hours';
         UPDATE intelligence_run_sources SET since_at=since_at-interval '2 hours'`);
       item.post_url=link;
       for(const row of rows){row.creation_timestamp-=7200000;row.creation_time=new Date(row.creation_timestamp).toUTCString()}
       incident.mockReturnValue({...known,expiry:until,run:sha(id),row:sha([id,gid,known.alias,post,item.creation_timestamp].join('|'))});
       if(mode==='expired')await db.query("UPDATE intelligence_sources SET approved_until=now()-interval '1 minute'");
       if(mode==='changed grant')await db.query("UPDATE intelligence_sources SET approval_ref='changed'");
       if(mode==='after opening')await db.query("UPDATE intelligence_sources SET watch_opened_at=now()-interval '3 hours'");
       if(mode==='private sibling')Object.assign(rows[0],{visibility:'private'});
       if(mode==='unpaid')await db.query("UPDATE intelligence_spend SET actual_micros=NULL WHERE kind='collection'");
       if(mode==='wrong post')item.post_id='19999';
       if(mode==='wrong source')item.group_id=builder;
       if(mode==='blank')item.text=' ';
       if(mode==='login')receiptLog.mockResolvedValue(log+'\n'+new Date().toISOString()+' login required');
       if(mode==='incomplete')rows.pop();
       if(mode==='changed counts')rows[0]=item;
       if(mode==='reassigned')rows[0]=sibling('111111111111111',900,true);
       const cmd={operation:'reviewAlias',source,revision};
       const before=await snapshot();
       const preview=await request(cmd);
       expect(await snapshot()).toEqual(before);
       if(mode!=='approved'){expect(preview.status).toBe(409);return}
       expect(preview.status).toBe(200);
       const {reviewKey}=await preview.json();
       const submit=()=>request({...cmd,approval:{reviewKey,approvePaidCollection:true}});
       expect((await Promise.all([submit(),submit()])).map(r=>r.status).sort()).toEqual([200,409]);
       const after=await snapshot();
       expect(after.filter(g=>g.id!==source)).toEqual(before.filter(g=>g.id!==source));
       expect(after.find(g=>g.id===source)).toMatchObject({checkpoint_at:null,coverage_hold:null});
       expect(+after.find(g=>g.id===source).next_due_at).toBeGreaterThanOrEqual(start+3600000);
       expect((await db.query('SELECT coverage FROM intelligence_run_sources WHERE source_id=$1',[source])).rows[0].coverage).toBe('invalid');
       expect((await workspace(owner)).health).toMatchObject({schedulableGroups:8,latestCovered:1});
       expect(fixture.start).toHaveBeenCalledTimes(1);
       expect(fixture.qualify).toHaveBeenCalledTimes(1);
       expect(fixture.sms).not.toHaveBeenCalled();
       expect((await db.query('SELECT 1 FROM intelligence_opportunities')).rowCount).toBe(3);
       expect(await handoffs()).toEqual([{canonical_post_id:'903'}]);
     }finally{incident.mockRestore();vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','')}
   });
   it.each(['Warner','Atlanta','unpaid','expired','grant changed','revoked','blank','access','private','different post',
     'alias typo','incomplete','other run','wrong dataset','wrong owner','changed after review','budget','wrong preview'] as const)
   ('TheDoor exact alias appointment (%s)',async mode=>{
     const revision=await expand();
     vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','thedoor');
     const groupId=mode==='Warner'?'653609307153887':'377050122475767';
     const known=aliasCases.aliasIncident(groupId)!;
     const start=Date.now(),t=Math.floor(start/1000)*1000-120000,until=new Date(start+24*3600000).toISOString();
     const groups=Array.from({length:known.size},(_,i)=>({name:'Fixture '+i,
       url:'https://www.facebook.com/groups/'+(i?String(40000+i):groupId)+'/',tier:'standard',previous:null}));
     const request=(body:unknown)=>POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',
       headers:{origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify(body)}));
     const sha=(s:string)=>createHash('sha256').update(s).digest('hex');
     const id='fictionalRun1',defaultDatasetId='fictionalData1',post='11223344';
     const incident=vi.spyOn(aliasCases,'aliasIncident').mockReturnValue({...known,expiry:until,
       run:sha(id),row:sha([id,groupId,known.alias,post,t].join('|'))});
     try{
       const add=await request({operation:'authorizeGroups',groups,scope:doorScope,revision,reference:'Fictional group rights',
         publicAndAuthorized:true,approvePaidCollection:true,verifiedDistinct:true,until});
       expect(add.status).toBe(200);
       const source=(await db.query('SELECT id FROM intelligence_sources WHERE url=$1',[groups[0].url])).rows[0].id;
       const receipt={id,defaultDatasetId,actId:doorId,buildId:doorBuild,status:'SUCCEEDED',
         startedAt:new Date(start-58000).toISOString(),finishedAt:new Date(start-40000).toISOString(),
         usageTotalUsd:.0065,chargedEventCounts:{'apify-actor-start':1,result:1},
         eventUsage:{'apify-actor-start':{eventTotalUsd:.005},result:{eventTotalUsd:.0015}}};
       const link='https://www.facebook.com/groups/'+known.alias+'/permalink/'+post+'/';
       const item={group_url:groups[0].url,post_id:post,text:'Fictional public business need',
         post_url:link.replace(known.alias,'unrecognized'),creation_time:new Date(t).toUTCString(),creation_timestamp:t};
       const log=['ACTOR: Pulling container image of build '+doorBuild+' from registry.',
         ...groups.map((g,i)=>'[Group '+(i+1)+'/'+known.size+'] Fixture ('+g.url.split('/')[4]+') fetched=12 in_timeframe='+(i?0:1)+' out_timeframe='+(i?12:11)),
         'INFO [Status message]: Done: 1 post from 1 of '+known.size+' links.'].map(l=>new Date().toISOString()+' '+l).join('\n');
       receiptLog.mockResolvedValue(log);
       fixture.start.mockResolvedValue(receipt);
       let dataRun=id;
       fixture.apify.mockImplementation(async(path:string)=>{
         if(path==='actor-runs/'+id)return {data:receipt};
         if(path==='datasets/'+defaultDatasetId)return {data:{id:defaultDatasetId,actRunId:dataRun,itemCount:1}};
         if(path.startsWith('datasets/'+defaultDatasetId+'/items?'))return dataset([item]);
         throw Error('unexpected read');
       });
       await runIntelligenceWorker();await runIntelligenceWorker();
       // Simulate the old parser and time passing. No real logs or network.
       item.post_url=link;
       await db.query(`UPDATE intelligence_sources SET last_dispatch_at=last_dispatch_at-interval '2 hours',
         next_due_at=next_due_at-interval '2 hours',thedoor_approved_at=thedoor_approved_at-interval '2 hours',
         watch_opened_at=watch_opened_at-interval '2 hours',first_window_at=first_window_at-interval '2 hours';
         UPDATE audit_logs SET created_at=created_at-interval '2 hours';
         UPDATE intelligence_runs SET created_at=created_at-interval '2 hours';
         UPDATE intelligence_run_sources SET since_at=since_at-interval '2 hours'`);
       item.creation_timestamp-=7200000;item.creation_time=new Date(item.creation_timestamp).toUTCString();
       incident.mockReturnValue({...known,expiry:until,run:sha(id),row:sha([id,groupId,known.alias,post,item.creation_timestamp].join('|'))});
       if(mode==='unpaid')await db.query('UPDATE intelligence_spend SET actual_micros=NULL');
       if(mode==='expired')await db.query("UPDATE intelligence_sources SET approved_until=now()-interval '1 minute'");
       if(mode==='revoked')await db.query('UPDATE intelligence_sources SET enabled=false');
       if(mode==='grant changed')await db.query("UPDATE intelligence_sources SET approval_ref='different'");
       if(mode==='blank')item.text='  ';
       if(mode==='private')Object.assign(item,{visibility:'private'});
       if(mode==='access')receiptLog.mockResolvedValue(log+'\n'+new Date().toISOString()+' login required');
       if(mode==='different post'){item.post_id='11223345';item.post_url=link.replace(post,item.post_id)}
       if(mode==='alias typo')item.post_url=link.replace(known.alias,known.alias+'2');
       if(mode==='incomplete')receiptLog.mockResolvedValue(log.split('\n').slice(0,-1).join('\n'));
       if(mode==='other run')await db.query("UPDATE intelligence_runs SET provider_id='otherRun1'");
       if(mode==='wrong dataset')dataRun='otherRun1';
       if(mode==='wrong owner')fixture.context=member;
       if(mode==='budget')await db.query("UPDATE intelligence_settings SET expanded_budget=false");
       const cmd={operation:'reviewAlias',source,revision};
       const read=async()=> (await db.query('SELECT id,coverage_hold,checkpoint_at,next_due_at,approved_until FROM intelligence_sources ORDER BY id')).rows;
       const before=await read();
       expect(before.find(g=>g.id===source).coverage_hold).toBeTruthy();
       const preview=await request(cmd);
       expect(await read()).toEqual(before);
       if(!['Warner','Atlanta','changed after review','wrong preview'].includes(mode)){
         expect(preview.status).toBe(mode==='wrong owner'?403:409);return;
       }
       expect(preview.status).toBe(200);
       const {reviewKey}=await preview.json();
       expect(reviewKey).toMatch(/^[a-f0-9]{64}$/);
       const submit=()=>request({...cmd,approval:{reviewKey:mode==='wrong preview'?'0'.repeat(64):reviewKey,approvePaidCollection:true}});
       if(mode==='changed after review')await db.query('UPDATE intelligence_run_sources SET access_issue=true');
       if(mode==='wrong preview'||mode==='changed after review'){
         expect((await submit()).status).toBe(409);expect(await read()).toEqual(before);return;
       }
       expect((await Promise.all([submit(),submit()])).map(r=>r.status).sort()).toEqual([200,409]);
       const after=await read();
       expect(after.filter(g=>g.id!==source)).toEqual(before.filter(g=>g.id!==source));
       const changed=after.find(g=>g.id===source);
       expect(changed).toMatchObject({checkpoint_at:null,coverage_hold:null,approved_until:new Date(until)});
       expect(+changed.next_due_at).toBeGreaterThanOrEqual(start+3600000);
       expect((await workspace(owner)).health.schedulableGroups).toBe(known.size);
       expect((await db.query("SELECT 1 FROM intelligence_run_sources WHERE source_id=$1 AND coverage='invalid' AND rejected=1",[source])).rowCount).toBe(1);
       expect((await db.query("SELECT 1 FROM audit_logs WHERE action='intelligence.alias_appointment'")).rowCount).toBe(1);
       expect((await db.query('SELECT * FROM intelligence_opportunities')).rowCount).toBe(0);
       expect((await db.query('SELECT actual_micros FROM intelligence_spend')).rows).toEqual([{actual_micros:'6500'}]);
       expect(fixture.start).toHaveBeenCalledTimes(1);
       expect(fixture.qualify).not.toHaveBeenCalled();
       if(mode==='Atlanta'){
         // The next ordinary worker cannot spend early. Only a new paid receipt
         // can count. Simulate time passing and a fully attributed quiet result.
         await runIntelligenceWorker();
         expect(fixture.start).toHaveBeenCalledTimes(1);
         await db.query(`UPDATE intelligence_sources SET next_due_at=now()-interval '1 second',
           watch_opened_at=now()-interval '61 minutes',restart_since=now()-interval '61 minutes' WHERE id=$1`,[source]);
         const fresh={...receipt,id:'nextFictionalRun',defaultDatasetId:'nextData01',usageTotalUsd:.005,
           chargedEventCounts:{'apify-actor-start':1,result:0},eventUsage:{'apify-actor-start':{eventTotalUsd:.005}}};
         fixture.start.mockResolvedValueOnce(fresh);
         fixture.apify.mockResolvedValueOnce({data:fresh})
           .mockResolvedValueOnce({data:{id:fresh.defaultDatasetId,actRunId:fresh.id,itemCount:0}})
           .mockResolvedValueOnce(dataset([]));
         receiptLog.mockResolvedValue(log.replace('in_timeframe=1 out_timeframe=11','in_timeframe=0 out_timeframe=12')
           .replace('1 post from 1 of 1 links','0 posts from 0 of 1 links'));
         await runIntelligenceWorker();await runIntelligenceWorker();
         expect(fixture.start).toHaveBeenCalledTimes(2);
         expect((await db.query(`SELECT x.coverage,x.gap_from IS NOT NULL AS gap,g.checkpoint_at,
           g.coverage_hold,g.next_due_at>now() AS scheduled FROM intelligence_sources g
           JOIN intelligence_run_sources x ON x.source_id=g.id JOIN intelligence_runs r ON r.id=x.run_id
           WHERE r.provider_id=$1`,[fresh.id])).rows).toEqual([{coverage:'empty',gap:true,checkpoint_at:null,coverage_hold:null,scheduled:true}]);
         expect((await db.query('SELECT count(*)::int n,sum(actual_micros)::int total FROM intelligence_spend')).rows)
           .toEqual([{n:2,total:11500}]);
       }
     }finally{incident.mockRestore();vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','')}
   });
   it.each(['exact','unmapped','changed','other denial','wrong receipt','expired','wrong group','outside'] as const)
   ('TheDoor Georgia mixed receipt resumes only five future checks (%s)',async mode=>{
     const revision=await expand();
     vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','thedoor');
     const ref=doorModule.privateLinkIncident();
     const incident=vi.spyOn(doorModule,'privateLinkIncident');
     try{
       const ids=['321456698290856','609879185205181','800155558823934','384237987584473','945927845425673','965488419022994','377050122475767'];
       const groups=ids.map((id,i)=>({name:'Fictional '+i,url:'https://www.facebook.com/groups/'+id+'/',tier:'standard',previous:null}));
       const response=await POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',
         headers:{origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify({
           operation:'authorizeGroups',groups,scope:doorScope,revision,reference:'Fictional Georgia permission',
           publicAndAuthorized:true,approvePaidCollection:true,verifiedDistinct:true,until:new Date(Date.now()+3600000).toISOString()})}));
       expect(response.status).toBe(200);
       const id='syntheticGeorgia1',defaultDatasetId='syntheticData1';
       const items=[3,1].map(i=>{
         const time=Math.floor(Date.now()/1000)*1000-(i===1?1770000:mode==='outside'?3700000:3315000);
         return {group_url:groups[i].url,post_id:String(100+i),text:i===1?null:'Fictional public post',
           post_url:(i===1?'https://www.facebook.com/groups/athenssmallbiz/':groups[i].url)+'permalink/'+(100+i)+'/',
           creation_timestamp:time,creation_time:new Date(time).toUTCString()};
       });
       const receipt={id,defaultDatasetId,actId:doorId,buildId:doorBuild,status:'SUCCEEDED',
         startedAt:new Date(Date.now()-52000).toISOString(),finishedAt:new Date(Date.now()-40000).toISOString(),
         usageTotalUsd:.008,chargedEventCounts:{'apify-actor-start':1,result:2},eventUsage:{'apify-actor-start':{eventTotalUsd:.005},result:{eventTotalUsd:.003}}};
       fixture.start.mockResolvedValue(receipt);
       fixture.apify.mockImplementation(async(path:string)=>{
         if(path==='actor-runs/'+id)return {data:receipt};
         if(path==='datasets/'+defaultDatasetId)return {data:{id:defaultDatasetId,actRunId:id,itemCount:2}};
         if(path.startsWith('datasets/'+defaultDatasetId+'/items?'))return dataset(items);
         throw Error('unexpected read');
       });
       const log=['ACTOR: Pulling container image of build '+doorBuild+' from registry.',
         ...ids.map((n,i)=>'[Group '+(i+1)+'/7] Group ('+n+') fetched='+(i===4?0:12)+' in_timeframe='+(i===1||i===3?1:0)+' out_timeframe='+(i===4?0:i===1||i===3?11:12)),
         '[Link] PRIVATE '+groups[4].url+' (age_restricted_18_plus)',
         ...[0,2,5,6].map(i=>'[Link] OUT_OF_TIME_FRAME '+groups[i].url+' (public_group)'),
         'INFO [Status message]: Done: 2 posts from 2 of 7 links. 1 group is private. 4 groups had no posts in your time frame. The Log tab lists them.'
       ].map(l=>new Date().toISOString()+' '+l).join('\n');
       // Simulate the previous parser rejecting an unknown alias while
       // retaining the genuine access warning on the separate source.
       const canonical=items[1].post_url;
       items[1].post_url=canonical.replace('athenssmallbiz','unknownalias');
       receiptLog.mockResolvedValue(log);
       await runIntelligenceWorker();await runIntelligenceWorker();
       expect((await workspace(owner)).health.schedulableGroups).toBe(0);
       if(mode!=='unmapped')items[1].post_url=canonical;
       if(mode==='changed')await db.query('UPDATE intelligence_sources SET thedoor_approved_at=now() WHERE url=$1',[groups[2].url]);
       if(mode==='other denial')receiptLog.mockResolvedValue(log+'\n'+new Date().toISOString()+' ERROR: access denied');
       if(mode==='wrong group')items[0].group_url=groups[4].url;
       incident.mockReturnValue({...ref,until:Date.now()+(mode==='expired'?-1:60000),
         hash:createHash('sha256').update(mode==='wrong receipt'?'different':id).digest('hex')});
       await runIntelligenceWorker();await runIntelligenceWorker();
       const n=mode==='exact'?5:mode==='outside'?4:0;
       expect((await workspace(owner)).health).toMatchObject({schedulableGroups:n,latestCovered:0});
       const active=await db.query('SELECT url FROM intelligence_sources WHERE thedoor_approved_at IS NOT NULL AND coverage_hold IS NULL');
       expect(active.rows.map(g=>g.url).sort()).toEqual((n?[0,2,5,6,...n===5?[3]:[]]:[]).map(i=>groups[i].url).sort());
       expect((await db.query("SELECT 1 FROM intelligence_run_sources WHERE coverage='invalid' AND access_issue")).rowCount).toBe(1);
       expect((await db.query("SELECT 1 FROM intelligence_run_sources WHERE coverage='uncertain'")).rowCount).toBe(6);
       expect((await db.query('SELECT 1 FROM intelligence_sources WHERE thedoor_approved_at IS NOT NULL AND checkpoint_at IS NOT NULL')).rowCount).toBe(0);
       expect((await db.query('SELECT 1 FROM intelligence_opportunities')).rowCount).toBe(0);
       expect((await db.query("SELECT 1 FROM intelligence_spend WHERE kind='collection' AND actual_micros=8000")).rowCount).toBe(1);
       expect((await db.query("SELECT 1 FROM audit_logs WHERE action='intelligence.private_link_check'")).rowCount).toBeLessThanOrEqual(1);
       expect(fixture.start).toHaveBeenCalledTimes(1);
       expect(fixture.qualify).not.toHaveBeenCalled();
     }finally{incident.mockRestore();vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','')}
   });
   it.each(['live','historic','blank','changed','late warning','duplicate'] as const)
   ('TheDoor private link isolates its own group (%s)',async mode=>{
     const revision=await expand();
     vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','thedoor');
     const incident=vi.spyOn(doorModule,'privateLinkIncident');
     try{
       const groups=Array.from({length:10},(_,i)=>({name:'Fictional '+i,url:'https://www.facebook.com/groups/'+(80000+i)+'/',tier:'standard',previous:null}));
       const response=await POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',
         headers:{origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify({
           operation:'authorizeGroups',groups,scope:doorScope,revision,reference:'Synthetic provider approval',
           publicAndAuthorized:true,approvePaidCollection:true,verifiedDistinct:true,until:new Date(Date.now()+3600000).toISOString()})}));
       expect(response.status).toBe(200);
       const id='mixedRun01',defaultDatasetId='mixedData01',time=Math.floor(Date.now()/1000)*1000-90000;
       const items=[1,2,3].map(i=>({group_url:groups[1].url,post_id:String(500+i),post_url:groups[1].url+'posts/'+(500+i)+'/',
         text:mode==='blank'?null:raw.text+' '+i,creation_timestamp:time,creation_time:new Date(time).toUTCString()}));
       if(mode==='duplicate')items[2]=items[1];
       const receipt={id,defaultDatasetId,actId:doorId,buildId:doorBuild,status:'SUCCEEDED',
         startedAt:new Date(Date.now()-52000).toISOString(),finishedAt:new Date(Date.now()-40000).toISOString(),
         usageTotalUsd:.0095,chargedEventCounts:{'apify-actor-start':1,result:3},eventUsage:{'apify-actor-start':{eventTotalUsd:.005},result:{eventTotalUsd:.0045}}};
       fixture.start.mockResolvedValue(receipt);
       fixture.apify.mockImplementation(async(path:string)=>{
         if(path==='actor-runs/'+id)return {data:receipt};
         if(path==='datasets/'+defaultDatasetId)return {data:{id:defaultDatasetId,actRunId:id,itemCount:3}};
         if(path.startsWith('datasets/'+defaultDatasetId+'/items?'))return dataset(items);
         throw Error('unexpected read');
       });
       const log=['ACTOR: Pulling container image of build '+doorBuild+' from registry.',
         'ACTOR: Running in restricted permission mode set by the token. Things may break!',
         ...groups.map((g,i)=>'[Group '+(i+1)+'/10] Group ('+(80000+i)+') fetched='+(i===0?0:i===1?15:12)+' in_timeframe='+(i===1?3:0)+' out_timeframe='+(i?12:0)),
         '[Link] PRIVATE '+groups[0].url+' (age_restricted_18_plus)',
         ...groups.slice(2).map(g=>'[Link] OUT_OF_TIME_FRAME '+g.url+' (public_group)'),
         'INFO [Status message]: Done: 3 posts from 1 of 10 links. 1 group is private. 8 groups had no posts in your time frame. The Log tab lists them.'
       ].map(l=>new Date().toISOString()+' '+l).join('\n');
       receiptLog.mockResolvedValue(mode==='live'?log:'');
       await runIntelligenceWorker();
       if(mode!=='live'){
         await runIntelligenceWorker();
         expect((await workspace(owner)).health.schedulableGroups).toBe(0);
         if(mode==='changed')await db.query('UPDATE intelligence_sources SET thedoor_approved_at=now() WHERE url=$1',[groups[2].url]);
         receiptLog.mockResolvedValue(mode==='late warning'?log+'\n'+new Date().toISOString()+' ERROR: access denied':log);
         incident.mockReturnValue({until:Date.now()+60000,hash:createHash('sha256').update(id).digest('hex'),
           items:3,denied:'80000',readable:'80001',older:groups.slice(2).map(g=>g.url.split('/')[4])});
       }
       await runIntelligenceWorker();await runIntelligenceWorker();
       const n=mode==='changed'||mode==='late warning'?0:mode==='blank'||mode==='duplicate'?8:9;
       expect((await workspace(owner)).health).toMatchObject({schedulableGroups:n,latestCovered:mode==='live'?1:0});
       expect((await db.query('SELECT coverage_hold FROM intelligence_sources WHERE url=$1',[groups[0].url])).rows[0].coverage_hold).toBeTruthy();
       expect((await db.query('SELECT 1 FROM intelligence_opportunities')).rowCount).toBe(mode==='live'?3:0);
       expect((await db.query("SELECT 1 FROM intelligence_spend WHERE kind='collection' AND actual_micros=9500")).rowCount).toBe(1);
       expect((await db.query("SELECT 1 FROM audit_logs WHERE action='intelligence.private_link_check'")).rowCount).toBe(mode==='live'||mode==='changed'?0:1);
       if(mode!=='live'){
         expect((await db.query("SELECT 1 FROM intelligence_run_sources WHERE coverage<>'uncertain'")).rowCount).toBe(0);
         expect((await db.query('SELECT 1 FROM intelligence_sources WHERE thedoor_approved_at IS NOT NULL AND checkpoint_at IS NOT NULL')).rowCount).toBe(0);
         expect(fixture.qualify).not.toHaveBeenCalled();
       }
       expect(fixture.start).toHaveBeenCalledTimes(1);
     }finally{incident.mockRestore();vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','')}
   });
   it('TheDoor cutover runs 60 approved groups without inheriting the 100 legacy approvals or duplicating leads',async()=>{
     const revision=await expand();
     vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','thedoor');
     try{
       for(let k=0;k<3;k++){
         const groups=Array.from({length:20},(_,i)=>({name:'Fictional Door '+(k*20+i),tier:'standard',
           url:'https://www.facebook.com/groups/'+(80000+k*20+i)+'/',previous:null}));
         const response=await POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',
           headers:{origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify({
             operation:'authorizeGroups',groups,scope:doorScope,revision,reference:'Fictional provider-specific evidence',
             publicAndAuthorized:true,approvePaidCollection:true,verifiedDistinct:true,until:new Date(Date.now()+3600000).toISOString()})}));
         expect(response.status).toBe(200);
       }
       await db.query("UPDATE intelligence_sources SET thedoor_approved_at=now()-interval '10 minutes',watch_opened_at=now()-interval '10 minutes' WHERE thedoor_approved_at IS NOT NULL");
       const time=Math.floor(Date.now()/1000)*1000-90000;
       let batch=0;
       fixture.start.mockImplementation(async(urls:string[])=>{
         const n=++batch,id='doorBatch'+n,defaultDatasetId='doorData'+n;
         const first=urls[0],post=first.split('/')[4]+'111';
         const item={group_url:first,post_id:post,post_url:first+'posts/'+post+'/',text:raw.text,
           creation_time:new Date(time).toUTCString(),creation_timestamp:time};
         const receipt={id,defaultDatasetId,actId:doorId,buildId:doorBuild,status:'SUCCEEDED',
           startedAt:new Date(Date.now()-52000).toISOString(),finishedAt:new Date(Date.now()-40000).toISOString(),
           usageTotalUsd:.008,chargedEventCounts:{'apify-actor-start':1,result:2},eventUsage:{'apify-actor-start':{eventTotalUsd:.005},result:{eventTotalUsd:.003}}};
         fixture.apify.mockResolvedValueOnce({data:receipt}).mockResolvedValueOnce({data:{id:defaultDatasetId,actRunId:id,itemCount:2}})
           .mockResolvedValueOnce(dataset([item,item]));
         receiptLog.mockResolvedValue(['ACTOR: Pulling container image of build '+doorBuild+' from registry.',
           ...urls.map((u,i)=>'[Group '+(i+1)+'/10] Fictional ('+u.split('/')[4]+') fetched=12 in_timeframe='+(i?0:2)+' out_timeframe='+(i?12:10)),
           'INFO [Status message]: Done: 2 posts from 1 of 10 links.'].map(l=>new Date().toISOString()+' '+l).join('\n'));
         return receipt;
       });
       for(let slot=0;slot<3;slot++){
         if(slot)await db.query(`UPDATE intelligence_runs SET created_at=created_at-interval '5 minutes',updated_at=updated_at-interval '5 minutes';
           UPDATE intelligence_sources g SET last_dispatch_at=r.created_at FROM intelligence_runs r
           JOIN intelligence_run_sources x ON r.id=x.run_id WHERE x.source_id=g.id`);
         const next=await runIntelligenceWorker();
         expect(next.firstBatch).toBeTruthy();
         await runIntelligenceWorker(undefined,next.firstBatch);
         await runIntelligenceWorker(undefined,next.firstBatch);
       }
       expect(fixture.start).toHaveBeenCalledTimes(6);
       expect(new Set(fixture.start.mock.calls.flatMap(([urls])=>urls)).size).toBe(60);
       const view=await workspace(owner);
       expect(view.health).toMatchObject({authorizedGroups:60,schedulableGroups:60,latestCovered:6});
       expect(view.used).toBe(.06);
       expect(fixture.qualify).toHaveBeenCalledTimes(6);
       expect(fixture.sms).not.toHaveBeenCalled();
       expect((await db.query("SELECT 1 FROM intelligence_sources WHERE thedoor_approved_at IS NOT NULL AND checkpoint_at IS NULL")).rowCount).toBe(54);
       expect((await db.query('SELECT sum(duplicate_posts)::int n FROM intelligence_runs')).rows[0].n).toBe(6);
     }finally{vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','')}
   },30000);
   it('regular rotation acceptance: 60 groups from paid admission to private handoff',async()=>{
     await expand();
     await db.query(`DELETE FROM intelligence_sources WHERE id IN (SELECT id FROM intelligence_sources ORDER BY url DESC LIMIT 40);
       UPDATE intelligence_sources SET watch_opened_at=now()-interval '2 hours',checkpoint_at=now()-interval '30 minutes';
       UPDATE intelligence_settings SET minimum_score=75`);
     const send=vi.fn(async()=>new Response('accepted',{status:200}));
     vi.stubGlobal('fetch',send);
     try {
       const state=async()=>(await workspace(owner)).grokAdmin!;
       await manageGrok(owner,{kind:'save',url:'https://api2.cursor.sh/automations/webhook/12345678-abcd-5000-8000-123456789abc',key:'secret-fictional-test-key',revision:null});
       await manageGrok(owner,{kind:'test',revision:(await state()).revision,approveUsage:true});
       const saved=await state();
       await manageGrok(owner,{kind:'activate',revision:saved.revision,testId:saved.attempts[0].id,confirmed:true,summary:true,dailyLimit:100});
       await db.query("UPDATE intelligence_grok_connections SET activated_at=now()-interval '5 minutes'");
       send.mockClear();
       let batches=0;
       fixture.start.mockImplementation(async(urls:string[])=>{
         const batch=++batches, id='run61000'+batch,defaultDatasetId='dataset61000'+batch;
         const active=batch===2?2:batch===3?0:10;
         const posts=urls.slice(0,active).map((u,i)=>({...story(),inputUrl:u,
           groupPrivacy:batch===5 && i===0?null:'Public group',
           url:(batch===5 && i===1?'https://www.facebook.com/groups/999999/':u)+'posts/'+(60000+batch*100+i)+'/',
           time:new Date(Date.now()-(batch===1 && i===0?60000:1800000)).toISOString()}));
         if(batch===1)posts.push(posts[0]);
         const total=posts.length;
         const bill={id,defaultDatasetId,status:'SUCCEEDED',actId:'k2EGGSGLdqsrWoS6q',buildId:'build1234',
           startedAt:new Date(Date.now()-65000).toISOString(),finishedAt:new Date(Date.now()-40000).toISOString(),
           usageTotalUsd:.008+total*.0015,chargedEventCounts:{'apify-actor-start':1,'apify-default-dataset-item':total},
           eventUsage:{'apify-actor-start':{eventTotalUsd:.008},'apify-default-dataset-item':{eventTotalUsd:total*.0015}}};
         fixture.apify.mockResolvedValueOnce({data:bill}).mockResolvedValueOnce({data:{id:defaultDatasetId,actRunId:id,itemCount:total}})
           .mockResolvedValueOnce(dataset(posts));
         receiptLog.mockResolvedValueOnce(rotationLog(urls,active,total,batch));
         return batch===1?{id,defaultDatasetId}:bill;
       });
       const dashboard=async()=> (await (await GET(new Request('http://localhost:3100/api/intelligence'))).json());
       const id=await first();
       expect((await dashboard()).pending).toBe(.5);
       // A restarted worker settles the existing run. Duplicate callbacks cannot buy another slot.
       await runIntelligenceWorker(id);
       await runIntelligenceWorker(id);
       await runIntelligenceWorker(undefined,id);
       await runIntelligenceWorker(undefined,id);
       expect(batches).toBe(2);
       for(let i=0;i<2;i++){
         // Compress only the admission clock, keeping each source's exact dispatch link.
         await db.query(`UPDATE intelligence_runs SET created_at=created_at-interval '5 minutes',updated_at=updated_at-interval '5 minutes';
           UPDATE intelligence_sources g SET last_dispatch_at=r.created_at FROM intelligence_runs r
           JOIN intelligence_run_sources x ON r.id=x.run_id WHERE x.source_id=g.id`);
         const next=await runIntelligenceWorker();
         expect(next.firstBatch).toBeTruthy();
         await runIntelligenceWorker(undefined,next.firstBatch);
       }
       expect(fixture.start.mock.calls.map(([urls])=>urls.length)).toEqual([10,10,10,10,10,10]);
       expect(new Set(fixture.start.mock.calls.flatMap(([urls])=>urls)).size).toBe(60);
       for(let i=0;i<15 && (await db.query("SELECT 1 FROM intelligence_opportunities WHERE qualification_status='pending'")).rowCount;i++)
         await runIntelligenceWorker();
       await runIntelligenceWorker();
       const view=await dashboard();
       const measured=(await db.query(`SELECT x.coverage,count(*)::int n,count(*) FILTER(WHERE x.recovery_after IS NOT NULL)::int later,
         count(*) FILTER(WHERE checkpoint_at=last_dispatch_at+interval '0 minutes' OR checkpoint_at>now()-interval '15 minutes')::int advanced
         FROM intelligence_run_sources x JOIN intelligence_sources g ON x.source_id=g.id GROUP BY 1 ORDER BY 1`)).rows;
       expect(measured).toEqual([{coverage:'covered',n:39,later:0,advanced:39},{coverage:'empty',n:18,later:18,advanced:0},
         {coverage:'invalid',n:3,later:0,advanced:0}]);
       expect(view.health).toMatchObject({authorizedGroups:60,schedulableGroups:57,latestCovered:39});
       expect(view.health.groups.filter((g:{recoveryAt:string|null})=>g.recoveryAt)).toHaveLength(18);
       expect(batches).toBe(6);
       expect(fixture.qualify).toHaveBeenCalledTimes(39);
       expect(fixture.sms).not.toHaveBeenCalled();
       expect(send).toHaveBeenCalledTimes(1);
       expect(view.grokAccepted).toBe(1);
       expect(view.health.grok.delivered).toBe(0);
       expect(view.pending).toBe(0);
       expect(view.confirmed).toBeCloseTo(6*.008+43*.0015+39*.002,6);
       expect(await transaction(db=>reserve(db,ws,'collection',12000000))).toBeFalsy();
     } finally {vi.unstubAllGlobals()}
   },30000);
   it('regular watch packs 21 mixed tiers into three starts and leaves separate holds untouched',async()=>{
     await expand();
     await db.query(`WITH numbered AS (SELECT id,row_number() OVER (ORDER BY id) n FROM intelligence_sources)
       UPDATE intelligence_sources g SET tier=CASE n%3 WHEN 0 THEN 'fast' WHEN 1 THEN 'slow' ELSE 'standard' END,
         coverage_hold=CASE WHEN n>21 THEN gen_random_uuid() END FROM numbered WHERE numbered.id=g.id`);
     const id=await first();
     await runIntelligenceWorker(undefined,id);
     await db.query("UPDATE intelligence_runs SET created_at=created_at-interval '5 minutes'");
     await runIntelligenceWorker();
     await runIntelligenceWorker();
     expect(fixture.start.mock.calls.map(([urls])=>urls.length)).toEqual([10,10,1]);
     expect(new Set(fixture.start.mock.calls.flatMap(([urls])=>urls)).size).toBe(21);
     expect(fixture.start.mock.calls.map(([,plan])=>plan.holdMicros)).toEqual([500000,500000,59000]);
     const h=(await (await GET(new Request('http://localhost:3100/api/intelligence'))).json()).health;
     expect(h).toMatchObject({authorizedGroups:100,schedulableGroups:21,latestCovered:21});
     expect(h.capacity).toMatchObject({regular:true,approved:{groups:21,batches:3,totalMicros:1059000},
       examples:[{count:50,starts:50},{count:100,starts:100}]});
     expect(h.groups.filter((g:{cadence:number})=>g.cadence===25)).toHaveLength(21);
   });
   it('checks current expanded headroom again before a second batch',async()=>{
     await expand();
     const id=await first();
     const a=await workspace(owner);
     expect(a.dailyLimit).toBe(12);
     expect(await transaction(tx=>reserve(tx,ws,'ai',12000000-Math.round(a.dailyUsed*1e6)))).toBeTruthy();
     await runIntelligenceWorker(undefined,id);
     expect(fixture.start).toHaveBeenCalledTimes(1);
   });
   it.each([false,true])('reserves two disjoint batches once against 100 sources despite racing workers and replays (expanded %s)',async expanded=>{
     if(expanded)await expand();
     const id=await first();
     await Promise.all([runIntelligenceWorker(undefined,id),runIntelligenceWorker(undefined,id)]);
     await runIntelligenceWorker(undefined,id);
     await runIntelligenceWorker();
     expect(fixture.start).toHaveBeenCalledTimes(2);
     const urls=fixture.start.mock.calls.flatMap(c=>c[0]);
     expect(new Set(urls).size).toBe(urls.length);
     expect((await db.query("SELECT count(*)::int n FROM intelligence_run_sources WHERE coverage='covered'")).rows[0].n).toBe(urls.length);
     expect((await db.query("SELECT count(*)::int n FROM intelligence_opportunities")).rows[0].n).toBe(urls.length);
     expect((await db.query("SELECT count(*)::int n FROM intelligence_spend WHERE kind='collection' AND actual_micros=20000")).rows[0].n).toBe(2);
     expect(fixture.sms).not.toHaveBeenCalled();
   });
   it.each(['off','wrong','reserved','stale','expired','held','budget','pilot','paused','provider','unsettled'])('refuses second start for %s',async reason=>{
     const id=await first();
     if(reason==='off')vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','false');
     if(reason==='reserved')await db.query("UPDATE intelligence_spend SET actual_micros=NULL WHERE kind='collection'");
     if(reason==='stale')await db.query("UPDATE intelligence_runs SET created_at=now()-interval '6 minutes'");
     if(reason==='expired')await db.query("UPDATE intelligence_sources SET approved_until=now()-interval '1 minute'");
     if(reason==='held')await db.query('UPDATE intelligence_sources SET coverage_hold=$1',[id]);
     if(reason==='budget')await db.query('UPDATE intelligence_settings SET monthly_limit_micros=30000');
     if(reason==='pilot')await db.query('UPDATE intelligence_settings SET pilot_reviewed_at=NULL');
     if(reason==='paused')await db.query('UPDATE intelligence_settings SET enabled=false');
     if(reason==='provider')await db.query("UPDATE intelligence_settings SET provider_block='apify_allowance'");
     if(reason==='unsettled')await db.query("UPDATE intelligence_runs SET status='unknown'");
     await runIntelligenceWorker(undefined,reason==='wrong'?randomUUID():id);
     expect(fixture.start).toHaveBeenCalledTimes(1);
     expect((await db.query("SELECT count(*)::int n FROM intelligence_spend WHERE kind='collection'")).rows[0].n).toBe(1);
   });
 });
 describe('ongoing grant renewals',()=>{

   it('uses the PostgreSQL day and serializes pending holds inside the effective combined cap',async()=>{
     await db.query("UPDATE intelligence_settings SET pilot_reviewed_at=now(),alerts_enabled=false WHERE workspace_id=$1",[ws]);
     const inside=(await db.query("SELECT now() >= '2026-12-30 18:24:05-05'::timestamptz AND clock_timestamp() < '2026-12-31 00:00:00-05'::timestamptz AS active")).rows[0].active;
     const limit=inside?3:1.5;
     const attempts=await Promise.all(Array.from({length:7},()=>transaction(tx=>reserve(tx,ws,'ai',500000))));
     expect(attempts.filter(Boolean)).toHaveLength(2*limit);
     expect(await workspace(owner)).toMatchObject({dailyLimit:limit,dailyUsed:limit,pending:limit});
     expect(await transaction(tx=>reserve(tx,ws,'collection',1))).toBeNull();
     expect(fixture.start).not.toHaveBeenCalled();
   });
   const grant=async()=>POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',
     headers:{origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify({
       operation:'authorizeSource',scope:'posts_and_permitted_comments',id:src.id,url:src.url,tier:'fast',reference:'Synthetic renewal',
       publicAndAuthorized:true,approvePaidCollection:true,until:new Date(Date.now()+4*3600000).toISOString(),
     })}));
   const state=async()=>(await db.query('SELECT coverage_hold,checkpoint_at,first_window_at,restart_since,last_dispatch_at FROM intelligence_sources WHERE id=$1',[src.id])).rows[0];
   beforeEach(async()=>{
     await db.query("UPDATE intelligence_settings SET adaptive=true,pilot_reviewed_at=now()");
     await db.query(`UPDATE intelligence_sources SET enabled=false,approval_ref=NULL,approved_until=NULL,
       first_window_at=now()-interval '3 days',checkpoint_at=now()-interval '8 hours',
       last_dispatch_at=now()-interval '8 hours'`);
   });
   it('refuses a narrower or missing scope before any grant, import, review or delivery',async()=>{
     const submit=(extra:Record<string,unknown>)=>POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',
       headers:{origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify({
         operation:'authorizeSource',id:src.id,url:src.url,tier:'standard',reference:'Fictional evidence',
         publicAndAuthorized:true,approvePaidCollection:true,until:new Date(Date.now()+3600000).toISOString(),...extra})}));
     const send=vi.fn();
     vi.stubGlobal('fetch',send);
     try {
       for(const restriction of [{scope:'posts_only'},{},{scope:'posts_and_permitted_comments',includeComments:false}]){
         expect((await submit(restriction)).status).toBe(400);
       }
       await runIntelligenceWorker();
       expect((await workspace(owner)).health.authorizedGroups).toBe(0);
       for(const table of ['intelligence_spend','intelligence_runs','intelligence_opportunities','intelligence_grok_handoffs'])
         expect((await db.query('SELECT 1 FROM '+table)).rowCount).toBe(0);
       expect(fixture.start).not.toHaveBeenCalled();
       expect(fixture.qualify).not.toHaveBeenCalled();
       expect(fixture.sms).not.toHaveBeenCalled();
       expect(send).not.toHaveBeenCalled();
     }finally{vi.unstubAllGlobals()}
   });
   const photo=()=>({...story(),text:null,photoCount:1});
   const filteredLog=(id='12345')=>{
     const time=new Date().toISOString(),old=new Date(Date.now()-12*3600000).toISOString();
     return [
       time+' ACTOR: Pulling container image of build build1234 from registry.',
       time+' [GROUP_FEED] Group '+id+': fetched 15 post(s) covering '+old+' → '+old+', but none survived the active filter(s): newer-than=1 hour.',
       time+' [GROUP_FEED] Processed 1/1 group(s).',
       time+' Crawl finished.',
       time+' [MAIN] Dataset item count: 0',
       time+' [MAIN] zeroReason=filtered_out',
     ].join('\n');
   };
   const emptyScan=async(i=1,log=filteredLog(),rows:unknown[]=[],continued=false)=>{
     const id='run1000'+i,defaultDatasetId='dataset1000'+i;
     const bill={id,defaultDatasetId,status:'SUCCEEDED',actId:'k2EGGSGLdqsrWoS6q',
       eventUsage:{'apify-actor-start':{eventTotalUsd:.008}},usageTotalUsd:.008,
       startedAt:new Date(Date.now()-65000).toISOString(),finishedAt:new Date(Date.now()-40000).toISOString(),
       chargedEventCounts:{'apify-actor-start':1},buildId:'build1234'};
     if(rows.length)Object.assign(bill,{
       usageTotalUsd:.008+rows.length*.0015,
       chargedEventCounts:{...bill.chargedEventCounts,'apify-default-dataset-item':rows.length},
       eventUsage:{...bill.eventUsage,'apify-default-dataset-item':{eventTotalUsd:rows.length*.0015}},
     });
     fixture.start.mockResolvedValueOnce(continued?{id,defaultDatasetId}:bill);
     fixture.apify.mockResolvedValueOnce({data:bill}).mockResolvedValueOnce({data:{id:defaultDatasetId,actRunId:id,itemCount:rows.length}})
       .mockResolvedValueOnce(dataset(rows));
     receiptLog.mockResolvedValueOnce(log);
     await runIntelligenceWorker();
     if(continued){
       const run=(await db.query('SELECT id FROM intelligence_runs WHERE provider_id=$1',[id])).rows[0];
       await runIntelligenceWorker(run.id);
     }
   };
   describe('returned access',()=>{
     const otherGroup=group.replace('12345','123456');
     const mixedLog=(warning:string)=>filteredLog().split('\n').filter(l=>!l.includes('fetched')).join('\n')
       .replace('1/1','2/2').replace('count: 0','count: 2')
       .replace('[MAIN] zeroReason=filtered_out','✓ 2 row(s) delivered.')
       .replace(/^(.*?\n)/,'$1'+new Date().toISOString()+' [GROUP_FEED] '+warning+'\n');
     const returned=()=>[story(),{...story(),inputUrl:otherGroup,url:otherGroup+'posts/998/',
       text:'Need invoice automation. Our own customer portal shows a login wall.'}];
     beforeEach(async()=>{
       await grant();
       await db.query(`INSERT INTO intelligence_sources
         (id,workspace_id,url,name,enabled,tier,approval_ref,approved_until,watch_opened_at,next_due_at)
         VALUES($1,$2,$3,'Other owners',true,'fast','synthetic',now()+interval '4 hours',now(),now())`,
         [randomUUID(),ws,otherGroup]);
     });
     it.each(['complete','unparsed','access','extra error','ambiguous','stale','prior hold','wrong group','no checkpoint','duplicate page',
       'wrong count','privacy','early','second retry','truncated','two empty','two empty ambiguous'])('regular watch checks settled sibling retry (%s)',async mode=>{
       vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','true');
       try {
         await db.query("UPDATE intelligence_settings SET expanded_budget=true,budget_revision=$1",[randomUUID()]);
         if(mode==='no checkpoint')await db.query('UPDATE intelligence_sources SET checkpoint_at=NULL WHERE id=$1',[src.id]);
         const old=await state(), time=new Date().toISOString();
         const sample=filteredLog().split('\n')[1].split(' [GROUP_FEED] ')[1];
         const page=(id:string,n:number)=>'fetching page for '+id+' with cursor: '+(n?'cursor000'+n:'null');
         const payload='Page payload length: 587655 (Processing: 1) fetched in 500 ms';
         const parsed='Page parsed into 4 lines';
         const stop='Hit 5 consecutive pages outside the requested window (newer than 1 hour). Stopping pagination.';
         const retry='Feed page request failed: Impit Body read failed: error decoding response body for url (https://www.facebook.com/api/graphql/); retrying';
         const lines=[...Array.from({length:5},(_,n)=>[page('123456',n),payload,parsed]).flat(),
           page('123456',5),...Array.from({length:5},(_,n)=>[
           page('12345',mode==='duplicate page'&&n===4?3:n),payload,parsed]).flat(),
           mode==='early'?retry:'',stop,sample,mode==='ambiguous'?page('123456',6):'',mode==='early'?'':retry,
           mode==='access'?'login wall':mode==='extra error'?'error processing page':mode==='privacy'?'privacy warning':mode==='second retry'?retry:'',
           payload,mode==='unparsed'?'':parsed,stop,'Waiting for final '+(mode==='wrong count'?2:1)+' items to push for group '+(mode==='wrong group'?'765432':'123456')+'...'];
         const extra=mode.startsWith('two empty');
         if(extra){
           await db.query(`INSERT INTO intelligence_sources (id,workspace_id,url,name,enabled,tier,approval_ref,approved_until,watch_opened_at,next_due_at,checkpoint_at)
             VALUES($1,$2,$3,'Quiet',true,'standard','synthetic',now()+interval '4 hours',now(),now(),now()-interval '8 hours')`,
             [randomUUID(),ws,group.replace('12345','654321')]);
           lines.unshift(...Array.from({length:5},(_,n)=>[page('654321',n),payload,parsed]).flat(),stop,
             sample.replace('12345',mode==='two empty'?'654321':'999999'));
         }
         const log=filteredLog().replace(/^.*fetched 15 .*$/m,lines.filter(Boolean).map(l=>time+' [GROUP_FEED] '+l).join('\n'))
           .replace('1/1',extra?'3/3':'2/2').replace('count: 0','count: 1').replace('[MAIN] zeroReason=filtered_out','✓ 1 row(s) delivered.');
         await emptyScan(1,mode==='stale'?log.replace('newer-than=1','newer-than=6'):mode==='truncated'?log.split('Crawl finished.')[0]:log,[returned()[1]]);
         if(mode==='prior hold'){
           await db.query("UPDATE intelligence_run_sources SET recovery_after=NULL,empty_review=NULL,filtered_latest=NULL,empty_step=NULL WHERE coverage='empty'");
           receiptLog.mockResolvedValueOnce(log);
           await runIntelligenceWorker();
         }
         const h=(await workspace(owner)).health;
         const empty=h.groups.find(g=>g.id===src.id);
         if(extra)expect(h.schedulableGroups).toBe(mode==='two empty'?3:1);
         else if(mode==='complete'){
           expect(empty).toMatchObject({held:true,coverage:'empty',cadence:25,emptyReview:'filtered',recoveryAt:expect.any(String)});
           expect(h.latestCovered).toBe(1);
           expect((await db.query("SELECT 1 FROM audit_logs WHERE action='intelligence.sibling_review'")).rowCount).toBe(1);
           expect(fixture.qualify).toHaveBeenCalledTimes(1);
         }else expect(empty?.recoveryAt).toBeNull();
         expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
         expect(fixture.start).toHaveBeenCalledTimes(1);
       } finally {vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','false');}
     });
     it.each(['closed','clean','login','overlap','wrong id','wrong link','missing page','private','extra error','different reload','prior','unknown status'])('isolates a closed sample from a quarantined sibling (%s)',async mode=>{
       vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','true');
       try {
         await db.query("UPDATE intelligence_settings SET expanded_budget=true,budget_revision=$1",[randomUUID()]);
         const old=await state(),bad=group.replace('12345','789123'),later=group.replace('12345','654321');
         for(const [url,name] of [[bad,'Rejected'],[later,'Interleaved']])
           await db.query("INSERT INTO intelligence_sources (id,workspace_id,url,name,enabled,tier,approval_ref,approved_until,watch_opened_at,next_due_at,checkpoint_at) VALUES($1,$2,$3,$4,true,'standard','synthetic',now()+interval '4 hours',now(),now(),now()-interval '8 hours')",[randomUUID(),ws,url,name]);
         const stop='Hit 5 consecutive pages outside the requested window (newer than 1 hour). Stopping pagination.';
         const page=(id:string,n:number)=>['fetching page for '+id+' with cursor: '+(n?'cursor000'+n:'null'),'Page payload length: 587655 (Processing: 1) fetched in 500 ms','Page parsed into 4 lines'];
         const pages=(id:string,n:number)=>Array.from({length:n},(_,i)=>page(id,i)).flat();
         const sample=(id:string)=>filteredLog(id).split('\n')[1].split(' [GROUP_FEED] ')[1];
         const pair=['Feed page request failed: The internal HTTP library has thrown an error:; retrying','Feed page retry failed: fallback returned an HTML error page instead of the feed'];
         const tail=['Request failed: Both connections failed (last: fallback returned an HTML error page instead of the feed)','Retrying...','Reloading the group page on the new connection...','Read the group page for '+(mode==='different reload'?otherGroup:bad)+'.','Group page reloaded; retrying from the same position.'];
         const lines=[...pages('123456',6),stop,'Waiting for final 1 items to push for group 123456...',
           ...pages('12345',mode==='missing page'?4:5),...(mode==='overlap'?pair:[]),stop,sample('12345'),
           page('789123',0)[0],...pages('654321',5),...(mode==='clean'||mode==='overlap'?[]:pair),stop,sample('654321'),
           ...(mode==='clean'?[]:[...pair,...pair,...tail]),...page('789123',0).slice(1).map(l=>mode==='clean'?l:l.replace('Processing: 1','Processing: 2')),
           ...pages('789123',6).slice(3),stop,'Waiting for final 1 items to push for group 789123...',
           ...(mode==='login'?['login wall']:mode==='extra error'?['unknown error']:[])];
         const log=filteredLog().replace(/^\S+/,new Date(Date.now()-2000).toISOString()).replace(/^.*fetched 15 .*$/m,lines.map((l,i)=>new Date(Date.now()-1000+i).toISOString()+' [GROUP_FEED] '+l).join('\n'))
           .replace('1/1','4/4').replace('count: 0','count: 2').replace('[MAIN] zeroReason=filtered_out','✓ 2 row(s) delivered.');
         await emptyScan(1,log,[returned()[1],{...story(),inputUrl:bad,facebookUrl:bad,facebookId:mode==='wrong id'?'12345':'789123',
           legacyId:'888',url:(mode==='wrong link'?group:bad)+'posts/888/',groupPrivacy:mode==='private'?'Private group':null,
           statusMessage:mode==='unknown status'?'unresolved':undefined}]);
         if(mode==='prior'){
           await db.query("UPDATE intelligence_run_sources SET recovery_after=NULL,empty_review=NULL,filtered_latest=NULL,empty_step=NULL WHERE coverage='empty'");
           receiptLog.mockResolvedValueOnce(log);
           await runIntelligenceWorker();
         }
         const h=(await (await GET(new Request('http://localhost:3100/api/intelligence'))).json()).health;
         const resumes=mode==='closed'||mode==='clean';
         expect(h.groups.find((g:{id:string})=>g.id===src.id)?.recoveryAt).toEqual(resumes?expect.any(String):null);
         expect(h.groups.find((g:{name:string})=>g.name==='Interleaved')?.recoveryAt).toEqual(mode==='clean'?expect.any(String):null);
         expect(h.groups.find((g:{name:string})=>g.name==='Rejected')?.recoveryAt).toBeNull();
         expect(h.latestCovered).toBe(mode==='login'?0:1);
         expect(h.schedulableGroups).toBe(h.latestCovered+(resumes?1:0)+(mode==='clean'?1:0));
         expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
         expect(fixture.start).toHaveBeenCalledTimes(1);
         expect(fixture.qualify).toHaveBeenCalledTimes(mode==='login'?0:1);
       } finally {vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','false');}
     });
     it.each(['complete','different group','login','missing page','outstanding','unknown','prior','missing skip','unparsed','no checkpoint'])
     ('regular watch keeps mixed appointments after one resolved opening (%s)',async mode=>{
       vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','true');
       try {
         await db.query("UPDATE intelligence_settings SET expanded_budget=true,budget_revision=$1",[randomUUID()]);
         if(mode==='no checkpoint')await db.query('UPDATE intelligence_sources SET checkpoint_at=NULL WHERE id=$1',[src.id]);
         const old=await state(),later=group.replace('12345','789123'),last=group.replace('12345','654321');
         for(const [url,name] of [[later,'Later'],[last,'Last']])
           await db.query("INSERT INTO intelligence_sources (id,workspace_id,url,name,enabled,tier,approval_ref,approved_until,watch_opened_at,next_due_at,checkpoint_at) VALUES($1,$2,$3,$4,true,'standard','synthetic',now()+interval '4 hours',now(),now(),now()-interval '8 hours')",[randomUUID(),ws,url,name]);
         const stop='Hit 5 consecutive pages outside the requested window (newer than 1 hour). Stopping pagination.';
         const open=(url:string,attempt=1)=>['Group page loaded (attempt '+attempt+'/5)','Read the group page for '+url+'.'];
         const pages=(id:string,n:number)=>Array.from({length:n},(_,i)=>[
           'fetching page for '+id+' with cursor: '+(i?'cursor000'+i:'null'),
           'Page payload length: 587655 (Processing: 1) fetched in 500 ms','Page parsed into 4 lines',
           ...(i<n-5?[]:Array(3).fill('Skipping post older than 1 hour')),
         ]).flat();
         const sample=(id:string)=>filteredLog(id).split('\n')[1].split(' [GROUP_FEED] ')[1];
         // Another source returns a page while the later group is opening.
         // Only three buffered items remain when nine total have been returned.
         const active=pages('123456',8);
         const lines=[...[last,later,group,otherGroup].map(url=>'Opening '+url),
           ...open(otherGroup),...active.slice(0,1),...open(group),...pages('12345',5),stop,sample('12345'),
           ...open(later),...active.slice(1),stop,'Waiting for final 3 items to push for group 123456...',
           ...pages('789123',5),stop,sample('789123'),
           'Group page request failed (Request timeout (45000 ms) exceeded. (TimeoutException(Some(45000)))); retrying '+last,
           'Group page retry also failed (Failed to connect to the server.) for '+(mode==='different group'?group:last),
           'Initial fetch failed (Failed to connect to the server.); retrying, attempt 2/5',
           ...open(last,2),...pages('654321',mode==='missing page'?4:5),stop,sample('654321'),
           ...(mode==='login'?['login wall']:mode==='unknown'?['unknown HTTP error']:[])];
         const log=filteredLog().replace(/^\S+/,new Date(Date.now()-2000).toISOString()).replace(/^.*fetched 15 .*$/m,lines.map((l,i)=>new Date(Date.now()-1000+i).toISOString()+' [GROUP_FEED] '+l).join('\n'))
           .replace('1/1','4/4').replace('count: 0','count: 9').replace('[MAIN] zeroReason=filtered_out','✓ 9 row(s) delivered.');
         const data=Array.from({length:9},(_,i)=>({...returned()[1],url:otherGroup+'posts/'+(850+i)+'/'}));
         await emptyScan(1,mode==='outstanding'?log.replace('Waiting for final 3','Waiting for final 10'):
           mode==='missing skip'?log.replace('Skipping post older','Unclear'):mode==='unparsed'?log.replace('Page parsed','Unknown'):log,data);
         if(mode==='prior'){
           await db.query("UPDATE intelligence_run_sources SET recovery_after=NULL,empty_review=NULL,filtered_latest=NULL,empty_step=NULL WHERE coverage='empty'");
           receiptLog.mockResolvedValueOnce(log);
           await runIntelligenceWorker();
         }
         const h=(await (await GET(new Request('http://localhost:3100/api/intelligence'))).json()).health;
         expect(h.latestCovered).toBe(mode==='login'?0:1);
         expect(h.schedulableGroups).toBe(mode==='complete'?4:h.latestCovered);
         if(mode==='complete')for(const g of h.groups.filter((item:{held:boolean})=>item.held)){
           expect(g.emptyReview).toBe('filtered');
           expect(Date.parse(g.recoveryAt)-Math.floor(Date.parse(g.lastAttempt)/300000)*300000).toBe((g.name==='Last'?50:25)*60000);
         }
         expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
         expect(fixture.start).toHaveBeenCalledTimes(1);
       } finally {vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','false');}
     });
     it.each(['clean','pending','changed','unknown rejection','no target'])('regular watch isolates mixed batch evidence (%s)',async mode=>{
       vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','true');
       try {
         await db.query("UPDATE intelligence_settings SET expanded_budget=true,budget_revision=$1",[randomUUID()]);
         const old=await state(),blocked=group.replace('12345','789123'),image=group.replace('12345','777234');
         for(const [url,name] of [[blocked,'Blocked'],[image,'Photo']])
           await db.query(`INSERT INTO intelligence_sources
             (id,workspace_id,url,name,enabled,tier,approval_ref,approved_until,watch_opened_at,next_due_at)
             VALUES($1,$2,$3,$4,true,'standard','synthetic',now()+interval '4 hours',now(),now())`,
             [randomUUID(),ws,url,name]);
         const line=new Date().toISOString()+' [GROUP_FEED] Group page request failed (primary login wall for '+blocked+'); retrying';
         const log=filteredLog(mode==='no target'?'888999':'12345').replace(/^(.*?\n)/,'$1'+line+'\n')
           .replace('1/1','4/4').replace('count: 0','count: 3')
           .replace('[MAIN] zeroReason=filtered_out','✓ 3 row(s) delivered.');
         await emptyScan(1,log,[returned()[1],{...story(),inputUrl:blocked,url:blocked+'posts/111/'},
           {...photo(),inputUrl:image,url:image+'posts/222/',photoCount:mode==='unknown rejection'?0:1}]);
         if(mode==='pending'||mode==='changed'){
           await db.query("UPDATE intelligence_run_sources SET recovery_after=NULL,empty_review=NULL,filtered_latest=NULL,empty_step=NULL WHERE coverage='empty'");
           receiptLog.mockResolvedValueOnce(mode==='pending'?log:log.replace(line,''));
         }
         await runIntelligenceWorker();
         const h=(await workspace(owner)).health;
         expect(h.latestCovered).toBe(1);
         expect(h.groups.find(g=>g.name==='Blocked')).toMatchObject({logHold:'access',held:true,recoveryAt:null});
         const empty=h.groups.find(g=>g.id===src.id);
         expect(empty).toMatchObject({held:true,coverage:'empty',cadence:25});
         if(mode==='clean'||mode==='pending')expect(empty).toMatchObject({emptyReview:'filtered',recoveryAt:expect.any(String)});
         else expect(empty?.recoveryAt).toBeNull();
         expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
         expect(fixture.start).toHaveBeenCalledTimes(1);
         expect(fixture.qualify).toHaveBeenCalledTimes(1);
       } finally {vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','false');}
     });
     it.each(['exact','unattributed','unmatched sample','delayed','changed log','missing log','unsettled'])('isolates a zero-row login warning from a filtered sibling (%s)',async kind=>{
       const old=await state();
       const blocked=group.replace('12345','789123');
       await db.query(`INSERT INTO intelligence_sources
         (id,workspace_id,url,name,enabled,tier,approval_ref,approved_until,watch_opened_at,next_due_at)
         VALUES($1,$2,$3,'Blocked',true,'fast','synthetic',now()+interval '4 hours',now(),now())`,
         [randomUUID(),ws,blocked]);
       const line=new Date().toISOString()+' [GROUP_FEED] Group page request failed (primary login wall for '+
         (kind==='unattributed'?'unknown':blocked)+'); retrying';
       const log=filteredLog(kind==='unmatched sample'?'789123':'12345')
         .replace(/^(.*?\n)/,'$1'+line+'\n').replace('1/1','3/3').replace('count: 0','count: 1')
         .replace('[MAIN] zeroReason=filtered_out','✓ 1 row(s) delivered.');
       await emptyScan(1,log,[returned()[1]]);
       if(['delayed','changed log','missing log','unsettled'].includes(kind)){
         // Recreate a settled receipt left unreviewed by the previous worker.
         await db.query("UPDATE intelligence_run_sources SET recovery_after=NULL,empty_review=NULL,empty_step=NULL,filtered_latest=NULL WHERE coverage='empty'");
         if(kind==='unsettled')await db.query("UPDATE intelligence_spend SET actual_micros=NULL WHERE kind='collection'");
         receiptLog.mockResolvedValueOnce(kind==='missing log'?'':kind==='changed log'?log.replace(line,''):log);
       }
       await runIntelligenceWorker();
       const h=(await (await GET(new Request('http://localhost:3100/api/intelligence'))).json()).health;
       const resumes=kind==='exact'||kind==='delayed';
       expect(h).toMatchObject({authorizedGroups:3,latestCovered:kind==='unattributed'?0:1,
         schedulableGroups:kind==='unattributed'?0:resumes?2:1});
       expect(h.groups.find((g:{name:string})=>g.name==='Blocked')).toMatchObject({held:true,logHold:'access',recoveryAt:null});
       const quiet=h.groups.find((g:{id:string})=>g.id===src.id);
       expect(quiet.held).toBe(true);
       if(resumes)expect(quiet).toMatchObject({coverage:'empty',emptyReview:'filtered',recoveryAt:expect.any(String)});
       else expect(quiet.recoveryAt).toBeNull();
       expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
       expect(fixture.start).toHaveBeenCalledTimes(1);
       expect(fixture.qualify).toHaveBeenCalledTimes(kind==='unattributed'?0:1);
       expect(fixture.sms).not.toHaveBeenCalled();
     });
     it('quarantines returned rows despite a successful retry and keeps the clean sibling',async()=>{
       const old=await state();
       await emptyScan(1,mixedLog('Group page request failed (primary login wall for '+group+'); retrying'),returned());
       const health=(await (await GET(new Request('http://localhost:3100/api/intelligence'))).json()).health;
       expect(health).toMatchObject({authorizedGroups:2,schedulableGroups:1,latestCovered:1});
       expect(health.groups.find((g:{id:string})=>g.id===src.id).logHold).toBe('access');
       expect(health.runs[0].groups).toEqual(expect.arrayContaining([
         expect.objectContaining({sourceId:src.id,accessIssue:true,held:true,coverage:'invalid',returned:1,rejected:1}),
         expect.objectContaining({name:'Other owners',accessIssue:false,held:false,coverage:'covered'}),
       ]));
       expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
       expect((await db.query('SELECT canonical_post_id FROM intelligence_opportunities')).rows).toEqual([{canonical_post_id:'998'}]);
       expect(fixture.qualify).toHaveBeenCalledTimes(1);
       expect(receiptLog).toHaveBeenCalledTimes(1);
       expect(fixture.start).toHaveBeenCalledTimes(1);
       expect(fixture.sms).not.toHaveBeenCalled();
       expect((await db.query("SELECT actual_micros,reserved_micros FROM intelligence_spend WHERE kind='collection'")).rows[0])
         .toMatchObject({actual_micros:'11000',reserved_micros:'11000'});
     });
     it('rechecks a delayed log on the same paid identity, keeping the earlier warning without reviewing the sibling twice',async()=>{
       const old=await state();
       const warning=mixedLog('Initial fetch failed (Facebook returned login wall for '+group+'); retrying, attempt 2/5');
       receiptLog.mockResolvedValueOnce(warning.split('Crawl finished.')[0]);
       const rows=returned();
       await emptyScan(1,mixedLog('Fetched both pages.'),[rows[0],rows[1]]);
       const h=(await workspace(owner)).health;
       expect(h).toMatchObject({latestCovered:1,schedulableGroups:1});
       expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
       expect(receiptLog.mock.calls).toEqual([['run10001'],['run10001']]);
       await runIntelligenceWorker();
       expect(fixture.qualify).toHaveBeenCalledTimes(1);
       expect(fixture.start).toHaveBeenCalledTimes(1);
     });
     it('retains settled costs and checkpoints when the same log is unavailable or incomplete',async()=>{
       const old=await state();
       receiptLog.mockRejectedValueOnce(Error('unavailable'));
       await emptyScan(1,mixedLog('Fetched both pages.').split('Crawl finished.')[0],returned());
       await runIntelligenceWorker();
       const h=(await workspace(owner)).health;
       expect(h).toMatchObject({latestCovered:0,schedulableGroups:0});
       expect(h.runs[0].error).toBe('provider_log_unverified');
       expect(h.groups.every(g=>g.logHold==='unverified')).toBe(true);
       expect(h.runs[0].groups.every(g=>g.coverage==='uncertain' && !g.accessIssue && g.held)).toBe(true);
       expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
       expect(receiptLog.mock.calls).toEqual([['run10001'],['run10001']]);
       expect((await workspace(owner)).used).toBeCloseTo(.011);
       expect(fixture.qualify).not.toHaveBeenCalled();
       expect(fixture.start).toHaveBeenCalledTimes(1);
       expect((await db.query('SELECT 1 FROM intelligence_opportunities')).rowCount).toBe(0);
     });
   });
   describe('owner reviewed additions',()=>{
     const revision=randomUUID(),newGroup={name:'New owners',url:group.replace('12345','98765'),previous:null,tier:'standard'};
     const prior=()=>({name:'Synthetic group',url:src.url,tier:'standard',previous:{id:src.id,provider:'run10001'}});
     const submit=(groups:unknown[],changes={})=>POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',
       headers:{origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify({
       operation:'authorizeGroups',groups,scope:'posts_and_permitted_comments',revision,reference:'Synthetic owner permission',publicAndAuthorized:true,
       approvePaidCollection:true,verifiedDistinct:true,until:new Date(Date.now()+86400000).toISOString(),...changes})}));
     beforeEach(async()=>{await db.query('UPDATE intelligence_settings SET expanded_budget=true,budget_revision=$1',[revision]);});
     it('rejects the entire list if even one grant is posts only',async()=>{
       expect((await submit([newGroup],{scope:'posts_only'})).status).toBe(400);
       expect((await submit([newGroup,{...newGroup,name:'Narrow',url:group.replace('12345','654321'),scope:'posts_only'}])).status).toBe(400);
       expect((await workspace(owner)).sources).toHaveLength(1);
       expect(fixture.start).not.toHaveBeenCalled();
     });
     async function expired(){
       await grant();await emptyScan();
       await db.query('UPDATE intelligence_run_sources SET empty_review=NULL,recovery_after=NULL,filtered_latest=NULL,empty_step=NULL');
       await source(owner,{id:src.id,name:'Synthetic group',url:src.url,enabled:false});
       receiptLog.mockReset();
     }
     it('rechecks only the bound named identity with the existing grant and one settled receipt',async()=>{
       await grant();
       await emptyScan(1,filteredLog('30317457767'));
       const named=group.replace('12345','officeforlawyers');
       // Simulate a previously unproven named group and immutable snapshot.
       const saved=(await db.query('UPDATE intelligence_sources SET url=$1 WHERE id=$2 RETURNING approved_until',[named,src.id])).rows[0];
       await db.query("UPDATE intelligence_runs SET source_snapshot=jsonb_set(source_snapshot,'{0,url}',to_jsonb($1::text))",[named]);
       const old=await state();
       const exact={...prior(),url:named,tier:'fast'};
       expect((await workspace(owner)).health.groups[0].emptyReview).toBe('unproven');
       receiptLog.mockResolvedValueOnce(filteredLog('30317457767'));
       expect((await submit([exact])).status).toBe(409);
       const limits={until:saved.approved_until.toISOString()};
       receiptLog.mockResolvedValueOnce(filteredLog('30317457767')+'\n'+new Date().toISOString()+' login wall for '+named);
       expect((await submit([exact],limits)).status).toBe(409);
       receiptLog.mockResolvedValueOnce(filteredLog('30317457767'));
       expect((await submit([exact],limits)).status).toBe(200);
       expect(await state()).toEqual(old);
       expect((await workspace(owner)).health).toMatchObject({authorizedGroups:1,latestCovered:0,schedulableGroups:1});
       expect((await submit([exact],limits)).status).toBe(409);
       expect(fixture.start).toHaveBeenCalledTimes(1);
     });
     it.each(['empty','covered','race','error','unassigned','wrong','login','unsettled','expired','not approved','different expiry','changed role'])('owner fresh window · %s',async kind=>{
       await expired();
       const until=new Date(Date.now()+86400000).toISOString();
       receiptLog.mockResolvedValueOnce(filteredLog());
       expect((await submit([prior()],{until})).status).toBe(200);
       const sibling=group.replace('12345','345678'),blocked=group.replace('12345','555555');
       for(const url of [sibling,blocked])await db.query(`INSERT INTO intelligence_sources
         (id,workspace_id,url,name,enabled,tier,approval_ref,approved_until,watch_opened_at,next_due_at)
         VALUES($1,$2,$3,$4,true,'standard','synthetic',now()+interval '10 hours',now(),now())`,
         [randomUUID(),ws,url,url===sibling?'Active':'Blocked']);
       const mixed=filteredLog().replace('1/1','3/3').replace('count: 0','count: 1')
         .replace('[MAIN] zeroReason=filtered_out','✓ 1 row(s) delivered.')
         .replace(/^(.*?\n)/,'$1'+new Date().toISOString()+' [GROUP_FEED] Group page request failed (primary login wall for '+blocked+'); retrying\n');
       await emptyScan(2,mixed,[{...story(),inputUrl:sibling,url:sibling+'posts/992/'}]);
       const delta="interval '4 hours'";
       await db.query(`UPDATE intelligence_runs SET created_at=created_at-${delta}`);
       await db.query(`UPDATE intelligence_run_sources SET recovery_after=recovery_after-${delta},since_at=since_at-${delta}`);
       await db.query(`UPDATE intelligence_sources SET last_dispatch_at=last_dispatch_at-${delta},watch_opened_at=watch_opened_at-${delta}`);
       await db.query(`UPDATE intelligence_settings SET pilot_reviewed_at=pilot_reviewed_at-${delta}`);
       const old=await state(),log=mixed.replace(/^(\S+Z) /gm,(_,t)=>new Date(Date.parse(t)-4*3600000).toISOString()+' ');
       const groupRow={...prior(),previous:{id:src.id,provider:'run10002'}};
       if(kind==='unsettled')await db.query("UPDATE intelligence_spend SET actual_micros=NULL WHERE kind='collection'");
       if(kind==='expired')await db.query("UPDATE intelligence_sources SET approved_until=now()-interval '1 second' WHERE id=$1",[src.id]);
       if(kind==='changed role')fixture.context=member;
       const payload={freshOnly:kind!=='not approved'?true:undefined,until:kind==='different expiry'?new Date().toISOString():until};
       receiptLog.mockReset().mockResolvedValue(kind==='login'?log.replaceAll(blocked,group):
         kind==='wrong'?log.replace('Group 12345:','Group 88218:'):
         kind==='unassigned'?log.replaceAll(blocked,'unknown'):
         kind==='error'?log.replace('Crawl finished.','error decoding response body for url /api/graphql/; retrying'):log);
       const ok=['empty','covered','race'].includes(kind);
       const submitFresh=()=>submit([groupRow],payload);
       const result=await Promise.all(kind==='race'?[submitFresh(),submitFresh()]:[submitFresh()]);
       expect(result.map(r=>r.status).sort()).toEqual(kind==='race'?[200,409]:[ok?200:kind==='changed role'?403:409]);
       fixture.context=owner;
       expect(await state()).toEqual(old);
       expect(fixture.start).toHaveBeenCalledTimes(2);
       const health=async()=>(await (await GET(new Request('http://localhost:3100/api/intelligence'))).json()).health;
       expect(await health()).toMatchObject({latestCovered:1,schedulableGroups:ok?2:1});
       expect((await db.query("SELECT id FROM audit_logs WHERE action='intelligence.fresh_window'")).rowCount).toBe(ok?1:0);
       if(!ok)return;
       expect((await submitFresh()).status).toBe(409);
       receiptLog.mockReset();
       if(kind==='covered')await emptyScan(3,filteredLog().split('\n').filter(l=>!l.includes('fetched')).join('\n')
         .replace('count: 0','count: 1').replace('[MAIN] zeroReason=filtered_out','✓ 1 row(s) delivered.'),[story()]);
       else await emptyScan(3);
       await runIntelligenceWorker();
       expect(fixture.start).toHaveBeenCalledTimes(3);
       expect(await health()).toMatchObject({latestCovered:kind==='covered'?2:1,schedulableGroups:kind==='covered'?2:1});
       if(kind==='empty')expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
     });
     it('preserves a gap and grants only one prospective check after a verified renewal',async()=>{
       await expired();
       const old=await state();
       receiptLog.mockResolvedValueOnce(filteredLog());
       expect((await submit([prior()])).status).toBe(200);
       expect(await state()).toEqual(old);
       expect((await workspace(owner)).health).toMatchObject({authorizedGroups:1,schedulableGroups:1,latestCovered:0});
       expect(fixture.start).toHaveBeenCalledTimes(1);
       await emptyScan(2);
       expect(fixture.start).toHaveBeenCalledTimes(2);
       expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
       expect((await workspace(owner)).health).toMatchObject({schedulableGroups:0,latestCovered:0});
       expect((await submit([prior()])).status).toBe(409);
     });
     it('resumes ordinary scheduling only when the prospective window was actually covered',async()=>{
       await expired();
       receiptLog.mockResolvedValueOnce(filteredLog());
       expect((await submit([prior()])).status).toBe(200);
       await emptyScan(2,filteredLog().split('\n').filter(l=>!l.includes('fetched')).join('\n')
         .replace('count: 0','count: 1').replace('[MAIN] zeroReason=filtered_out','✓ 1 row(s) delivered.'),[story()]);
       const h=(await workspace(owner)).health;
       expect(h).toMatchObject({authorizedGroups:1,latestCovered:1,schedulableGroups:1});
       expect(h.groups[0]).toMatchObject({held:false,gaps:expect.any(Number)});
       expect(h.groups[0].gaps).toBeGreaterThan(0);
       expect(fixture.start).toHaveBeenCalledTimes(2);
     });
     it('rejects login warnings, unknown charges and conflicting aliases without partial grants',async()=>{
       await expired();
       receiptLog.mockResolvedValueOnce(filteredLog()+'\n'+new Date().toISOString()+' login wall');
       expect((await submit([newGroup,prior()])).status).toBe(409);
       receiptLog.mockResolvedValueOnce(filteredLog('87654'));
       expect((await submit([newGroup,prior()])).status).toBe(409);
       await db.query("UPDATE intelligence_spend SET actual_micros=NULL WHERE kind='collection'");
       expect((await submit([prior()])).status).toBe(409);
       expect((await workspace(owner)).sources).toHaveLength(1);
       expect(fixture.start).toHaveBeenCalledTimes(1);
     });
     it('validates the owner, approval, limits and atomic duplicate handling at the route',async()=>{
       fixture.context=member;expect((await submit([newGroup])).status).toBe(403);fixture.context=owner;
       expect((await submit([newGroup],{approvePaidCollection:false})).status).toBe(400);
       expect((await submit([newGroup],{revision:randomUUID()})).status).toBe(409);
       expect((await submit([newGroup,{...newGroup,url:src.url,name:'Different'}])).status).toBe(409);
       expect((await submit([{...newGroup,url:group.replace('12345','30317457767')}])).status).toBe(409);
       const groups=Array.from({length:20},(_,i)=>({...newGroup,name:'Fictional '+i,url:group.replace('12345',String(90000+i))}));
       expect((await submit([...groups,newGroup])).status).toBe(400);
       const results=await Promise.all([submit(groups),submit(groups)]);
       expect(results.map(r=>r.status).sort()).toEqual([200,409]);
       expect((await workspace(owner)).sources).toHaveLength(21);
       expect((await workspace(owner)).health.authorizedGroups).toBe(20);
       expect(fixture.start).not.toHaveBeenCalled();
     });
   });
   it.each(['photo','unknown','denied','orphan'])('isolates a %s in a mixed filtered batch without treating unproven rejection as a photo',async kind=>{
     await grant();
     const extra=async(slug:string)=>{
       const url=group.replace('12345',slug);
       await db.query(`INSERT INTO intelligence_sources
         (id,workspace_id,url,name,enabled,tier,approval_ref,approved_until,watch_opened_at,next_due_at)
         VALUES($1,$2,$3,$4,true,'fast','synthetic',now()+interval '4 hours',now(),now())`,
         [randomUUID(),ws,url,slug]);
       return url;
     };
     const a=await extra('23456'),b=await extra('34567');
     await emptyScan(1,filteredLog().replace('1/1','3/3').replace('count: 0','count: 2')
       .replace('[MAIN] zeroReason=filtered_out','✓ 2 row(s) delivered.'),[
       kind==='orphan'?{}:{...photo(),inputUrl:a,url:a+'posts/997/',
         ...(kind==='unknown'?{photoCount:0}:kind==='denied'?{errorMessage:'Login wall'}:{})},
       {...story(),inputUrl:b,url:b+'posts/998/'},
     ]);
     const h=(await workspace(owner)).health;
     if(kind==='orphan'){
       expect(h.groups.every(g=>g.held && !g.recoveryAt)).toBe(true);
       expect(receiptLog).toHaveBeenCalledTimes(1);
       return;
     }
     expect(h.runs[0].error).toBe('some_rows_rejected');
     expect(h.groups.find(g=>g.name==='34567')).toMatchObject({coverage:'covered',held:false});
     expect(h.groups.find(g=>g.name==='23456')).toMatchObject({coverage:'invalid',held:true});
     expect(h.groups.find(g=>g.id===src.id)).toMatchObject({coverage:'empty',held:true,emptyReview:kind==='photo'?'filtered':null});
     expect(fixture.start).toHaveBeenCalledTimes(1);
     expect(fixture.qualify).toHaveBeenCalledTimes(1);
   });
   it('defers a positively identified filtered empty without claiming quiet or coverage',async()=>{
     const ordinary=vi.spyOn(holiday,'holidayActive').mockReturnValue('false');
     try {
     await grant();
     const old=await state();
     await emptyScan();
     const row=(await workspace(owner)).health.runs[0].groups[0];
     expect(row).toMatchObject({coverage:'empty',quiet:false,held:true,returned:0});
     expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
     expect(row.recoveryAfter).toBeTruthy();
     expect(receiptLog).toHaveBeenCalledWith('run10001');
     const get=async()=>await (await GET(new Request('http://localhost:3100/api/intelligence'))).json();
     expect((await get()).health).toMatchObject({authorizedGroups:1,schedulableGroups:1,latestCovered:0});
     expect(Date.parse(row.recoveryAfter!)).toBeGreaterThan(Date.now()+59*60000);
     await runIntelligenceWorker();
     expect(fixture.start).toHaveBeenCalledTimes(1);
     await recoverDue();
     await emptyScan(2);
     const second=(await get()).health.runs[0].groups[0];
     expect(second).toMatchObject({coverage:'empty',recovery:true,held:true,quiet:false});
     expect(Date.parse(second.recoveryAfter)).toBeGreaterThan(Date.now()+179*60000);
     await recoverDue();
     await emptyScan(3);
     await recoverDue();
     await runIntelligenceWorker();
     expect(fixture.start).toHaveBeenCalledTimes(3);
     expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
     expect((await get()).health).toMatchObject({authorizedGroups:1,schedulableGroups:0,latestCovered:0,
       groups:[{held:true,emptyReview:'exhausted',recoveryAt:null}]});
     expect((await workspace(owner)).used).toBeCloseTo(.024);
     expect(fixture.qualify).not.toHaveBeenCalled();
     expect(fixture.sms).not.toHaveBeenCalled();
     } finally { ordinary.mockRestore(); }
   });
   describe('holiday filtered recovery',()=>{
     beforeEach(async()=>{
       vi.spyOn(holiday,'holidayActive').mockReturnValue('true');
       vi.spyOn(holiday,'holidayPeriod').mockReturnValue({start:new Date(Date.now()-3600000).toISOString(),
         review:new Date(Date.now()+86400000).toISOString()});
       await grant();
     });
     afterEach(()=>vi.restoreAllMocks());
     const dashboard=async()=>(await (await GET(new Request('http://localhost:3100/api/intelligence'))).json()).health;
     it.each(['clean','budget','login','rate','missing log','truncated','warning','wrong group','wrong run',
       'different timing','unsettled','revoked','stale','race'])('timing incident · %s',async mode=>{
       await emptyScan();
       const prior=await state();
       // Reconstruct the original classifier's decision on a synthetic settled empty.
       await db.query(`UPDATE intelligence_run_sources SET access_issue=true,empty_review='access',
         filtered_latest=NULL,recovery_after=NULL,empty_step=NULL,cadence_minutes=180`);
       await db.query("UPDATE intelligence_sources SET tier='standard',next_due_at=last_dispatch_at+interval '180 minutes'");
       const time=new Date().toISOString(),old=new Date(Date.now()-12*3600000).toISOString();
       const ref={url:group,runHash:createHash('sha256').update(mode==='wrong run'?'run10002':'run10001').digest('hex'),
         start:new Date(Date.now()-60000),end:new Date(Date.now()+60000),timing:time,sample:time,first:old,latest:old,hours:1};
       vi.spyOn(incident,'timingIncident').mockReturnValue(ref);
       const parts=filteredLog().replaceAll(/\S+Z \[/g,time+' [').replace(/covering .*?, but/,'covering '+old+' → '+old+', but').split('\n');
       parts.splice(1,0,time+' [GROUP_FEED] Page payload length: 492653 (Processing: 1) fetched in 429 ms');
       if(mode==='login')parts.push(time+' Facebook returned login wall for '+group);
       if(mode==='rate')parts.push(time+' HTTP 429');
       if(mode==='truncated')parts.pop();
       if(mode==='warning')parts.push(time+' WARN incomplete');
       if(mode==='wrong group')parts.push(time+' fetching https://www.facebook.com/groups/666777/');
       if(mode==='different timing')parts[1]=parts[1].replace('429 ms','428 ms');
       if(mode==='unsettled')await db.query("UPDATE intelligence_spend SET actual_micros=NULL");
       if(mode==='revoked')await db.query("UPDATE intelligence_sources SET enabled=false,approval_ref=NULL,approved_until=NULL");
       if(mode==='stale')ref.end=new Date(Date.now()-5*3600000);
       receiptLog.mockClear().mockImplementation(async()=>{
         if(mode==='race')await db.query("UPDATE intelligence_sources SET approved_until=now()-interval '1 minute'");
         return mode==='missing log'?null:parts.join('\n');
       });
       await Promise.all([runIntelligenceWorker(),runIntelligenceWorker()]);
       await runIntelligenceWorker();
       const ok=mode==='clean'||mode==='budget';
       const h=await dashboard();
       expect(h).toMatchObject({latestCovered:0,schedulableGroups:ok?1:0});
       expect(await state()).toMatchObject({checkpoint_at:prior.checkpoint_at,coverage_hold:prior.coverage_hold});
       const row=(await db.query(`SELECT x.*,r.created_at FROM intelligence_run_sources x JOIN intelligence_runs r ON r.id=x.run_id`)).rows[0];
       expect(row).toMatchObject({coverage:'empty',access_issue:!ok,empty_review:ok?'filtered':'access'});
       if(ok){
         expect(+row.recovery_after- +row.created_at).toBe(180*60000);
         expect(h.groups[0]).toMatchObject({held:true,emptyReview:'filtered',recoveryAt:expect.any(String)});
         const audit=await db.query("SELECT metadata FROM audit_logs WHERE action='intelligence.timing_review'");
         expect(audit.rows).toEqual([{metadata:expect.objectContaining({decision:'filtered',elapsedMs:429,
           previous:expect.objectContaining({access_issue:true,empty_review:'access'})})}]);
         expect((await db.query('SELECT actual_micros FROM intelligence_spend')).rows.map(r=>Number(r.actual_micros))).toEqual([8000]);
       }else expect(row.recovery_after).toBeNull();
       if(mode==='budget'){
         await db.query("UPDATE intelligence_settings SET monthly_limit_micros=8000");
         await recoverDue();
         await runIntelligenceWorker();
       }
       expect(fixture.start).toHaveBeenCalledTimes(1);
       expect(fixture.qualify).not.toHaveBeenCalled();
     });
     const secondUrl=group.replace('12345','789123');
     const openingLog=()=>{
       const base=filteredLog().split('\n'),time=base[0].split(' ')[0];
       const feed=(line:string)=>time+' [GROUP_FEED] '+line;
       const cause='(Request timeout (45000 ms) exceeded. (TimeoutException(Some(45000))))';
       const pages=(id:string)=>[...Array.from({length:5},(_,n)=>[
         feed('fetching page for '+id+' with cursor: '+(n?'fictional'+n:'null')),
         feed('Page parsed into 4 lines'),...Array(3).fill(feed('Skipping post older than 1 hour')),
       ]).flat(),feed('Hit 5 consecutive pages outside the requested window (newer than 1 hour). Stopping pagination.')];
       return [base[0],feed('Opening '+group),feed('Opening '+secondUrl),
         feed('Group page loaded (attempt 1/5)'),feed('Read the group page for '+group+'.'),
         ...pages('12345'),base[1],
         feed('Group page request failed '+cause+'; retrying '+secondUrl),
         feed('Group page retry also failed '+cause+' for '+secondUrl),
         feed('Initial fetch failed '+cause+'; retrying, attempt 2/5'),
         feed('Group page loaded (attempt 2/5)'),feed('Read the group page for '+secondUrl+'.'),
         ...pages('789123'),base[1].replace('12345:', '789123:'),
         ...base.slice(2)].join('\n').replace('1/1','2/2');
     };
     const singleOpeningLog=()=>{
       const pair=openingLog().split('\n');
       const i=pair.findIndex(l=>l.includes('Group page request failed'));
       return [pair[0],pair[2],...pair.slice(i)].join('\n').replaceAll('789123','12345').replace('2/2','1/1');
     };
     it.each(['before','login','outside holiday'])('single resolved opening stays held · %s',async mode=>{
       vi.spyOn(opening,'singleOpeningFrom').mockReturnValue(new Date(Date.now()+(mode==='before'?60000:-60000)));
       if(mode==='outside holiday')vi.spyOn(holiday,'holidayActive').mockReturnValue('false');
       const log=singleOpeningLog()+(mode==='login'?'\n'+new Date().toISOString()+' login wall for '+group:'');
       await emptyScan(1,log,[],true);
       expect(await dashboard()).toMatchObject({latestCovered:0,schedulableGroups:0});
       expect((await db.query('SELECT access_issue,recovery_after FROM intelligence_run_sources')).rows)
         .toEqual([{access_issue:mode==='login',recovery_after:null}]);
       expect(fixture.start).toHaveBeenCalledTimes(1);
       expect(fixture.qualify).not.toHaveBeenCalled();
     });
     describe('regular watch',()=>{
       beforeEach(async()=>{
         vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','true');
         vi.mocked(holiday.holidayActive).mockReturnValue('false');
         vi.spyOn(trailing,'comparisonWindow').mockReturnValue(false);
         vi.spyOn(opening,'singleOpeningFrom').mockReturnValue(new Date(Date.now()-60000));
         await db.query("UPDATE intelligence_settings SET expanded_budget=true,budget_revision=$1",[randomUUID()]);
       });
       afterEach(()=>vi.stubEnv('LEAD_INTELLIGENCE_SECOND_BATCH','false'));
       describe('TheDoor cutover',()=>{
         beforeEach(()=>{vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','thedoor')});
         afterEach(()=>{vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','')});
         const permit=async()=>POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',
           headers:{origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify({
             operation:'authorizeSource',scope:doorScope,id:src.id,url:src.url,tier:'standard',reference:'Synthetic verified production rights for actor metadata',
             publicAndAuthorized:true,approvePaidCollection:true,until:new Date(Date.now()+3600000).toISOString()
           })}));
         it.each(['older','access','invalid','spent','expired','unpaid','one-off','identity'] as const)
         ('preserves only a currently scheduled and proved older-only appointment on switch (%s)',async mode=>{
           vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','');
           await grant();await emptyScan();
           const prior=await state();
           const appointment=(await db.query('SELECT next_due_at FROM intelligence_sources')).rows[0].next_due_at;
           expect((await workspace(owner)).health.schedulableGroups).toBe(1);
           if(mode==='access')await db.query("UPDATE intelligence_run_sources SET access_issue=true,recovery_after=NULL");
           if(mode==='invalid')await db.query("UPDATE intelligence_run_sources SET coverage='invalid',rejected=1,photo_ids=ARRAY['123'],returned=1,empty_review=NULL");
           if(mode==='spent')await db.query("UPDATE intelligence_sources SET last_dispatch_at=now()");
           if(mode==='expired')await db.query("UPDATE intelligence_sources SET approved_until=now()");
           if(mode==='unpaid')await db.query("UPDATE intelligence_spend SET actual_micros=NULL");
           if(mode==='one-off')await db.query("UPDATE intelligence_sources SET watch_opened_at=next_due_at");
           if(mode==='identity')await db.query("UPDATE intelligence_runs SET source_snapshot=jsonb_set(source_snapshot,'{0,url}',to_jsonb('other'::text))");
           vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','thedoor');
           expect((await permit()).status).toBe(mode==='older'?200:409);
           expect((await workspace(owner)).health.schedulableGroups).toBe(mode==='older'?1:0);
           await runIntelligenceWorker();
           expect(fixture.start).toHaveBeenCalledTimes(1);
           if(mode!=='older')return;
           expect((await db.query('SELECT next_due_at FROM intelligence_sources')).rows[0].next_due_at).toEqual(appointment);
           expect(await state()).toEqual(prior);
           await db.query(`UPDATE intelligence_runs SET created_at=created_at-interval '25 minutes',updated_at=updated_at-interval '25 minutes';
             UPDATE intelligence_sources SET watch_opened_at=watch_opened_at-interval '25 minutes',
              last_dispatch_at=last_dispatch_at-interval '25 minutes',next_due_at=now();
             UPDATE intelligence_run_sources SET recovery_after=now()-interval '1 second'`);
           const receipt={id:'switchRun1',defaultDatasetId:'switchData1',actId:doorId,buildId:doorBuild,status:'SUCCEEDED',
             startedAt:new Date(Date.now()-58000).toISOString(),finishedAt:new Date(Date.now()-40000).toISOString(),
             usageTotalUsd:.005,chargedEventCounts:{'apify-actor-start':1,result:0},eventUsage:{'apify-actor-start':{eventTotalUsd:.005}}};
           fixture.start.mockResolvedValueOnce(receipt);
           fixture.apify.mockResolvedValueOnce({data:receipt}).mockResolvedValueOnce({data:{id:'switchData1',actRunId:receipt.id,itemCount:0}})
             .mockResolvedValueOnce(dataset([]));
           receiptLog.mockResolvedValueOnce(['ACTOR: Pulling container image of build '+doorBuild+' from registry.',
             '[Group 1/1] Fictional (12345) fetched=12 in_timeframe=0 out_timeframe=12',
             'INFO [Status message]: Done: 0 posts from 0 of 1 links.'].map(l=>new Date().toISOString()+' '+l).join('\n'));
           await runIntelligenceWorker();await runIntelligenceWorker();
           expect(fixture.start).toHaveBeenCalledTimes(2);
           expect((await workspace(owner)).health).toMatchObject({schedulableGroups:1,latestCovered:0});
           expect((await state()).checkpoint_at).toEqual(prior.checkpoint_at);
           const row=(await db.query('SELECT recovery_of,gap_from,coverage FROM intelligence_run_sources WHERE recovery_of IS NOT NULL')).rows[0];
           expect(row).toMatchObject({recovery_of:prior.coverage_hold,gap_from:prior.checkpoint_at,coverage:'empty'});
         });
         it('keeps the next unpaid appointment only after audited release and independent TheDoor settlement',async()=>{
           vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','');
           await grant();await emptyScan();
           vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','thedoor');
           expect((await permit()).status).toBe(200);
           const old=await state();
           await db.query(`UPDATE intelligence_runs SET created_at=created_at-interval '55 minutes',updated_at=updated_at-interval '55 minutes';
             UPDATE intelligence_sources SET watch_opened_at=watch_opened_at-interval '55 minutes',thedoor_approved_at=now()-interval '40 minutes',
              last_dispatch_at=last_dispatch_at-interval '55 minutes',next_due_at=now();
             UPDATE intelligence_run_sources SET recovery_after=now()-interval '31 minutes'`);
           fixture.start.mockRejectedValueOnce(new ApifyError(403));
           await runIntelligenceWorker();
           const failed=(await db.query("SELECT * FROM intelligence_runs WHERE status='failed'")).rows[0];
           expect(failed).toMatchObject({provider_id:null,start_receipt:'http_403'});
           await db.query(`UPDATE intelligence_runs SET created_at=created_at-interval '30 minutes',updated_at=updated_at-interval '30 minutes' WHERE status='failed';
             UPDATE intelligence_sources SET last_dispatch_at=last_dispatch_at-interval '30 minutes',next_due_at=now()-interval '5 minutes'`);
           expect((await POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',
             headers:{origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify({
               operation:'resumeProvider',expectedBlock:'apify_forbidden',billingConfirmed:true})})) ).status).toBe(200);
           await runIntelligenceWorker();
           expect(fixture.start).toHaveBeenCalledTimes(2);
           const otherId=randomUUID();
           await db.query(`INSERT INTO intelligence_sources
             (id,workspace_id,url,name,enabled,approval_ref,approved_until,watch_opened_at,thedoor_approved_at,next_due_at)
             VALUES($1,$2,$3,'Control',true,'control',now()+interval '1 hour',now(),now(),now())`,[otherId,ws,group.replace('12345','99888')]);
           const clean=(id:string,gid:string)=>{
             const receipt={id,defaultDatasetId:id+'Data',actId:doorId,buildId:doorBuild,status:'SUCCEEDED',
               startedAt:new Date(Date.now()-58000).toISOString(),finishedAt:new Date(Date.now()-40000).toISOString(),
               usageTotalUsd:.005,chargedEventCounts:{'apify-actor-start':1,result:0},eventUsage:{'apify-actor-start':{eventTotalUsd:.005}}};
             fixture.start.mockResolvedValueOnce(receipt);
             fixture.apify.mockResolvedValueOnce({data:receipt}).mockResolvedValueOnce({data:{id:receipt.defaultDatasetId,actRunId:id,itemCount:0}}).mockResolvedValueOnce(dataset([]));
             receiptLog.mockResolvedValueOnce(['ACTOR: Pulling container image of build '+doorBuild+' from registry.',
               '[Group 1/1] Fictional ('+gid+') fetched=12 in_timeframe=0 out_timeframe=12',
               'INFO [Status message]: Done: 0 posts from 0 of 1 links.'].map(l=>new Date().toISOString()+' '+l).join('\n'));
           };
           clean('cleanActor1','99888');
           const tick=await runIntelligenceWorker();
           expect((await workspace(owner)).health.schedulableGroups).toBe(2);
           for(const sql of ["UPDATE intelligence_runs SET provider_id='maybePaid' WHERE status='failed'",
             "UPDATE intelligence_spend SET reserved_micros=1 WHERE actual_micros=0",
             "UPDATE intelligence_run_sources SET access_issue=true WHERE run_id IN (SELECT id FROM intelligence_runs WHERE status='failed')",
             "UPDATE intelligence_runs SET source_snapshot='[]' WHERE status='failed'",
             "UPDATE audit_logs SET action='unrelated' WHERE action='intelligence.provider_resumed'"]){
             const reset=await db.query(sql+' RETURNING 1');
             expect(reset.rowCount).toBe(1);
             expect((await workspace(owner)).health.schedulableGroups).toBe(1);
             await db.query("UPDATE intelligence_spend SET reserved_micros=0 WHERE actual_micros=0;UPDATE audit_logs SET action='intelligence.provider_resumed' WHERE action='unrelated'");
             await db.query("UPDATE intelligence_runs SET provider_id=NULL,source_snapshot=$1::jsonb WHERE status='failed'",[JSON.stringify(failed.source_snapshot)]);
             await db.query("UPDATE intelligence_run_sources SET access_issue=false WHERE run_id=$1",[failed.id]);
           }
           clean('cleanActor2','12345');
           expect(tick.firstBatch).toBeTruthy();
           await runIntelligenceWorker(undefined,tick.firstBatch);
           await runIntelligenceWorker(undefined,tick.firstBatch);
           expect(fixture.start).toHaveBeenCalledTimes(4);
           expect((await workspace(owner)).health).toMatchObject({schedulableGroups:2,latestCovered:0});
           expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
           expect((await db.query("SELECT coverage FROM intelligence_run_sources WHERE recovery_of=$1",[failed.id])).rows).toEqual([{coverage:'empty'}]);
         });
         it('leaves legacy grants, records and holds intact without transferring them to TheDoor',async()=>{
           await db.query("UPDATE intelligence_sources SET enabled=true,approval_ref='Legacy',approved_until=now()+interval '1 hour',next_due_at=now()");
           expect((await grant()).status).toBe(400);
           expect((await workspace(owner)).health.authorizedGroups).toBe(0);
           await runIntelligenceWorker();
           expect(fixture.start).not.toHaveBeenCalled();
           expect((await db.query('SELECT approval_ref FROM intelligence_sources')).rows[0].approval_ref).toBe('Legacy');
           expect((await permit()).status).toBe(200);
           expect((await workspace(owner)).health.authorizedGroups).toBe(1);
         });
         it.each(['mixed','all blank','login','wrong group','privacy','identity','bad time','blank duplicate','known blank','settled','expired','changed','unpaid','changed receipt','late access'] as const)
         ('TheDoor mixed text keeps only verifiable appointments (%s)',async mode=>{
           expect((await permit()).status).toBe(200);
           await db.query("UPDATE intelligence_sources SET checkpoint_at=now()-interval '26 minutes',thedoor_approved_at=now()-interval '45 minutes',watch_opened_at=now()-interval '45 minutes'");
           const old=await state(),time=Math.floor(Date.now()/1000)*1000-120000;
           const rows=Array.from({length:8},(_,i)=>{
             const id=String(500+i),t=time-i*1000;
             return {group_url:group,post_url:group+'permalink/'+id+'/',post_id:id,
               text:mode==='all blank'||i===2||i===5?null:raw.text+' '+i,creation_time:new Date(t).toUTCString(),
               creation_timestamp:t,topComment:null,photo_count:0};
           });
           if(mode==='wrong group')rows[2].group_url=group.replace('12345','67890');
           if(mode==='identity')rows[2].post_id='10000';
           if(mode==='privacy')Object.assign(rows[2],{visibility:'private'});
           if(mode==='bad time')rows[2].creation_timestamp+=1;
           if(mode==='blank duplicate')rows[2]={...rows[1],text:null};
           const prior=mode==='known blank'?2:7;
           await importPost(ws,src,{...raw,url:group+'posts/'+(500+prior)+'/',text:raw.text+' '+prior,
             time:new Date(time-prior*1000).toISOString(),timeSource:'story'});
           await db.query("UPDATE intelligence_opportunities SET status='dismissed',qualification_status='completed'");
           const receipt={id:'doorRun01',defaultDatasetId:'doorData01',actId:doorId,status:'SUCCEEDED',
             startedAt:new Date(Date.now()-58000).toISOString(),finishedAt:new Date(Date.now()-40000).toISOString(),
             buildId:doorBuild,usageTotalUsd:.017,chargedEventCounts:{'apify-actor-start':1,result:8},
             eventUsage:{'apify-actor-start':{eventTotalUsd:.005},result:{eventTotalUsd:.012}}};
           fixture.start.mockResolvedValue(receipt);
           fixture.apify.mockImplementation(async(path:string)=>{
             if(path==='actor-runs/doorRun01')return {data:receipt};
             if(path==='datasets/doorData01')return {data:{id:'doorData01',actRunId:'doorRun01',itemCount:8}};
             if(path.startsWith('datasets/doorData01/items?'))return dataset(rows);
             throw Error('unexpected read');
           });
           receiptLog.mockResolvedValue(['ACTOR: Pulling container image of build '+doorBuild+' from registry.',
             ...(mode==='login'?['[Group 1/1] Fictional (12345) login required']:[]),
             '[Group 1/1] Fictional (12345) fetched=18 in_timeframe=8 out_timeframe=10',
             'INFO  [Status message]: Done: 8 posts from 1 link.'].map(l=>new Date().toISOString()+' '+l).join('\n'));
           await runIntelligenceWorker();
           await runIntelligenceWorker();
           const x=(await db.query('SELECT * FROM intelligence_run_sources')).rows[0];
           expect(x.coverage).not.toBe('covered');
           expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
           if(mode==='mixed'){
             expect(x).toMatchObject({returned:8,new_posts:5,duplicate_posts:1,missing_text:2,rejected:2});
             expect((await db.query("SELECT 1 FROM intelligence_opportunities WHERE canonical_post_id IN ('502','505')")).rowCount).toBe(0);
           }
           const historical=['settled','expired','changed','unpaid','changed receipt','late access'].includes(mode);
           if(historical){
             const check=vi.spyOn(doorModule,'mixedTextIncident').mockReturnValue({
               until:Date.now()+60000,hash:createHash('sha256').update(receipt.id).digest('hex')});
             try{
               // Recreate the previous importer state with its paid receipt
               // and all six already imported records, then tick twice.
               await db.query("UPDATE intelligence_sources SET coverage_hold=(SELECT id FROM intelligence_runs),restart_since=NULL");
               if(mode==='expired')await db.query("UPDATE intelligence_sources SET approved_until=now()-interval '1 minute'");
               if(mode==='changed')await db.query("UPDATE intelligence_sources SET thedoor_approved_at=now()");
               if(mode==='unpaid')await db.query('UPDATE intelligence_spend SET actual_micros=NULL WHERE kind=\'collection\'');
               if(mode==='changed receipt')rows[0].text='edited';
               if(mode==='late access')receiptLog.mockResolvedValue('login required');
               const starts=fixture.start.mock.calls.length,reads=receiptLog.mock.calls.length;
               await runIntelligenceWorker();await runIntelligenceWorker();
               expect(fixture.start.mock.calls.length).toBe(starts);
               expect(receiptLog.mock.calls.length-reads).toBe(['expired','changed','unpaid'].includes(mode)?0:1);
               expect((await db.query("SELECT count(*)::int n FROM intelligence_spend WHERE kind='collection'")).rows[0].n).toBe(1);
               expect((await db.query('SELECT count(*)::int n FROM intelligence_opportunities')).rows[0].n).toBe(6);
               expect(!!(await state()).coverage_hold).toBe(mode!=='settled');
               expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
             }finally{check.mockRestore()}
           }
           expect((await workspace(owner)).health).toMatchObject({schedulableGroups:['mixed','settled'].includes(mode)?1:0,latestCovered:0});
           expect(fixture.start).toHaveBeenCalledTimes(1);
           expect(fixture.sms).not.toHaveBeenCalled();
           if(mode==='mixed'||mode==='settled'){
             const prior=await state();
             expect(prior.restart_since).toEqual(prior.last_dispatch_at);
             // Advance a full slot, retaining the actual replay guard.
             await db.query(`UPDATE intelligence_runs SET created_at=created_at-interval '25 minutes';
               UPDATE intelligence_sources SET last_dispatch_at=last_dispatch_at-interval '25 minutes',
                 restart_since=restart_since-interval '25 minutes',next_due_at=now()`);
             fixture.start.mockRejectedValueOnce(Error('synthetic stop'));
             await runIntelligenceWorker();
             const next=(await db.query('SELECT gap_from,since_at FROM intelligence_run_sources WHERE run_id<>$1',[x.run_id])).rows[0];
             expect(next.gap_from).toEqual(old.checkpoint_at);
             expect(next.since_at).toEqual(new Date(+prior.restart_since-25*60000));
             expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
           }
         });
         it.each(['older','valid','login','unexpected comments','unknown start','wrong actor','uncertain price','notice','notice padded','notice denied','notice expired','notice changed'] as const)
         ('uses only the exact authorized TheDoor receipt and preserves gaps on %s',async mode=>{
           expect((await permit()).status).toBe(200);
           await db.query("UPDATE intelligence_sources SET thedoor_approved_at=now()-interval '10 minutes',watch_opened_at=now()-interval '10 minutes'");
           const old=await state(),time=Math.floor(Date.now()/1000)*1000-120000;
           const rows=mode==='older'?[]:[{group_url:group,post_url:group+'permalink/777/',post_id:'777',
             text:raw.text,creation_time:new Date(time).toUTCString(),creation_timestamp:time,
             user_url:'fictional-profile',user_name:'Fictional',media:[{url:'not-for-import'}],
             topComment:mode==='unexpected comments'?{text:'out of scope'}:null}];
           const n=rows.length;
           const receipt={id:'doorRun01',defaultDatasetId:'doorData01',actId:mode==='wrong actor'?'k2EGGSGLdqsrWoS6q':doorId,
             status:'SUCCEEDED',startedAt:new Date(Date.now()-58000).toISOString(),finishedAt:new Date(Date.now()-40000).toISOString(),
             buildId:doorBuild,usageTotalUsd:mode==='uncertain price'?null:n?.0065:.005,
             chargedEventCounts:{'apify-actor-start':1,result:n},eventUsage:{'apify-actor-start':{eventTotalUsd:.005},result:{eventTotalUsd:n*.0015}}};
           fixture.start.mockResolvedValue(receipt);
           if(mode==='unknown start')fixture.start.mockRejectedValue(new Error('lost response'));
           fixture.apify.mockImplementation(async(path:string)=>{
             if(path==='actor-runs/doorRun01')return {data:receipt};
             if(path==='datasets/doorData01')return {data:{id:'doorData01',actRunId:'doorRun01',itemCount:n}};
             if(path.startsWith('datasets/doorData01/items?'))return dataset(rows);
             throw Error('unexpected read');
           });
           receiptLog.mockResolvedValue(['ACTOR: Pulling container image of build '+doorBuild+' from registry.',
             ...(mode.startsWith('notice')?['ACTOR: Running in restricted permission mode set by the token. Things may break!']:[]),
             ...(mode==='login'||mode==='notice denied'?['[Group 1/1] Fictional (12345) login required']:[]),
             '[Group 1/1] Fictional (12345) fetched=12 in_timeframe='+n+' out_timeframe='+(12-n),
             'INFO [Status message]: Done: '+n+' posts from '+n+' of 1 links.'].map(l=>new Date().toISOString()+' '+l).join('\n'));
           if(mode.startsWith('notice')) {
             receiptLog.mockResolvedValueOnce('').mockResolvedValueOnce('');
             await runIntelligenceWorker();
             expect((await db.query('SELECT error_code FROM intelligence_runs')).rows[0].error_code).toBe('provider_log_unverified');
             expect((await state()).coverage_hold).toBeTruthy();
             if(mode==='notice padded'||mode==='notice denied'){
               // The earlier uncolored parser checked the same paid result but imported nothing.
               await db.query("UPDATE intelligence_runs SET history_checked_at=now()");
               if(mode==='notice padded')receiptLog.mockResolvedValue([
                 '\x1b[33mACTOR: \x1b[39mPulling container image of build '+doorBuild+' from registry.',
                 '\x1b[33mACTOR: \x1b[39mRunning in restricted permission mode set by the token. Things may break!',
                 '[Group 1/1] Fictional (12345) fetched=12 in_timeframe=1 out_timeframe=11',
                 '\x1b[32mINFO\x1b[39m  [Status message]: Done: 1 post from 1 link.'
               ].map(l=>new Date().toISOString()+' '+l).join('\n'));
             }
             if(mode==='notice expired')await db.query("UPDATE intelligence_sources SET approved_until=now()-interval '1 second'");
             if(mode==='notice changed')await db.query("UPDATE intelligence_sources SET url=replace(url,'12345','98765')");
           }
           await runIntelligenceWorker();await runIntelligenceWorker();
           if(mode.startsWith('notice')){
             expect((await db.query("SELECT 1 FROM audit_logs WHERE action='intelligence.credential_notice_review'")).rowCount).toBe(['notice','notice padded'].includes(mode)?1:0);
             expect((await db.query("SELECT 1 FROM intelligence_spend WHERE kind='collection'")).rowCount).toBe(1);
             expect(receiptLog.mock.calls.length).toBe(['notice','notice padded','notice denied'].includes(mode)?3:2);
           }
           expect(fixture.start).toHaveBeenCalledTimes(1);
           expect(fixture.start).toHaveBeenCalledWith([group],expect.objectContaining({holdMicros:30500,hours:1,depth:16}));
           const run=(await db.query('SELECT status,source_snapshot,error_code FROM intelligence_runs')).rows[0];
           expect(run.source_snapshot[0].scope).toBe(doorScope);
           if(['unknown start','wrong actor','uncertain price'].includes(mode)){
             expect(run.status).toBe(mode==='uncertain price'?'running':'unknown');
             expect((await workspace(owner)).pending).toBe(.0305);
           }else{
             expect(run.status).toBe('completed');
             expect(Number((await db.query("SELECT actual_micros FROM intelligence_spend WHERE id=(SELECT spend_id FROM intelligence_runs)")).rows[0].actual_micros)).toBe(5000+n*1500);
             expect((await workspace(owner)).health.schedulableGroups).toBe(['valid','older','notice','notice padded'].includes(mode)?1:0);
             expect(!!(await state()).coverage_hold).toBe(!['valid','older','notice','notice padded'].includes(mode));
             if(mode==='older')expect((await db.query('SELECT coverage FROM intelligence_run_sources')).rows[0].coverage).toBe('empty');
           }
           if(mode==='valid'||mode==='notice'||mode==='notice padded'){
             expect(fixture.qualify).toHaveBeenCalledTimes(1);
             expect(fixture.qualify.mock.calls[0][0]).toMatchObject({authorName:'',authorId:'',comments:[],text:raw.text});
             expect((await state()).checkpoint_at).not.toEqual(old.checkpoint_at);
           }else{
             expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
             expect(fixture.qualify).not.toHaveBeenCalled();
           }
           expect(fixture.sms).not.toHaveBeenCalled();
         });
       });
       it('keeps 25 minute appointments across repeated older-only samples, then restores coverage on fresh evidence',async()=>{
         const old=await state();
         for(let n=1;n<=4;n++){
           if(n>1)await db.query(`UPDATE intelligence_runs SET created_at=created_at-interval '25 minutes';
             UPDATE intelligence_sources SET last_dispatch_at=last_dispatch_at-interval '25 minutes',
               watch_opened_at=watch_opened_at-interval '25 minutes',next_due_at=next_due_at-interval '25 minutes';
             UPDATE intelligence_run_sources SET recovery_after=recovery_after-interval '25 minutes'`);
           if(n<4)await emptyScan(n);
           else await emptyScan(n,filteredLog().split('\n').filter(l=>!l.includes('fetched')).join('\n')
             .replace('count: 0','count: 1').replace('[MAIN] zeroReason=filtered_out','✓ 1 row(s) delivered.'),[story()]);
           await runIntelligenceWorker();
           expect(fixture.start).toHaveBeenCalledTimes(n);
           expect(fixture.start.mock.calls[n-1][1]).toMatchObject({depth:16,hours:1});
           const h=await dashboard();
           expect(h).toMatchObject({latestCovered:n===4?1:0,schedulableGroups:1});
           const g=h.groups[0];
           expect(g).toMatchObject({cadence:25,held:n!==4,holidayReview:null});
           expect(Date.parse(g.due)).toBe(Math.floor(Date.parse(g.lastAttempt)/300000)*300000+25*60000);
           if(n<4){
             expect(g.emptyReview).toBe('filtered');
             expect(g.recoveryAt).toBe(g.due);
             expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
             expect(fixture.qualify).not.toHaveBeenCalled();
           }
         }
         expect(fixture.qualify).toHaveBeenCalledTimes(1);
         expect(fixture.sms).not.toHaveBeenCalled();
       });
       it.each(['login','unmatched','timeout resolved','timeout unresolved','actor denied'])('isolates %s',async mode=>{
         const before=await state();
         if(mode==='actor denied'){
           const bill={id:'run12345',defaultDatasetId:'dataset12345',actId:'k2EGGSGLdqsrWoS6q',status:'FAILED',
             statusMessage:'Access denied',finishedAt:new Date(Date.now()-40000).toISOString(),...paid(.008)};
           fixture.start.mockResolvedValueOnce(bill);
           fixture.apify.mockResolvedValueOnce({data:bill});
           await runIntelligenceWorker();
         }else await emptyScan(1,mode==='login'?filteredLog()+'\n'+new Date().toISOString()+' login required':
           mode==='unmatched'?filteredLog('789123'):mode==='timeout resolved'?singleOpeningLog():
             singleOpeningLog().replace('Group page loaded (attempt 2/5)','Opening incomplete'));
         const h=await dashboard();
         expect(h).toMatchObject({latestCovered:0,schedulableGroups:mode==='timeout resolved'?1:0});
         expect(h.groups[0].held).toBe(true);
         if(mode==='timeout resolved')expect(Date.parse(h.groups[0].due)).toBeGreaterThan(Date.now()+44*60000);
         expect((await state()).checkpoint_at).toEqual(before.checkpoint_at);
         expect(fixture.start).toHaveBeenCalledTimes(1);
       });
     });
     it('single resolved opening retains a future check without proving coverage or reopening a reviewed hold',async()=>{
       vi.spyOn(opening,'singleOpeningFrom').mockReturnValue(new Date(Date.now()-60000));
       const before=await state();
       await emptyScan(1,singleOpeningLog(),[],true);
       const h=await dashboard();
       expect(h).toMatchObject({latestCovered:0,schedulableGroups:1});
       expect(h.groups[0]).toMatchObject({held:true,emptyReview:'filtered',recoveryAt:expect.any(String)});
       expect((await state()).checkpoint_at).toEqual(before.checkpoint_at);
       expect((await state()).coverage_hold).toBeTruthy();
       expect((await db.query('SELECT actual_micros FROM intelligence_spend')).rows.map(r=>Number(r.actual_micros))).toEqual([8000]);
       await db.query("UPDATE intelligence_run_sources SET empty_review='unproven',empty_step=NULL,filtered_latest=NULL,recovery_after=NULL");
       const reads=receiptLog.mock.calls.length;
       await runIntelligenceWorker();
       expect(await dashboard()).toMatchObject({latestCovered:0,schedulableGroups:0});
       expect(receiptLog.mock.calls).toHaveLength(reads);
       expect(fixture.start).toHaveBeenCalledTimes(1);
       expect(fixture.qualify).not.toHaveBeenCalled();
     });
     it('single resolved opening requires the named source, full page trace and a clean final receipt',()=>{
       const log=singleOpeningLog(),start=new Date();
       const source={url:group,start,since:new Date(+start-3600000),groups:1,hours:1,total:0,build:'build1234'};
       expect(opening.resolvedOpening(log,[source])).toBeTruthy();
       for(const mismatch of [{groups:2},{url:secondUrl},{hours:2},{total:1},{build:'other'}])
         expect(opening.resolvedOpening(log,[{...source,...mismatch}])).toBe(false);
       for(const bad of [
         log.replace('Opening '+group,'Opening '+secondUrl),log.replace('retrying '+group,'retrying '+secondUrl),
         log.replace('for '+group+'\n','for '+secondUrl+'\n'),log.replace('attempt 2/5','attempt 3/5'),
         log.replace('cursor: null','cursor: fictional'),log.replace('fictional2','fictional1'),
         log.replace('Page parsed into','Unknown'),log.replace('Skipping post older','Unknown'),
         log.replace('Page parsed into 4','Page parsed into 0'),log.replace('Page parsed into 4 lines','Page parsed into 4 lines '+secondUrl),
         log.replace('Crawl finished.','Crawl stopped.'),log.replace('zeroReason=filtered_out','zeroReason=unknown'),
         log.replace('Group page request failed','Group page request failed login wall'),
         ...['warning','error','access denied','timeout','rate limit','login wall for '+group,'[GROUP_FEED] Page parsed into 4 lines',
           '[GROUP_FEED] Opening '+secondUrl,'[GROUP_FEED] Group page loaded (attempt 1/5)']
           .map(x=>log+'\n'+start.toISOString()+' '+x),
       ])expect(opening.resolvedOpening(bad,[source])).toBe(false);
     });
     const grantPair=async()=>db.query(`INSERT INTO intelligence_sources
       (id,workspace_id,url,name,enabled,tier,approval_ref,approved_until,watch_opened_at,next_due_at)
       VALUES($1,$2,$3,'Second',true,'fast','synthetic',now()+interval '4 hours',now(),now())`,
       [randomUUID(),ws,secondUrl]);
     it('resolved initial timeouts keep both gaps and allow only a later normal check',async()=>{
       await grantPair();
       const before=await state();
       await emptyScan(1,openingLog(),[],true);
       expect(await dashboard()).toMatchObject({latestCovered:0,schedulableGroups:2});
       expect((await state()).checkpoint_at).toEqual(before.checkpoint_at);
       expect((await state()).coverage_hold).toBeTruthy();
       expect(fixture.start).toHaveBeenCalledTimes(1);
       expect(fixture.qualify).not.toHaveBeenCalled();
     });
     it.each(['verified','named correction','revoked','changed','unsettled','login','budget','missing','wrong run','old','expiry','race'])
     ('prior initial timeouts · %s',async mode=>{
       await grantPair();
       const log=openingLog();
       await emptyScan(1,log.replace('attempt 2/5','unknown'),[],true);
       const prior=await state();
       expect(await dashboard()).toMatchObject({latestCovered:0,schedulableGroups:0});
       const ref={start:new Date(Date.now()-60000),end:new Date(Date.now()+60000),
         hash:createHash('sha256').update(mode==='wrong run'?'run10002':'run10001').digest('hex')};
       vi.spyOn(opening,'openingIncident').mockReturnValue(ref);
       if(mode==='named correction')await db.query('INSERT INTO audit_logs '+
         '(id,workspace_id,action,target_type,target_id,metadata) VALUES($1,$2,$3,$4,$5,$6)',
         [randomUUID(),ws,'intelligence.opening_review','intelligence_run',prior.coverage_hold,
           {previous:'unproven',decision:'retain_hold'}]);
       if(mode==='old')ref.end=new Date(Date.now()-5*3600000);
       if(mode==='revoked')await db.query('UPDATE intelligence_sources SET enabled=false WHERE id=$1',[src.id]);
       if(mode==='changed')await db.query('UPDATE intelligence_sources SET url=$1 WHERE id=$2',[group.replace('12345','56789'),src.id]);
       if(mode==='unsettled')await db.query('UPDATE intelligence_spend SET actual_micros=NULL');
       if(mode==='expiry')await db.query("UPDATE intelligence_sources SET approved_until=now()+interval '1 minute'");
       receiptLog.mockClear().mockImplementation(async()=>{
         if(mode==='race')await db.query('UPDATE intelligence_sources SET approved_until=now() WHERE id=$1',[src.id]);
         if(mode==='missing')return null;
         return mode==='login'?log+'\n'+new Date().toISOString()+' login wall for '+secondUrl:log;
       });
       await Promise.all([runIntelligenceWorker(),runIntelligenceWorker()]);
       const reads=receiptLog.mock.calls.length;
       await runIntelligenceWorker();
       expect(receiptLog.mock.calls).toHaveLength(reads);
       const ok=mode==='verified'||mode==='budget'||mode==='named correction';
       expect(await dashboard()).toMatchObject({latestCovered:0,schedulableGroups:ok?2:0});
       expect(await state()).toMatchObject({checkpoint_at:prior.checkpoint_at,coverage_hold:prior.coverage_hold});
       const changes=await db.query("SELECT metadata FROM audit_logs WHERE action='intelligence.opening_review'");
       if(ok){
         if(mode==='named correction')expect(changes.rows).toContainEqual({metadata:{previous:'unproven',decision:'retain_hold'}});
         expect(changes.rows.filter(r=>r.metadata.proof==='two_named_timeouts')).toEqual([
           {metadata:expect.objectContaining({previous:'unproven',decision:'filtered'})}]);
         expect((await db.query("SELECT * FROM intelligence_run_sources WHERE coverage='empty' AND empty_step=1 AND recovery_after>now()")).rowCount).toBe(2);
         expect(receiptLog.mock.calls.every(([id])=>id==='run10001')).toBe(true);
       }else expect((await db.query("SELECT * FROM intelligence_run_sources WHERE recovery_after IS NOT NULL")).rowCount).toBe(0);
       if(mode==='budget'){
         await db.query("UPDATE intelligence_settings SET monthly_limit_micros=8000");
         await recoverDue();
         await runIntelligenceWorker();
       }
       expect(fixture.start).toHaveBeenCalledTimes(1);
       expect(fixture.qualify).not.toHaveBeenCalled();
       receiptLog.mockReset();
     });
     it('initial timeouts never excuse partial pagination, a different identity or an access warning',()=>{
       const log=openingLog();
       const start=new Date();
       const pair=[group,secondUrl].map(url=>({url,start,since:new Date(+start-3600000),groups:2,hours:1,total:0,build:'build1234'}));
       expect(opening.resolvedOpening(log,pair)).toBeTruthy();
       for(const bad of [
         log.replace('cursor: null','cursor: fictional'),
         log.replace('retrying '+secondUrl,'retrying'),log.replace('retrying '+secondUrl,'retrying '+group),
         log.replace('fictional2','fictional1'),log.replace('Page parsed into','Unknown'),
         log.replace('fetched 15 post','fetched 14 post'),
         log.replace('Read the group page for '+secondUrl,'Read the group page for '+group),
         log.replace('for '+secondUrl+'\n','for '+group+'\n'),log.replace('2/2','1/2'),
         log.replace('Hit 5','Hit 4'),log.replace('attempt 2/5','attempt 3/5'),
         log.replace('Stopping pagination.', 'Stopping pagination. login wall'),
         log.replace('Crawl finished.', 'Crawl finished. timeout'),
         ...['warning','API decoding error','rate limit','HTTP 429','login wall for '+secondUrl,
           'unresolved timeout','group access denied','truncated'].map(x=>log+'\n'+start.toISOString()+' '+x),
       ])expect(opening.resolvedOpening(bad,pair)).toBe(false);
     });
     it.each(['url','numeric','unmatched'])('isolates a login wall in a settled zero-row continuation (%s)',async mode=>{
       const blocked=group.replace('12345','789123');
       await db.query(`INSERT INTO intelligence_sources
         (id,workspace_id,url,name,enabled,tier,approval_ref,approved_until,watch_opened_at,next_due_at)
         VALUES($1,$2,$3,'Blocked',true,'fast','synthetic',now()+interval '4 hours',now(),now())`,
         [randomUUID(),ws,blocked]);
       const parts=filteredLog().split('\n');
       const warning=mode==='numeric'?'Group 789123: login wall':
         'Initial fetch failed (Facebook returned login wall for '+(mode==='url'?blocked:blocked.replace('789123','999999'))+'); retrying, attempt 2/5';
       parts.splice(1,0,new Date().toISOString()+' [GROUP_FEED] '+warning,
         filteredLog('789123').split('\n')[1]);
       await emptyScan(1,parts.join('\n').replace('1/1','2/2'),[],true);
       const h=await dashboard();
       if(mode==='unmatched'){
         expect(h).toMatchObject({latestCovered:0,schedulableGroups:0});
         return;
       }
       expect(h).toMatchObject({latestCovered:0,schedulableGroups:1});
       expect(h.groups.find((g:{id:string})=>g.id===src.id)).toMatchObject({emptyReview:'filtered',held:true,recoveryAt:expect.any(String)});
       expect(h.groups.find((g:{name:string})=>g.name==='Blocked')).toMatchObject({emptyReview:'access',held:true,recoveryAt:null});
       expect(fixture.start).toHaveBeenCalledTimes(1);
       expect(receiptLog.mock.calls).toEqual([['run10001']]);
       expect(fixture.qualify).not.toHaveBeenCalled();
     });
     it('reviews older evidence during a busy tick without inspecting or reissuing the active run',async()=>{
       await emptyScan();
       const other=group.replace('12345','23456');
       await db.query(`INSERT INTO intelligence_sources
         (id,workspace_id,url,name,enabled,tier,approval_ref,approved_until,watch_opened_at,next_due_at)
         VALUES($1,$2,$3,'Other',true,'fast','synthetic',now()+interval '4 hours',now(),now())`,
         [randomUUID(),ws,other]);
       await runIntelligenceWorker();
       await db.query("UPDATE intelligence_run_sources SET recovery_after=NULL,empty_review=NULL,empty_step=NULL,filtered_latest=NULL WHERE coverage='empty'");
       receiptLog.mockClear().mockResolvedValueOnce(filteredLog());
       fixture.apify.mockResolvedValueOnce({data:{id:'run12345',defaultDatasetId:'dataset12345',status:'RUNNING',actId:'k2EGGSGLdqsrWoS6q'}});
       expect((await runIntelligenceWorker()).receipt).toBeTruthy();
       expect(receiptLog.mock.calls).toEqual([['run10001']]);
       expect((await dashboard()).groups.find((g:{id:string})=>g.id===src.id)).toMatchObject({emptyReview:'filtered',held:true,recoveryAt:expect.any(String)});
       expect(fixture.start).toHaveBeenCalledTimes(2);
     });
     it('reviews the exact settled zero-row continuation without waiting for an idle tick',async()=>{
       const old=await state();
       for(let n=1;n<=3;n++){
         if(n>1)await recoverDue();
         const log=filteredLog().replace(/^(.*?\n)/,'$1'+new Date().toISOString()+
           ' [GROUP_FEED] Page payload length: 492653 (Processing: 1) fetched in 429 ms\n');
         await emptyScan(n,log,[],true);
         expect(await dashboard()).toMatchObject({latestCovered:0,schedulableGroups:1,
           groups:[{held:true,emptyReview:'filtered',recoveryAt:expect.any(String)}]});
         expect(receiptLog).toHaveBeenLastCalledWith('run1000'+n);
         expect(receiptLog).toHaveBeenCalledTimes(n);
         expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
         expect(fixture.start).toHaveBeenCalledTimes(n);
       }
       expect((await workspace(owner)).used).toBeCloseTo(.024);
       expect(fixture.qualify).not.toHaveBeenCalled();
     });
     const three=async()=>{
       const old=await state();
       for(let n=1;n<=3;n++){
         if(n>1)await recoverDue();
         await emptyScan(n);
         const h=await dashboard();
         expect(h).toMatchObject({authorizedGroups:1,latestCovered:0,schedulableGroups:1});
         expect(h.groups[0]).toMatchObject({held:true,emptyReview:'filtered',coverage:'empty'});
         expect(h.groups[0].holidayReview).toBe(holiday.holidayPeriod().review);
         expect(h.runs[0].groups[0].quiet).toBe(false);
         expect(Date.parse(h.groups[0].recoveryAt)).toBeGreaterThan(Date.now()+59*60000);
         expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
       }
       await runIntelligenceWorker();
       expect(fixture.start).toHaveBeenCalledTimes(3);
       expect((await workspace(owner)).used).toBeCloseTo(.024);
       expect(fixture.qualify).not.toHaveBeenCalled();
     };
     it('keeps a fourth check eligible and resumes regular cadence on verified activity',async()=>{
       await three();
       await recoverDue();
       await emptyScan(4,filteredLog().split('\n').filter(l=>!l.includes('fetched')).join('\n')
         .replace('count: 0','count: 1').replace('[MAIN] zeroReason=filtered_out','✓ 1 row(s) delivered.'),[story()]);
       const h=await dashboard();
       expect(h).toMatchObject({latestCovered:1,schedulableGroups:1});
       expect(h.groups[0]).toMatchObject({held:false,recoveryAt:null});
       expect(h.groups[0].gaps).toBeGreaterThan(0);
       expect(h.groups[0].cadence).toBeLessThanOrEqual(60);
       expect(fixture.qualify).toHaveBeenCalledTimes(1);
       expect(fixture.start).toHaveBeenCalledTimes(4);
       expect(fixture.sms).not.toHaveBeenCalled();
     });
     it.each(['review','expiry','budget','unsettled'])('rechecks %s before spending on an extended window',async kind=>{
       await three();await recoverDue();
       if(kind==='review')vi.mocked(holiday.holidayActive).mockReturnValue('false');
       if(kind==='expiry')await db.query("UPDATE intelligence_sources SET approved_until=now()-interval '1 minute'");
       if(kind==='budget')await db.query('UPDATE intelligence_settings SET monthly_limit_micros=24000');
       if(kind==='unsettled')await db.query("UPDATE intelligence_spend SET actual_micros=NULL WHERE kind='collection'");
       await runIntelligenceWorker();
       expect(fixture.start).toHaveBeenCalledTimes(3);
       expect((await state()).coverage_hold).toBeTruthy();
       if(kind!=='budget')expect((await dashboard()).schedulableGroups).toBe(0);
     });
     it('holds the warned source while its sibling continues after three windows',async()=>{
       await three();await recoverDue();
       const other=group.replace('12345','23456');
       await db.query(`INSERT INTO intelligence_sources
         (id,workspace_id,url,name,enabled,tier,approval_ref,approved_until,watch_opened_at,next_due_at)
         VALUES($1,$2,$3,'Healthy',true,'fast','synthetic',now()+interval '4 hours',now(),now())`,
         [randomUUID(),ws,other]);
       const log=filteredLog().replace('1/1','2/2').replace('count: 0','count: 1')
         .replace('[MAIN] zeroReason=filtered_out','✓ 1 row(s) delivered.')
         +'\n'+new Date().toISOString()+' [GROUP_FEED] login wall for '+group;
       await emptyScan(4,log,[{...story(),inputUrl:other,url:other+'posts/852/'}]);
       const h=(await workspace(owner)).health;
       expect(h).toMatchObject({latestCovered:1,schedulableGroups:1});
       expect(h.groups.find(g=>g.id===src.id)).toMatchObject({held:true,recoveryAt:null,logHold:'access'});
       expect(h.groups.find(g=>g.name==='Healthy')).toMatchObject({coverage:'covered',held:false});
       expect(fixture.start).toHaveBeenCalledTimes(4);
     });
   });
   it.each(['access','unavailable','partial','wrong group','unattributed','missing post','lost receipt','expired','budget','renewed','unknown cost'])('never spends again for filtered %s',async kind=>{
     await grant();
     if(kind==='missing post')await importPost(ws,src,story());
     const log=filteredLog(kind==='wrong group'?'123456':'12345');
     if(kind==='unavailable')receiptLog.mockRejectedValueOnce(Error('not available'));
     await emptyScan(1,kind==='partial'?log.split('\n').slice(0,2).join('\n'):
       kind==='access'?log+'\n'+new Date().toISOString()+' [GROUP_FEED] login wall for '+group:
       kind==='unattributed'?log+'\n'+new Date().toISOString()+' access denied':log);
     const held=await state();
     if(kind==='lost receipt')await db.query("UPDATE intelligence_runs SET status='failed'");
     if(kind==='unknown cost')await db.query("UPDATE intelligence_spend SET actual_micros=NULL WHERE kind='collection'");
     if(kind==='expired'||kind==='renewed')await db.query("UPDATE intelligence_sources SET approved_until=now()-interval '1 minute'");
     if(kind==='renewed') await grant();
     if(kind==='budget')await db.query('UPDATE intelligence_settings SET monthly_limit_micros=1');
     await recoverDue();await runIntelligenceWorker();
     expect(fixture.start).toHaveBeenCalledTimes(1);
     expect((await state()).coverage_hold).toEqual(held.coverage_hold);
     expect(held.coverage_hold).toBeTruthy();
     if(kind==='access'||kind==='unattributed')expect((await workspace(owner)).health.runs[0].groups[0].accessIssue).toBe(true);
     if(kind==='missing post')expect((await workspace(owner)).health.groups[0].emptyReview).toBe('missing');
   });
   it.each([true,false])('keeps strict quiet proof for a dated item in the wider actor interval (access warning %s)',async access=>{
     await grant();
     const old=await state();
     const newest=new Date(Date.now()-45*60000).toISOString();
     await importPost(ws,src,{...story(),time:newest});
     await emptyScan(1,filteredLog()+(access?'\n'+new Date().toISOString()+' [GROUP_FEED] login wall for '+group:''));
     const run=(await workspace(owner)).health.runs[0];
     const submitted=await POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',
       headers:{origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify({
         operation:'confirmQuiet',runId:run.id,sourceId:src.id,providerId:'run10001',
         newest,inspected:15,verified:true,
       })}));
     expect(submitted.status).toBe(409);
     expect((await state()).checkpoint_at).toEqual(old.checkpoint_at);
     expect(run.groups[0]).toMatchObject({coverage:'empty',held:true,quiet:false,accessIssue:access});
     await recoverDue();
     await scan([{...story(),url:group+'posts/888/'}],2);
     expect(fixture.start).toHaveBeenCalledTimes(access?1:2);
     if(!access){
       expect((await workspace(owner)).health.groups[0]).toMatchObject({coverage:'covered',held:false});
       expect((await db.query('SELECT gap_from,recovery_of FROM intelligence_run_sources WHERE recovery_of IS NOT NULL')).rows)
         .toEqual([{gap_from:old.checkpoint_at,recovery_of:run.id}]);
     }
   });
   const recoverDue=async()=>{
     // Compress the cooldown only. Leave the original checkpoint, run, permission and ledger intact.
     await db.query("UPDATE intelligence_run_sources SET recovery_after=now()-interval '1 minute' WHERE recovery_after IS NOT NULL");
     await db.query("UPDATE intelligence_sources SET next_due_at=now()-interval '1 minute'");
   };
   it('isolates an unseen photo, reserves one fresh window after backoff and keeps gap history',async()=>{
     expect((await grant()).ok).toBe(true);
     const prior=await state();
     await scan([photo(),{...story(),url:group+'posts/888/'}]);
     const held=await state();
     expect(held.coverage_hold).toBeTruthy();
     expect(held.checkpoint_at).toEqual(prior.checkpoint_at);
     expect(fixture.qualify).toHaveBeenCalledTimes(1);
     const first=(await workspace(owner)).health.runs[0].groups[0];
     expect(first).toMatchObject({held:true,coverage:'invalid',new:1,photos:1,missingText:1,beforeOpen:1});
     expect(Date.parse(first.recoveryAfter!)).toBeGreaterThan(Date.now()+34*60000);
     await db.query('UPDATE intelligence_sources SET next_due_at=now()');
     await runIntelligenceWorker();
     expect(fixture.start).toHaveBeenCalledTimes(1);
     await recoverDue();
     await db.query('UPDATE intelligence_settings SET monthly_limit_micros=1');
     await runIntelligenceWorker();
     expect(fixture.start).toHaveBeenCalledTimes(1);
     await db.query('UPDATE intelligence_settings SET monthly_limit_micros=50000000');
     await scan([{...story(),url:group+'posts/888/'}],2);
     expect(fixture.start).toHaveBeenCalledTimes(2);
     expect(fixture.qualify).toHaveBeenCalledTimes(1);
     expect((await state()).coverage_hold).toBeNull();
     expect((await workspace(owner)).health.runs[0].groups[0]).toMatchObject({recovery:true,coverage:'covered',duplicates:1});
     const history=await db.query('SELECT gap_from,recovery_of FROM intelligence_run_sources WHERE recovery_of IS NOT NULL');
     expect(history.rows).toEqual([{gap_from:prior.checkpoint_at,recovery_of:held.coverage_hold}]);
     expect((await workspace(owner)).used).toBeCloseTo(.042);
     expect(fixture.sms).not.toHaveBeenCalled();
   });
   it('stops a repeated photo gap and never opens another recovery chain',async()=>{
     await grant();await scan([photo()]);await recoverDue();await scan([photo()],2);
     await recoverDue();await runIntelligenceWorker();
     expect(fixture.start).toHaveBeenCalledTimes(2);
     expect((await state()).coverage_hold).toBeTruthy();
     expect(fixture.qualify).not.toHaveBeenCalled();
   });
   it.each(['renewal','unknown body','access','bad time','known','unattributed','empty'])('does not auto-clear %s evidence',async kind=>{
     await grant();
     if(kind==='known')await importPost(ws,src,story());
     await scan(kind==='empty'?[]:kind==='unattributed'?[photo(),{}]:[{
       ...photo(),...(kind==='access'?{errorMessage:'Login wall'}:kind==='bad time'?{time:null}:kind==='unknown body'?{photoCount:0}:{})
     }]);
     if(kind==='renewal'){
       await db.query("UPDATE intelligence_sources SET approved_until=now()-interval '1 minute'");
       await grant();
     }
     const row=(await workspace(owner)).health.runs[0].groups[0];
     expect(row.accessIssue).toBe(kind==='access');
     expect(row.held).toBe(true);
     await recoverDue();await runIntelligenceWorker();
     expect(fixture.start).toHaveBeenCalledTimes(1);
     expect(fixture.sms).not.toHaveBeenCalled();
   });
   it('retains pre-opening results for research without making a live handoff',async()=>{
     await grant();await scan([story()]);
     const o=(await workspace(owner)).items[0];
     await db.query("UPDATE intelligence_opportunities SET event_at=posted_at,draft='Useful question?',reviewed_at=now() WHERE id=$1",[o.id]);
     await prepareGrokHandoffs(db);
     expect((await db.query('SELECT 1 FROM intelligence_grok_handoffs')).rowCount).toBe(0);
     await db.query("UPDATE intelligence_sources SET watch_opened_at=now()-interval '3 minutes'");
     await prepareGrokHandoffs(db);
     expect((await db.query('SELECT 1 FROM intelligence_grok_handoffs')).rowCount).toBe(1);
   });
   it.each([null,325,11000])('records a failed review and reconciles only known usage %s',async cost=>{
     await grant();
     const spy=vi.spyOn(console,'warn').mockImplementation(()=>{});
     try{
       fixture.qualify.mockRejectedValueOnce(new ReviewFailure('review_output_invalid',cost));
       await scan([story()]);await runIntelligenceWorker();
       const row=(await workspace(owner,1,'failed')).items[0];
       expect(row.error_code).toBe('review_output_invalid');
       expect(JSON.stringify(spy.mock.calls)).not.toContain(raw.text);
       expect(fixture.qualify).toHaveBeenCalledTimes(1);
       const spend=await db.query("SELECT actual_micros::int paid,reserved_micros::int held FROM intelligence_spend WHERE kind='ai'");
       expect(spend.rows).toEqual([{paid:cost,held:cost??10000}]);
       expect((await workspace(owner)).settings.enabled).toBe(cost!==11000);
     }finally{spy.mockRestore()}
   });
   it('requires corroboration of a clean empty window and defers the next check without claiming coverage',async()=>{
     await grant();
     const prior=await state();
     await scan([]);
     const run=(await workspace(owner)).health.runs[0];
     const submit=(verified:boolean)=>POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',
       headers:{origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify({
         operation:'confirmQuiet',runId:run.id,sourceId:src.id,providerId:'run10001',
         newest:new Date(Date.now()-3*3600000).toISOString(),inspected:15,verified,
       })}));
     expect((await submit(false)).ok).toBe(false);
     expect((await submit(true)).ok).toBe(true);
     expect((await submit(true)).ok).toBe(false);
     const h=(await workspace(owner)).health;
     expect(h.runs[0].groups[0]).toMatchObject({quiet:true,coverage:'empty',held:false});
     expect(Date.parse(h.groups[0].due!)).toBeGreaterThan(Date.now()+29*60000);
     expect((await state()).checkpoint_at).toEqual(prior.checkpoint_at);
     await runIntelligenceWorker();
     expect(fixture.start).toHaveBeenCalledTimes(1);
   });
   it('blocks login-wall batch receipts even without rows or individual errors',async()=>{
     await grant();await scan([],1,{statusMessage:'Group page request failed (primary login wall)'});
     expect((await workspace(owner)).health.runs[0].groups[0]).toMatchObject({held:true,accessIssue:true,coverage:'invalid'});
     await recoverDue();await runIntelligenceWorker();
     expect(fixture.start).toHaveBeenCalledTimes(1);
   });
   it('does not send SMS on an earlier post even if the score and age would qualify',async()=>{
     await grant();await scan([story()]);
     await saveSettings(owner,{...defaults,enabled:true,adaptive:true,alerts_enabled:true,minimum_score:75,recipient_user_id:owner.user.id,recipient_phone:'+15005550009'});
     await db.query("INSERT INTO sms_numbers(id,workspace_id,phone,account_sid,provider_sid,status) VALUES($1,$2,$3,$4,'PNaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','active')",[randomUUID(),ws,fixture.config.phoneNumber,fixture.config.accountSid]);
     await runAlert();
     expect(fixture.sms).not.toHaveBeenCalled();
     await db.query("UPDATE intelligence_sources SET watch_opened_at=now()-interval '3 minutes'");
     await runAlert();
     expect(fixture.sms).toHaveBeenCalledTimes(1);
   });
   it('keeps an unverified source suspended through individual authorization and renewal',async()=>{
     await db.query('UPDATE intelligence_sources SET coverage_hold=$1',[randomUUID()]);
     const prior=await state();
     expect((await grant()).status).toBe(200);
     expect((await grant()).status).toBe(200);
     expect(await state()).toEqual(prior);
     await runIntelligenceWorker();
     expect(fixture.start).not.toHaveBeenCalled();
     expect((await workspace(owner)).pending).toBe(0);
   });
   it('opens one bounded gap on resumed monitoring and only advances a covered checkpoint',async()=>{
     const prior=await state();
     expect((await grant()).status).toBe(200);
     const resumed=await state();
     expect(resumed.checkpoint_at).toEqual(prior.checkpoint_at);
     expect(resumed.first_window_at).toEqual(prior.first_window_at);
     expect((await grant()).status).toBe(200);
     expect(await state()).toEqual(resumed);
     await scan([story()]);
     expect(fixture.start.mock.calls[0][1].hours).toBe(1);
     const receipt=(await db.query('SELECT gap_from,since_at,coverage FROM intelligence_run_sources')).rows[0];
     expect(receipt).toMatchObject({gap_from:prior.checkpoint_at,since_at:resumed.restart_since,coverage:'covered'});
     expect((await state()).checkpoint_at.getTime()).toBeGreaterThan(prior.checkpoint_at.getTime());
     expect((await grant()).status).toBe(200);
     await runIntelligenceWorker();
     expect(fixture.start).toHaveBeenCalledTimes(1);
     await adaptive();
     await scan([],2);
     const held=await state();
     expect(held.coverage_hold).toBeTruthy();
     expect((await grant()).status).toBe(200);
     expect(await state()).toEqual(held);
     await runIntelligenceWorker();
     expect(fixture.start).toHaveBeenCalledTimes(2);
     expect((await db.query('SELECT count(*)::int n FROM intelligence_run_sources WHERE gap_from IS NOT NULL')).rows[0].n).toBe(1);
   });
   it('keeps an expired first window visible without claiming an empty scan or replaying the gap',async()=>{
     await db.query("UPDATE intelligence_sources SET enabled=true,approval_ref='Expired test',approved_until=now()-interval '1 hour',checkpoint_at=NULL");
     const prior=await state();
     expect((await grant()).status).toBe(200);
     await scan([]);
     expect((await state()).checkpoint_at).toBeNull();
     expect((await workspace(owner)).health.groups[0]).toMatchObject({
       coverage:'empty',checkpoint:null,gaps:1,gapFrom:prior.first_window_at.toISOString(),
     });
     await runIntelligenceWorker();
     expect(fixture.start).toHaveBeenCalledTimes(1);
   });
 });
 describe('collection price receipts',()=>{
   const counts={'apify-actor-start':1,'apify-default-dataset-item':1,'additional-data':0};
   const report=(total=.0095)=>({actId:'k2EGGSGLdqsrWoS6q',id:'run12345',defaultDatasetId:'dataset12345',
     status:'SUCCEEDED',startedAt:new Date(Date.now()-95000).toISOString(),finishedAt:new Date(Date.now()-80000).toISOString(),
     chargedEventCounts:counts,accountedChargedEventCounts:counts,usageTotalUsd:total,
     eventUsage:{'apify-actor-start':{eventTotalUsd:.008},'apify-default-dataset-item':{eventTotalUsd:.0015}}});
   const advance=()=>db.query("UPDATE intelligence_runs SET lease_until=now()-interval '1 second'");
   async function begin(){
     await adaptive();
     await runIntelligenceWorker();
     return (await workspace(owner)).health.runs[0].id;
   }
   const metadata=(itemCount:number,actRunId='run12345')=>({data:{id:'dataset12345',actRunId,itemCount}});
   const early=(age=12)=>({...report(.008),finishedAt:new Date(Date.now()-age*1000).toISOString(),
     chargedEventCounts:{'apify-actor-start':1},accountedChargedEventCounts:{'apify-actor-start':1},
     eventUsage:{'apify-actor-start':{eventTotalUsd:.008}}});
   it.each([0,1])('holds early matching fields with %d visible rows until the late item settles',async visible=>{
     const id=await begin();
     fixture.apify.mockResolvedValueOnce({data:early()}).mockResolvedValueOnce(metadata(visible));
     expect((await runIntelligenceWorker(id)).receipt).toBe(id);
     const h=(await workspace(owner)).health;
     expect(h.runs[0]).toMatchObject({status:'running',cost:null,held:.047});
     expect(h.groups[0].checkpoint).toBeNull();
     expect(fixture.qualify).not.toHaveBeenCalled();
     await runIntelligenceWorker();
     expect(fixture.apify).toHaveBeenCalledTimes(2);
     await advance();
     fixture.apify.mockResolvedValueOnce({data:report()}).mockResolvedValueOnce(metadata(1))
       .mockResolvedValueOnce(dataset([story()]));
     await runIntelligenceWorker(id);
     await runIntelligenceWorker(id);
     const settled=(await workspace(owner)).health;
     expect(settled.runs[0]).toMatchObject({status:'completed',cost:.0095,held:.0095});
     expect(settled.groups[0].checkpoint).not.toBeNull();
     expect(fixture.apify.mock.calls.map(c=>c[0])).toEqual(['actor-runs/run12345','datasets/dataset12345',
       'actor-runs/run12345','datasets/dataset12345',expect.stringMatching(/^datasets\/dataset12345\/items\?/u)]);
     expect(fixture.qualify).toHaveBeenCalledTimes(1);
     expect(fixture.start).toHaveBeenCalledTimes(1);
     expect((await db.query("SELECT price_probe->'first' AS proof FROM intelligence_runs")).rows[0].proof)
       .toMatchObject({total:8000,itemized:8000,datasetItems:visible});
   });
   it('does not settle a changed early receipt until stable and does not wait for the next scan',async()=>{
     const id=await begin();
     fixture.apify.mockResolvedValueOnce({data:early()}).mockResolvedValueOnce(metadata(0));
     await runIntelligenceWorker(id);
     await advance();
     fixture.apify.mockResolvedValueOnce({data:{...report(),finishedAt:new Date(Date.now()-27000).toISOString()}})
       .mockResolvedValueOnce(metadata(1));
     expect((await runIntelligenceWorker(id)).receipt).toBe(id);
     expect(fixture.qualify).not.toHaveBeenCalled();
     await advance();
     fixture.apify.mockResolvedValueOnce({data:report()}).mockResolvedValueOnce(metadata(1))
       .mockResolvedValueOnce(dataset([story()]));
     await runIntelligenceWorker(id);
     expect((await workspace(owner)).health.runs[0]).toMatchObject({status:'completed',cost:.0095});
     expect(fixture.start).toHaveBeenCalledTimes(1);
     expect(fixture.qualify).toHaveBeenCalledTimes(1);
   });
   it('records a confirmed late overage and pauses even if dataset evidence is unavailable',async()=>{
     const id=await begin();
     fixture.apify.mockResolvedValueOnce({data:early()}).mockResolvedValueOnce(metadata(1));
     await runIntelligenceWorker(id);
     await advance();
     const bill=report(.048);
     bill.eventUsage['apify-default-dataset-item'].eventTotalUsd=.04;
     fixture.apify.mockResolvedValueOnce({data:bill});
     await runIntelligenceWorker(id);
     const view=await workspace(owner);
     expect(view.settings).toMatchObject({enabled:false,provider_block:'provider_over_cap'});
     expect(view.health.runs[0]).toMatchObject({status:'failed',cost:.048});
     expect(view.health.groups[0].checkpoint).toBeNull();
     expect(fixture.start).toHaveBeenCalledTimes(1);
     expect(fixture.qualify).not.toHaveBeenCalled();
   });
   it('allows a stable second quiet receipt without claiming source coverage',async()=>{
     const id=await begin();
     for(const age of [12,28]){
       await advance();
       fixture.apify.mockResolvedValueOnce({data:early(age)}).mockResolvedValueOnce(metadata(0));
       if(age===28)fixture.apify.mockResolvedValueOnce(dataset([]));
       await runIntelligenceWorker(id);
     }
     const h=(await workspace(owner)).health;
     expect(h.runs[0].cost).toBe(.008);
     expect(h.groups[0].checkpoint).toBeNull();
     expect(fixture.qualify).not.toHaveBeenCalled();
     expect(fixture.start).toHaveBeenCalledTimes(1);
   });
   it('keeps even mature matching totals reserved on undercount, missing or unrelated metadata',async()=>{
     const id=await begin();
     for(const meta of [metadata(2),metadata(2),metadata(1,'anotherRun'),{data:{}},metadata(-1)]){
       await advance();
       fixture.apify.mockResolvedValueOnce({data:report()}).mockResolvedValueOnce(meta);
       await runIntelligenceWorker(id);
       const h=(await workspace(owner)).health;
       expect(h.runs[0]).toMatchObject({status:'running',cost:null,held:.047});
       expect(h.groups[0].checkpoint).toBeNull();
     }
     expect(fixture.qualify).not.toHaveBeenCalled();
     expect(fixture.start).toHaveBeenCalledTimes(1);
   });
   it('prevents checkpoint advancement if pagination changes after receipt validation',async()=>{
     const id=await begin();
     fixture.apify.mockResolvedValueOnce({data:report()}).mockResolvedValueOnce(metadata(1))
       .mockResolvedValueOnce(dataset([]));
     await runIntelligenceWorker(id);
     const h=(await workspace(owner)).health;
     expect(h.runs[0]).toMatchObject({status:'failed',cost:.0095});
     expect(h.groups[0].checkpoint).toBeNull();
     expect(fixture.qualify).not.toHaveBeenCalled();
     expect(fixture.start).toHaveBeenCalledTimes(1);
   });
   it.each([.0095,.008])('rechecks a positive preliminary price and books one final charge on total %d',async total=>{
     const id=await begin();
     fixture.apify.mockResolvedValueOnce({data:report(.008)});
     expect((await runIntelligenceWorker(id)).receipt).toBe(id);
     const h=(await workspace(owner)).health;
     expect(h.runs[0]).toMatchObject({status:'running',cost:null,held:.047});
     expect(h.groups[0].checkpoint).toBeNull();
     await runIntelligenceWorker();
     expect(fixture.apify).toHaveBeenCalledTimes(1);
     await advance();
     fixture.apify.mockResolvedValueOnce({data:report(total)}).mockResolvedValueOnce(metadata(1)).mockResolvedValueOnce(dataset([story()]));
     await runIntelligenceWorker(id);
     await runIntelligenceWorker(id);
     expect((await workspace(owner)).health.runs[0]).toMatchObject({
       status:'completed',cost:.0095,held:.0095,conservative:total===.008});
     expect(fixture.apify.mock.calls.slice(0,2).map(x=>x[0])).toEqual(['actor-runs/run12345','actor-runs/run12345']);
     expect(fixture.start).toHaveBeenCalledTimes(1);
     expect(fixture.qualify).toHaveBeenCalledTimes(1);
     expect((await db.query("SELECT price_probe->'first' AS proof FROM intelligence_runs")).rows[0].proof)
       .toMatchObject({total:8000,itemized:9500});
   });
   it('limits fast reads and retains the full hold when accounting is incomplete',async()=>{
     const id=await begin();
     for(let i=0;i<4;i++){
       await advance();
       fixture.apify.mockResolvedValueOnce({data:{...report(.008),accountedChargedEventCounts:{'apify-actor-start':1}}});
       expect((await runIntelligenceWorker(id)).receipt).toBe(i<3?id:undefined);
     }
     expect((await workspace(owner)).health.runs[0]).toMatchObject({status:'running',cost:null,held:.047});
     expect(fixture.start).toHaveBeenCalledTimes(1);
     expect(fixture.qualify).not.toHaveBeenCalled();
   });
   it('enforces the actor cap against stable accounted events even if the summary is lower',async()=>{
     const id=await begin();
     const bill=report(.008);
     bill.eventUsage['apify-default-dataset-item'].eventTotalUsd=.04;
     for(let i=0;i<2;i++){
       await advance();
       fixture.apify.mockResolvedValueOnce({data:bill});
       await runIntelligenceWorker(id);
     }
     const view=await workspace(owner);
     expect(view.settings).toMatchObject({enabled:false,provider_block:'provider_over_cap'});
     expect(view.health.runs[0]).toMatchObject({status:'failed',cost:.048});
     expect(fixture.qualify).not.toHaveBeenCalled();
     expect(fixture.start).toHaveBeenCalledTimes(1);
   });
   it('adds the reviewed historical difference exactly once without changing the original spend or run',async()=>{
     const id=await begin();
     fixture.apify.mockResolvedValueOnce({data:report()}).mockResolvedValueOnce(metadata(1)).mockResolvedValueOnce(dataset([story()]));
     await runIntelligenceWorker(id);
     // Recreate the prior recorder's observed value only in this isolated fixture.
     await db.query("UPDATE intelligence_spend SET reserved_micros=8000,actual_micros=8000 WHERE kind='collection'");
     const repair=(c=owner)=>reconcileUndercharge(c,'run12345',8000,9500);
     await expect(repair()).rejects.toThrow('unavailable_receipt');
     await db.query('UPDATE intelligence_settings SET enabled=false');
     await expect(repair(viewer)).rejects.toThrow();
     await expect(repair(other)).rejects.toThrow('unavailable_receipt');
     fixture.apify.mockResolvedValueOnce({data:{...report(),defaultDatasetId:'otherdataset'}});
     await expect(repair()).rejects.toThrow('invalid_receipt');
     fixture.apify.mockResolvedValueOnce({data:report(.008)});
     await expect(repair()).rejects.toThrow('unsettled_price');
     const before=await workspace(owner);
     const original=await db.query("SELECT * FROM intelligence_runs");
     fixture.apify.mockResolvedValue({data:report()});
     expect((await Promise.all([repair(),repair()])).sort()).toEqual([0,1500]);
     const after=await workspace(owner);
     expect(after.used-before.used).toBeCloseTo(.0015);
     expect(after.dailyUsed-before.dailyUsed).toBeCloseTo(.0015);
     expect(after.health.runs[0]).toMatchObject({cost:.0095,adjustment:.0015});
     expect((await db.query('SELECT * FROM intelligence_runs')).rows).toEqual(original.rows);
     expect((await db.query("SELECT actual_micros FROM intelligence_spend WHERE kind='collection' ORDER BY actual_micros")).rows)
       .toEqual([{actual_micros:'1500'},{actual_micros:'8000'}]);
     expect((await db.query("SELECT 1 FROM audit_logs WHERE action='intelligence.price_adjusted'")).rowCount).toBe(1);
     // A subsequent AI reservation that would have fitted before correction must be refused.
     await db.query('UPDATE intelligence_settings SET enabled=true,monthly_limit_micros=$1 WHERE workspace_id=$2',
       [Math.round(before.used*1e6)+10000,ws]);
     expect(await transaction(tx=>reserve(tx,ws,'ai',10000))).toBeNull();
     await db.query('UPDATE intelligence_settings SET monthly_limit_micros=50000000 WHERE workspace_id=$1',[ws]);
     await db.query(`INSERT INTO intelligence_spend(id,workspace_id,kind,month,reserved_micros,actual_micros)
       VALUES($1,$2,'ai',date_trunc('month',now() AT TIME ZONE 'America/New_York')::date,$3,$3)`,
       [randomUUID(),ws,1490000-Math.round(before.dailyUsed*1e6)]);
     expect(await transaction(tx=>reserve(tx,ws,'ai',10000))).toBeNull();
     expect(fixture.start).toHaveBeenCalledTimes(1);
   });
 });
 it('limits a delayed receipt to one acknowledged run, including stale continuations',async()=>{
   await adaptive();
   await runIntelligenceWorker();
   const receipt=(await workspace(owner)).health.runs[0].id;
   const data={id:'run12345',defaultDatasetId:'dataset12345',actId:'k2EGGSGLdqsrWoS6q',status:'RUNNING'};
   fixture.apify.mockResolvedValueOnce({data});
   expect((await runIntelligenceWorker(receipt)).receipt).toBe(receipt);
   fixture.apify.mockResolvedValueOnce({data:{...data,status:'SUCCEEDED',...paid(.023),startedAt:new Date(Date.now()-102000).toISOString(),finishedAt:new Date(Date.now()-12000).toISOString()}})
     .mockResolvedValueOnce(dataset([story()]));
   await runIntelligenceWorker(receipt);
   expect((await workspace(owner)).health.runs[0]).toMatchObject({status:'completed',cost:.023});
   await adaptive();
   // An unrelated later revision on this same source belongs to normal processing.
   await db.query("UPDATE intelligence_opportunities SET qualification_status='pending',evidence_discovered_at=clock_timestamp() WHERE workspace_id=$1",[ws]);
   await runIntelligenceWorker(receipt);
   await runIntelligenceWorker(randomUUID());
   expect((await db.query("SELECT 1 FROM intelligence_opportunities WHERE workspace_id=$1 AND qualification_status='pending'",[ws])).rowCount).toBe(1);
   await expect(runIntelligenceWorker('')).rejects.toThrow();
   expect(fixture.start).toHaveBeenCalledTimes(1);
   expect(fixture.qualify).toHaveBeenCalledTimes(1);
   expect(fixture.apify.mock.calls.map(x=>x[0]).slice(0,2)).toEqual(Array(2).fill('actor-runs/run12345'));
   expect(fixture.sms).not.toHaveBeenCalled();
 });
 it('checks an acknowledged running scan without paying for a second start',async()=>{
  await adaptive();
  const run={id:'run10001',defaultDatasetId:'dataset10001',actId:'k2EGGSGLdqsrWoS6q'};
  fixture.start.mockResolvedValueOnce({...run,status:'RUNNING'});
  fixture.apify.mockResolvedValueOnce({data:{...run,status:'SUCCEEDED',...paid(.019),
   startedAt:new Date(Date.now()-22000).toISOString(),finishedAt:new Date(Date.now()-11000).toISOString()}})
   .mockResolvedValueOnce(dataset([story()]));
  await runIntelligenceWorker();
  expect(fixture.start).toHaveBeenCalledTimes(1);
  expect(fixture.apify.mock.calls[0][0]).toBe('actor-runs/run10001');
  expect((await workspace(owner)).health.runs[0]).toMatchObject({cost:.019,status:'completed'});
  expect(fixture.qualify).toHaveBeenCalledTimes(1);
 },15000);
 it('finishes an accepted adaptive scan still running at first poll with one start and a final price',async()=>{
  await adaptive();
  const run={id:'run10001',defaultDatasetId:'dataset10001',actId:'k2EGGSGLdqsrWoS6q'};
  const active={...run,status:'RUNNING'};
  fixture.start.mockResolvedValueOnce(active);
  fixture.apify.mockResolvedValueOnce({data:active}).mockImplementationOnce(async()=>{
   const terminal={...run,status:'SUCCEEDED',startedAt:new Date(Date.now()-24000).toISOString(),
    finishedAt:new Date(Date.now()-2000).toISOString()};
   fixture.apify.mockResolvedValueOnce({data:{...terminal,...paid(.0095)}}).mockResolvedValueOnce(dataset([story()]));
   return {data:{...terminal,usageTotalUsd:0}};
  });
  await runIntelligenceWorker();
  expect(fixture.start).toHaveBeenCalledTimes(1);
  expect(fixture.apify.mock.calls.slice(0,3).map(c=>c[0])).toEqual(Array(3).fill('actor-runs/run10001'));
  expect((await workspace(owner)).health.runs[0]).toMatchObject({cost:.0095,status:'completed'});
  expect(fixture.qualify).toHaveBeenCalledTimes(1);
 },40000);
 it('yields a still-running scan after one extra read and preserves the existing reservation',async()=>{
  await adaptive();
  const run={id:'run10001',defaultDatasetId:'dataset10001',actId:'k2EGGSGLdqsrWoS6q',status:'RUNNING'};
  fixture.start.mockResolvedValueOnce(run);
  fixture.apify.mockResolvedValue({data:run});
  await runIntelligenceWorker();
  expect(fixture.start).toHaveBeenCalledTimes(1);
  expect(fixture.apify.mock.calls.map(c=>c[0])).toEqual(Array(2).fill('actor-runs/run10001'));
  expect((await workspace(owner)).health.runs[0].status).toBe('running');
  expect((await workspace(owner)).pending).toBe(.047);
  expect(fixture.qualify).not.toHaveBeenCalled();
 },30000);
 it('imports and qualifies in one pass, stores the final charge, events and timing, without reclassifying overlaps',async()=>{
  await adaptive();
  const post=story();
  await scan([post]);
  const first=await workspace(owner);
  expect(first.health.groups[0]).toMatchObject({covered:1,coverage:'covered',depth:8,authorized:true});
  expect(first.health.runs[0]).toMatchObject({receipt:'accepted',cost:.02,build:'build1234',events:{post:1}});
  expect(first.health.groups[0].checkpoint).toBe(first.health.runs[0].createdAt);
  expect(first.health.outcomes.stages[0].count).toBe(1);
  expect(first.health.outcomes.stages[0].median).toBeGreaterThan(.9);
  expect(first.health.outcomes.stages[1].count).toBe(1);
  expect(first.health.outcomes.stages[3].median).toBeNull();
  await adaptive();await scan([post],2);
  expect(fixture.qualify).toHaveBeenCalledTimes(1);
  expect((await workspace(owner)).health.groups[0].duplicates).toBe(1);
 });
 it('clipped groups retain their checkpoint and grow independently of other groups',async()=>{
  const second='https://www.facebook.com/groups/98765/';
  await source(owner,{url:second,name:'Other',enabled:true});await approveTestGroups();await adaptive();
  await scan([...Array.from({length:8},(_,i)=>({...story(),url:group+'posts/'+(10000+i)+'/'})),{...story(),inputUrl:second,url:second+'posts/1234567/'}]);
  const h=(await workspace(owner)).health;
  expect(h.groups.find(g=>g.id===src.id)).toMatchObject({coverage:'limited',checkpoint:null});
  expect(h.groups.find(g=>g.id!==src.id)?.checkpoint).toBeTruthy();
  expect(Date.parse(h.groups.find(g=>g.id===src.id)!.due!)-Date.now()).toBeLessThanOrEqual(301000);
  await db.query("UPDATE intelligence_sources SET next_due_at=now() WHERE id=$1",[src.id]);
  await runIntelligenceWorker();
  expect(fixture.start.mock.calls[1][0]).toEqual([group]);
  expect(fixture.start.mock.calls[1][1].depth).toBe(16);
  expect(fixture.start.mock.calls[1][1].since).toBe(fixture.start.mock.calls[0][1].since);
 });
 it('preserves incomplete history while resuming authorized monitoring from a fresh window',async()=>{
  await adaptive();
  await db.query("UPDATE intelligence_sources SET checkpoint_at=now()-interval '3 hours'");
  const prior=(await workspace(owner)).health.groups[0].checkpoint;
  await scan([]);
  expect(fixture.start.mock.calls[0][1].hours).toBe(4);
  expect((await workspace(owner)).health.groups[0]).toMatchObject({coverage:'empty',checkpoint:prior});
  await adaptive();await scan([raw],2);
  expect((await workspace(owner)).health.groups[0]).toMatchObject({coverage:'uncertain',checkpoint:prior});
  await adaptive();await scan([{...story(),time:new Date(Date.now()-86400000).toISOString()}],3);
  expect((await workspace(owner)).health.groups[0].checkpoint).toBe(prior);
  await db.query("UPDATE intelligence_sources SET checkpoint_at=now()-interval '50 hours',next_due_at=now()");
  const stale=(await workspace(owner)).health.groups[0];
  expect(stale.gap).toBe(true);
  await scan([],4);
  expect(fixture.start.mock.calls[3][1].hours).toBe(1);
  const restart=fixture.start.mock.calls[3][1].since;
  const resumed=(await workspace(owner)).health.groups[0];
  expect(resumed).toMatchObject({gap:false,coverage:'empty',checkpoint:stale.checkpoint,gaps:1,gapFrom:stale.checkpoint,gapTo:restart});
  expect(resumed.lastGapAt).toBeTruthy();
  await adaptive();await scan([story()],5);
  expect(fixture.start.mock.calls[4][1].since).toBe(restart);
  const current=(await workspace(owner)).health.groups[0];
  expect(current).toMatchObject({coverage:'covered',gaps:1,gapFrom:stale.checkpoint,gapTo:restart});
  expect(current.checkpoint).not.toBe(stale.checkpoint);
 });
 it('does not restart a quiet group without remaining allowance or permission',async()=>{
  await adaptive();
  await db.query("UPDATE intelligence_sources SET first_window_at=now()-interval '51 hours'");
  await db.query('UPDATE intelligence_settings SET monthly_limit_micros=0');
  await runIntelligenceWorker();
  expect((await workspace(owner)).health.groups[0]).toMatchObject({gap:true,gaps:0,checkpoint:null});
  await db.query("UPDATE intelligence_sources SET approved_until=now()-interval '1 minute'");
  await db.query('UPDATE intelligence_settings SET monthly_limit_micros=50000000');
  await runIntelligenceWorker();
  expect(fixture.start).not.toHaveBeenCalled();
  expect((await db.query("SELECT restart_since FROM intelligence_sources")).rows[0].restart_since).toBeNull();
 });
 it('excludes expired grants and revokes private sources without AI review',async()=>{
  await adaptive();await db.query("UPDATE intelligence_sources SET approved_until=now()-interval '1 minute'");
  await runIntelligenceWorker();expect(fixture.start).not.toHaveBeenCalled();
  await approveTestGroups();await scan([{...story(),groupPrivacy:'Private group'}]);
  expect(fixture.qualify).not.toHaveBeenCalled();
  expect((await workspace(owner)).health.groups[0]).toMatchObject({authorized:false,checkpoint:null});
  expect((await db.query('SELECT 1 FROM intelligence_opportunities')).rowCount).toBe(0);
 });
 it('records explicit 402 as zero, latches billing block and does not try again on the next tick',async()=>{
  await adaptive();fixture.start.mockRejectedValueOnce(new ApifyError(402));
  await runIntelligenceWorker();await adaptive();await runIntelligenceWorker();
  const h=(await workspace(owner)).health;
  expect(h.runs[0]).toMatchObject({status:'failed',receipt:'http_402',cost:0,error:'apify_allowance'});
  expect(h.collectionBlock).toContain('apify allowance');
  expect(fixture.start).toHaveBeenCalledTimes(1);
 });
 it('never releases a paid identity on GET failure or preliminary total',async()=>{
  await adaptive();await runIntelligenceWorker();fixture.apify.mockRejectedValueOnce(new ApifyError(402));
  await runIntelligenceWorker();
  expect((await workspace(owner)).health.runs[0]).toMatchObject({status:'running',cost:null,error:'apify_allowance'});
  await db.query('UPDATE intelligence_runs SET lease_until=NULL');
  fixture.apify.mockResolvedValueOnce({data:{actId:'k2EGGSGLdqsrWoS6q',id:'run12345',defaultDatasetId:'dataset12345',status:'SUCCEEDED',finishedAt:new Date().toISOString(),usageTotalUsd:0}});
  await runIntelligenceWorker();
  expect((await workspace(owner)).health.runs[0]).toMatchObject({status:'running',cost:null});
  expect(fixture.start).toHaveBeenCalledTimes(1);
 });
 it('keeps an unresolved terminal cost held, with no checkpoint or new start',async()=>{
  await adaptive();await scan([story()],1,{usageTotalUsd:null});await adaptive();await runIntelligenceWorker();
  const h=(await workspace(owner)).health;
  expect(h.runs[0].cost).toBeNull();expect(h.runs[0].held).toBeGreaterThan(0);
  expect(h.groups[0].checkpoint).toBeNull();expect(fixture.start).toHaveBeenCalledTimes(1);
  expect(h.runs[0].error).toBe('provider_cost_unknown');
  await db.query('UPDATE intelligence_runs SET lease_until=NULL');
  fixture.apify.mockReset().mockResolvedValueOnce({data:{id:'run10001',defaultDatasetId:'dataset10001',actId:'k2EGGSGLdqsrWoS6q',status:'SUCCEEDED',...paid(.012),startedAt:new Date(Date.now()-30000).toISOString(),finishedAt:new Date(Date.now()-14000).toISOString()}}).mockResolvedValueOnce(dataset([story()]));
  await runIntelligenceWorker();
  expect((await workspace(owner)).health.runs[0]).toMatchObject({cost:.012,status:'completed'});
  expect(fixture.start).toHaveBeenCalledTimes(1);
 });
 it('limits the initial cohort and enforces pilot review even after switching modes',async()=>{
  await adaptive();
  for(let i=1;i<=6;i++){await adaptive();await scan([story()],i);}
  await db.query('UPDATE intelligence_settings SET adaptive=false,next_run_at=now()');
  await runIntelligenceWorker();
  expect(fixture.start).toHaveBeenCalledTimes(6);
  expect((await workspace(owner)).settings.provider_block).toBe('pilot_review');
 });
 describe('reviewed two-group batch',()=>{
  const second='https://www.facebook.com/groups/87654/';
  const third='https://www.facebook.com/groups/67890/';
  async function preparePair(){
   await adaptive();
   for(let i=1;i<=6;i++){await adaptive();await scan([story()],i);}
   await saveSettings(owner,{...defaults,adaptive:true,enabled:false});
   await source(owner,{...src,name:'Past pilot',enabled:false});
   for(const url of [second,third])await source(owner,{url,name:url,enabled:true});
   await db.query("UPDATE intelligence_sources SET tier='fast',research_rank=CASE WHEN url=$1 THEN 1 ELSE 2 END,approval_ref='fictional clearance',approved_until=now()+interval '1 hour' WHERE enabled",[second]);
   const groups=(await workspace(owner)).sources.filter(g=>g.enabled).map(({id,url})=>({id,url}));
   return {operation:'startBatchPilot',reviewed:true,approvePaidPair:true,evidence:'Fictional review',groups};
  }
  const sendPair=(data:unknown)=>POST(new Request('http://localhost:3100/api/intelligence',{method:'POST',
   headers:{origin:'http://localhost:3100','content-type':'application/json'},body:JSON.stringify(data)}));
  async function prepareSix(){
    const pair=await preparePair();
    expect((await sendPair(pair)).status).toBe(200);
    for(let i=7;i<=9;i++){
      await adaptive();
      await scan([second,third].map((url,j)=>({...story(),inputUrl:url,url:url+'posts/88'+j+'/'})),i);
    }
    await saveSettings(owner,{...defaults,adaptive:true,enabled:false});
    await db.query("UPDATE intelligence_sources SET research_rank=NULL");
    const groups=[];
    for(const [key,rank,name,slug] of cohort){
      const url='https://www.facebook.com/groups/'+slug+'/';
      const id=randomUUID();
      await db.query(`INSERT INTO intelligence_sources(id,workspace_id,url,name,research_key,research_rank,research_pass,enabled,checkpoint_at)
        VALUES($1,$2,$3,$4,$5,$6,68,false,now()-interval '10 hours')`,[id,ws,url,name,key,rank]);
      groups.push({id,url,reference:'Fictional test permission',permitted:true,minute:new Date(Date.now()-120000).toISOString(),control:String(77000+rank)});
    }
    vi.spyOn(cadence,'staffed').mockReturnValue(true);
    return {operation:'startCohort',reviewed:true,approvePaidCohort:true,minimumScore:75,evidence:'Fictional review',groups};
  }
  afterEach(()=>vi.restoreAllMocks());
  function sixRows(p:Awaited<ReturnType<typeof prepareSix>>){
    return p.groups.map(g=>({...story(),inputUrl:g.url,url:g.url+'posts/'+g.control+'/',time:g.minute}));
  }
  it('pins all six exact core identities through the admin route, keeps history and never starts a thirteenth scan',async()=>{
    const p=await prepareSix(),history=(await workspace(owner)).health.runs.map(r=>r.id);
    fixture.context=member;
    expect((await sendPair(p)).status).toBe(403);
    fixture.context=owner;
    for(const change of [{url:group},{permitted:false},{control:p.groups[1].control},{minute:new Date(Date.now()-3600000).toISOString()}]){
      expect((await sendPair({...p,groups:[{...p.groups[0],...change},...p.groups.slice(1)]})).ok).toBe(false);
    }
    expect((await sendPair({...p,reviewTestId:randomUUID()})).ok).toBe(false);
    expect((await workspace(owner)).health.authorizedGroups).toBe(0);
    const controls=p.groups.map((g,i)=>i===0?{...g,control:undefined,minute:undefined}:g);
    expect((await sendPair({...p,groups:controls})).status).toBe(409);
    const result=await Promise.all([sendPair(p),sendPair(p)]);
    expect(result.map(r=>r.status).sort()).toEqual([200,409]);
    const view=await workspace(owner);
    expect(view.health.authorizedGroups).toBe(6);
    expect(view.settings.previous_pair?.sources).toHaveLength(2);
    expect(view.settings.alex_minimum_score).toBe(75);
    expect(view.health.runs.map(r=>r.id)).toEqual(history);
    const rows=sixRows(p);
    fixture.qualify.mockClear();
    for(let i=10;i<=12;i++){
      await adaptive();await scan(rows,i);
      expect(fixture.start.mock.calls.at(-1)?.[0].sort()).toEqual(p.groups.map(g=>g.url).sort());
      expect(fixture.start.mock.calls.at(-1)?.[1]).toMatchObject({hours:1,depth:32,holdMicros:448000});
      expect((await workspace(owner)).health.runs[0].groups.every(g=>g.coverage==='covered'&&g.controlMatched)).toBe(true);
    }
    await adaptive();await runIntelligenceWorker();
    expect(fixture.qualify).toHaveBeenCalledTimes(6);
    expect(fixture.start).toHaveBeenCalledTimes(12);
    expect(fixture.sms).not.toHaveBeenCalled();
    await saveSettings(owner,{...defaults,enabled:false,adaptive:true});
    expect((await workspace(owner)).health.authorizedGroups).toBe(0);
    expect((await sendPair(p)).ok).toBe(false);
  },30000);
  it('isolates sources, audits an older preview and verifies quiet without claiming coverage or changing the cap',async()=>{
    const p=await prepareSix();
    const groups=p.groups.map((g,i)=>[0,2,5].includes(i)?g:{...g,control:undefined,minute:undefined});
    expect((await sendPair({...p,groups,independent:true})).status).toBe(200);
    const rows=sixRows(p);
    const older={...rows[0],url:rows[0].inputUrl+'posts/62001/',time:new Date(Date.now()-56*60000).toISOString(),text:undefined};
    const checkpoint=async (i:number)=>(await db.query('SELECT checkpoint_at FROM intelligence_sources WHERE id=$1',[groups[i].id])).rows[0].checkpoint_at;
    const before=await checkpoint(1);
    fixture.qualify.mockClear();
    await scan([older,rows[0],rows[2],rows[5]],10,{usageTotalUsd:.038});
    const h=(await workspace(owner)).health,run=h.runs[0];
    expect(run.status).toBe('completed');
    expect(run.groups.find(g=>g.sourceId===groups[0].id)).toMatchObject({coverage:'covered',outside:1,returned:2,new:1,held:false});
    expect(run.groups.filter(g=>g.coverage==='empty'&&g.held)).toHaveLength(3);
    expect(await checkpoint(1)).toEqual(before);
    expect(await checkpoint(0)).not.toEqual(before);
    expect(run.cost).toBe(.038);
    expect(run.cap).toBe(.448);
    expect(h.pairCommitted).toBeCloseTo(.044);
    expect(fixture.qualify).toHaveBeenCalledTimes(3);
    const verify={operation:'confirmQuiet',runId:run.id,sourceId:groups[1].id,providerId:'run100010',
      newest:new Date(Date.now()-2*3600000).toISOString(),inspected:15,verified:true};
    fixture.context=member;
    expect((await sendPair(verify)).status).toBe(403);
    fixture.context=owner;
    for(const change of [{providerId:'wrongRun'},{sourceId:groups[0].id},{newest:new Date().toISOString()},{verified:false},{inspected:0}]){
      expect((await sendPair({...verify,...change})).ok).toBe(false);
    }
    expect((await sendPair(verify)).status).toBe(200);
    expect((await sendPair(verify)).status).toBe(409);
    expect(await checkpoint(1)).toEqual(before);
    const quiet=(await workspace(owner)).health;
    expect(quiet.runs[0].groups.find(g=>g.sourceId===groups[1].id)).toMatchObject({quiet:true,held:false,coverage:'empty'});
    expect(Date.parse(quiet.groups.find(g=>g.id===groups[1].id)!.due!)).toBeGreaterThan(Date.now()+9*60000);
    // The three healthy sources proceed alone. A control goes missing on one.
    await db.query('UPDATE intelligence_sources SET next_due_at=now() WHERE id<>$1',[groups[1].id]);
    const second={...rows[2],url:rows[2].inputUrl+'posts/62002/'};
    const protectedTime=await checkpoint(2);
    await scan([older,rows[0],second,rows[5]],11);
    expect(fixture.start.mock.calls.at(-1)?.[0].sort()).toEqual([0,2,5].map(i=>groups[i].url).sort());
    expect(fixture.start.mock.calls.at(-1)?.[1].holdMicros).toBe(229000);
    expect(await checkpoint(2)).toEqual(protectedTime);
    expect((await workspace(owner)).health.runs[0].groups.find(g=>g.sourceId===groups[2].id)).toMatchObject({coverage:'uncertain',held:true});
    await adaptive();
    const originalTime=await checkpoint(0);
    const reply={commentId:'201',profileId:'89',text:'How can we stop entering invoice details twice?',timeSource:'comment',time:new Date().toISOString(),commentUrl:rows[0].url+'?comment_id=201'};
    await scan([{...rows[0],text:undefined,topComments:[reply]},rows[1],{...rows[5],text:'Please stop contacting us.'}],12);
    const old=(await db.query('SELECT original_text FROM intelligence_opportunities WHERE source_id=$1',[groups[0].id])).rows[0];
    expect(old.original_text).toBe(raw.text);
    expect(await checkpoint(0)).toEqual(originalTime);
    expect((await workspace(owner)).health.runs[0].groups.find(g=>g.sourceId===groups[0].id)).toMatchObject({held:true,missingText:1});
    expect(fixture.start.mock.calls.at(-1)?.[0].sort()).toEqual([0,1,5].map(i=>groups[i].url).sort());
    expect(fixture.qualify).toHaveBeenCalledTimes(7);
    expect((await db.query('SELECT post_contact_declined FROM intelligence_opportunities WHERE source_id=$1',[groups[5].id])).rows[0].post_contact_declined).toBe(true);
    expect((await db.query('SELECT comments FROM intelligence_opportunities WHERE source_id=$1',[groups[0].id])).rows[0].comments[0].id).toBe('201');
    await adaptive();await runIntelligenceWorker();
    expect(fixture.start).toHaveBeenCalledTimes(12);
    expect(fixture.sms).not.toHaveBeenCalled();
  },30000);
  it('holds missing facts and uncertain identity, including old threads with returned comments',async()=>{
    const p=await prepareSix();
    expect((await sendPair({...p,independent:true})).status).toBe(200);
    const rows=sixRows(p),old=new Date(Date.now()-48*60000).toISOString();
    const bad=rows.slice(0,5).map(r=>({...r,text:'',time:old,url:r.inputUrl+'posts/80008/'}));
    await scan([...rows,{...bad[0],time:null},{...bad[1],timeSource:'unknown'},
      {...bad[2],url:bad[1].url},{...bad[3],topComments:[{text:'Need help'}]},
      {...bad[4],time:new Date().toISOString()}],10);
    const h=(await workspace(owner)).health;
    expect(h.runs[0].groups.filter(g=>g.held&&g.missingText===1)).toHaveLength(5);
    await adaptive();
    await scan([rows[5],{...rows[0],inputUrl:group}],11);
    expect(fixture.start.mock.calls.at(-1)?.[0]).toEqual([p.groups[5].url]);
    expect((await workspace(owner)).health.runs[0].groups[0]).toMatchObject({coverage:'uncertain',held:true});
    await adaptive();await runIntelligenceWorker();
    expect(fixture.start).toHaveBeenCalledTimes(11);
  },30000);
  it('allows the two reference controls with all six permissions but no inferred coverage for a silent source',async()=>{
    const p=await prepareSix();
    const groups=p.groups.map((g,i)=>i===0||i===2?g:{...g,control:undefined,minute:undefined});
    expect((await sendPair({...p,groups})).status).toBe(200);
    await scan(sixRows(p).slice(0,5),10);
    await adaptive();await runIntelligenceWorker();
    const h=(await workspace(owner)).health;
    expect(h.runs[0].groups.filter(g=>g.controlMatched===true)).toHaveLength(2);
    expect(h.runs[0].groups.filter(g=>g.coverage==='empty')).toHaveLength(1);
    expect(h.lastCollectionBlock).toBe('batch_receipt_review');
    expect(fixture.start).toHaveBeenCalledTimes(10);
  },30000);
  it('keeps uncertain checkpoints on a missing control, wrong minute or textless share even with a valid sibling row',async()=>{
    const p=await prepareSix();
    expect((await sendPair(p)).status).toBe(200);
    const rows=sixRows(p);
    const before=(await db.query('SELECT id,checkpoint_at FROM intelligence_sources WHERE enabled')).rows;
    await scan([...rows.slice(1),{...rows[0],url:rows[0].inputUrl+'posts/60001/'},
      {...rows[1],url:rows[1].inputUrl+'posts/60002/',text:undefined,attachments:[{title:'An offer'}]},
      {...rows[2],url:rows[2].inputUrl+'posts/60003/',text:'   '}].map(r=>r===rows[3]?{...r,time:new Date(Date.now()-600000).toISOString()}:r),10);
    const run=(await workspace(owner)).health.runs[0];
    expect(run.groups.filter(g=>g.controlMatched===false)).toHaveLength(2);
    expect(run.groups.filter(g=>g.coverage==='invalid'&&g.missingText===1)).toHaveLength(2);
    expect(run.groups.filter(g=>g.coverage==='covered')).toHaveLength(2);
    for(const g of p.groups.slice(0,4)){
      expect((await db.query('SELECT checkpoint_at FROM intelligence_sources WHERE id=$1',[g.id])).rows[0].checkpoint_at).toEqual(before.find(r=>r.id===g.id).checkpoint_at);
    }
    await adaptive();await runIntelligenceWorker();
    expect(fixture.start).toHaveBeenCalledTimes(10);
    expect((await workspace(owner)).health.lastCollectionBlock).toBe('batch_receipt_review');
  },30000);
  it('starts only the exact reviewed pair once, preserves six receipts and blocks the tenth start',async()=>{
   const payload=await preparePair();
   fixture.context=member;
   expect((await sendPair(payload)).status).toBe(403);
   fixture.context=owner;
   expect((await sendPair({...payload,groups:payload.groups.map(g=>({...g,url:group}))})).status).toBe(409);
   expect((await sendPair({...payload,reviewed:false})).ok).toBe(false);
   const approvals=await Promise.all([sendPair(payload),sendPair(payload)]);
   expect(approvals.map(r=>r.status).sort()).toEqual([200,409]);
   const active=await workspace(owner);
   expect(active.health.outcomes.adaptiveRuns).toBe(6);
   expect(active.health.pairUntil).toBeTruthy();
   expect(active.sources.filter(g=>g.enabled).map(g=>g.approved_until)).toEqual([active.health.pairUntil,active.health.pairUntil]);
   await expect(saveSettings(owner,{...defaults,enabled:true,adaptive:false})).rejects.toThrow();
   for(let i=7;i<=9;i++){
    await adaptive();
    await scan([second,third].map((url,j)=>({...story(),inputUrl:url,url:url+'posts/88'+j+'/'})),i);
    const [urls,window]=fixture.start.mock.calls.at(-1)!;
    expect(urls.sort()).toEqual([second,third].sort());
    expect(window).toMatchObject({depth:32,hours:1,holdMicros:156000});
   }
   await adaptive();await runIntelligenceWorker();
   expect(fixture.start).toHaveBeenCalledTimes(9);
   const done=await workspace(owner);
   expect(done.health.outcomes.adaptiveRuns).toBe(9);
   expect(done.settings.provider_block).toBe('pilot_review');
   expect(done.settings.pilot_reviewed_at).toBeNull();
   expect(fixture.sms).not.toHaveBeenCalled();
   await saveSettings(owner,{...defaults,enabled:false,adaptive:true});
   expect((await workspace(owner)).health.authorizedGroups).toBe(0);
   expect((await sendPair(payload)).status).toBe(409);
  });
  it('holds the next batch when the provider misses one of two sources',async()=>{
   const payload=await preparePair();
   expect((await sendPair(payload)).status).toBe(200);
   await scan([{...story(),inputUrl:second,url:second+'posts/9876/'}],7);
   await adaptive();await runIntelligenceWorker();
   expect(fixture.start).toHaveBeenCalledTimes(7);
   const data=await workspace(owner);
   expect(data.health.lastCollectionBlock).toBe('batch_receipt_review');
   expect(data.health.pairCommitted).toBe(.022);
   expect(data.health.outcomes.adaptiveRuns).toBe(7);
  });
  it('does not split an incompatible pair, overspend the batch or accept expired grants',async()=>{
   const payload=await preparePair();
   await db.query("UPDATE intelligence_sources SET approved_until=now()+interval '5 minutes' WHERE url=$1",[third]);
   expect((await sendPair(payload)).status).toBe(409);
   await db.query("UPDATE intelligence_sources SET approved_until=now()+interval '1 hour' WHERE url=$1",[third]);
   expect((await sendPair(payload)).status).toBe(200);
   await db.query("UPDATE intelligence_sources SET next_due_at=now()+interval '2 minutes' WHERE url=$1",[third]);
   await runIntelligenceWorker();
   expect((await workspace(owner)).health.lastCollectionBlock).toBe('batch_pair_not_ready');
   await adaptive();
   await db.query("INSERT INTO intelligence_spend(id,workspace_id,month,kind,reserved_micros,actual_micros) VALUES($1,$2,current_date,'ai',600000,600000)",[randomUUID(),ws]);
   await runIntelligenceWorker();
   expect(fixture.start).toHaveBeenCalledTimes(6);
   expect(await transaction(d=>reserve(d,ws,'ai',150001))).toBeNull();
   expect(await transaction(d=>reserve(d,ws,'sms',1))).toBeNull();
   await db.query("UPDATE intelligence_settings SET batch_started_at=now()-interval '31 minutes',batch_until=now()-interval '1 minute'");
   expect(await transaction(d=>reserve(d,ws,'ai',1))).toBeNull();
   await runIntelligenceWorker();
   expect(fixture.start).toHaveBeenCalledTimes(6);
  });
 });
 it('refuses a fourth pilot source before dispatch',async()=>{
  for(const id of [87654,87655,87656])await source(owner,{url:'https://www.facebook.com/groups/'+id+'/',name:'Group '+id,enabled:true});
  await approveTestGroups();await adaptive();await runIntelligenceWorker();
  expect(fixture.start).not.toHaveBeenCalled();expect((await workspace(owner)).health.lastCollectionBlock).toBe('pilot_group_limit');
 });

 it('rejects a short page even when the actor marks the run successful',async()=>{
   await adaptive();await runIntelligenceWorker();
   const data={actId:'k2EGGSGLdqsrWoS6q',id:'run12345',defaultDatasetId:'dataset12345',status:'SUCCEEDED',startedAt:new Date(Date.now()-18000).toISOString(),finishedAt:new Date(Date.now()-12000).toISOString(),...paid(.015)};
   fixture.apify.mockResolvedValueOnce({data}).mockResolvedValueOnce(dataset([story()],2));
   await runIntelligenceWorker();
   const h=(await workspace(owner)).health;
   expect(h.runs[0]).toMatchObject({status:'failed',cost:.015,imported:0});expect(h.groups[0].checkpoint).toBeNull();
   expect(fixture.qualify).not.toHaveBeenCalled();
 });
 it('reports separate delay stages, physical delivery and distinct milestones without treating a claim as a reply',async()=>{
  await adaptive();
  await db.query("UPDATE intelligence_sources SET tier='fast'");
  await db.query("UPDATE intelligence_settings SET alerts_enabled=true");
  await db.query("INSERT INTO sms_numbers(id,workspace_id,phone,account_sid,provider_sid,status) VALUES($1,$2,$3,$4,'PNaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','active')",[randomUUID(),ws,fixture.config.phoneNumber,fixture.config.accountSid]);
  await scan([story()]);
  expect(fixture.sms).toHaveBeenCalledTimes(1);
  expect(fixture.sms.mock.calls[0][0].text).toContain(q.assessment.problem);
  const id=(await workspace(owner)).items[0].id;
  await db.query("UPDATE intelligence_alerts SET event_at=now()-interval '25 minutes',event_discovered_at=now()-interval '20 minutes',reviewed_at=now()-interval '17 minutes',accepted_at=now()-interval '13 minutes',delivered_at=now()-interval '7 minutes'");
  await db.query("INSERT INTO intelligence_sales_events(workspace_id,opportunity_id,kind) VALUES($1,$2,'acknowledged')",[ws,id]);
  let outcome=(await workspace(owner)).health.outcomes;
  expect(outcome.conversations).toBe(0);expect(outcome.booked).toBe(0);
  expect(outcome.stages.slice(2,9).map(s=>s.median)).toEqual([4,12,18,12,18,null,null]);
  expect(outcome.stages.slice(9)).toMatchObject([
    {label:'Original posts · publication to first import',count:1,withinTen:1},
    {label:'Returned comments · publication to first import',count:0,median:null},
  ]);
  expect(outcome.stages[5].within).toBe(1);expect(outcome.stages[6].within).toBe(0);
  await db.query("INSERT INTO intelligence_sales_events(workspace_id,opportunity_id,kind,scheduled_for) VALUES($1,$2,'replied',NULL),($1,$2,'booked',now()+interval '2 days')",[ws,id]);
  outcome=(await workspace(owner)).health.outcomes;
  expect(outcome).toMatchObject({conversations:1,booked:1,paid:.022,pending:.5});
  const lead=await prospect(owner,{id,name:'Synthetic operator'});
  expect((await workspace(owner)).health.outcomes).toMatchObject({linked:1,won:0});
  await db.query("UPDATE leads SET status='won',converted_at=now() WHERE id=$1",[lead]);
  expect((await workspace(owner)).health.outcomes).toMatchObject({linked:1,won:1});
 });
 it('retains a real charge from an unsuccessful run and never advances coverage',async()=>{
  await adaptive();await scan([],1,{status:'FAILED',usageTotalUsd:.009});
  const h=(await workspace(owner)).health;
  expect(h.runs[0]).toMatchObject({status:'failed',provider:'FAILED',cost:.009});
  expect(h.groups[0].checkpoint).toBeNull();expect(fixture.qualify).not.toHaveBeenCalled();
 });
 it('records a provider overage in full, pauses and prevents importing or spending again',async()=>{
  await adaptive();await scan([story()],1,{usageTotalUsd:.09});
  const view=await workspace(owner);
  expect(view.settings).toMatchObject({enabled:false,provider_block:'provider_over_cap'});
  expect(view.health.runs[0]).toMatchObject({status:'failed',cost:.09});
  expect(view.health.groups[0].checkpoint).toBeNull();expect(fixture.qualify).not.toHaveBeenCalled();
 });

 it('retires an edited original post before another review, even with no comments',async()=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  const post={...story(),text:'Need help with invoice entry.'};
  const closed={...post,text:'Found someone, please stop contacting us.',time:new Date().toISOString()};
  // Deliberately optimistic model. The source must override an obsolete request.
  fixture.qualify.mockImplementation(async p=>({qualification:qualification({
    ...q,evidence:p.text,assessment:{...q.assessment,purposeEvidence:p.text}
  },p,true),costMicros:2000}));
  const current=async()=>(await db.query('SELECT * FROM intelligence_opportunities')).rows[0];
  expect(await importPost(ws,src,post)).toBe(true);
  await runIntelligenceWorker();
  const first=await current();
  expect((await workspace(owner)).health.grok.ready).toBe(1);
  await db.query("INSERT INTO sms_numbers(id,workspace_id,phone,account_sid,provider_sid,status) VALUES($1,$2,$3,$4,'PNaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','active')",[randomUUID(),ws,fixture.config.phoneNumber,fixture.config.accountSid]);
  await db.query("UPDATE intelligence_settings SET alerts_enabled=true");
  await importPost(ws,src,{...post,text:'  NEED HELP  with invoice entry. ',time:closed.time});
  expect((await current()).revision).toBe(first.revision);
  expect(await importPost(ws,src,closed)).toBe(false);
  expect(await current()).toMatchObject({
   id:first.id,original_text:closed.text,posted_at:first.posted_at,time_verified:true,created_at:first.created_at,
   qualification_status:'pending',qualification:null,score:null,event_at:null,event_discovered_at:null,
   reviewed_at:null,draft:'',evidence_version:first.evidence_version+1,revision:first.revision+1
  });
  expect((await workspace(owner)).health.grok.ready).toBe(0);
  expect(await runAlert()).toBe(false);
  await expect(prospect(member,{id:first.id,revision:first.revision,name:'Test'})).rejects.toThrow('Refresh');
  await expect(prospect(member,{id:first.id,name:'Test'})).rejects.toThrow('Refresh');
  await runIntelligenceWorker();
  expect(await current()).toMatchObject({score:0,qualification_status:'completed',draft:'',qualification:{category:'irrelevant'}});
  await importPost(ws,src,closed);
  await importPost(ws,src,post);
  await runIntelligenceWorker();
  expect(fixture.qualify).toHaveBeenCalledTimes(2);
  expect((await current()).original_text).toBe(closed.text);
  expect((await workspace(owner)).health.grok.ready).toBe(0);
  expect(fixture.sms).not.toHaveBeenCalled();
  expect((await db.query("SELECT * FROM intelligence_alerts")).rows).toHaveLength(0);
 });
 it('coalesces a post and reply edit, preserves human work and never refreshes the story publication',async()=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  const post={...story(),time:new Date(Date.now()-19*3600000).toISOString()};
  const c={commentId:'11',profileId:'42',commentUrl:post.url+'?comment_id=11',text:'More info soon.'};
  await importPost(ws,src,{...post,topComments:[c]});
  await runIntelligenceWorker();
  const first=(await workspace(owner)).items[0];
  await updateOpportunity(member,{...first,status:'reviewing',draft:'A human draft',notes:'Check first'});
  const edit={...post,text:'Need help with invoicing and time entry.',time:new Date().toISOString(),
   topComments:[{...c,text:'We have 40 employees.'}],url:group+'permalink/777/'};
  await Promise.all([importPost(ws,src,edit),importPost(ws,src,edit)]);
  const pending=(await db.query('SELECT * FROM intelligence_opportunities')).rows;
  expect(pending).toHaveLength(1);
  expect(pending[0]).toMatchObject({id:first.id,post_version:2,evidence_version:2,original_text:edit.text,
   qualification_status:'pending',comments:[{id:'11',text:edit.topComments[0].text}],draft:'A human draft',notes:'Check first'});
  fixture.qualify.mockResolvedValueOnce({qualification:{...q,evidence:edit.text,assessment:{...q.assessment,purposeEvidence:edit.text}},costMicros:2000});
  await runIntelligenceWorker();
  const item=(await workspace(owner)).items[0];
  expect(item).toMatchObject({draft:'A human draft',status:'reviewing',event_at:post.time,posted_at:post.time,
    event_discovered_at:pending[0].post_changed_at.toISOString(),post_url:post.url});
  expect(item.alert_reason).toContain('without a late alert');
  expect(item).not.toHaveProperty('post_prior_hashes');
  expect(fixture.qualify).toHaveBeenCalledTimes(2);
  expect((await workspace(owner)).health.grok.ready).toBe(0);
 });
 it('does not publish an undated original or accept conflicting identities and late runs after an unchanged scan',async()=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  const start=Date.now()-60000;
  const read=(p:unknown,t:number)=>importPost(ws,src,p,undefined,new Date(start+t));
  await read(raw,1);
  await read(raw,4);
  await read({...story(),text:'Old cached input'},2);
  await read({...story(),text:'Different owner',user:{id:'99'}},5);
  await expect(read({...story(),text:'Different group',facebookId:'98765',url:'https://www.facebook.com/groups/98765/posts/777/'},5)).rejects.toThrow('source');
  const first=(await db.query('SELECT * FROM intelligence_opportunities')).rows[0];
  expect(first).toMatchObject({post_version:1,evidence_version:1,original_text:raw.text,author_id:'42'});
  const edit={...story(),text:raw.text+' Manual entry takes all day.'};
  await read(edit,6);
  // The same run may supply a duplicate page with older text.
  await read(raw,6);
  await runIntelligenceWorker();
  const item=(await workspace(owner)).items[0];
  expect(item).toMatchObject({original_text:edit.text,posted_at:null,time_verified:false,event_at:null});
  expect((await workspace(owner)).health.grok.ready).toBe(0);
 });
 it('rejects an in-flight assessment after the original is closed and retains its actual cost',async()=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  const post=story(),closed={...post,text:raw.text+' Update: Found someone.'};
  await importPost(ws,src,post);
  fixture.qualify.mockImplementationOnce(async()=>{
    await importPost(ws,src,closed);
    return {qualification:q,costMicros:3200};
  }).mockImplementationOnce(async p=>({qualification:qualification(q,p,true),costMicros:2100}));
  await runIntelligenceWorker();await runIntelligenceWorker();
  const result=await workspace(owner,1,'all');
  expect(result.items[0]).toMatchObject({original_text:closed.text,score:0,draft:'',qualification_status:'completed'});
  expect(result.health.grok.ready).toBe(0);
  expect((await db.query("SELECT sum(actual_micros)::int AS total FROM intelligence_spend WHERE kind='ai'")).rows[0].total).toBe(5300);
  expect(fixture.qualify).toHaveBeenCalledTimes(2);
 });
 it.each(['comment','post'])('requires distinct later scans to corroborate a return to earlier %s text, never a replayed page',async kind=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  const post=story(),start=Date.now()-30000;
  const initial='Still looking for help with invoice entry.',closed='Found someone.';
  const cid=kind==='comment'?'18':null;
  const read=(text:string,run:number)=>importPost(ws,src,cid?{...post,topComments:[{
    commentId:cid,profileId:'42',time:post.time,timeSource:'comment',text,commentUrl:post.url+'?comment_id='+cid
  }]}:{...post,text},undefined,new Date(start+run*1000));
  fixture.qualify.mockImplementation(async p=>{
    const evidence=cid?p.comments[0].text:p.text;
    return {qualification:qualification({...q,evidence,assessment:{...q.assessment,purposeEvidence:evidence,sourceCommentId:cid}},p,true),costMicros:2000};
  });
  await read(initial,1);await runIntelligenceWorker();
  await read(closed,2);await runIntelligenceWorker();
  expect((await workspace(owner)).health.grok.ready).toBe(0);
  await read(initial,1);await read(initial,2);await read(initial,3);await read(initial,3);
  await read(closed,4); // intervening confirmation of closure discards the candidate
  await read(initial,5);await read(initial,5);
  await runIntelligenceWorker();
  expect(fixture.qualify).toHaveBeenCalledTimes(2);
  expect((await workspace(owner)).health.grok.ready).toBe(0);
  await read(initial,6);await runIntelligenceWorker();
  await read(initial,9);await read('This is stale and must not replace the latest evidence.',8);
  await runIntelligenceWorker();
  expect(fixture.qualify).toHaveBeenCalledTimes(3);
  const current=(await db.query('SELECT * FROM intelligence_opportunities')).rows[0];
  expect(current).toMatchObject({score:92,evidence_version:3,post_version:cid?1:3,event_at:new Date(post.time)});
  expect((await db.query('SELECT evidence_version FROM intelligence_grok_handoffs')).rows).toEqual([{evidence_version:3}]);
  if(cid)expect((await db.query('SELECT version FROM intelligence_seen_comments')).rows).toEqual([{version:3}]);
  expect((await workspace(owner)).health.grok.ready).toBe(1);
  // Even separate later scans of the old request cannot undo an explicit opt-out.
  await read('Please stop contacting us.',10);await runIntelligenceWorker();
  await read(initial,11);await read(initial,12);await runIntelligenceWorker();
  expect(fixture.qualify).toHaveBeenCalledTimes(4);
  expect((await workspace(owner)).health.grok.ready).toBe(0);
  expect((await db.query('SELECT score,evidence_version FROM intelligence_opportunities')).rows).toEqual([{score:0,evidence_version:4}]);
  await read(closed,13); // a cached resolution must not weaken the refusal
  await read(initial,14);await read(initial,15);
  await runIntelligenceWorker();
  expect((await workspace(owner)).health.grok.ready).toBe(0);
  expect((await db.query('SELECT score FROM intelligence_opportunities')).rows[0].score).toBe(0);
 });
 const refusals=['Please stop contacting us.','Please stop sending me DMs.','Please leave me alone.',
   'Please do not reach out again.','Please take me off your list.'];
 it.each(refusals.flatMap(phrase=>['post','comment'].map(kind=>({kind,phrase}))))(
 'keeps requester opt-out after novel $kind edits while accepting independent commenters · $phrase',async ({kind,phrase})=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  const post=story(),start=Date.now()-30000;
  const comment=(id:string,author:string,text:string)=>({commentId:id,profileId:author,time:post.time,timeSource:'comment',text,commentUrl:post.url+'?comment_id='+id});
  let selected:string|null=kind==='post'?null:'18';
  const read=async(text:string,run:number,extra:ReturnType<typeof comment>[]=[] )=>{
    const input=kind==='post'?{...post,text,topComments:extra}:{...post,topComments:[comment('18','42',text),...extra]};
    await importPost(ws,src,input,undefined,new Date(start+run*1000));
    await runIntelligenceWorker();
  };
  fixture.qualify.mockImplementation(async p=>{
    const evidence=selected?p.comments.find((c:{id:string})=>c.id===selected).text:p.text;
    return {qualification:qualification({...q,evidence,assessment:{...q.assessment,purposeEvidence:evidence,sourceCommentId:selected}},p,true),costMicros:2000};
  });
  const novel='Need a new workflow for our invoice entry team.';
  await read(raw.text,1);
  expect((await workspace(owner)).health.grok.ready).toBe(1);
  await read(raw.text+' '+phrase,2);
  const flag=async()=> (await db.query(kind==='post'
    ? 'SELECT post_contact_declined AS refused FROM intelligence_opportunities'
    : "SELECT contact_declined AS refused FROM intelligence_seen_comments WHERE comment_id='18'")).rows[0].refused;
  expect(await flag()).toBe(true);
  expect((await workspace(owner)).health.grok.ready).toBe(0);
  await read(novel,3);
  expect(await flag()).toBe(true);
  const result=await workspace(owner,1,'all');
  expect(result.items[0]).toMatchObject({score:0,draft:'',qualification:{suggestedComment:''}});
  expect(result.health.grok.ready).toBe(0);
  expect((await db.query('SELECT score,draft,qualification FROM intelligence_opportunities')).rows[0])
    .toMatchObject({score:0,draft:'',qualification:{suggestedComment:''}});
  await db.query("UPDATE intelligence_settings SET alerts_enabled=true");
  await db.query("INSERT INTO sms_numbers(id,workspace_id,phone,account_sid,provider_sid,status) VALUES($1,$2,$3,$4,'PNaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','active')",[randomUUID(),ws,fixture.config.phoneNumber,fixture.config.accountSid]);
  // Simulate a pre-fix high-scoring review to exercise both independent dispatch gates.
  await db.query("UPDATE intelligence_opportunities SET score=92,draft='stale',qualification=$1",[JSON.stringify({...q,assessment:{...q.assessment,sourceCommentId:selected}})]);
  expect(await prepareGrokHandoffs(db)).toBe(0);
  expect(await runAlert()).toBe(false);
  expect((await workspace(owner)).items).toHaveLength(0);
  const blocked=(await workspace(owner,1,'all')).items[0];
  expect(blocked).toMatchObject({contact_blocked:true,draft:'',score:0});
  await updateOpportunity(owner,{...blocked,notes:'Preserve historical notes',draft:'do not overwrite'});
  expect((await db.query('SELECT draft FROM intelligence_opportunities')).rows[0].draft).toBe('stale');
  selected='19';
  await read(novel,4,[comment('19','42','Still need invoice entry automation in our office.')]);
  expect((await workspace(owner,1,'all')).items[0].score).toBe(0);
  selected=null;
  await read('Our office still needs workflow help.',5);
  expect(fixture.sms).not.toHaveBeenCalled();
  expect((await workspace(owner)).health.grok.ready).toBe(0);
  selected='20';
  await read(novel+' Additional details.',6,[comment('20','99','Our separate business needs a payment workflow.')]);
  expect(fixture.sms).toHaveBeenCalledTimes(1);
  expect((await workspace(owner)).health.grok.ready).toBe(1);
  expect((await db.query('SELECT count(*)::int n FROM intelligence_opportunities')).rows[0].n).toBe(1);
 });
 it.each([null,false])('preserves a legacy comment refusal with flag %s and allows the unrelated original author',async flag=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  const post=story(),read=(text:string)=>importPost(ws,src,{...post,topComments:[{
    commentId:'28',profileId:'77',text,time:post.time,timeSource:'comment',commentUrl:post.url+'?comment_id=28'
  }]});
  await read('Please leave me alone.');
  await db.query('UPDATE intelligence_seen_comments SET contact_declined=$1',[flag]);
  const evidence='Our payroll needs a new intake workflow.';
  await read(evidence);
  fixture.qualify.mockImplementationOnce(async p=>({
    qualification:qualification({...q,evidence,assessment:{...q.assessment,purposeEvidence:evidence,sourceCommentId:'28'}},p,true),
    costMicros:2000,
  }));
  await runIntelligenceWorker();
  expect((await db.query('SELECT score FROM intelligence_opportunities')).rows[0].score).toBe(0);
  await read('Still need a workflow for payroll intake.');
  fixture.qualify.mockImplementationOnce(async p=>({qualification:qualification(q,p,true),costMicros:2000}));
  await runIntelligenceWorker();
  expect((await workspace(owner)).health.grok.ready).toBe(1);
 });
 it('recognizes a same-ID comment reopening with new wording immediately but keeps an old replay out',async()=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  const post=story(),time=new Date(Date.now()-7200000).toISOString();
  const read=(text:string)=>importPost(ws,src,{...post,topComments:[{commentId:'17',profileId:'42',text,
    time,timeSource:'comment',commentUrl:post.url+'?comment_id=17'}]});
  fixture.qualify.mockImplementation(async p=>{
    const evidence=p.comments[0].text;
    return {qualification:qualification({...q,evidence,assessment:{...q.assessment,purposeEvidence:evidence,sourceCommentId:'17'}},p,true),costMicros:2000};
  });
  await read('Still looking');await runIntelligenceWorker();
  await read('Found someone');await runIntelligenceWorker();
  await read('Still looking');await runIntelligenceWorker();
  expect(fixture.qualify).toHaveBeenCalledTimes(2);
  await read('Our contractor canceled. We need invoice help again.');await runIntelligenceWorker();
  const result=await workspace(owner);
  expect(result.items[0]).toMatchObject({score:92,event_at:time});
  expect(fixture.qualify).toHaveBeenCalledTimes(3);
  expect(result.health.grok.ready).toBe(0);
 });
 it('reassesses the same owner comment edited to found someone beyond position 20, and retires stale handoffs',async()=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  const post=story(),time=new Date(Date.now()-45000).toISOString();
  const ownerComment={commentId:'17',profileId:'42',text:'Still looking',commentUrl:post.url+'?comment_id=17',timeSource:'comment',time};
  const reactions=Array.from({length:27},(_,i)=>({...ownerComment,profileId:'88',commentId:String(100+i),commentUrl:post.url+'?comment_id='+(100+i),text:'Thanks!'}));
  const input=(text:string)=>({...post,topComments:[...reactions,{...ownerComment,text}]});
  await importPost(ws,src,input('Still looking'));
  await runIntelligenceWorker();
  expect(fixture.qualify.mock.calls[0][0].comments.some((c:{id:string})=>c.id==='17')).toBe(true);
  const before=(await db.query("SELECT first_seen_at,version FROM intelligence_seen_comments WHERE comment_id='17'")).rows[0];
  expect(before.version).toBe(1);
  expect((await workspace(owner)).health.grok).toEqual({ready:1,delivered:0});
  await importPost(ws,src,input('  still   LOOKING  '));await runIntelligenceWorker();
  expect(fixture.qualify).toHaveBeenCalledTimes(1);
  await importPost(ws,src,input('Found someone'));
  const pending=(await workspace(owner)).items[0];
  expect(pending).toMatchObject({qualification_status:'pending',score:null,event_at:null,draft:''});
  expect((await workspace(owner)).health.grok.ready).toBe(0);
  fixture.qualify.mockImplementationOnce(async p=>({qualification:qualification(structuredClone(q),p,true),costMicros:2000}));
  await runIntelligenceWorker();
  expect((await workspace(owner,1,'all')).items[0].qualification?.category).toBe('irrelevant');
  await importPost(ws,src,input('Found someone'));
  await importPost(ws,src,input('Still looking'));
  await runIntelligenceWorker();
  expect(fixture.qualify).toHaveBeenCalledTimes(2);
  const after=(await db.query("SELECT first_seen_at,version,changed_at,published_at FROM intelligence_seen_comments WHERE comment_id='17'")).rows[0];
  expect(after.version).toBe(2);expect(after.first_seen_at).toEqual(before.first_seen_at);
  expect(after.changed_at>after.first_seen_at).toBe(true);
  expect(after.published_at.toISOString()).toBe(time);
  expect((await workspace(owner)).items).toHaveLength(0);
  expect(fixture.sms).not.toHaveBeenCalled();
 });
 it('never makes an old comment urgent through a newer edit timestamp',async()=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  const time=new Date(Date.now()-3600000).toISOString();
  const c={commentId:'17',profileId:'44',commentUrl:raw.url+'?comment_id=17',text:'Still looking',timeSource:'comment',time};
  const post=story();
  await importPost(ws,src,{...post,topComments:[c]});await runIntelligenceWorker();
  const updated={...c,time:new Date(Date.now()-1000).toISOString(),text:'We lose a day a week entering invoices.'};
  await importPost(ws,src,{...post,topComments:[updated]});
  fixture.qualify.mockResolvedValueOnce({qualification:{...q,evidence:updated.text,assessment:{...q.assessment,sourceCommentId:'17',purposeEvidence:updated.text}},costMicros:2000});
  await runIntelligenceWorker();
  const item=(await workspace(owner)).items[0];
  expect(new Date(item.event_at!).toISOString()).toBe(time);
  expect(item.alert_reason).toContain('without a late alert');
  expect((await workspace(owner)).health.grok.ready).toBe(0);
 });
 it('stages a local handoff with SMS disabled, deduplicates workers, and binds independent proof to one workspace and version',async()=>{
  await adaptive();await scan([story()]);
  await Promise.all([prepareGrokHandoffs(db),prepareGrokHandoffs(db)]);
  const handoffs=(await db.query("SELECT * FROM intelligence_grok_handoffs")).rows;
  expect(handoffs).toHaveLength(1);expect(handoffs[0].signal_key).toBe('post');
  const handoff=handoffs[0];
  expect((await workspace(owner)).health.grok).toEqual({ready:1,delivered:0});
  expect((await workspace(other)).health.grok).toEqual({ready:0,delivered:0});
  expect((await db.query('SELECT 1 FROM intelligence_alerts')).rowCount).toBe(0);
  // A provider acknowledgment is independent of webhook acceptance.
  const receipt=(workspaceId:string,version:number)=>db.query("INSERT INTO intelligence_grok_receipts(workspace_id,handoff_id,evidence_version,provider_receipt_id,delivered_at) VALUES($1,$2,$3,'synthetic-ack',now())",[workspaceId,handoff.id,version]);
  await expect(receipt(ws2,handoff.evidence_version)).rejects.toThrow();
  await expect(receipt(ws,handoff.evidence_version+1)).rejects.toThrow();
  await receipt(ws,handoff.evidence_version);
  expect((await workspace(owner)).health.outcomes.stages[8]).toMatchObject({count:1,withinTen:1,within:1});
  await expect(receipt(ws,handoff.evidence_version)).rejects.toThrow();
  await runIntelligenceWorker();
  expect((await workspace(owner)).health.grok).toEqual({ready:0,delivered:1});
  expect((await db.query('SELECT 1 FROM intelligence_sales_events')).rowCount).toBe(0);
  expect(fixture.sms).not.toHaveBeenCalled();
 });
 it('stops offering a prepared signal after grant expiry or human claim',async()=>{
  await adaptive();await scan([story()]);
  await db.query("UPDATE intelligence_sources SET approved_until=now()-interval '1 second'");
  expect((await workspace(owner)).health.grok.ready).toBe(0);
  await approveTestGroups();
  await db.query("INSERT INTO intelligence_sales_events(workspace_id,opportunity_id,kind) SELECT workspace_id,id,'acknowledged' FROM intelligence_opportunities");
  expect((await workspace(owner)).health.grok.ready).toBe(0);
 });

 it.each(['failure','expiry','success'])('reviews changed evidence after a superseded AI %s while preserving the first charge',async mode=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  const post=story();
  const reply=(text:string)=>({...post,topComments:[{commentId:'71',text,profileId:'42',commentUrl:raw.url+'?comment_id=71'}]});
  await importPost(ws,src,reply('Still looking'));
  fixture.qualify.mockImplementationOnce(async()=>{
   await importPost(ws,src,reply('Found someone'));
   if(mode==='expiry'){
    await db.query("UPDATE intelligence_opportunities SET lease_until=now()-interval '1 minute'");
    // Simulate a stopped worker by invalidating the lease token. The active
    // review's catch path cannot access it. A later worker must recover.
    await db.query('UPDATE intelligence_opportunities SET lease_token=gen_random_uuid()');
   }
   if(mode!=='success')throw Error('fictional interrupted response');
   return {qualification:q,costMicros:2000};
  });
  fixture.qualify.mockImplementationOnce(async p=>({qualification:qualification(structuredClone(q),p,true),costMicros:2000}));
  await runIntelligenceWorker();await runIntelligenceWorker();await runIntelligenceWorker();
  const result=await workspace(owner,1,'all');
  expect(fixture.qualify).toHaveBeenCalledTimes(2);
  expect(result.items[0].qualification?.category).toBe('irrelevant');
  expect(result.health.grok.ready).toBe(0);
  expect(result.pending).toBe(mode==='success'?0:.01);
  expect(result.confirmed).toBe(mode==='success'?.004:.002);
  expect(fixture.sms).not.toHaveBeenCalled();
 });

 it('keeps watching a never-confirmed quiet source after repeated gaps without inventing a covered scan',async()=>{
  await adaptive();
  await db.query("UPDATE intelligence_sources SET first_window_at=now()-interval '4 days'");
  await scan([],1);await adaptive();await scan([],2);
  const group=(await workspace(owner)).health.groups[0];
  expect(group).toMatchObject({checkpoint:null,gaps:1,covered:0,coverage:'empty',gap:false});
  expect(fixture.start.mock.calls[0][1].since).toBe(fixture.start.mock.calls[1][1].since);
  await db.query("UPDATE intelligence_sources SET restart_since=now()-interval '51 hours',next_due_at=now()");
  await scan([],3);
  expect((await workspace(owner)).health.groups[0]).toMatchObject({checkpoint:null,gaps:2,covered:0,coverage:'empty'});
  expect(fixture.start.mock.calls[2][1].hours).toBe(1);
 });
 it('coalesces revised comment handoffs by selected signal and requires the newest reviewed version for a receipt',async()=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  const post=story(),time=new Date(Date.now()-20000).toISOString();
  const offer=async(text:string)=>{
   const comment={commentId:'55',profileId:'22',text,commentUrl:post.url+'?comment_id=55',timeSource:'comment',time};
   await importPost(ws,src,{...post,topComments:[comment]});
   fixture.qualify.mockResolvedValueOnce({qualification:{...q,evidence:text,assessment:{...q.assessment,sourceCommentId:'55',purposeEvidence:text}},costMicros:2000});
   await runIntelligenceWorker();
  };
  await offer('We need help with invoice exceptions.');
  const original=(await db.query("SELECT * FROM intelligence_grok_handoffs")).rows[0];
  expect(original.signal_key).toBe('comment:55');
  await offer('We need help retyping four hundred invoices a day.');
  const current=(await db.query("SELECT * FROM intelligence_grok_handoffs")).rows;
  expect(current).toHaveLength(1);expect(current[0].id).toBe(original.id);
  expect(current[0].evidence_version).toBe(original.evidence_version+1);
  await expect(db.query("INSERT INTO intelligence_grok_receipts(workspace_id,handoff_id,evidence_version,provider_receipt_id,delivered_at) VALUES($1,$2,$3,'obsolete-version',now())",[ws,original.id,original.evidence_version])).rejects.toThrow();
  expect((await workspace(owner)).health.grok).toMatchObject({ready:1,delivered:0});
 });
});
