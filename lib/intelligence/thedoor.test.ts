import {it,expect,vi,afterEach} from 'vitest';
vi.mock('server-only',()=>({}));
import {doorScope,watchScope} from './contract';
import {doorBuild,doorHold,doorId,doorReceipt,doorRequest} from './thedoor';
import {inspectUnknownStart} from './collection-recovery';
import {startCollection} from './provider';

const since='2027-01-01T15:00:00.000Z',startedAt='2027-01-01T15:30:00.000Z';
const url='https://www.facebook.com/groups/12345/',other='https://www.facebook.com/groups/67890/';
const targets=[{url,scope:doorScope},{url:other,scope:doorScope}];
const sources=[{id:'primary',url},{id:'second',url:other}];
const window={since,hours:1,depth:16,holdMicros:doorHold(2,16)};
const row={group_url:url,post_url:url+'permalink/555/',post_id:'555',text:'How can we automate quotes?',
  creation_timestamp:1798818127000,creation_time:'Fri, 01 Jan 2027 15:42:07 GMT',user_name:'Test',user_url:'profile',
  topComment:null,media:[{uri:'secret'}]};
it.each([
  ['653609307153887','warnerrobins','AtlantaWEP'],
  ['377050122475767','AtlantaWEP','warnerrobins'],
  ['521960291577669','charlestonbusinessnetwork','AtlantaWEP'],
])('accepts only the verified permalink for group %s (%s) and exact post',(gid,alias,wrongAlias)=>{
  const group='https://www.facebook.com/groups/'+gid+'/';
  const data={...row,group_url:group,group_id:gid,post_url:'https://www.facebook.com/groups/'+alias+'/permalink/555/'};
  const log=['ACTOR: Pulling container image of build '+doorBuild+' from registry.',
    '[Group 1/1] Synthetic ('+gid+') fetched=12 in_timeframe=1 out_timeframe=11',
    'INFO [Status message]: Done: 1 post from 1 link.'].map(l=>startedAt+' '+l).join('\n');
  const check=(r:unknown,receipt=log)=>doorReceipt(receipt,[{id:'primary',url:group}],[r],16);
  expect(check(data).rows[0]).toMatchObject({url:group+'posts/555/',legacyId:'555',facebookId:gid});
  for(const post_url of [data.post_url.replace(alias,alias+'2'),data.post_url.replace(alias,wrongAlias),
    data.post_url.replace('555','556'),data.post_url+'?comment_id=12'])
    expect(check({...data,post_url}).invalid.has('primary')).toBe(true);
  expect(check({...data,group_url:other}).complete).toBe(false);
  if(gid==='521960291577669'){
    for(const group_id of [undefined,'521960291577668'])expect(check({...data,group_id}).invalid.has('primary')).toBe(true);
  }
  expect(check({...data,visibility:'private'}).blocked.has('primary')).toBe(true);
  expect(check(data,log.replace('fetched=12','login required')).blocked.has('primary')).toBe(true);
});
it('isolates only an exact, reconciled private link in a mixed ten-source receipt',()=>{
  const urls=['10001','682391005183010',...Array.from({length:8},(_,i)=>String(20001+i))]
    .map(id=>'https://www.facebook.com/groups/'+id+'/');
  const batch=urls.map((url,i)=>({id:'group'+i,url}));
  const items=[31,32,33].map(n=>({...row,group_url:urls[1],post_id:String(n),
    post_url:'https://www.facebook.com/groups/LawnCareandLandscapingBusiness/permalink/'+n+'/'}));
  const denial='[Link] PRIVATE '+urls[0]+' (age_restricted_18_plus)';
  const done='INFO  [Status message]: Done: 3 posts from 1 of 10 links. 1 group is private. 8 groups had no posts in your time frame. The Log tab lists them.';
  const lines=['ACTOR: Pulling container image of build '+doorBuild+' from registry.',
    ...urls.map((u,i)=>'[Group '+(i+1)+'/10] Label ('+u.split('/')[4]+') fetched='+(i===0?0:i===1?15:12)+' in_timeframe='+(i===1?3:0)+' out_timeframe='+(i?12:0)),
    denial,...urls.slice(2).map(u=>'[Link] OUT_OF_TIME_FRAME '+u+' (public_group)'),done];
  const log=lines.map(l=>startedAt+' '+l).join('\n');
  const check=(s:string,rows:unknown[]=items)=>doorReceipt(s,batch,rows,16);
  const result=check(log);
  expect(result.complete).toBe(true);
  expect([...result.blocked]).toEqual(['group0']);
  expect(result.quiet.size).toBe(8);
  expect(result.rows[0]).toMatchObject({url:urls[1]+'posts/31/'});
  for(const bad of [log.replace(denial,'PRIVATE'),log.replace(denial,''),
      log.replace(denial,denial+'\n'+startedAt+' '+denial),
      log.replace(urls[0],urls[1]),log.replace(urls[0],other),log.replace(urls[2],urls[3]),
      log.replace(' (age_restricted_18_plus)',' (unknown)'),log.replace('8 groups had','7 groups had'),
      log.replace('3 posts from','4 posts from'),log.replace('fetched=0 in_timeframe=0 out_timeframe=0','fetched=1 in_timeframe=0 out_timeframe=1'),
      log.replace(done,''),log.replace(' (20002) fetched',' (20002) missing'),
      log+'\n'+startedAt+' ERROR: login required',log.replace(denial,'WARN retry\n'+startedAt+' '+denial)])
    expect(check(bad).complete).toBe(false);
  expect(check(log,items.slice(1)).complete).toBe(false);
  for(const change of [{group_url:urls[0]},{visibility:'private'},{post_id:'9999'},{post_url:other+'posts/31/'}])
    expect(check(log,[{...items[0],...change},...items.slice(1)]).complete).toBe(false);
});
it('isolates the exact Athens alias and a blank row alongside a private link in a seven-group receipt',()=>{
  const ids=['321456698290856','609879185205181','800155558823934','384237987584473','945927845425673','965488419022994','377050122475767'];
  const groups=ids.map(id=>({id,url:'https://www.facebook.com/groups/'+id+'/'}));
  const older=[0,2,5,6];
  const lines=['ACTOR: Pulling container image of build '+doorBuild+' from registry.',
    'ACTOR: Running in restricted permission mode set by the token. Things may break!',
    ...ids.map((id,i)=>'[Group '+(i+1)+'/7] Label ('+id+') fetched='+(i===4?0:12)+' in_timeframe='+(i===1||i===3?1:0)+' out_timeframe='+(i===4?0:older.includes(i)?12:11)),
    '[Link] PRIVATE '+groups[4].url+' (age_restricted_18_plus)',
    ...older.map(i=>'[Link] OUT_OF_TIME_FRAME '+groups[i].url+' (public_group)'),
    'INFO [Status message]: Done: 2 posts from 2 of 7 links. 1 group is private. 4 groups had no posts in your time frame. The Log tab lists them.'];
  const log=lines.map(l=>startedAt+' '+l).join('\n');
  const blank={...row,group_url:groups[1].url,post_url:'https://www.facebook.com/groups/athenssmallbiz/permalink/555/',text:null};
  const readable={...row,group_url:groups[3].url,post_url:groups[3].url+'posts/556/',post_id:'556'};
  const check=(b:unknown)=>doorReceipt(log,groups,[readable,b],16);
  const result=check(blank);
  expect([...result.invalid]).toEqual([]);
  expect(result.complete).toBe(true);
  expect([...result.blocked]).toEqual([ids[4]]);
  expect(result.quiet).toEqual(new Set(older.map(i=>ids[i])));
  expect(result.rows[1]).toMatchObject({inputUrl:groups[1].url,text:null});
  for(const change of [{post_url:blank.post_url.replace('athenssmallbiz','other')},{post_id:'1'},
    {group_url:groups[4].url},{visibility:'private'},{error:'denied'}])
    expect(check({...blank,...change}).complete).toBe(false);
});
function trace(extra='',ending=true){
  return ['ACTOR: Pulling container image of build '+doorBuild+' from registry.',
    '[Group 1/2] Fictional (12345) fetched=12 in_timeframe=1 out_timeframe=11',
    '[Group 2/2] Other (67890) fetched=6 in_timeframe=0/16 out_timeframe=5',
    '[Group 2/2] Other (67890) fetched=12 in_timeframe=0 out_timeframe=12',
    extra,...ending?['INFO [Status message]: Done: 1 post from 1 of 2 links.']:[]].filter(Boolean)
    .map(msg=>startedAt+' '+msg).join('\n');
}
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()});
it('issues just one bounded original-post request and refuses a mixed or legacy fallback',async()=>{
  vi.stubEnv('APIFY_API_TOKEN','synthetic-token');
  vi.stubEnv('LEAD_INTELLIGENCE_PROVIDER','thedoor');
  const send=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:{id:'fictional'}})));
  vi.stubGlobal('fetch',send);
  await expect(startCollection([...targets,{url,scope:watchScope}],window)).rejects.toThrow();
  await expect(startCollection(targets,{...window,holdMicros:1})).rejects.toThrow();
  await expect(startCollection(targets,{...window,trailingPages:10})).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
  await startCollection(targets,window);
  expect(send).toHaveBeenCalledTimes(1);
  const [path,options]=send.mock.calls[0];
  expect(path).toContain('actors/thedoor~facebook-group-post-scraper/runs?build=1.8.56&memory=1024&maxTotalChargeUsd=0.0545');
  expect(path).toContain('restartOnError=false');
  expect(JSON.parse(options.body)).toEqual({url:[url,other],maxPosts:16,maxPostsPerRun:32,sortingOrder:'newest_posts',
    postsNewerThanHours:1,onlyNewPosts:false,includeTopComment:false,fetchAllComments:false,
    fetchCommentReplies:false,skipNoTextPosts:false,skipSpamPosts:false,filterAgain:false});
});
it('uses numeric terminal receipts regardless of input order and strips provider-only fields',()=>{
  const result=doorReceipt(trace(),[...sources].reverse(),[row],16);
  expect(result.complete).toBe(true);
  expect([...result.quiet]).toEqual(['second']);
  expect([...result.invalid]).toEqual([]);
  expect(result.rows).toEqual([{url:url+'posts/555/',inputUrl:url,facebookId:'12345',legacyId:'555',time:'2027-01-01T15:42:07.000Z',timeSource:'story',text:row.text,topComments:[]}]);
});
it('distinguishes Apify restricted credential mode from restricted group access',()=>{
  const limited='ACTOR: Running in restricted permission mode set by the token. Things may break!';
  expect(doorReceipt(trace(limited),sources,[row],16).complete).toBe(true);
  for(const warning of [limited+' login required','ACTOR: restricted','access restricted'])
    expect(doorReceipt(trace(warning),sources,[row],16).complete).toBe(false);
  const attributed=doorReceipt(trace('[Group 2/2] Other (67890) '+limited),sources,[row],16);
  expect(attributed.blocked.has('second')).toBe(true);
});
it('accepts Apify SGR color on platform labels with padded INFO, never decorated denials',()=>{
  const actor='\x1b[33mACTOR: \x1b[39m';
  const log=trace('ACTOR: Running in restricted permission mode set by the token. Things may break!')
    .replaceAll('ACTOR: ',actor).replace('INFO ','\x1b[32mINFO\x1b[39m  ');
  const check=doorReceipt(log,sources,[row],16);
  expect([check.complete,check.restrictedToken]).toEqual([true,true]);
  expect(doorReceipt(log.replace('Things may break!','Things may break! \x1b[31mlogin required\x1b[0m'),sources,[row],16).complete).toBe(false);
  expect(doorReceipt(log.replace('Done:','Not Done:'),sources,[row],16).complete).toBe(false);
  expect(doorReceipt(log.replace('Done:','\x1b[2KDone:'),sources,[row],16).complete).toBe(false);
});
it('isolates explicit access warnings and refuses ambiguous warnings or incomplete receipt evidence',()=>{
  const result=doorReceipt(trace('[Group 2/2] Other (67890) login required'),sources,[row],16);
  expect(result.complete).toBe(true);
  expect([...result.blocked]).toEqual(['second']);
  expect(result.quiet.size).toBe(0);
  expect(doorReceipt(trace('ERROR: access denied'),sources,[row],16).complete).toBe(false);
  expect(doorReceipt(trace('',false),sources,[row],16).complete).toBe(false);
  expect(doorReceipt(trace().replace(doorBuild,'unknown'),sources,[row],16).complete).toBe(false);
  expect(doorReceipt(trace(),sources,[{...row,group_url:other+'bad'}],16).complete).toBe(false);
});
it.each([{post_url:other+'posts/555/'},{post_id:'444'},{creation_timestamp:1798818127},{comments:[{text:'test'}]},
  {topComment:{text:'test'}},{group_privacy:'private'}])('rejects conflicting, private and excess input %j',bad=>{
  const result=doorReceipt(trace(),sources,[{...row,...bad}],16);
  expect(result.invalid.has('primary')||result.blocked.has('primary')).toBe(true);
  expect(result.quiet.has('second')).toBe(true);
});
it('matches an uncertain start only on exact actor, input, build, budget and receipt, without repeat POST',async()=>{
  const run={actId:doorId,startedAt,id:'paid123',defaultDatasetId:'data123',defaultKeyValueStoreId:'store123',
    buildId:doorBuild,options:{maxTotalChargeUsd:.0545,memoryMbytes:1024,restartOnError:false}};
  const {input}=doorRequest(targets,window);
  const match=(args:unknown,items=[run])=>inspectUnknownStart(startedAt,[url,other],async path=>{
    if(path.startsWith('actors/thedoor~'))return {data:{total:items.length,items}};
    if(path==='actor-runs/'+run.id)return {data:run};
    if(path==='key-value-stores/store123/records/INPUT')return args;
    throw Error('unexpected request');
  },new Date('2027-01-01T17:00Z'),window,true);
  expect(await match(input)).toEqual({kind:'found',providerId:run.id,datasetId:'data123'});
  expect(await match({...input,fetchAllComments:true})).toBeNull();
  expect(await match(input,[])).toBeNull();
  expect(await match(input,[{...run,actId:'k2EGGSGLdqsrWoS6q'}])).toBeNull();
});
