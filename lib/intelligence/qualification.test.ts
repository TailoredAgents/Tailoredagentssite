import {describe,it,expect} from 'vitest';
import {qualification,type Post} from './contract';
const p:Post={key:'post',url:'https://www.facebook.com/groups/123/posts/456/',text:'Our office retypes invoices every morning.',authorName:'Original poster',authorId:'1',postedAt:null,timeVerified:false,comments:[{id:'comment-2',text:'We have three disconnected spreadsheets.',author:'Different person',url:'https://www.facebook.com/groups/123/posts/456/?comment_id=2'}]};
const base={title:'Invoice workflow',score:10,category:'ai_automation',reason:'A recurring workflow is described.',evidence:p.text,budget:'Unknown',suggestedComment:'Which system receives those invoices?',uncertainties:['Volume is unknown.']};
const a={postPurpose:'owner_need',purposeEvidence:p.text,signal:'operational_pain',solutionFit:92,buyingIntent:0,confidence:'high',problem:'Repeated invoice entry.',possibleHelp:'Document extraction with review may reduce retyping.',discoveryQuestion:'Which system receives these invoices?',sourceCommentId:null};
describe('opportunity assessment validation and priority (synthetic outputs, not a live model evaluation)',()=>{
 it.each([
  ['We are hiring a receptionist.', 'hiring_only'],
  ['Our team is hiring. Send your résumé to apply.', 'hiring_only'],
  ['We sell booked roofing leads. Our crews are busy.', 'lead_sale'],
  ['We offer digital marketing packages. Our office saves time.', 'seller'],
  ['Our team works from home. Comment INFO for details.', 'template_offer'],
  ['Which tools do you all recommend?', 'advice'],
  ['We provide plumbing services. Our office misses calls every morning.', 'operator_need'],
  ['Our CRM loses quotes. How do you all handle this?', 'operator_need'],
  ['Our sales leads keep falling through the cracks.', 'operator_need'],
 ] as const)('checks the whole selected message without changing its score: %s',(text,context)=>{
   const quote=text.split('.')[0];
   const q=qualification({...base,evidence:quote,assessment:{...a,purposeEvidence:quote,buyerContext:'operator_need'}},{...p,text},true);
   expect(q).toMatchObject({score:92,evidence:quote,assessment:{buyerContext:context}});
 });
 it('never borrows seller cues from a parent when the selected speaker is a buyer',()=>{
   const comment=p.comments[0];
   const q=qualification({...base,evidence:comment.text,assessment:{...a,sourceCommentId:comment.id,purposeEvidence:comment.text,buyerContext:'assigned_need'}},
     {...p,text:'Book a free demo. DM me for prices.'},true);
   expect(q.assessment?.buyerContext).toBe('assigned_need');
 });
 it('leaves unverified responsibility local and cannot invent a second speaker quote',()=>{
   const input={...base,assessment:{...a,buyerContext:'operator_need',purposeEvidence:' '}};
   expect(qualification(input,p,true).assessment?.buyerContext).toBe('uncertain');
   expect(()=>qualification({...input,assessment:{...input.assessment,purposeEvidence:p.comments[0].text}},p,true)).toThrow('purpose_evidence');
   expect(qualification({...base,assessment:a},p).assessment?.buyerContext).toBeUndefined();
 });
 it.each([
   ['Which clearinghouse do you use to submit claims?',68,'direct_request'],
   ['We are hiring an experienced full-time administrator.',68,'repetitive_hiring'],
   ['Our staff are missing handoffs, but this may be an accountability issue.',52,'operational_pain'],
   ['We manually re-key claims. Can someone connect our two systems this week?',88,'integration_gap'],
 ] as const)('retains the supplied assessment without inventing purchasing intent: %s',(text,fit,signal)=>{
   const result=qualification({...base,evidence:text,assessment:{...a,purposeEvidence:text,signal,confidence:'medium',solutionFit:fit}}, {...p,text},true);
   expect(result.score).toBe(fit);
   expect(result.assessment?.buyingIntent).toBe(0);
 });
 it('rejects a vendor pitch even when its described customer problem has high fit',()=>{
  const text="Every owner knows this morning. The day hasn't even started and you're already behind, rebuilding the whole schedule out of text messages. What time do you check tomorrow's schedule?";
  const q=qualification({...base,evidence:text,score:87,assessment:{...a,postPurpose:'vendor_promotion',purposeEvidence:text,solutionFit:87,buyingIntent:15}},{...p,text,authorName:'Qleno'},true);
  expect(q).toMatchObject({category:'irrelevant',score:0,suggestedComment:'',assessment:{signal:'irrelevant',solutionFit:0}});
 });
 it.each(['general_discussion','unclear'])('caps %s below 70 even with high fit and intent',postPurpose=>{
  expect(qualification({...base,assessment:{...a,postPurpose,buyingIntent:100}},p,true).score).toBe(69);
 });
 it('requires the purpose check on new outputs but still reads old saved assessments',()=>{
  const {postPurpose:_,purposeEvidence:__,...legacy}=a;void _;void __;
  expect(()=>qualification({...base,assessment:legacy},p,true)).toThrow();
  expect(qualification({...base,assessment:legacy},p).score).toBe(92);
 });
 it('requires purpose evidence from the selected person and preserves genuine comments under ads',()=>{
  const comment=p.comments[0];
  expect(()=>qualification({...base,assessment:{...a,purposeEvidence:'Invented company profile'}},p,true)).toThrow('purpose_evidence');
  expect(()=>qualification({...base,evidence:comment.text,assessment:{...a,sourceCommentId:comment.id}},p,true)).toThrow('purpose_evidence');
  expect(qualification({...base,evidence:comment.text,assessment:{...a,purposeEvidence:comment.text,sourceCommentId:comment.id}},{...p,text:'Buy our scheduling software!',authorName:'Software vendor'},true).score).toBe(92);
 });
 it.each(['owner_need','referral_need','partnership_request'])('preserves genuine %s without purchase intent',postPurpose=>{
  expect(qualification({...base,assessment:{...a,postPurpose}},p,true).score).toBe(92);
 });
 it.each(['operational_pain','repetitive_hiring','growth_bottleneck','integration_gap','direct_request','partnership'])('allows high-fit %s signals without purchase intent',signal=>{const q=qualification({...base,assessment:{...a,signal}},p,true);expect(q.score).toBe(92);expect(q.assessment?.buyingIntent).toBe(0);});
 it.each([['low',59],['medium',89],['high',98]] as const)('limits speculative %s-confidence priority', (confidence,expected)=>{expect(qualification({...base,score:100,assessment:{...a,solutionFit:98,buyingIntent:100,confidence}},p,true).score).toBe(expected);});
 it('does not let high buying intent substitute for poor solution fit',()=>{expect(qualification({...base,assessment:{...a,solutionFit:20,buyingIntent:100}},p,true).score).toBe(20);});
 it.each([0,10,50,100])('keeps a 65-fit opportunity at 65 regardless of buying intent %s',buyingIntent=>{
  expect(qualification({...base,score:1,assessment:{...a,solutionFit:65,buyingIntent,confidence:'medium'}},p,true).score).toBe(65);
 });
 it('retains legacy assessments without inventing new scores or silently reclassifying',()=>{const q=qualification(base,p);expect(q.score).toBe(10);expect(q.assessment).toBeUndefined();});
 it('ties comment evidence to the selected speaker, not any substring in the thread',()=>{
  expect(qualification({...base,evidence:p.comments[0].text,assessment:{...a,purposeEvidence:p.comments[0].text,sourceCommentId:'comment-2'}},p,true).assessment?.sourceCommentId).toBe('comment-2');
  expect(()=>qualification({...base,assessment:{...a,purposeEvidence:p.comments[0].text,sourceCommentId:'comment-2'}},p,true)).toThrow('evidence');
  expect(()=>qualification({...base,assessment:{...a,sourceCommentId:'missing'}},p,true)).toThrow('source');
 });
 it('requires a useful hypothesis and discovery question for relevant needs',()=>{expect(()=>qualification({...base,assessment:{...a,possibleHelp:''}},p,true)).toThrow('hypothesis');expect(()=>qualification({...base,assessment:{...a,discoveryQuestion:''}},p,true)).toThrow('hypothesis');});
 it('keeps irrelevant items out of alerts even if the model supplies an inflated score',()=>{const q=qualification({...base,category:'irrelevant',assessment:{...a,signal:'irrelevant'}},p,true);expect(q).toMatchObject({score:0,suggestedComment:'',assessment:{solutionFit:0,buyingIntent:0}});expect(()=>qualification({...base,category:'irrelevant',assessment:a},p,true)).toThrow('signal');});
});
