import {it,expect,vi} from "vitest";
import {runScheduledWorkers} from "../../scripts/scheduled-workers.mjs";
const env={MEETING_WORKER_ENABLED:"false",SEARCH_CONSOLE_SYNC_URL:"https://www.tailoredagents.com/api/cron/search-console",SEARCH_CONSOLE_SYNC_SECRET:"r".repeat(32),SEO_WORKER_URL:"https://www.tailoredagents.com/api/cron/seo",SEO_WORKER_SECRET:"s".repeat(32)};
it("attempts SEO even when reporting fails and retains redirect refusal",async()=>{
  const fetcher=vi.fn(async (url: URL, _options: RequestInit)=>new Response(JSON.stringify({ok:true,more:false}),{status:url.pathname.endsWith('/seo')?200:302}));
  expect(await runScheduledWorkers(env,{fetcher,log:()=>{}})).toBe(false);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls.every(c=>c[1].redirect==='manual')).toBe(true);
});
it("attempts reporting when SEO is misconfigured without disclosing credentials",async()=>{
  const fetcher=vi.fn(async()=>Response.json({ok:true})),log=vi.fn();
  expect(await runScheduledWorkers({...env,SEO_WORKER_SECRET:''},{fetcher,log})).toBe(false);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(log.mock.calls)).not.toContain(env.SEARCH_CONSOLE_SYNC_SECRET);
});
it("honours saved-stage delay and ends within the overall allowance",async()=>{
  let elapsed=0;const delays:number[]=[];
  const fetcher=vi.fn(async()=>{elapsed+=90000;return Response.json({ok:true,more:true,retryAfterMs:2000});});
  await runScheduledWorkers({...env,SEARCH_CONSOLE_SYNC_URL:'bad'},{fetcher,now:()=>elapsed,sleep:async ms=>{elapsed+=ms;delays.push(ms);},log:()=>{}});
  expect(fetcher).toHaveBeenCalledTimes(2);expect(delays).toEqual([2050,2050]);expect(elapsed).toBeLessThanOrEqual(210000);
});
it("can disable SEO without interrupting existing reporting",async()=>{
  const fetcher=vi.fn(async()=>Response.json({ok:true,metaLeads:{checked:1},voice:{checked:1},callRecordings:{checked:1}})),log=vi.fn();
  expect(await runScheduledWorkers({...env,SEO_WORKER_URL:''},{fetcher,log})).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(1);expect(log.mock.calls).toHaveLength(4);
});
it("does not let a retry delay run beyond the overall deadline",async()=>{
  let elapsed=0;const sleep=vi.fn(async()=>{});
  const fetcher=vi.fn(async()=>{elapsed=209000;return Response.json({ok:true,more:true,retryAfterMs:2000});});
  await runScheduledWorkers({...env,SEARCH_CONSOLE_SYNC_URL:'bad'},{fetcher,now:()=>elapsed,sleep,log:()=>{}});
  expect(sleep).not.toHaveBeenCalled();expect(fetcher).toHaveBeenCalledTimes(1);
});

it("ignores stale planning configuration and still runs reporting and SEO", async () => {
  const fetcher = vi.fn(async (_url: URL) => Response.json({ok: true}));
  const stale = {...env, FACTORY_WORKER_URL:"https://www.tailoredagents.com/api/cron/factory"};
  expect(await runScheduledWorkers(stale, {fetcher, log:vi.fn()})).toBe(true);
  expect(fetcher.mock.calls.map(([url]) => url.pathname)).toEqual(["/api/cron/search-console", "/api/cron/seo"]);
});

it("runs the authenticated meeting lane independently and can pause it",async()=>{
 const fetcher=vi.fn(async()=>Response.json({ok:true,more:false}));
 expect(await runScheduledWorkers({...env,MEETING_WORKER_ENABLED:undefined},{fetcher,log:()=>{}})).toBe(true);
 expect(fetcher).toHaveBeenCalledTimes(3);
});

it("reports assistant failures even when reporting succeeded and preserves other lanes",async()=>{
 const fetcher=vi.fn(async(url:URL)=>Response.json({ok:true,checked:0,failed:0,more:false,...(url.pathname.endsWith('/search-console')?{assistant:{checked:1,failed:1,more:false}}:{})})),log=vi.fn();
 expect(await runScheduledWorkers(env,{fetcher,log})).toBe(false);
 expect(fetcher).toHaveBeenCalledTimes(2);expect(log).toHaveBeenCalledWith('Assistant: 1 checked; 1 need review.');
 expect(JSON.stringify(log.mock.calls)).not.toContain(env.SEARCH_CONSOLE_SYNC_SECRET);
});
it("records a healthy idle assistant without starting extra requests",async()=>{
 const fetcher=vi.fn(async()=>Response.json({ok:true,assistant:{checked:0,failed:0,more:false}})),log=vi.fn();
 expect(await runScheduledWorkers({...env,SEO_WORKER_URL:''},{fetcher,log})).toBe(true);
 expect(fetcher).toHaveBeenCalledTimes(1);expect(log).toHaveBeenCalledWith('Assistant: 0 checked; 0 need review.');
});

