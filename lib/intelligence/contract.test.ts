import {describe,it,expect,vi} from 'vitest';
import {facebookUrl,normalizePost,qualification,alertText,maxReturnedComments,resolvedByAuthor} from './contract';
vi.mock('server-only',()=>({}));
import {boundedJson,qualificationInput} from './provider';
const source='https://www.facebook.com/groups/12345/';
const raw={inputUrl:source,url:source+'permalink/777/',text:'Need to automate invoice processing.',time:null,timeSource:'unknown',user:{id:'42',name:'Test owner'},topComments:[{commentId:'88',text:'Looking for help.',profileName:'Test owner',commentUrl:source+'posts/777/?comment_id=88'}]};
describe('Lead Intelligence contracts',()=>{
 it('bounds the returned comment sample before building the smaller review context',()=>{
   const topComments=Array.from({length:maxReturnedComments+5},(_,i)=>({...raw.topComments[0],
     commentId:String(i),commentUrl:source+'posts/777/?comment_id='+i}));
   const p=normalizePost({...raw,topComments},source);
   expect(p.comments.length).toBe(200);
   expect(p.comments.at(-1)?.id).toBe('199');
 });
 it('does not accept conflicting commenter IDs as evidence or close another speaker’s case',()=>{
   const request={...raw.topComments[0],profileId:'42'};
   const conflicting={...request,profileId:'007',text:'Found someone'};
   const parsed=normalizePost({...raw,topComments:[request,conflicting,request]},source);
   expect(parsed.comments).toEqual([]);
   expect(resolvedByAuthor(normalizePost({...raw,topComments:[conflicting]},source),'42')).toBe(false);
   expect(resolvedByAuthor(normalizePost({...raw,topComments:[{...request,text:'Found someone!'}]},source),'42')).toBe(true);
 });
 it('canonicalizes group and post URLs without tracking query parameters',()=>{expect(facebookUrl('https://m.facebook.com/groups/12345/permalink/777/?ref=feed')).toBe(source+'posts/777/');expect(facebookUrl(source+'?ref=share',true)).toBe(source);});
 it.each(['https://facebook.com.evil.test/groups/12345','http://facebook.com/groups/12345','https://user@facebook.com/groups/12345','https://facebook.com/messages/12345','https://facebook.com/groups/12345/posts/777/'])('rejects invalid group source %s',u=>{expect(()=>facebookUrl(u,true)).toThrow();});
 it('preserves unknown time and partial comments, rejecting unrelated posts',()=>{const p=normalizePost(raw,source);expect(p.postedAt).toBeNull();expect(p.timeVerified).toBe(false);expect(p.comments).toHaveLength(1);expect(()=>normalizePost({...raw,url:'https://facebook.com/groups/999/posts/777/'},source)).toThrow();});
 it('allows provider-resolved group slugs only with matching input and group ID',()=>{expect(normalizePost({...raw,inputUrl:'https://facebook.com/groups/business/',facebookId:'12345'},'https://facebook.com/groups/business/').key).toContain('/12345/');expect(()=>normalizePost({...raw,inputUrl:'https://facebook.com/groups/business/',facebookId:'999'},'https://facebook.com/groups/business/')).toThrow();});
 it('requires relevant qualifications to quote the actual source',()=>{const p=normalizePost(raw,source),q={title:'Invoice help',score:90,category:'ai_automation',reason:'Explicit need',evidence:raw.text,budget:'Unknown',suggestedComment:'What system do you use?',uncertainties:[]};expect(qualification(q,p).score).toBe(90);expect(()=>qualification({...q,evidence:'Fabricated quote'},p)).toThrow();});
 it('preserves both complete links in an SMS draft',()=>{const crm='https://www.tailoredagents.com/dashboard/intelligence?opportunity=00000000-0000-4000-8000-000000000001',text=alertText('Title'.repeat(100),'Comment'.repeat(100),raw.url,crm);expect(text).toContain(crm);expect(text).toContain(source+'posts/777/');expect(text.length).toBeLessThan(600);});
 it('bounds streamed provider responses',async()=>{await expect(boundedJson(new Response('x'.repeat(100)),10)).rejects.toThrow('too_large');await expect(boundedJson(new Response('{}',{status:500}))).rejects.toThrow();});
 it('bounds Unicode model input without changing the saved source',()=>{const p=normalizePost(raw,source);p.text='😀'.repeat(8000);p.comments=Array.from({length:20},()=>({id:'x',text:'😀'.repeat(1500),author:'test',url:p.url}));const input=qualificationInput(p,'😀'.repeat(1500));expect(Buffer.byteLength(input)).toBeLessThanOrEqual(50000);expect(p.comments).toHaveLength(20);});
});
