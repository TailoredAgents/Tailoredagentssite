import 'server-only';
import {ACTOR,qualification,postPurposes,type Post} from './contract';
import {modelCost} from '@/lib/seo/config';
import {QUALIFICATION_INSTRUCTIONS} from './qualification-policy';
/** Byte bound also provides a conservative token ceiling, including non-Latin text. */
export function qualificationInput(post:Post,focus:string){
 const bounded={...post,comments:[...post.comments]};const value=()=>JSON.stringify({focus:focus.slice(0,1500),post:bounded});
 while(Buffer.byteLength(value(),'utf8')>50000&&bounded.comments.length)bounded.comments.pop();
 while(Buffer.byteLength(value(),'utf8')>50000&&bounded.text.length>100)bounded.text=bounded.text.slice(0,Math.floor(bounded.text.length/2));
 if(Buffer.byteLength(value(),'utf8')>50000)throw Error('qualification_input_too_large');return value();
}
export async function boundedJson(response:Response,max=2_000_000){
 if(!response.ok||!response.body)throw Error('provider_unavailable');const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>max){await reader.cancel();throw Error('provider_response_too_large');}chunks.push(r.value);}}finally{reader.releaseLock();}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export async function apify(path:string,body?:unknown){
 const token=process.env.APIFY_API_TOKEN?.trim();if(!token)throw Error('apify_not_configured');
 return boundedJson(await fetch('https://api.apify.com/v2/'+path,{method:body?'POST':'GET',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(20_000),cache:'no-store'}));
}
export async function startCollection(urls:string[],lookbackHours=48){
 if(!Number.isInteger(lookbackHours)||lookbackHours<2||lookbackHours>48)throw Error('invalid_collection_window');
 return (await apify(`actors/${ACTOR}/runs?maxTotalChargeUsd=0.5&timeout=300&restartOnError=false`,{startUrls:urls.map(url=>({url})),viewOption:'CHRONOLOGICAL',onlyPostsNewerThan:`${lookbackHours} hours`,maxItems:20,includeComments:true,fetchAllComments:false,includeCommentReplies:false,monitoringMode:false})).data;
}
export async function qualifyPost(post:Post,focus:string){
 const key=process.env.OPENAI_API_KEY?.trim();if(!key)throw Error('ai_not_configured');
 const assessment={type:'object',additionalProperties:false,required:['postPurpose','purposeEvidence','signal','solutionFit','buyingIntent','confidence','problem','possibleHelp','discoveryQuestion','sourceCommentId'],properties:{postPurpose:{type:'string',enum:postPurposes},purposeEvidence:{type:'string'},signal:{type:'string',enum:['direct_request','operational_pain','repetitive_hiring','growth_bottleneck','integration_gap','partnership','irrelevant']},solutionFit:{type:'integer'},buyingIntent:{type:'integer'},confidence:{type:'string',enum:['low','medium','high']},problem:{type:'string'},possibleHelp:{type:'string'},discoveryQuestion:{type:'string'},sourceCommentId:{type:['string','null']}}};
 const schema={type:'object',additionalProperties:false,required:['title','score','category','reason','evidence','budget','suggestedComment','uncertainties','assessment'],properties:{title:{type:'string'},score:{type:'integer'},category:{type:'string',enum:['ai_automation','software_integration','website','partnership','irrelevant']},reason:{type:'string'},evidence:{type:'string'},budget:{type:'string'},suggestedComment:{type:'string'},uncertainties:{type:'array',items:{type:'string'}},assessment}};
 const r=await boundedJson(await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{authorization:`Bearer ${key}`,'content-type':'application/json'},redirect:'error',signal:AbortSignal.timeout(45_000),body:JSON.stringify({model:'gpt-6-luna',store:false,max_output_tokens:2200,reasoning:{effort:'low'},input:[{role:'system',content:QUALIFICATION_INSTRUCTIONS},{role:'user',content:qualificationInput(post,focus)}],text:{format:{type:'json_schema',name:'opportunity',strict:true,schema}}})}),200_000);
 if(r.status!=='completed')throw Error('qualification_incomplete');const text=(r.output||[]).flatMap((o:{content?:{type:string;text?:string}[]})=>o.content||[]).filter((c:{type:string})=>c.type==='output_text').map((c:{text:string})=>c.text).join('');
 const usage=r.usage,cost=Number.isSafeInteger(usage?.input_tokens)&&usage.input_tokens>=0&&Number.isSafeInteger(usage?.output_tokens)&&usage.output_tokens>=0?modelCost('gpt-6-luna',usage.input_tokens,usage.output_tokens):null;
 return {qualification:qualification(JSON.parse(text),post,true),costMicros:cost};
}
