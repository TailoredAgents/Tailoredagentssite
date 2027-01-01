import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {beforeAll,beforeEach,afterAll,describe,expect,it,vi} from 'vitest';
import {getDatabasePool} from '@/lib/dashboard/db';
import type {DashboardContext} from '@/lib/dashboard/data';
import {authorizeSource,defaults,prospect,resumeProvider,salesEvent,saveSettings,searchProspects,source,updateOpportunity,workspace} from './service';

vi.mock('server-only',()=>({}));
vi.mock('@/lib/twilio/config',()=>({getTwilioConfiguration:()=>({enabled:false,ready:false,baseUrl:'https://example.test'})}));
const url=process.env.TA_SALES_TEST_DATABASE_URL;
const ws='00000000-0000-4000-8000-000000000001', foreign='2682a1aa-f5ab-4b90-9248-c245474d9331';
const synthetic=(user:string,role:DashboardContext['role'],id=ws):DashboardContext=>({
  user:{id:user,name:user,email:user+'@example.test'},role,workspace:{id,slug:'fictional',name:'Test'},
});
const owner=synthetic('agent-one','owner'), editor=synthetic('agent-two','member');
const viewer=synthetic('agent-three','viewer'), other=synthetic('agent-four','owner',foreign);
const group={name:'Synthetic group',url:'https://www.facebook.com/groups/23456/',enabled:false};

