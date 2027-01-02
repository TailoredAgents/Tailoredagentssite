import 'server-only';
import {doorRequest,selectedScope,type Target} from './thedoor';
import {ACTOR,facebookUrl,qualification,buyerContexts,postPurposes,watchScope,type Post} from './contract';
import {ReviewFailure,reviewTransport} from './review-error';
import {ApifyError} from './apify-error';
import {modelCost} from '@/lib/seo/config';
import {QUALIFICATION_INSTRUCTIONS} from './qualification-policy';
/** Byte bound also provides a conservative token ceiling, including non-Latin text. */
export function qualificationInput(post:Post,focus:string){
 // Project evidence explicitly. Speaker equality matters for refusals, names,
 // profile IDs, source links and arbitrary provider metadata do not.
 const speakers=new Map<string,number>();
 const speaker=(id?:string)=>{
   if(!id)return '';
   if(!speakers.has(id))speakers.set(id,speakers.size+1);
   return 'speaker-'+speakers.get(id);
 };
 const bounded={text:post.text,authorId:speaker(post.authorId),postedAt:post.postedAt,timeVerified:post.timeVerified,
   postContactDeclined:post.postContactDeclined,declinedCommentIds:post.declinedCommentIds,
   candidateCommentIds:post.candidateCommentIds,
   comments:post.comments.map(c=>({id:c.id,text:c.text,authorId:speaker(c.authorId),postedAt:c.postedAt,timeVerified:c.timeVerified}))};
 const value=()=>JSON.stringify({focus:focus.slice(0,1500),post:bounded});
 while(Buffer.byteLength(value(),'utf8')>50000&&bounded.comments.length)bounded.comments.pop();
 while(Buffer.byteLength(value(),'utf8')>50000&&bounded.text.length>100)bounded.text=bounded.text.slice(0,Math.floor(bounded.text.length/2));
 if(Buffer.byteLength(value(),'utf8')>50000)throw Error('qualification_input_too_large');return value();
}
export async function boundedJson(response:Response,max=2_000_000){
 return JSON.parse(await boundedText(response,max));
}
async function boundedText(response:Response,max:number){
 if(!response.ok||!response.body)throw Error('provider_unavailable');const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>max){await reader.cancel();throw Error('provider_response_too_large');}chunks.push(r.value);}}finally{reader.releaseLock();}
 return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
}
// Only a completed, authenticated run. Never persist or print the log, which can include cursors.
export async function readRunLog(id:string) {
 const token=process.env.APIFY_API_TOKEN?.trim();
 if(!token || !/^[A-Za-z0-9]{5,40}$/.test(id)) throw Error('invalid_log_request');
 const response=await fetch('https://api.apify.com/v2/actor-runs/'+id+'/log',{
   method:'GET',headers:{authorization:'Bearer '+token},redirect:'error',cache:'no-store',
   signal:AbortSignal.timeout(3500),
 });
 if(response.status!==200){await response.body?.cancel();throw Error('incomplete_log');}
 return boundedText(response,1_000_000);
}
export async function apify(path:string,body?:unknown,pagination=false){
 const token=process.env.APIFY_API_TOKEN?.trim();if(!token)throw new ApifyError(401);
 try {
   const response=await fetch('https://api.apify.com/v2/'+path,{method:body?'POST':'GET',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(20_000),cache:'no-store'});
   if (!response.ok) {
     await response.body?.cancel().catch(()=>{});
     throw new ApifyError(response.status);
   }
   const payload=await boundedJson(response);
   if(!pagination)return payload;
   const header=(key:string)=>{
     const value=response.headers.get('x-apify-pagination-'+key);
     if(!value||!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value)))throw Error('invalid_pagination');
     return Number(value);
   };
   return {rows:payload,total:header('total'),offset:header('offset'),count:header('count')};
 } catch(error) {
   if(error instanceof ApifyError)throw error;
   throw new ApifyError(null);
 }
}

export type AdaptiveCollection = {since:string;hours:number;depth:number;holdMicros:number;trailingPages?:10};


