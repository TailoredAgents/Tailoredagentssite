import {it,expect,vi,afterEach} from 'vitest';
import {filteredWindow} from './filtered-window';
import {readRunLog} from './provider';
vi.mock('server-only',()=>({}));
const start=new Date('2026-12-31T17:00:00.000Z');
const window={url:'https://www.facebook.com/groups/12345/',start,hours:1,since:new Date(+start-1800000),total:8,groups:2,build:'build1234'};
const line=(text:string)=>start.toISOString()+'  '+text;
const sample='[GROUP_FEED] Group 12345: fetched 15 post(s) covering 2026-12-28T14:00:00.000Z → 2026-12-31T14:43:54.000Z, but none survived the active filter(s): newer-than=1 hour.';
const log=(more:string[]=[])=>['ACTOR:  Pulling container image of build build1234 from registry.',
 'ACTOR:  Running in restricted permission mode set by the token. Things may break!',
 sample,...more,'[GROUP_FEED] Processed 2/2 group(s).','Crawl finished.','[MAIN] Dataset item count: 8',
 '✓ 8 row(s) delivered. If this saved you time, a quick review helps a lot:'].map(line).join('\n');
it.each([401,403,429])('distinguishes a complete duration line from an access warning (%i)',code=>{
 const timing='[GROUP_FEED] Page payload length: 492653 (Processing: 1) fetched in '+code+' ms';
 const empty=log([timing]).replace('count: 8','count: 0').replace(/✓ 8 row.*$/,'[MAIN] zeroReason=filtered_out');
 expect(filteredWindow(empty,{...window,total:0}).kind).toBe('filtered');
 expect(filteredWindow(empty.replace(sample,timing),{...window,total:0}).kind).toBe('unproven');
 for(const msg of [String(code),'HTTP '+code,'status code: '+code,timing+' HTTP '+code,timing+' login wall',
   '[GROUP_FEED] access denied after '+code+' ms','[GROUP_FEED] '+code+' ms','private group','rate limit']){
   expect(filteredWindow(log([timing,msg]),window).kind).toBe('access');
 }
});
it('requires the explicit filtered-out terminal marker for an all-empty batch',()=>{
 const empty=log().replace('count: 8','count: 0').replace(/✓ 8 row.*$/,'[MAIN] zeroReason=filtered_out');
 expect(filteredWindow(empty,{...window,total:0}).kind).toBe('filtered');
 for(const bad of ['filtered_out','2/2','Crawl finished.','count: 0'])
   expect(filteredWindow(empty.replace(bad,'unknown'),{...window,total:0}).kind).toBe('unproven');
});
it('separates an attributed sibling login wall from a clean numeric feed',()=>{
 const mixed=log(['[GROUP_FEED] Initial fetch failed (Facebook returned login wall for https://www.facebook.com/groups/123456/); retrying, attempt 3/5']);
 expect(filteredWindow(mixed,window).kind).toBe('filtered');
 expect(filteredWindow(mixed,{...window,url:window.url.replace('12345','123456')}).kind).toBe('access');
 expect(filteredWindow(mixed,{...window,url:window.url.replace('12345','alias')}).kind).toBe('unproven');
});
it.each(['login wall','private group','Access denied','rate limited','restricted','CAPTCHA','HTTP 403','account blocked'])('holds unscoped %s',msg=>{
 expect(filteredWindow(log([msg]),window).kind).toBe('access');
});
it.each([log(['partial results']),log([sample]),log(['failed']),log(['truncated']),log(['timeout']),
 log().replace('1 hour','2 hours'),log().replace('12345','123456'),log().replace('14:43','16:43'),
 log().replace('14:43','16:10'),log().replace('8 row','7 row'),log().replace('build1234','oldBuild'),
 log().split('\n').slice(1).join('\n'),log().split('\n').slice(0,-1).join('\n'),'',log().replace('15 post','0 post')])
 ('rejects inconsistent, late or incomplete evidence %#',value=>expect(filteredWindow(value,window).kind).toBe('unproven'));
it.each([['officeforlawyers','30317457767'],['ustaxpreparergroup','151961386134884'],
 ['windowcleaningbusinessowners','903502462367987'],['quickbookstrainingevents','874248432610153']])
 ('matches only verified ID for %s and respects warnings on either address',(slug,id)=>{
   const named=window.url.replace('12345',slug), numeric=window.url.replace('12345',id);
   const sampleLog=log().replace('12345',id);
   expect(filteredWindow(sampleLog,{...window,url:named}).kind).toBe('filtered');
   expect(filteredWindow(log(),{...window,url:named}).kind).toBe('unproven');
   for(const url of [named,numeric])
     expect(filteredWindow(sampleLog+'\n'+line('login wall for '+url),{...window,url:named}).kind).toBe('access');
 });
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()});
it('reads only a bounded log on the same accepted identity, without redirects',async()=>{
 vi.stubEnv('APIFY_API_TOKEN','fictional');
 const fetcher=vi.fn().mockResolvedValueOnce(new Response(log())).mockResolvedValueOnce(new Response(log(),{status:206}))
   .mockResolvedValueOnce(new Response('x'.repeat(1_000_001)));
 vi.stubGlobal('fetch',fetcher);
 await expect(readRunLog('../runs')).rejects.toThrow();
 expect(await readRunLog('run10001')).toBe(log());
 await expect(readRunLog('run10001')).rejects.toThrow();
 await expect(readRunLog('run10001')).rejects.toThrow();
 expect(fetcher).toHaveBeenCalledTimes(3);
 for(const [url,options] of fetcher.mock.calls){
   expect(url).toBe('https://api.apify.com/v2/actor-runs/run10001/log');
   expect(options).toMatchObject({method:'GET',redirect:'error',cache:'no-store'});
 }
});
