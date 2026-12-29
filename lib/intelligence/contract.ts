import {z} from 'zod';
export const ACTOR='memo23~facebook-public-group-posts-scraper';
export const statuses=['new','reviewing','contacted','replied','dismissed','converted'] as const;
export function facebookUrl(value:string,groupOnly=false){
 const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||!['www.facebook.com','facebook.com','m.facebook.com'].includes(u.hostname))throw Error('Use a public Facebook group URL.');
 const m=u.pathname.match(/^\/groups\/([A-Za-z0-9._-]{1,100})(?:\/(?:posts|permalink)\/([A-Za-z0-9]{1,80}))?\/?$/);
 if(!m||groupOnly&&m[2])throw Error('Use a Facebook group or group post link.');
 return `https://www.facebook.com/groups/${m[1]}${m[2]?'/posts/'+m[2]+'/':'/'}${!groupOnly&&/^\d+$/.test(u.searchParams.get('comment_id')||'')?'?comment_id='+u.searchParams.get('comment_id'):''}`;
}
const short=(v:unknown,n:number)=>typeof v==='string'?v.slice(0,n):'';
export type ThreadComment={id:string;text:string;author:string;url:string;authorId?:string;postedAt?:string|null;timeVerified?:boolean;firstSeenAt?:string|null;changedAt?:string|null};
// Inspect a larger bounded sample before choosing model context. The actor
// supplies only inline comments, which may be incomplete or out of order.
export const maxReturnedComments=200;
export type Post={key:string;url:string;text:string;authorName:string;authorId:string;postedAt:string|null;timeVerified:boolean;comments:ThreadComment[];candidateCommentIds?:string[]};
function publicationTime(value?:string|null) {
 // Require an explicit time zone. A date-only guess can incorrectly page someone.
 if (!value || !/(?:Z| UTC|[+-]\d\d:?\d\d)$/i.test(value) || !Number.isFinite(Date.parse(value))) return null;
 return new Date(value).toISOString();
}
export function canonicalPostId(url:string) {
 const id = /\/posts\/([a-zA-Z0-9]+)\//.exec(facebookUrl(url))?.[1];
 if (!id) throw Error('A direct post URL is required.');
 return id;
}
export function normalizePost(raw:unknown,sourceUrl:string):Post{
 const r=z.object({url:z.string(),text:z.string().min(1),inputUrl:z.string().optional(),facebookId:z.string().optional(),legacyId:z.string().optional(),time:z.string().nullable().optional(),timeSource:z.string().optional(),user:z.object({id:z.string().optional(),name:z.string().optional()}).optional(),topComments:z.array(z.unknown()).optional()}).passthrough().parse(raw);
 const url=facebookUrl(r.url),source=facebookUrl(sourceUrl,true);
 // Apify may resolve a group slug to its numeric Facebook ID. Require both the
 // original configured input and the returned group ID for that alias case.
 const resolved=!!r.inputUrl&&facebookUrl(r.inputUrl,true)===source&&!!r.facebookId&&/^\d+$/.test(r.facebookId)&&url.startsWith(`https://www.facebook.com/groups/${r.facebookId}/`);
 if(!url.startsWith(source)&&!resolved)throw Error('Post does not belong to this source.');
 const key=url.split('?')[0];if(!/\/posts\//.test(key))throw Error('A direct post URL is required.');
 const byId=new Map<string,ThreadComment>();
 const conflicted=new Set<string>();
 for(const rawComment of (r.topComments||[]).slice(0,maxReturnedComments)){
  try{
   const c=z.object({commentId:z.string().trim().min(1).max(200),text:z.string().trim().min(1),profileName:z.string().nullish(),
    profileId:z.string().nullish(),commentUrl:z.string(),time:z.string().nullish(),timeSource:z.string().nullish()}).parse(rawComment);
   const cu=facebookUrl(c.commentUrl);
   const linkedId=new URL(cu).searchParams.get('comment_id');
   if(cu.split('?')[0]!==key || (linkedId && /^\d+$/.test(c.commentId) && linkedId!==c.commentId)||conflicted.has(c.commentId))continue;
   const prior=byId.get(c.commentId);
   if(prior?.authorId&&c.profileId&&prior.authorId!==c.profileId){
    byId.delete(c.commentId);
    conflicted.add(c.commentId);
    continue;
   }
   const postedAt=publicationTime(c.time);
   byId.set(c.commentId,{id:c.commentId,text:c.text.slice(0,1500),author:short(c.profileName,120),authorId:short(c.profileId,200),
    url:cu,postedAt,timeVerified:!!postedAt&&c.timeSource==='comment'&&linkedId===c.commentId});
  }catch{ /* Partial comments are optional. Never attribute a malformed link to this thread. */ }
 }
 const postedAt=publicationTime(r.time);
 return {key,url:key,text:r.text.slice(0,8000),authorName:short(r.user?.name,120),authorId:short(r.user?.id,200),postedAt,timeVerified:r.timeSource==='story'&&!!postedAt,comments:[...byId.values()]};
}
export const signalLabels={direct_request:'Direct request',operational_pain:'Operational problem',repetitive_hiring:'Repetitive hiring duties',growth_bottleneck:'Growth bottleneck',integration_gap:'Disconnected systems',partnership:'Partnership potential',irrelevant:'Not relevant'} as const;
export const postPurposes=['owner_need','referral_need','partnership_request','vendor_promotion','general_discussion','unclear'] as const;
const purposeFields={postPurpose:z.enum(postPurposes),purposeEvidence:z.string().min(1).max(800)};
export const assessmentSchema=z.object({
 postPurpose:purposeFields.postPurpose.optional(),purposeEvidence:purposeFields.purposeEvidence.optional(),
 signal:z.enum(['direct_request','operational_pain','repetitive_hiring','growth_bottleneck','integration_gap','partnership','irrelevant']),
 solutionFit:z.number().int().min(0).max(100),buyingIntent:z.number().int().min(0).max(100),confidence:z.enum(['low','medium','high']),
 problem:z.string().min(1).max(600),possibleHelp:z.string().max(700),discoveryQuestion:z.string().max(300),sourceCommentId:z.string().min(1).max(200).nullable(),
}).strict();
// Existing saved assessments remain readable. New provider replies require the expanded contract.
export const qualificationSchema=z.object({title:z.string().min(1).max(120),score:z.number().int().min(0).max(100),category:z.enum(['ai_automation','software_integration','website','partnership','irrelevant']),reason:z.string().max(1200),evidence:z.string().max(800),budget:z.string().max(160),suggestedComment:z.string().max(400),uncertainties:z.array(z.string().max(300)).max(6),assessment:assessmentSchema.optional()}).strict();
export type Qualification=z.infer<typeof qualificationSchema>;
export function qualification(value:unknown,p:Post,requireAssessment=false){
 const q=(requireAssessment?qualificationSchema.extend({assessment:assessmentSchema.extend(purposeFields)}):qualificationSchema).parse(value),a=q.assessment;
 const source=a?.sourceCommentId?p.comments.find(c=>c.id===a.sourceCommentId):null;
 if(a?.sourceCommentId&&!source)throw Error('qualification_source');
 const evidenceMatches=a?(source?.text??p.text).includes(q.evidence):p.text.includes(q.evidence)||p.comments.some(c=>c.text.includes(q.evidence));
 if(q.category!=='irrelevant'&&(!q.evidence||!evidenceMatches))throw Error('qualification_evidence');
 if(a){
  if(a.purposeEvidence&&!(source?.text??p.text).includes(a.purposeEvidence))throw Error('qualification_purpose_evidence');
  // A vendor describing its audience's pain is not a prospect seeking our help.
  const aiOffer=q.category==='ai_automation';
  if(a.postPurpose==='vendor_promotion'||(source&&closingComment(source.text,aiOffer))||resolvedByAuthor(p,source?.authorId??(source?'':p.authorId),aiOffer)){q.category='irrelevant';a.signal='irrelevant';}
  if((q.category==='irrelevant')!==(a.signal==='irrelevant'))throw Error('qualification_signal');
  if(q.category!=='irrelevant'&&(!a.possibleHelp.trim()||!a.discoveryQuestion.trim()))throw Error('qualification_hypothesis');
  // Latent problems can rank highly without purchase intent. Weak evidence stays below default SMS priority.
  q.score=q.category==='irrelevant'?0:Math.min(a.solutionFit,a.confidence==='low'?59:a.confidence==='medium'?89:100,a.postPurpose==='general_discussion'||a.postPurpose==='unclear'?69:100);
  if(q.category==='irrelevant'){a.solutionFit=0;a.buyingIntent=0;q.suggestedComment='';}
 }
 return q;
}
export function closingComment(text:string,aiOffer=false) {
 const reply=text.trim().replace(/[’]/g,"'").replace(/\s+/g,' ');
 if(/^(?:(?:i|we) )?(?:found someone|hired someone|got it covered|resolved|solved)\s*\?/i.test(reply))return false;
 if(/^(?:thanks[ ,.!]+)?(?:solved|resolved|position filled|(?:(?:i|we)(?:'ve| have)? )?(?:found someone|hired someone|got it covered)|no longer (?:needed|looking)|(?:please )?(?:stop contacting|do not contact|don't contact)|no (?:more )?(?:pitches|solicitations|vendors|DMs))\b/i.test(reply))return true;
 return aiOffer&&/^(?:(?:no )?thanks[ ,.!]+)?(?:no AI|(?:i|we) (?:don't|do not) want (?:any )?AI|(?:(?:i'm|we're|i am|we are) )?not interested in AI)\b/i.test(reply);
}
export function resolvedByAuthor(post:Pick<Post,'comments'>,authorId:string,aiOffer=false) {
 // Names are not identity. A competing vendor saying "solved" cannot close a request.
 return !!authorId&&post.comments.some(c=>c.authorId===authorId&&closingComment(c.text,aiOffer));
}
export function alertText(problem:string,draft:string,postUrl:string,crmUrl:string,age='Age unknown',kind='Discovery'){
 // Bound display text, preserving both links and an explicit human next step.
 const source=facebookUrl(postUrl);
 const render=(pain:string,reply:string)=>['TA '+kind+' / '+age,'Problem: '+pain,'Source: '+source,
  'Suggested reply: '+reply,'Next: claim and review before replying. '+crmUrl].join('\n');
 const safe=(s:string,n:number)=>s.replace(/[\r\n\t]+/g,' ').trim().slice(0,n).replace(/[\uD800-\uDBFF]$/,'');
 // Long group slugs and direct comment links can leave less room for the draft.
 const available=600-render('','').length;
 const pain=safe(problem,Math.min(110,Math.max(35,Math.floor(available*.46))));
 return render(pain,safe(draft,Math.min(130,Math.max(45,available-pain.length))));
}