/** memo23 accepts integer hours. The exact checkpoint stays local for overlap detection. */
export function memoRequest(targets:Target[], window:number|AdaptiveCollection=48){
 const adaptive=typeof window!=='number';
 // No implicit widening or posts-only mode. Reject the whole batch before I/O.
 if(targets.some(t=>t.scope!==watchScope || Object.keys(t).some(k=>k!=='url' && k!=='scope')) ||
    (adaptive && Object.keys(window).some(k=>!['since','hours','depth','holdMicros','trailingPages'].includes(k))))
   throw Error('unsupported_collection_scope');
 const urls=targets.map(t=>t.url);
 const hours=adaptive?window.hours:window;
 const depth=adaptive?window.depth:20;
 const hold=adaptive?window.holdMicros:500000;
 if(!Number.isInteger(hours)||hours<(adaptive?1:2)||hours>48||
    (adaptive&&!Number.isFinite(Date.parse(window.since))))throw Error('invalid_collection_window');
 if(!Number.isSafeInteger(depth)||depth<1||depth*urls.length>500||
    !Number.isSafeInteger(hold)||hold<9500||hold>500000)throw Error('invalid_collection_limit');
 const groups=urls.map(url=>facebookUrl(url,true));
 if(!groups.length||groups.length>25||new Set(groups).size!==groups.length)throw Error('invalid_collection_sources');
 return {
   path:`actors/${ACTOR}/runs?maxTotalChargeUsd=${hold/1e6}&timeout=300&restartOnError=false${adaptive?'&waitForFinish=8':''}`,
   input:{
     startUrls:groups.map(url=>({url})),viewOption:'CHRONOLOGICAL',
     ...(adaptive?{onlyPostsNewerThanHours:hours}:{onlyPostsNewerThan:`${hours} hours`}),
     ...(adaptive&&window.trailingPages===10?{dateWindowTrailingPages:10}:{}),
     maxItems:depth,includeComments:true,fetchAllComments:false,includeCommentReplies:false,monitoringMode:false
   }
 };
}
export async function startCollection(targets:Target[],window:number|AdaptiveCollection=48){
 const scope=selectedScope();
 if(targets.some(t=>t.scope!==scope)||scope!==watchScope&&typeof window==='number')throw Error('unsupported_collection_scope');
 const {path,input}=scope===watchScope?memoRequest(targets,window):doorRequest(targets,window as AdaptiveCollection);
 const receipt=await apify(path,input);
 if(!receipt?.data?.id)throw new ApifyError(null);
 return receipt.data;
}
export async function qualifyPost(post:Post,focus:string){
 const key=process.env.OPENAI_API_KEY?.trim();if(!key)throw Error('ai_not_configured');
 const assessment={type:'object',additionalProperties:false,required:['buyerContext','postPurpose','purposeEvidence','signal','solutionFit','buyingIntent','confidence','problem','possibleHelp','discoveryQuestion','sourceCommentId'],properties:{buyerContext:{type:'string',enum:buyerContexts},postPurpose:{type:'string',enum:postPurposes},purposeEvidence:{type:'string'},signal:{type:'string',enum:['direct_request','operational_pain','repetitive_hiring','growth_bottleneck','integration_gap','partnership','irrelevant']},solutionFit:{type:'integer'},buyingIntent:{type:'integer'},confidence:{type:'string',enum:['low','medium','high']},problem:{type:'string'},possibleHelp:{type:'string'},discoveryQuestion:{type:'string'},sourceCommentId:{type:['string','null']}}};
 const schema={type:'object',additionalProperties:false,required:['title','score','category','reason','evidence','budget','suggestedComment','uncertainties','assessment'],properties:{title:{type:'string'},score:{type:'integer'},category:{type:'string',enum:['ai_automation','software_integration','website','partnership','irrelevant']},reason:{type:'string'},evidence:{type:'string'},budget:{type:'string'},suggestedComment:{type:'string'},uncertainties:{type:'array',items:{type:'string'}},assessment}};
 const r=await boundedJson(await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{authorization:`Bearer ${key}`,'content-type':'application/json'},redirect:'error',signal:AbortSignal.timeout(45_000),body:JSON.stringify({model:'gpt-6-luna',store:false,max_output_tokens:2200,reasoning:{effort:'low'},input:[{role:'system',content:QUALIFICATION_INSTRUCTIONS},{role:'user',content:qualificationInput(post,focus)}],text:{format:{type:'json_schema',name:'opportunity',strict:true,schema}}})}).catch(error=>{throw reviewTransport(error)}),200_000).catch(error=>{throw reviewTransport(error)});
 const usage=r?.usage;
 const amount=Number.isSafeInteger(usage?.input_tokens)&&usage.input_tokens>0&&Number.isSafeInteger(usage?.output_tokens)&&usage.output_tokens>=0
   ?modelCost('gpt-6-luna',usage.input_tokens,usage.output_tokens):null;
 const cost=amount!==null&&Number.isSafeInteger(amount)&&amount>0?amount:null;
 if(r?.status!=='completed')throw new ReviewFailure('review_incomplete',r?.status==='incomplete'?cost:null);
 try {
 const text=(r.output||[]).flatMap((o:{content?:{type:string;text?:string}[]})=>o.content||[]).filter((c:{type:string})=>c.type==='output_text').map((c:{text:string})=>c.text).join('');
 return {qualification:qualification(JSON.parse(text),post,true),costMicros:cost};
 } catch { throw new ReviewFailure('review_output_invalid',cost); }
}
