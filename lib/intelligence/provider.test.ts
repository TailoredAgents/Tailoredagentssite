import {afterEach,it,expect,vi} from 'vitest';
vi.mock('server-only',()=>({}));
import {apify,memoRequest,qualificationInput,qualifyPost,startCollection} from './provider';
import {ApifyError} from './apify-error';
const post={key:'post',url:'https://www.facebook.com/groups/123/posts/456/',text:'Need invoice automation.',authorName:'Test',authorId:'1',postedAt:null,timeVerified:false,comments:[]};
const assessment={buyerContext:'operator_need',postPurpose:'owner_need',purposeEvidence:post.text,signal:'operational_pain',solutionFit:90,buyingIntent:10,confidence:'high',problem:'Manual invoice entry.',possibleHelp:'Explore document extraction with human review.',discoveryQuestion:'Which system receives the invoices?',sourceCommentId:null};
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
it('uses a bounded, tool-free structured AI request and records conservative usage cost',async()=>{
 vi.stubEnv('OPENAI_API_KEY','synthetic');const response={status:'completed',usage:{input_tokens:1000,output_tokens:400},output:[{content:[{type:'output_text',text:JSON.stringify({title:'Invoices',score:10,category:'ai_automation',reason:'Explicit workflow problem',evidence:post.text,budget:'Unknown',suggestedComment:'Which system do you use?',uncertainties:[],assessment})}]}]};const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify(response)));vi.stubGlobal('fetch',fetcher);
 const r=await qualifyPost(post,'AI automation');expect(r.costMicros).toBe(325);expect(r.qualification.score).toBe(90);expect(r.qualification.assessment?.buyingIntent).toBe(10);const request=JSON.parse(fetcher.mock.calls[0][1].body);expect(request).toMatchObject({model:'gpt-6-luna',max_output_tokens:2200,store:false,text:{format:{strict:true}}});expect(request.tools).toBeUndefined();expect(JSON.parse(request.input[1].content).post.text).toBe(post.text);
 expect(request.text.format.schema.required).toContain('assessment');expect(request.text.format.schema.properties.assessment.required).toEqual(expect.arrayContaining(['buyingIntent','postPurpose','purposeEvidence','buyerContext']));expect(request.input[0].content).toContain('an intention to buy to be relevant');expect(request.input[0].content).toContain('do not assume legal judgment');
});
it('rejects a newly generated reply that omits the independent assessment',async()=>{vi.stubEnv('OPENAI_API_KEY','synthetic');vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({title:'Invoices',score:90,category:'ai_automation',reason:'Problem',evidence:post.text,budget:'Unknown',suggestedComment:'Question?',uncertainties:[]})}]}]}))));await expect(qualifyPost(post,'AI')).rejects.toThrow();});
it.each(['incomplete','completed'])('retains valid usage when a %s review cannot be used',async status=>{
 vi.stubEnv('OPENAI_API_KEY','fictional');
 const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({status,usage:{input_tokens:1000,output_tokens:400},output:[]})));
 vi.stubGlobal('fetch',fetcher);
 await expect(qualifyPost(post,'AI')).rejects.toMatchObject({code:status==='completed'?'review_output_invalid':'review_incomplete',costMicros:325});
 expect(fetcher).toHaveBeenCalledTimes(1);
});
it('labels a timeout without assuming that the review was free',async()=>{
 vi.stubEnv('OPENAI_API_KEY','fictional');
 vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new DOMException('sensitive response', 'TimeoutError')));
 await expect(qualifyPost(post,'AI')).rejects.toMatchObject({code:'review_timeout',costMicros:null,message:'review_timeout'});
});
it('does not log a provider response or settle unknown HTTP charges',async()=>{
 vi.stubEnv('OPENAI_API_KEY','fictional');
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('private provider details',{status:503})));
 await expect(qualifyPost(post,'AI')).rejects.toMatchObject({code:'review_http',costMicros:null,message:'review_http'});
});
it('sets a per-run provider charge cap without putting a token in the URL',async()=>{vi.stubEnv('APIFY_API_TOKEN','synthetic');const fetcher=vi.fn().mockResolvedValue(new Response(JSON.stringify({data:{id:'run12345'}})));vi.stubGlobal('fetch',fetcher);await startCollection(groups);const [url,init]=fetcher.mock.calls[0];expect(url).toContain('maxTotalChargeUsd=0.5');expect(url).not.toContain('synthetic');expect(init.headers.authorization).toBe('Bearer synthetic');expect(JSON.parse(init.body)).toMatchObject({maxItems:20,onlyPostsNewerThan:'48 hours',monitoringMode:false,includeComments:true,fetchAllComments:false});});

it('uses the incremental hours window and rejects unbounded collection',async()=>{vi.stubEnv('APIFY_API_TOKEN','synthetic');const fetcher=vi.fn().mockImplementation(()=>Promise.resolve(new Response(JSON.stringify({data:{id:'run12345'}}))));vi.stubGlobal('fetch',fetcher);await startCollection(groups,2);expect(JSON.parse(fetcher.mock.calls[0][1].body).onlyPostsNewerThan).toBe('2 hours');await expect(startCollection([],0)).rejects.toThrow();await expect(startCollection([],49)).rejects.toThrow();expect(fetcher).toHaveBeenCalledTimes(1);});