describe.skipIf(!url)('Social handoff and activation database boundaries',()=>{
  let db:ReturnType<typeof getDatabasePool>,src:string,post:string;
  beforeAll(async()=>{
    const target=new URL(url!);
    if(!['127.0.0.1','localhost'].includes(target.hostname)||target.pathname!=='/ta_sales_intelligence_test'||target.search||target.hash)
      throw Error('Local ta_sales_intelligence_test database required');
    vi.stubEnv('DATABASE_URL',url!);
    vi.stubEnv('BETTER_AUTH_URL','http://localhost:3100');
    vi.stubEnv('BETTER_AUTH_SECRET','fictional-secret'.repeat(4));
    vi.stubEnv('NODE_ENV','test');
    vi.stubEnv('LEAD_INTELLIGENCE_ENABLED','false');
    db=getDatabasePool();
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations(filename text PRIMARY KEY)');
    for(const filename of (await readdir('db/migrations')).filter(f=>f.endsWith('.sql')).sort()){
      if((await db.query('SELECT 1 FROM schema_migrations WHERE filename=$1',[filename])).rowCount)continue;
      await db.query(await readFile('db/migrations/'+filename,'utf8'));
      await db.query('INSERT INTO schema_migrations(filename) VALUES($1)',[filename]);
    }
    await db.query("INSERT INTO workspaces(id,slug,name,kind,status) VALUES($1,'test-sales-social','Synthetic','internal','active') ON CONFLICT DO NOTHING",[foreign]);
  },60000);
  async function insertPost(ref:string){
    const id=randomUUID();
    await db.query(`INSERT INTO intelligence_opportunities(id,workspace_id,source_id,source_key,post_url,original_text)
      VALUES($1,$2,$3,$4,$5,'Synthetic business question')`,[id,ws,src,ref,group.url+'posts/'+ref+'/']);
    return id;
  }
  beforeEach(async()=>{
    await db.query('TRUNCATE intelligence_sources,intelligence_settings,intelligence_spend,leads,"user",audit_logs CASCADE');
    for(const c of [owner,editor,viewer,other]){
      await db.query('INSERT INTO "user"(id,name,email) VALUES($1,$2,$3)',[c.user.id,c.user.name,c.user.email]);
      await db.query("INSERT INTO workspace_memberships(id,workspace_id,user_id,role,status) VALUES($1,$2,$3,$4,'active')",[randomUUID(),c.workspace.id,c.user.id,c.role]);
    }
    await source(owner,group);
    src=(await db.query('SELECT id FROM intelligence_sources WHERE workspace_id=$1',[ws])).rows[0].id;
    post=await insertPost('77');
  });
  afterAll(async()=>{
    await db?.end();
    delete (globalThis as {tailoredAgentsDatabasePool?:unknown}).tailoredAgentsDatabasePool;
    vi.unstubAllEnvs();
  });
  const detail=async()=>(await workspace(owner,1,'all',post)).detail!;
  it('keeps group permission separate from inclusion, access and schedule',async()=>{
    const approval={operation:'authorizeSource',scope:'posts_and_permitted_comments',id:src,url:group.url,reference:'Fictional permission #1',until:new Date(Date.now()+3600000).toISOString(),tier:'fast',publicAndAuthorized:true,approvePaidCollection:true};
    await expect(authorizeSource(editor,approval)).rejects.toThrow();
    await expect(authorizeSource(other,approval)).rejects.toThrow();
    await expect(authorizeSource(owner,{...approval,url:group.url+'bad'})).rejects.toThrow();
    await expect(authorizeSource(owner,{...approval,until:'2024-01-01T00:00:00Z'})).rejects.toThrow();
    await expect(authorizeSource(owner,{...approval,approvePaidCollection:false})).rejects.toThrow();
    await expect(authorizeSource(owner,{...approval,publicAndAuthorized:false})).rejects.toThrow();
    expect((await workspace(owner)).sources[0].authorized).toBe(false);
    await authorizeSource(owner,approval);
    await saveSettings(owner,{...defaults,adaptive:true});
    const data=await workspace(editor);
    expect(data.settings.adaptive).toBe(true);
    expect(data.sources[0]).toMatchObject({authorized:true,enabled:true,approval_ref:null,tier:'fast'});
    await source(owner,{...group,id:src,enabled:false});
    expect((await workspace(owner)).sources[0]).toMatchObject({authorized:false,approved_until:null,enabled:false});
    await expect(source(owner,{...group,id:src,enabled:true})).rejects.toThrow();
    expect((await db.query('SELECT 1 FROM intelligence_spend')).rowCount).toBe(0);
  });
  it('stages more than 135 sources without approval, spending or a silent 25-group cap',async()=>{
    await db.query(`INSERT INTO intelligence_sources(id,workspace_id,url,name,enabled)
      SELECT gen_random_uuid(),$1,'https://www.facebook.com/groups/'||n||'/','Synthetic '||n,false
      FROM generate_series(10000,10133) n`,[ws]);
    await source(owner,{...group,url:'https://www.facebook.com/groups/999999/'});
    const data=await workspace(owner);
    expect(data.sources).toHaveLength(136);
    expect(data.sources.some(s=>s.enabled||s.authorized)).toBe(false);
    expect(data.pending+data.confirmed).toBe(0);
  });
  it('keeps past activity out of current conversion metrics when editing historical notes',async()=>{
    await db.query("UPDATE intelligence_opportunities SET status='replied' WHERE id=$1",[post]);
    await updateOpportunity(owner,{...await detail(),notes:'Saved another historical note'});
    expect((await detail()).receipts).toEqual([]);
  });
  it('requires an explicit admin action after provider recovery and retains uncertain charges',async()=>{
    const ref=randomUUID();
    await db.query("UPDATE intelligence_settings SET provider_block='apify_allowance'");
    const action={expectedBlock:'apify_allowance',billingConfirmed:true};
    await expect(resumeProvider(editor,action)).rejects.toThrow();
    await expect(resumeProvider(owner,{...action,billingConfirmed:false})).rejects.toThrow();
    await db.query("INSERT INTO intelligence_spend(id,workspace_id,month,kind,reserved_micros) VALUES($1,$2,date_trunc('month',now() AT TIME ZONE 'America/New_York')::date,'collection',500000)",[ref,ws]);
    await db.query("INSERT INTO intelligence_runs(id,workspace_id,spend_id,source_snapshot,status) VALUES($1,$2,$3,'[]','unknown')",[randomUUID(),ws,ref]);
    await expect(resumeProvider(owner,action)).rejects.toThrow('reconciliation');
    expect((await workspace(owner)).pending).toBe(.5);
    await db.query("UPDATE intelligence_runs SET status='failed'");
    await expect(resumeProvider(owner,action)).rejects.toThrow('reconciliation');
    await db.query("UPDATE intelligence_spend SET actual_micros=500000 WHERE id=$1",[ref]);
    await resumeProvider(owner,action);
    expect((await workspace(owner)).settings.provider_block).toBeNull();
    expect((await workspace(owner)).confirmed).toBe(.5);
    await db.query("UPDATE intelligence_settings SET provider_block='pilot_review'");
    const pilot={expectedBlock:'pilot_review',billingConfirmed:true};
    await expect(resumeProvider(owner,pilot)).rejects.toThrow();
    await expect(resumeProvider(owner,{...pilot,approveContinuation:true})).rejects.toThrow();
    await resumeProvider(owner,{...pilot,approveContinuation:true,pilotEvidence:'Fictional pilot metrics reference'});
    expect((await db.query('SELECT pilot_reviewed_at FROM intelligence_settings')).rows[0].pilot_reviewed_at).toBeTruthy();
    expect((await db.query('SELECT 1 FROM intelligence_runs')).rowCount).toBe(1);
  });
  it('records single-owner acknowledgement and distinct first milestones without sending anything',async()=>{
    const claim={id:post,revision:1,kind:'acknowledged'};
    await expect(salesEvent(viewer,claim)).rejects.toThrow();
    await expect(salesEvent(other,claim)).rejects.toThrow();
    const results=await Promise.allSettled([salesEvent(editor,claim),salesEvent(owner,claim)]);
    expect(results.filter(r=>r.status==='fulfilled')).toHaveLength(1);
    const item=await detail();
    expect(item.acknowledged_at).toBeTruthy();
    expect(item.status).toBe('reviewing');
    await updateOpportunity(editor,{...item,status:'contacted'});
    await updateOpportunity(editor,{...await detail(),status:'contacted',notes:'added details'});
    await salesEvent(editor,{id:post,revision:4,kind:'replied'});
    await salesEvent(editor,{id:post,revision:5,kind:'booked',scheduled:'2027-01-01T00:00:00Z'});
    await prospect(owner,{id:post,name:'Synthetic person'});
    await salesEvent(editor,{id:post,revision:7,kind:'met'});
    expect((await detail()).receipts.map(r=>r.kind).sort()).toEqual(['acknowledged','booked','contacted','converted','met','replied']);
    expect((await detail()).status).toBe('converted');
    expect((await db.query('SELECT 1 FROM lead_intro_jobs')).rowCount).toBe(0);
    expect((await db.query('SELECT 1 FROM intelligence_alerts')).rowCount).toBe(0);
  });
  it('reuses LinkedIn discussion identity and prevents a duplicate company across CRM intake',async()=>{
    const second=await insertPost('78');
    const input={id:post,revision:1,kind:'linkedin',url:'https://linkedin.com/posts/a-activity-12345678-a1',confirmed:true};
    await expect(salesEvent(owner,{...input,confirmed:false})).rejects.toThrow();
    await salesEvent(owner,input);
    const duplicate=await salesEvent(editor,{...input,id:second,url:'https://www.linkedin.com/feed/update/urn:li:activity:12345678/?tracking=x'});
    expect(duplicate).toEqual({ok:false,existingOpportunity:post});
    expect((await detail()).linkedin_ids).toEqual(['12345678']);
    const lead=await prospect(editor,{id:post,name:'Test person',company:'Synthetic Company, LLC',phone:'+15005550009'});
    for(const query of ['synthetic company LLC','500-555-0009'])expect((await searchProspects(editor,query))[0].id).toBe(lead);
    await expect(prospect(editor,{id:second,name:'Other',company:'synthetic company LLC'})).rejects.toThrow('already');
    await prospect(owner,{id:second,leadId:lead});
    expect((await db.query('SELECT 1 FROM leads')).rowCount).toBe(1);
    await db.query('UPDATE leads SET anonymized_at=now() WHERE id=$1',[lead]);
    expect((await db.query('SELECT 1 FROM intelligence_linkedin_discussions')).rowCount).toBe(0);
    expect((await db.query('SELECT 1 FROM intelligence_sales_events')).rowCount).toBe(0);
  });
});
