import {describe,it,expect,vi} from 'vitest';
import {facebookUrl,normalizePost,qualification,alertText,closureKind,maxReturnedComments,resolvedByAuthor,closingComment} from './contract';
vi.mock('server-only',()=>({}));
import {boundedJson,qualificationInput} from './provider';
const source='https://www.facebook.com/groups/12345/';
const raw={inputUrl:source,url:source+'permalink/777/',text:'Need to automate invoice processing.',time:null,timeSource:'unknown',user:{id:'42',name:'Test owner'},topComments:[{commentId:'88',text:'Looking for help.',profileName:'Test owner',commentUrl:source+'posts/777/?comment_id=88'}]};
function optimistic(evidence:string,sourceCommentId:string|null=null){
 return {title:'Invoice help',score:99,category:'ai_automation',reason:'Explicit request',evidence,budget:'Unknown',
   suggestedComment:'How do you handle invoices today?',uncertainties:[],assessment:{
    postPurpose:'owner_need',purposeEvidence:evidence,signal:'direct_request',solutionFit:99,buyingIntent:100,confidence:'high',
    problem:'Manual invoices.',possibleHelp:'Streamline the current workflow.',discoveryQuestion:'Where do invoices arrive?',sourceCommentId}};
}
describe('resolution and opt-out safeguards',()=>{
 const closed='Found someone, please stop contacting us.';
 const need={...raw.topComments[0],profileId:'42'};
 const edited={...need,text:closed};
 const blocked={score:0,category:'irrelevant',suggestedComment:'',assessment:{signal:'irrelevant',solutionFit:0,buyingIntent:0}};
 it.each(["Please stop sending me DMs.","Please leave me alone.","Please do not reach out again.","Please take me off your list.","Please stop contacting us."])('rejects an optimistic 95 after the requester adds %s',phrase=>{
   const evidence='We need invoice automation for our company.';
   const text=evidence+' '+phrase;
   const assessment=optimistic(evidence);
   assessment.score=assessment.assessment.solutionFit=95;
   const p=normalizePost({...raw,text,topComments:[]},source);
   expect.soft(closureKind(text)).toBe('declined');
   expect(qualification(assessment,p,true)).toMatchObject(blocked);
   const separate=normalizePost({...raw,text,topComments:[{...need,profileId:'77',text:evidence}]},source);
   expect(qualification(optimistic(evidence,'88'),separate,true).score).toBe(99);
 });
 it.each(['Stop sending us direct messages!', 'Please, stop sending me any more DMs.',
   'Don’t reach out to me again.', 'Please stop reaching out to us.', 'Please stop texting me.', 'Leave us alone, please.',
   'Please remove me from your mailing list.', 'Take us off of this contact list.',
   "Don't send me private messages.",'Update: PLEASE STOP DMING ME!'])('recognizes a direct refusal · %s',text=>{
   expect(closureKind(text)).toBe('declined');
 });
 it.each(['The client said “Please leave me alone.”', 'I was told, "Please do not reach out again."',
   'He wrote “No. Please stop sending me DMs. Thanks.” We need a CRM.',
   "A customer replied 'No. Please leave me alone. Thanks.'",
   'An example message is "Hi, please take me off your list. Thanks."',
   '> Please take me off your list.\nWe need invoice software.',
   'Our customer replied, please leave me alone.', 'They told us, please do not reach out again.',
   'Why did she say, please leave me alone?', 'Please leave me alone?',
   'How do I stop sending my clients DMs?', 'Stop sending me invoices.', 'Please take me off your wait list.',
   'Please do not reach out to customers again.', 'Please leave my invoices alone.',
   'Please do not stop sending me DMs.', 'We want to stop sending users duplicate messages.'])(
   'keeps quoted, conditional and unrelated requests eligible · %s',text=>{
     const p=normalizePost({...raw,text:raw.text+'\n'+text},source);
     expect(closureKind(p.text,true)).toBeNull();
     expect(qualification(optimistic(raw.text),p,true).score).toBe(99);
   });
 it('honors a stored refusal even when a new request scores highly and has no closing words',()=>{
   const text='Need a better workflow for our invoicing team.';
   const p={...normalizePost({...raw,text,topComments:[]},source),postContactDeclined:true};
   expect(qualification(optimistic(text),p,true)).toMatchObject(blocked);
   const reply={...normalizePost({...raw,topComments:[{...need,text,profileId:'99'}]},source),postContactDeclined:true};
   expect(qualification(optimistic(text,'88'),reply,true).score).toBe(99);
   expect(qualification(optimistic(text,'88'),{...reply,declinedCommentIds:['88']},true)).toMatchObject(blocked);
   expect(qualification(optimistic(text,'88'),{...reply,comments:[{...reply.comments[0],authorId:''}]},true)).toMatchObject(blocked);
 });
 it.each([closed,'Update: we found someone!','EDIT — Position filled.','We no longer need help.',
   'Please do not contact me.','Thanks, no more DMs','Update: resolved','please stop messaging us'])(
  'suppresses optimistic assessment for direct and appended resolution %s',text=>{
   const p=normalizePost({...raw,text},source);
   expect(qualification(optimistic(text),p,true)).toMatchObject(blocked);
   const update=normalizePost({...raw,text:raw.text+'\n'+text},source);
   expect(qualification(optimistic(raw.text),update,true)).toMatchObject(blocked);
  });
 it.each(['Found someone?','We have not found someone.',"We haven't found someone.",'Who has found someone?',
   'Help me stop contacting leads twice.','Do not contact customers directly.','I was told “Please stop contacting us.”',
   'Resolved invoices need a new workflow.','No AI experience required.','Position filled by a contractor last year. We need another.',
   'Found someone. Update: still looking after a cancellation.','No longer looking for paper forms.'])(
  'keeps unrelated language, negative statements, and questions open: %s',text=>{
    expect(closingComment(text,true)).toBe(false);
  });
 it('blocks the same requester but leaves an independent speaker eligible under a resolved post',()=>{
   const assess=optimistic(need.text,'88');
   const p=(profileId?:string)=>normalizePost({...raw,text:closed,topComments:[{...need,profileId}]},source);
   expect(qualification(assess,p('42'),true)).toMatchObject(blocked);
   expect(qualification(assess,p(),true)).toMatchObject(blocked);
   expect(qualification(assess,p('43'),true)).toMatchObject({score:99,category:'ai_automation'});
 });
 it('prioritizes a same-speaker closure in either order, discards ambiguous edits and accepts a later standalone reopen',()=>{
   for(const topComments of [[need,edited],[edited,need],[need,edited,need]]){
    const p=normalizePost({...raw,topComments},source);
    expect(p.comments.map(c=>c.text)).toEqual([closed]);
    expect(qualification(optimistic(raw.text),p,true)).toMatchObject(blocked);
    expect(qualification(optimistic(closed,'88'),p,true)).toMatchObject(blocked);
   }
   const renewed={...need,text:'Now looking again for help with 200 invoices per day.'};
   expect(normalizePost({...raw,topComments:[need,renewed]},source).comments).toEqual([]);
   const current=normalizePost({...raw,topComments:[renewed]},source);
   expect(qualification(optimistic(renewed.text,'88'),current,true).score).toBe(99);
 });
 it('keeps the explicit opt-out when a conflicting copy only says the need was resolved',()=>{
   const decline={...need,text:'Please stop contacting us.'},resolution={...need,text:'Found someone.'};
   for(const topComments of [[decline,resolution],[resolution,decline]]){
    expect(normalizePost({...raw,topComments},source).comments.map(c=>c.text)).toEqual([decline.text]);
   }
 });
 it('never grants verified timing to a duplicate ID with contradictory publication clocks',()=>{
   const timed={...need,time:'2026-12-10T12:00:00Z',timeSource:'comment'};
   const p=normalizePost({...raw,topComments:[timed,{...timed,time:'2026-12-15T08:00:00Z'}]},source);
   expect(p.comments[0]).toMatchObject({timeVerified:false,postedAt:null});
 });
 it('accepts a closure on a confirmed slug alias only for the same thread',()=>{
   const slug='https://www.facebook.com/groups/fictionalCommunity/';
   const commentUrl=slug+'posts/777/?comment_id=88';
   const aliased={...raw,facebookId:'12345',inputUrl:slug,topComments:[{...edited,commentUrl}]};
   expect(qualification(optimistic(raw.text),normalizePost(aliased,slug),true)).toMatchObject(blocked);
   const reversed={...aliased,url:slug+'posts/777/',topComments:[edited]};
   expect(qualification(optimistic(raw.text),normalizePost(reversed,slug),true)).toMatchObject(blocked);
   expect(normalizePost({...reversed,facebookId:'1111'},slug).comments).toEqual([]);
   expect(normalizePost({...reversed,url:slug+'posts/555/'},slug).comments).toEqual([]);
 });
 it('reads a final update on large posts and comments without splitting grapheme clusters',()=>{
   const cluster='👩🏽‍💻';
   const long=raw.text+'\n'+cluster.repeat(4000)+'\nUPDATE: '+closed;
   const p=normalizePost({...raw,text:long,topComments:[{...need,text:long}]},source);
   for(const [body,max] of [[p.text,8000],[p.comments[0].text,1500]] as const){
    expect(body.length).toBeLessThanOrEqual(max);
    expect(body.replaceAll(cluster,'')).toBe(raw.text+'\n\n[… middle omitted …]\n\nUPDATE: '+closed);
    expect(closingComment(body)).toBe(true);
   }
   expect(qualification(optimistic(raw.text),p,true)).toMatchObject(blocked);
 });
});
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