const groups=[{url:'https://www.facebook.com/groups/123/',scope:'posts_and_permitted_comments' as const}];
const adaptive={since:"2026-12-28T12:00:00Z",hours:1,depth:30,holdMicros:75000};
it('stops unsupported acquisition before fetch, including a mixed batch',async()=>{
 const request=vi.fn();vi.stubGlobal('fetch',request);
 for(const scope of [undefined,null,'posts_only','unknown']){
   const targets=[...groups,{url:groups[0].url.replace('123','456'),scope}] as typeof groups;
   await expect(startCollection(targets,adaptive)).rejects.toThrow('unsupported_collection_scope');
 }
 const narrower={...groups[0],includeComments:false};
 await expect(startCollection([narrower],adaptive)).rejects.toThrow('unsupported_collection_scope');
 const restricted={...adaptive,includeComments:false};
 await expect(startCollection(groups,restricted)).rejects.toThrow('unsupported_collection_scope');
 expect(request).not.toHaveBeenCalled();
});
it('projects evidence for review without profile data or unrelated fields',()=>{
 const comment={id:'21',text:'Which tool?',authorId:'profile-secret',author:'name-secret',url:'link-secret',mediaUrls:['media-secret']};
 const input={...post,authorId:'profile-secret',authorName:'name-secret',topComment:'preview-secret',
   declinedCommentIds:['21'],candidateCommentIds:['22'],comments:[comment,{...comment,id:'22',authorId:'other-secret'}]};
 const payload=qualificationInput(input,'Workflows');
 expect(payload).not.toContain('secret');
 expect(payload).not.toContain('facebook.com');
 expect(JSON.parse(payload).post).toMatchObject({authorId:'speaker-1',declinedCommentIds:['21'],candidateCommentIds:['22'],
   comments:[{id:'21',text:comment.text,authorId:'speaker-1'},{id:'22',authorId:'speaker-2'}]});
});
it('matches adaptive holds to the hard fee ceiling and uses documented integer hours and an eight-second wait',()=>{
 const request=memoRequest(groups,adaptive);
 expect(request.input).toMatchObject({onlyPostsNewerThanHours:1,maxItems:30,viewOption:'CHRONOLOGICAL',monitoringMode:false});
 expect(request.input).not.toHaveProperty('onlyPostsNewerThan');
 expect(request.input).not.toHaveProperty('dateWindowTrailingPages');
 expect(memoRequest(groups,{...adaptive,trailingPages:10})).toEqual({...request,input:{...request.input,dateWindowTrailingPages:10}});
 expect(request.path).toBe('actors/memo23~facebook-public-group-posts-scraper/runs?maxTotalChargeUsd=0.075&timeout=300&restartOnError=false&waitForFinish=8');
 for(const patch of [{since:'bad'},{hours:.25},{hours:49},{holdMicros:500001},{holdMicros:0},{depth:0},{depth:501}])
   expect(()=>memoRequest(groups,{...adaptive,...patch})).toThrow();
 expect(()=>memoRequest([...groups,...groups],adaptive)).toThrow();
 expect(()=>memoRequest([{...groups[0],url:'https://www.facebook.com/groups/123/posts/5/'}],adaptive)).toThrow();
});
it.each([
 [400,'apify_rejected',true],[401,'apify_forbidden',true],[402,'apify_allowance',true],
 [403,'apify_forbidden',true],[429,'apify_rate_limit',true],[408,'apify_uncertain',false],
 [500,'apify_uncertain',false],[502,'apify_uncertain',false]
] as const)('classifies HTTP %i without exposing upstream content or retrying',async(status,code,definitive)=>{
 vi.stubEnv('APIFY_API_TOKEN','synthetic');
 const fetcher=vi.fn().mockResolvedValue(new Response('private upstream body',{status}));
 vi.stubGlobal('fetch',fetcher);
 const error=await startCollection(groups,adaptive).catch(e=>e);
 expect(error).toBeInstanceOf(ApifyError);
 expect(error).toMatchObject({status,code,definitive,message:code});
 expect(JSON.stringify(error)).not.toContain('private');
 expect(fetcher).toHaveBeenCalledTimes(1);
});
it('holds a lost or malformed start receipt and never replays it',async()=>{
 vi.stubEnv('APIFY_API_TOKEN','synthetic');
 const fetcher=vi.fn().mockRejectedValueOnce(Error('sensitive timeout details')).mockResolvedValueOnce(new Response('invalid'))
   .mockResolvedValueOnce(new Response('{"data":{}}'));
 vi.stubGlobal('fetch',fetcher);
 for(let n=1;n<=3;n++){
   await expect(startCollection(groups,adaptive)).rejects.toMatchObject({message:'apify_uncertain',definitive:false,status:null});
   expect(fetcher).toHaveBeenCalledTimes(n);
 }
});
it('requires real pagination counts on unfiltered dataset pages',async()=>{
 vi.stubEnv('APIFY_API_TOKEN','synthetic');
 const headers={'X-Apify-Pagination-Total':'3','X-Apify-Pagination-Count':'1','X-Apify-Pagination-Offset':'2'};
 vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(new Response('[{}]',{headers})).mockResolvedValueOnce(new Response('[]')));
 await expect(apify('datasets/fiction/items',undefined,true)).resolves.toEqual({rows:[{}],total:3,count:1,offset:2});
 await expect(apify('datasets/fiction/items',undefined,true)).rejects.toMatchObject({code:'apify_uncertain'});
});