it("rechecks only the accepted run in the existing reporting lane, even on repeated RUNNING responses",async()=>{
 const receipt="ad1d8a3b-9d13-40ee-b30c-cb154d23d339";
 let elapsed=0;
 const fetcher=vi.fn(async(_url:URL,options:RequestInit)=>{
   elapsed+=new Headers(options.headers).has('x-ta-intelligence-receipt')?1000:23000;
   return Response.json({ok:true,more:false,intelligence:{checked:1,receipt}});
 });
 expect(await runScheduledWorkers({...env,SEO_WORKER_URL:''},{fetcher,now:()=>elapsed,sleep:async(ms:number)=>{elapsed+=ms;},log:()=>{}})).toBe(true);
 expect(fetcher.mock.calls.map(c=>new Headers(c[1].headers).get('x-ta-intelligence-receipt'))).toEqual([null,receipt,receipt,receipt,receipt]);
 expect(elapsed).toBeLessThanOrEqual(100000);
});
it("settles the observed 82s run just after poll three within the original deadline",async()=>{
 const receipt="ad1d8a3b-9d13-40ee-b30c-cb154d23d339";
 for(const duration of [29000,69000]){
   let elapsed=0,started=0,settled=0;
   const reads:number[]=[];
   const fetcher=vi.fn(async(_url:URL,options:RequestInit)=>{
     const id=new Headers(options.headers).get("x-ta-intelligence-receipt");
     if(!id){started++;elapsed+=duration}
     else {
       expect(id).toBe(receipt);
       reads.push(elapsed);
       // Actor started 3s after the script. Final billing follows by 10.1s.
       if(elapsed>=3000+82000+10100)settled++;
       elapsed+=200;
     }
     return Response.json({ok:true,more:false,intelligence:{checked:1,receipt:settled?undefined:receipt}});
   });
   expect(await runScheduledWorkers({...env,SEO_WORKER_URL:''},{fetcher,now:()=>elapsed,sleep:async(ms:number)=>{elapsed+=ms;},log:()=>{}})).toBe(true);
   expect(started).toBe(1);
   expect(reads).toEqual(duration===29000?[47000,65200,83400,101600]:[87000,105200]);
   expect(settled).toBe(1);
   expect(reads.every(t=>t+90000<=210000)).toBe(true);
 }
});

it('keeps receipt polls separate from a single extra batch within the cron deadline',async()=>{
 const first='ad1d8a3b-9d13-40ee-b30c-cb154d23d339',second='ad1d8a3b-9d13-40ee-b30c-cb154d23d340';
 for (const scenario of ['settled','busy','slow','failed','off','timeout']){
   let elapsed=0;
   const calls:string[]=[];
   const fetcher=vi.fn(async(_url:URL,options:RequestInit)=>{
     const headers=new Headers(options.headers);
     const receipt=headers.get('x-ta-intelligence-receipt'),after=headers.get('x-ta-intelligence-after');
     expect(receipt && after).toBeFalsy();
     calls.push(receipt?'poll '+receipt:after?'after '+after:'normal');
     if (after) {
       if(scenario==='timeout')throw Error('timeout');
       elapsed+=29000;
       return Response.json({ok:true,intelligence:{checked:1,receipt:second,firstBatch:second}});
     }
     if(receipt){
       elapsed+=500;
       return Response.json({ok:true,intelligence:{checked:1,receipt:scenario==='busy'?receipt:undefined}});
     }
     elapsed+=scenario==='slow'?85000:28000;
     return Response.json({ok:true,intelligence:{checked:1,receipt:first,failed:scenario==='failed'?1:0,
       firstBatch:scenario==='off'?undefined:first}});
   });
   const ok=await runScheduledWorkers({...env,SEO_WORKER_URL:''},{fetcher,now:()=>elapsed,sleep:async(ms:number)=>{elapsed+=ms;},log:()=>{}});
   expect(ok).toBe(scenario!=='timeout');
   expect(elapsed).toBeLessThanOrEqual(210000);
   expect(calls.filter(c=>c.startsWith('after'))).toEqual(['settled','timeout'].includes(scenario)?['after '+first]:[]);
   if(scenario==='settled')expect(calls).toEqual(['normal','poll '+first,'after '+first,'poll '+second]);
 }
});

it('finds room for more than 58 serial starts in 48 ticks with explicit slow and carryover ticks',async()=>{
 let starts=0,active=0;
 for(let tick=1;tick<=48;tick++){
   const first='ad1d8a3b-9d13-40ee-b30c-cb154d23d339';
   const occupied=tick%10===2;
   let elapsed=0;
   const fetcher=vi.fn(async(_url:URL,options:RequestInit)=>{
     expect(active++).toBe(0);
     const after=new Headers(options.headers).get('x-ta-intelligence-after');
     if(after)expect(after).toBe(first);
     if(!occupied)starts++;
     elapsed+=!after && tick%5===0?106300:52400;
     active--;
     return Response.json({ok:true,intelligence:{checked:1,firstBatch:after||occupied?undefined:first}});
   });
   expect(await runScheduledWorkers({...env,SEO_WORKER_URL:''},{fetcher,now:()=>elapsed,log:()=>{}})).toBe(true);
   expect(elapsed).toBeLessThanOrEqual(210000);
   expect(fetcher.mock.calls.length).toBeLessThanOrEqual(2);
 }
 // Five ticks reconcile older work. Nine slow first passes cannot fit another.
 expect(starts).toBe(77);
});

it("stops on a changed receipt or a failed status request without reissuing a dispatch",async()=>{
 for(const failed of [false,true]){
   const fetcher=vi.fn().mockResolvedValueOnce(Response.json({ok:true,intelligence:{receipt:"ad1d8a3b-9d13-40ee-b30c-cb154d23d339"}}))
     .mockResolvedValueOnce(Response.json({ok:true,intelligence:{receipt:"ad1d8a3b-9d13-40ee-b30c-cb154d23d330"}},{status:failed?500:200}));
   expect(await runScheduledWorkers({...env,SEO_WORKER_URL:''},{fetcher,sleep:async()=>{},log:()=>{}})).toBe(!failed);
   expect(fetcher).toHaveBeenCalledTimes(2);
 }
});
