import {describe,expect,it,vi} from 'vitest';
vi.mock('server-only',()=>({}));
vi.mock('./service',()=>({transaction:vi.fn()}));
import {alertText,canonicalPostId,normalizePost,qualification,resolvedByAuthor} from './contract';
import {mergeComments,selectedEvent,substantiveComment} from './ingest';
import {conversationType,freshnessBlock,opportunityAlertText} from './freshness';

const source='https://www.facebook.com/groups/101/';
const raw={url:source+'posts/42/',text:'I need a new scheduling system.',timeSource:'story',time:'2026-12-10T10:00:00Z',user:{id:'101'}};
const c={commentId:'17',commentUrl:raw.url+'?comment_id=17',time:'2026-12-11T11:00:00Z',timeSource:'comment',text:'Our cleaning crews miss calls every day.',profileId:'102'};
const post=normalizePost({...raw,topComments:[c]},source);
const observed='2026-12-11T11:00:09Z';
const event={created_at:new Date('2026-12-10T10:01:00Z'),posted_at:new Date(raw.time),time_verified:true,comments:[{...post.comments[0],firstSeenAt:observed}]};
const now=Date.parse('2026-12-11T11:07:00Z');
const assessment={postPurpose:'owner_need',purposeEvidence:c.text,signal:'operational_pain',solutionFit:86,buyingIntent:5,confidence:'high',problem:'Crews miss calls.',possibleHelp:'Explore intake support.',discoveryQuestion:'How are callbacks tracked?',sourceCommentId:'17'};
const review={title:'Missed calls',category:'ai_automation',reason:'Calls missed',score:86,budget:'Unknown',evidence:c.text,uncertainties:[],assessment,suggestedComment:'Where are callbacks tracked today?'};
const item={id:'test',post_url:raw.url,qualification:review,draft:'Post before comment edit',event_at:c.time,comments:event.comments};

describe('evidence quality and replay',()=>{
 it('normalizes tracking, numeric group aliases and permalink variants to one post ID',()=>{
   expect(canonicalPostId(raw.url)).toBe(canonicalPostId('https://m.facebook.com/groups/slug/permalink/42/?ref=share'));
   expect(()=>canonicalPostId(source)).toThrow();
 });
 it('bounds comment history and surfaces late evidence ahead of older model context',()=>{
   const older=Array.from({length:20},(_,i)=>({...event.comments[0],id:String(i+100)}));
   const m=mergeComments(older,event.comments,new Set(['17']),[]);
   expect(m.comments).toHaveLength(20);expect(m.comments[0].id).toBe('17');
   expect(m.pending).toEqual(['17']);expect(m.changed).toBe(true);
   expect(mergeComments(m.comments,event.comments,new Set(),[]).changed).toBe(false);
 });
 it('filters noise without a sales keyword gate',()=>{
   for(const s of ['👋','Thanks!','https://example.test','following.','DM me'])expect(substantiveComment(s)).toBe(false);
   for(const s of ['Help!','We need a receptionist','I cannot keep up.','Resolved'])expect(substantiveComment(s)).toBe(true);
 });
 it('keeps original and comment timing separate, including unknown or contradictory times',()=>{
   expect(selectedEvent(event,null).at).toEqual(new Date(raw.time));
   expect(selectedEvent(event,'17')).toEqual({at:post.comments[0].postedAt,discovered:observed});
   expect(selectedEvent(event,'999').at).toBeNull();
   expect(selectedEvent({...event,comments:[{...event.comments[0],timeVerified:false}]},'17').at).toBeNull();
   expect(selectedEvent({...event,comments:[{...event.comments[0],firstSeenAt:raw.time}]},'17').at).toBeNull();
   expect(normalizePost({...raw,time:'2026-12-11T11:00:00'},source).timeVerified).toBe(false);
   expect(normalizePost({...raw,topComments:[{...c,commentId:'99'}]},source).comments).toHaveLength(0);
 });
 it('suppresses a resolved need based on a speaker ID, without assuming another speaker has resolved theirs',()=>{
   const resolved={...c,commentId:'18',commentUrl:raw.url+'?comment_id=18',text:'We found someone.'};
   const result=normalizePost({...raw,topComments:[c,resolved]},source);
   expect(resolvedByAuthor(result,raw.user.id)).toBe(false);
   expect(qualification(review,result,true)).toMatchObject({score:0,category:'irrelevant'});
   expect(qualification(review,post,true).score).toBe(86);
 });
 it('respects an explicit AI refusal without losing a separate non-AI request',()=>{
   for(const text of ['No AI please','Thanks, we don’t want any AI.','Not interested in AI.']){
    const result=normalizePost({...raw,topComments:[c,{...c,text,commentId:'18',commentUrl:raw.url+'?comment_id=18'}]},source);
    expect(qualification(review,result,true)).toMatchObject({score:0,category:'irrelevant'});
    expect(resolvedByAuthor(result,'102',false)).toBe(false);
    expect(resolvedByAuthor(result,'101',true)).toBe(false);
   }
 });
});

describe('urgent notification eligibility',()=>{
 it('uses verified publication rather than the import time, and rejects future times',()=>{
   expect(freshnessBlock(item,now)).toBeNull();
   for(const event_at of [null,raw.time,new Date(now+1),new Date(now-30*60000-1)]){
     expect(freshnessBlock({...item,event_at},now)).toContain('without a late alert');
   }
   expect(freshnessBlock({...item,event_at:new Date(now-30*60000)},now)).toBeNull();
 });
 it('includes the right comment, age, operational pain, action and useful reply',()=>{
   const text=opportunityAlertText(item,'https://crm.example.test',now);
   for(const field of [c.commentUrl,'Comment 7m old',assessment.problem,review.suggestedComment,'claim and review','?opportunity=test','Discovery'])expect(text).toContain(field);
   expect(text).not.toContain(item.draft);
   expect(text.length).toBeLessThan(600);
   const noReply={...item,qualification:{...review,suggestedComment:''}};
   expect(freshnessBlock(noReply,now)).toContain('No suggested reply');
   expect(opportunityAlertText(noReply,'https://crm.example.test',now)).not.toContain(item.draft);
 });
 it('makes room for long direct links without truncating either destination',()=>{
   const target='https://www.facebook.com/groups/'+'g'.repeat(100)+'/posts/'+'1'.repeat(80)+'/?comment_id=1000000000000000';
   const crm='https://crm.example.test/dashboard/intelligence?opportunity='+'a'.repeat(36);
   const sms=alertText('Missing calls '.repeat(25),'How do you track these? '.repeat(15),target,crm,'Comment 29m old','Immediate request');
   for(const part of [target,crm,'Missing calls','How do you track these?'])expect(sms).toContain(part);
   expect(sms.length).toBeLessThanOrEqual(600);
 });
 it('separates buying intent, discovery, promotions and unconfirmed discussion',()=>{
   expect(conversationType(review)).toBe('Discovery');
   expect(conversationType({...review,assessment:{...assessment,buyingIntent:80}})).toBe('Immediate request');
   expect(conversationType({...review,assessment:{...assessment,postPurpose:'vendor_promotion'}})).toBe('Promotion');
   expect(conversationType({...review,assessment:{...assessment,postPurpose:'general_discussion'}})).toBe('Research');
   expect(freshnessBlock({...item,qualification:{...review,assessment:{...assessment,postPurpose:'unclear'}}},now)).toContain('No confirmed need');
 });
});
