import {afterEach,it,expect,vi} from 'vitest';
vi.mock('server-only',()=>({}));
import {qualifyPost,startCollection} from './provider';
const post={key:'post',url:'https://www.facebook.com/groups/123/posts/456/',text:'Need invoice automation.',authorName:'Test',authorId:'1',postedAt:null,timeVerified:false,comments:[]};
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it('uses a bounded, tool-free structured AI request and records conservative usage cost',async()=>{
 vi.stubEnv('OPENAI_API_KEY','synthetic');const response={status:'completed',usage:{input_tokens:1000,output_tokens:400},output:[{content:[{type:'output_text',text:JSON.stringify({title:'Invoices',score:90,category:'ai_automation',reason:'Explicit request',evidence:post.text,budget:'Unknown',suggestedComment:'Which system do you use?',uncertainties:[]})}]}]};const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify(response)));vi.stubGlobal('fetch',fetcher);
 const r=await qualifyPost(post,'AI automation');expect(r.costMicros).toBe(325);const request=JSON.parse(fetcher.mock.calls[0][1].body);expect(request).toMatchObject({model:'gpt-6-luna',max_output_tokens:2200,store:false,text:{format:{strict:true}}});expect(request.tools).toBeUndefined();expect(JSON.parse(request.input[1].content).post.text).toBe(post.text);
});
it('sets a per-run provider charge cap without putting a token in the URL',async()=>{vi.stubEnv('APIFY_API_TOKEN','synthetic');const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:{id:'run12345'}})));vi.stubGlobal('fetch',fetcher);await startCollection(['https://www.facebook.com/groups/123/']);const [url,init]=fetcher.mock.calls[0];expect(url).toContain('maxTotalChargeUsd=0.5');expect(url).not.toContain('synthetic');expect(init.headers.authorization).toBe('Bearer synthetic');expect(JSON.parse(init.body)).toMatchObject({maxItems:20,monitoringMode:false,includeComments:true,fetchAllComments:false});});
