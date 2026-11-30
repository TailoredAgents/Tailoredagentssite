import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {beforeAll,beforeEach,afterAll,describe,it,expect,vi} from 'vitest';
import type {DashboardContext} from '@/lib/dashboard/data';
import {getDatabasePool} from '@/lib/dashboard/db';
const fixture=vi.hoisted(()=>({context:null as DashboardContext|null,start:vi.fn(),apify:vi.fn(),qualify:vi.fn(),sms:vi.fn(),fetchSms:vi.fn(),cost:vi.fn(),config:{enabled:true,ready:true,accountSid:'AC'+'a'.repeat(32),phoneNumber:'+15005550006',baseUrl:'https://www.tailoredagents.com'}}));
vi.mock('server-only',()=>({}));
vi.mock('@/lib/dashboard/data',()=>({getOptionalDashboardContext:async()=>fixture.context}));
vi.mock('@/lib/twilio/config',()=>({getTwilioConfiguration:()=>fixture.config,TWILIO_MESSAGE_SID:/^SM[0-9a-f]{32}$/i}));
vi.mock('@/lib/twilio/provider',()=>({createSms:fixture.sms,fetchSms:fixture.fetchSms,fetchSmsCost:fixture.cost,TwilioProviderError:class extends Error{outcome='unknown';}}));
vi.mock('./provider',()=>({startCollection:fixture.start,apify:fixture.apify,qualifyPost:fixture.qualify}));
import {workspace,saveSettings,source,updateOpportunity,prospect,transaction,reserve,defaults} from './service';
import {runIntelligenceWorker,importPost} from './worker';
import {runAlert,receiveIntelligenceAlertStatus} from './alerts';
import {reconcileSmsCosts} from './sms-costs';
import {GET,POST} from '@/app/api/intelligence/route';
const url=process.env.TEST_INTELLIGENCE_DATABASE_URL,ws='00000000-0000-4000-8000-000000000001',ws2='a07b7fd3-886e-432a-8abb-16d06180a889';
function context(id:string,workspaceId=ws,role:DashboardContext['role']='owner'):DashboardContext{return {user:{id,name:id,email:id+'@example.test'},workspace:{id:workspaceId,slug:'test',name:'Synthetic'},role};}
const owner=context('intel-owner'),member=context('intel-member',ws,'member'),viewer=context('intel-viewer',ws,'viewer'),other=context('intel-other',ws2);
const group='https://www.facebook.com/groups/12345/',raw={inputUrl:group,url:group+'posts/777/',text:'Need invoice automation.',user:{id:'42',name:'Synthetic owner'},time:null,topComments:[]};
const q={title:'Invoice automation',score:92,category:'ai_automation',reason:'Asked for help.',evidence:raw.text,budget:'Unknown',suggestedComment:'Which invoice system do you use?',uncertainties:['Scope unknown'],assessment:{signal:'operational_pain',solutionFit:92,buyingIntent:0,confidence:'high',problem:'Invoice entry takes staff time.',possibleHelp:'Explore document extraction with human review.',discoveryQuestion:'Which invoice system is used?',sourceCommentId:null}};
describe.skipIf(!url)('Lead Intelligence isolated database',()=>{
 let db:ReturnType<typeof getDatabasePool>,src:{id:string;url:string};
 beforeAll(async()=>{const u=new URL(url!);if(!['localhost','127.0.0.1'].includes(u.hostname)||u.pathname!=='/ta_intelligence_test'||u.search||u.hash)throw Error('Only local ta_intelligence_test is allowed.');vi.stubEnv('DATABASE_URL',url!);vi.stubEnv('BETTER_AUTH_URL','http://localhost:3100');vi.stubEnv('BETTER_AUTH_SECRET','synthetic-secret-'.repeat(4));vi.stubEnv('NODE_ENV','test');db=getDatabasePool();await db.query('CREATE TABLE IF NOT EXISTS schema_migrations(filename text PRIMARY KEY)');for(const f of (await readdir('db/migrations')).filter(f=>f.endsWith('.sql')).sort()){if((await db.query('SELECT 1 FROM schema_migrations WHERE filename=$1',[f])).rowCount)continue;await db.query(await readFile('db/migrations/'+f,'utf8'));await db.query('INSERT INTO schema_migrations(filename) VALUES($1)',[f]);}},30000);
 beforeEach(async()=>{
 await db.query('TRUNCATE intelligence_spend,intelligence_settings,intelligence_sources,"user",leads,audit_logs,sms_numbers,request_rate_limits CASCADE');await db.query("INSERT INTO workspaces(id,slug,name,kind,status) VALUES($1,'intel-other','Other','internal','active') ON CONFLICT DO NOTHING",[ws2]);
 for(const c of [owner,member,viewer,other]){await db.query('INSERT INTO "user"(id,name,email) VALUES($1,$2,$3)',[c.user.id,c.user.name,c.user.email]);await db.query("INSERT INTO workspace_memberships(id,workspace_id,user_id,role,status) VALUES($1,$2,$3,$4,'active')",[randomUUID(),c.workspace.id,c.user.id,c.role]);}
 vi.stubEnv('LEAD_INTELLIGENCE_ENABLED','true');vi.stubEnv('APIFY_API_TOKEN','synthetic-only');vi.stubEnv('OPENAI_API_KEY','synthetic-only');fixture.cost.mockReset();fixture.context=owner;fixture.start.mockReset().mockResolvedValue({id:'run12345',defaultDatasetId:'dataset12345'});fixture.apify.mockReset();fixture.qualify.mockReset().mockResolvedValue({qualification:q,costMicros:2000});fixture.sms.mockReset().mockResolvedValue({sid:'SM'+'b'.repeat(32),status:'queued',accountSid:fixture.config.accountSid,from:fixture.config.phoneNumber,to:'+15005550009'});
 await source(owner,{url:group,name:'Synthetic group',enabled:true});src=(await workspace(owner)).sources[0];await saveSettings(owner,{...defaults,enabled:true,recipient_user_id:owner.user.id,recipient_phone:'+15005550009'});
 });
 afterAll(async()=>{await db?.end();delete (globalThis as {tailoredAgentsDatabasePool?:unknown}).tailoredAgentsDatabasePool;vi.unstubAllEnvs();});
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
 it('uses one provider POST under concurrent workers, then imports and qualifies',async()=>{await Promise.all([runIntelligenceWorker(),runIntelligenceWorker()]);expect(fixture.start).toHaveBeenCalledTimes(1);fixture.apify.mockResolvedValueOnce({data:{id:'run12345',defaultDatasetId:'dataset12345',status:'SUCCEEDED',usageTotalUsd:.02}});await runIntelligenceWorker();fixture.apify.mockResolvedValueOnce([raw]);await runIntelligenceWorker();await runIntelligenceWorker();const o=(await workspace(owner)).items[0];expect(o.qualification?.title).toBe(q.title);expect(fixture.qualify).toHaveBeenCalledTimes(1);expect((await workspace(owner)).used).toBe(.022);});
 it('accepts the daytime schedule and makes an interval change due without altering alert limits',async()=>{
  await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '6 hours'");
  await saveSettings(owner,{...defaults,enabled:true,interval_minutes:30});
  const settings=(await db.query('SELECT *,next_run_at<=now() due FROM intelligence_settings WHERE workspace_id=$1',[ws])).rows[0];
  expect(settings).toMatchObject({interval_minutes:30,due:true,minimum_score:80,monthly_limit_micros:'50000000',alerts_enabled:false});
 });
 async function completeRun(rows:unknown[],cost=.02){
  await runIntelligenceWorker();fixture.apify.mockResolvedValueOnce({data:{id:'run12345',defaultDatasetId:'dataset12345',status:'SUCCEEDED',usageTotalUsd:cost}});await runIntelligenceWorker();fixture.apify.mockResolvedValueOnce(rows);await runIntelligenceWorker();
 }
 async function startNextRun(){
  fixture.start.mockResolvedValue({id:'run67890',defaultDatasetId:'dataset67890'});await db.query('UPDATE intelligence_settings SET next_run_at=now()');
  // SKIP LOCKED can defer collection while qualification reserves its allowance.
  for(let i=0;i<12&&fixture.start.mock.calls.length<2;i++)await runIntelligenceWorker();
  expect(fixture.start).toHaveBeenCalledTimes(2);
 }
 it('narrows the next scan after a complete import, counts duplicates and never requalifies them',async()=>{
  await completeRun([raw]);await runIntelligenceWorker();expect(fixture.qualify).toHaveBeenCalledTimes(1);
  expect((await workspace(owner)).runs[0]).toMatchObject({new_posts:1,duplicate_posts:0,lookback_hours:48});
  await startNextRun();
  expect(fixture.start.mock.calls[1][1]).toBe(2);
  fixture.apify.mockResolvedValueOnce({data:{id:'run67890',defaultDatasetId:'dataset67890',status:'SUCCEEDED',usageTotalUsd:.01}});await runIntelligenceWorker();fixture.apify.mockResolvedValueOnce([raw]);await runIntelligenceWorker();await runIntelligenceWorker();
  expect(fixture.qualify).toHaveBeenCalledTimes(1);expect((await workspace(owner)).runs[0]).toMatchObject({new_posts:0,duplicate_posts:1});
 });
 it('records group-level scan evidence without inventing results for empty groups',async()=>{
  await source(owner,{url:'https://www.facebook.com/groups/98765/',name:'Empty group',enabled:true});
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
  fixture.apify.mockResolvedValueOnce({data:{id:'run12345',defaultDatasetId:'dataset12345',status:'SUCCEEDED',usageTotalUsd:.02}});await runIntelligenceWorker();
  await db.query("CREATE FUNCTION synthetic_intel_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic counter failure'; END $$");
  await db.query('CREATE TRIGGER synthetic_intel_failure BEFORE UPDATE ON intelligence_run_sources FOR EACH ROW EXECUTE FUNCTION synthetic_intel_failure()');
  try{
   fixture.apify.mockResolvedValueOnce([raw]);await runIntelligenceWorker();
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
  await db.query("UPDATE intelligence_opportunities SET qualification_status='completed',qualification=$2::jsonb,score=92 WHERE id=$1",[o.id,JSON.stringify(q)]);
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
  await completeRun([raw]);await source(owner,{url:'https://www.facebook.com/groups/98765/',name:'New group',enabled:true});
  await startNextRun();expect(fixture.start.mock.calls[1][1]).toBe(48);
 });
 it.each(['charge','post limit','invalid row'])('advances bounded monitoring after %s warning while preserving its visibility',async reason=>{
  const rows=reason==='post limit'?Array.from({length:20},(_,i)=>({...raw,url:group+'posts/'+(800+i)+'/'})):reason==='invalid row'?[{...raw,inputUrl:'https://evil.test/'}]:[raw];
  await completeRun(rows,reason==='charge'?.5:.02);expect((await workspace(owner)).runs[0].error_code).toBeTruthy();
  await startNextRun();expect(fixture.start.mock.calls[1][1]).toBe(2);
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
  const discovery={...q,score:70,evidence:text,assessment:{...q.assessment,solutionFit:70,buyingIntent:0,confidence:'medium'}};
  await db.query("UPDATE intelligence_opportunities SET qualification_status='completed',score=70,qualification=$2::jsonb,draft=$3 WHERE id=$1",[o.id,JSON.stringify(discovery),'What work is taking the most time right now?']);
  await saveSettings(owner,{...defaults,enabled:true,alerts_enabled:true,minimum_score:65,recipient_user_id:owner.user.id,recipient_phone:'+15005550009'});
  await db.query("INSERT INTO sms_numbers(id,workspace_id,phone,account_sid,provider_sid,status) VALUES($1,$2,$3,$4,'PNaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','active')",[randomUUID(),ws,fixture.config.phoneNumber,fixture.config.accountSid]);
  const night=(await db.query("SELECT ((now() AT TIME ZONE 'America/New_York')::date+time '01:00') AT TIME ZONE 'America/New_York' AS time")).rows[0].time;
  await runAlert(night);await db.query("UPDATE intelligence_spend SET reserved_micros=24900,actual_micros=24900 WHERE kind='sms'");expect(fixture.sms).toHaveBeenCalledTimes(1);expect(fixture.sms.mock.calls[0][0].text).toContain(raw.url);await runAlert(night);expect(fixture.sms).toHaveBeenCalledTimes(1);
  // Quiet hours are removed; the workspace's daily ceiling and shared budget remain.
  for(let i=0;i<5;i++){
   await importPost(ws,src,{...raw,url:group+'posts/'+(2000+i)+'/'});
   await db.query("UPDATE intelligence_opportunities SET qualification_status='completed',score=70,qualification=$2::jsonb,draft='What work takes the most time?' WHERE post_url=$1",[group+'posts/'+(2000+i)+'/',JSON.stringify(discovery)]);
  }
  for(let i=0;i<6;i++){await runAlert(night);await db.query("UPDATE intelligence_spend SET reserved_micros=24900,actual_micros=24900 WHERE kind='sms'");}
  expect(fixture.sms).toHaveBeenCalledTimes(5);
 });
 it('alerts on high fit despite zero buying intent, validates callbacks and never replays unknown sends',async()=>{const o=await opportunity();await db.query("UPDATE intelligence_opportunities SET qualification_status='completed',score=92,qualification=$2::jsonb,draft=$3 WHERE id=$1",[o.id,JSON.stringify(q),q.suggestedComment]);await saveSettings(owner,{...defaults,enabled:true,alerts_enabled:true,recipient_user_id:owner.user.id,recipient_phone:'+15005550009'});
 await db.query("INSERT INTO sms_numbers(id,workspace_id,phone,account_sid,provider_sid,status) VALUES($1,$2,$3,$4,'PNaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','active')",[randomUUID(),ws,fixture.config.phoneNumber,fixture.config.accountSid]);
 const noon=new Date();noon.setUTCHours(17);await Promise.all([runAlert(noon),runAlert(noon)]);expect(fixture.sms).toHaveBeenCalledTimes(1);const alert=(await db.query('SELECT * FROM intelligence_alerts')).rows[0];await expect(receiveIntelligenceAlertStatus(alert.id,{MessageSid:'SM'+'b'.repeat(32),MessageStatus:'delivered',AccountSid:'wrong',From:fixture.config.phoneNumber,To:'+15005550009'})).rejects.toThrow();
 await receiveIntelligenceAlertStatus(alert.id,{MessageSid:'SM'+'b'.repeat(32),MessageStatus:'delivered',AccountSid:fixture.config.accountSid,From:fixture.config.phoneNumber,To:'+15005550009'});await receiveIntelligenceAlertStatus(alert.id,{MessageSid:'SM'+'b'.repeat(32),MessageStatus:'sent',AccountSid:fixture.config.accountSid,From:fixture.config.phoneNumber,To:'+15005550009'});expect((await db.query('SELECT status FROM intelligence_alerts')).rows[0].status).toBe('delivered');
 await db.query("UPDATE intelligence_alerts SET status='unknown'");await runAlert(noon);expect(fixture.sms).toHaveBeenCalledTimes(1);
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

});
