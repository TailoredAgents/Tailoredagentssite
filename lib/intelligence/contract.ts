import {z} from 'zod';
export const ACTOR='memo23~facebook-public-group-posts-scraper';
export const statuses=['new','reviewing','contacted','replied','dismissed','converted'] as const;
export function facebookUrl(value:string,groupOnly=false){
 const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||!['www.facebook.com','facebook.com','m.facebook.com'].includes(u.hostname))throw Error('Use a public Facebook group URL.');
 const m=u.pathname.match(/^\/groups\/([A-Za-z0-9._-]{1,100})(?:\/(?:posts|permalink)\/([A-Za-z0-9]{1,80}))?\/?$/);
 if(!m||groupOnly&&m[2])throw Error('Use a Facebook group or group post link.');
 return `https://www.facebook.com/groups/${m[1]}${m[2]?'/posts/'+m[2]+'/':'/'}${!groupOnly&&/^\d+$/.test(u.searchParams.get('comment_id')||'')?'?comment_id='+u.searchParams.get('comment_id'):''}`;
}
const short=(v:unknown,n:number)=>typeof v==='string'?v.slice(0,n).replace(/[\uD800-\uDBFF]$/,''):'';
const omission='\n[… middle omitted …]\n';
// Edits often append the decisive update. Keep the same code-unit limit,
// and cut only at grapheme boundaries, including multi-codepoint emoji.
function boundedEvidence(text:string,limit:number) {
 if(text.length<=limit)return text;
 const available=limit-omission.length;
 const tail=Math.floor(available/3);
 const spans=new Intl.Segmenter('en',{granularity:'grapheme'}).segment(text);
 const headEnd=spans.containing(available-tail)!.index;
 const previous=spans.containing(text.length-tail-1)!;
 return text.slice(0,headEnd)+omission+text.slice(previous.index+previous.segment.length);
}
export type ThreadComment={id:string;text:string;author:string;url:string;authorId?:string;postedAt?:string|null;timeVerified?:boolean;firstSeenAt?:string|null;changedAt?:string|null};
// Inspect a larger bounded sample before choosing model context. The actor
// supplies only inline comments, which may be incomplete or out of order.
export const maxReturnedComments=200;
// Each scope describes actual acquisition. A narrower grant cannot be implemented
// by dropping fields after a provider has already collected them.
export const watchScope='posts_and_permitted_comments' as const;
export const doorScope='thedoor_public_posts_with_metadata' as const;
export const doorConsent='I verified current public access and platform and group permission for Tailored Agents to use TheDoor commercially. This includes provider handling of author profiles, media and filtered posts, AI review of original post text and private summaries for Alex. Comments and replies are off.';
export type Post={key:string;url:string;text:string;authorName:string;authorId:string;postedAt:string|null;timeVerified:boolean;comments:ThreadComment[];candidateCommentIds?:string[];postContactDeclined?:boolean;declinedCommentIds?:string[]};
export function publicationTime(value?:string|null) {
 // Require an explicit time zone. A date-only guess can incorrectly page someone.
 if (!value || !/(?:Z| UTC|[+-]\d\d:?\d\d)$/i.test(value) || !Number.isFinite(Date.parse(value))) return null;
 return new Date(value).toISOString();
}
export function canonicalPostId(url:string) {
 const id = /\/posts\/([a-zA-Z0-9]+)\//.exec(facebookUrl(url))?.[1];
 if (!id) throw Error('A direct post URL is required.');
 return id;
}
// A list position is not a revision timestamp. Reject contradictory authors
// or ambiguous text, but retain an explicit stop from the same speaker.
function selectObservation(rows:ThreadComment[]):ThreadComment|undefined {
 if(rows.length===1)return rows[0];
 if(new Set(rows.map(r=>r.authorId).filter(Boolean)).size>1)return;
 const declined=rows.filter(r=>closureKind(r.text)==='declined');
 const stops=declined.length?declined:rows.filter(r=>closingComment(r.text));
 const refusals=stops.length?stops:rows.filter(r=>closingComment(r.text,true));
 if(!refusals.length&&new Set(rows.map(r=>r.text.replace(/\s+/g,' ').toLowerCase())).size>1)return;
 const selected=(refusals.length?refusals:rows).sort((a,b)=>
   Number(!!b.authorId)-Number(!!a.authorId)||Number(!!b.timeVerified)-Number(!!a.timeVerified)||
   a.text.localeCompare(b.text))[0];
 const times=new Set(rows.filter(r=>r.timeVerified).map(r=>r.postedAt));
 return times.size>1?{...selected,postedAt:null,timeVerified:false}:selected;
}
export function postIdentity(r:{url:string;inputUrl?:string;facebookId?:string},sourceUrl:string){
 const url=facebookUrl(r.url),source=facebookUrl(sourceUrl,true);
 // Apify may resolve a group slug to its numeric Facebook ID. Require both the
 // original configured input and the returned group ID for that alias case.
 const alias=!/\/groups\/\d+\/$/.test(source)&&r.inputUrl&&facebookUrl(r.inputUrl,true)===source&&r.facebookId&&/^\d+$/.test(r.facebookId)
   ? 'https://www.facebook.com/groups/'+r.facebookId+'/' : null;
 if(!url.startsWith(source)&&!(alias&&url.startsWith(alias)))throw Error('Post does not belong to this source.');
 const key=url.split('?')[0];if(!/\/posts\//.test(key))throw Error('A direct post URL is required.');
 return {key,source,alias};
}
export function normalizePost(raw:unknown,sourceUrl:string):Post{
 const r=z.object({url:z.string(),text:z.string().min(1),inputUrl:z.string().optional(),facebookId:z.string().optional(),legacyId:z.string().optional(),time:z.string().nullable().optional(),timeSource:z.string().optional(),user:z.object({id:z.string().optional(),name:z.string().optional()}).optional(),topComments:z.array(z.unknown()).optional()}).passthrough().parse(raw);
 const {key,source,alias}=postIdentity(r,sourceUrl);
 const byId=new Map<string,ThreadComment[]>();
 const parentUrls=new Set([key]);
 // The actor can use a verified group's slug for one URL and its number
 // for the other. Never infer aliases between two different numeric groups.
 if(alias){
   const path='posts/'+canonicalPostId(key)+'/';
   parentUrls.add(source+path);
   parentUrls.add(alias+path);
 }
 for(const rawComment of (r.topComments||[]).slice(0,maxReturnedComments)){
  try{
   const c=z.object({commentId:z.string().trim().min(1).max(200),text:z.string().trim().min(1),profileName:z.string().nullish(),
    profileId:z.string().nullish(),commentUrl:z.string(),time:z.string().nullish(),timeSource:z.string().nullish()}).parse(rawComment);
   const cu=facebookUrl(c.commentUrl);
   const linkedId=new URL(cu).searchParams.get('comment_id');
   if(!parentUrls.has(cu.split('?')[0]) || (linkedId && /^\d+$/.test(c.commentId) && linkedId!==c.commentId))continue;
   const postedAt=publicationTime(c.time);
   const versions=byId.get(c.commentId)??[];
   versions.push({id:c.commentId,text:boundedEvidence(c.text,1500),author:short(c.profileName,120),authorId:short(c.profileId,200),
    url:cu,postedAt,timeVerified:!!postedAt&&c.timeSource==='comment'&&linkedId===c.commentId});
   byId.set(c.commentId,versions);
  }catch{ /* Partial comments are optional. Never attribute a malformed link to this thread. */ }
 }
 const postedAt=publicationTime(r.time);
 const comments=[...byId.values()].map(selectObservation).filter((c):c is ThreadComment=>!!c);
 return {key,url:key,text:boundedEvidence(r.text,8000),authorName:short(r.user?.name,120),authorId:short(r.user?.id,200),postedAt,timeVerified:r.timeSource==='story'&&!!postedAt,comments};
}
export const signalLabels={direct_request:'Direct request',operational_pain:'Operational problem',repetitive_hiring:'Repetitive hiring duties',growth_bottleneck:'Growth bottleneck',integration_gap:'Disconnected systems',partnership:'Partnership potential',irrelevant:'Not relevant'} as const;
export const postPurposes=['owner_need','referral_need','partnership_request','vendor_promotion','general_discussion','unclear'] as const;
const purposeFields={postPurpose:z.enum(postPurposes),purposeEvidence:z.string().min(1).max(800)};
export const buyerContexts=['operator_need','assigned_need','hiring_only','seller','lead_sale','template_offer','advice','uncertain'] as const;
export const assessmentSchema=z.object({
 buyerContext:z.enum(buyerContexts).optional(),
 postPurpose:purposeFields.postPurpose.optional(),purposeEvidence:purposeFields.purposeEvidence.optional(),
 signal:z.enum(['direct_request','operational_pain','repetitive_hiring','growth_bottleneck','integration_gap','partnership','irrelevant']),
 solutionFit:z.number().int().min(0).max(100),buyingIntent:z.number().int().min(0).max(100),confidence:z.enum(['low','medium','high']),
 problem:z.string().min(1).max(600),possibleHelp:z.string().max(700),discoveryQuestion:z.string().max(300),sourceCommentId:z.string().min(1).max(200).nullable(),
}).strict();
// Existing saved assessments remain readable. New provider replies require the expanded contract.
export const qualificationSchema=z.object({title:z.string().min(1).max(120),score:z.number().int().min(0).max(100),category:z.enum(['ai_automation','software_integration','website','partnership','irrelevant']),reason:z.string().max(1200),evidence:z.string().max(800),budget:z.string().max(160),suggestedComment:z.string().max(400),uncertainties:z.array(z.string().max(300)).max(6),assessment:assessmentSchema.optional()}).strict();
export type Qualification=z.infer<typeof qualificationSchema>;
// For private routing only. Keep the underlying opportunity, score and draft.
// The model judges meaning. Clear contrary cues in the selected speaker's
// text still count even if a high-fit snippet omitted the offer or application.
function buyerContext(a:z.infer<typeof assessmentSchema>,evidence:string,text:string){
 const context=a.buyerContext;
 if(context!=='operator_need'&&context!=='assigned_need')return context;
 if(!a.purposeEvidence?.trim()||!evidence.trim()||!a.problem.trim()||
    a.confidence==='low'||a.signal==='irrelevant')return 'uncertain';
 const body=text.normalize('NFKC').replace(/[‘’]/g,"'").replace(/\s+/g,' ').trim();
 if(/\b(?:leads? for sale|(?:we|i) (?:sell|supply|offer) (?:\w+ ){0,3}leads?|buy (?:our|my) leads?)\b/i.test(body))return 'lead_sale';
 if(/\b(?:guaranteed (?:income|earnings)|pay (?:an? )?(?:registration|upfront) fee to (?:start|apply)|comment ['"]?(?:yes|info|interested)['"]? (?:for|to))\b/i.test(body))return 'template_offer';
 if(/\b(?:book (?:a |your )?(?:free )?(?:demo|discovery call)|(?:dm|message) (?:me|us) for (?:prices?|pricing|rates|a quote)|(?:we|i) (?:offer|provide) (?:digital marketing|lead generation|seo) (?:packages|services))\b/i.test(body))return 'seller';
 // A short single vacancy with no separate process request is review-only
 // even if the model called it a direct request. A mixed post may still qualify.
 const vacancy=/^(?:(?:we(?:'re| are)|i(?:'m| am)) )?(?:hiring|looking to hire|seeking) (?:\w+[- ]+){0,6}(?:assistant|receptionist|administrator|bookkeeper|coordinator|office manager)[.!]*$/i.test(body);
 if(vacancy||a.signal==='repetitive_hiring'||/\b(?:apply (?:now|here|today)|(?:submit|email|send|attach|forward) (?:\w+ ){0,3}(?:cv|résumé|resume)|job opening|now hiring)(?![\p{L}\p{N}])/iu.test(body))return 'hiring_only';
 if(/^(?:what|which|how) [^.!?]{0,100}\b(?:everyone|you (?:guys|all)|y'all)\b[^.!?]{0,55}[?!.]*$/i.test(body))return 'advice';
 return context;
}
export function qualification(value:unknown,p:Post,requireAssessment=false){
 const q=(requireAssessment?qualificationSchema.extend({assessment:assessmentSchema.extend(purposeFields)}):qualificationSchema).parse(value),a=q.assessment;
 const source=a?.sourceCommentId?p.comments.find(c=>c.id===a.sourceCommentId):null;
 if(a?.sourceCommentId&&!source)throw Error('qualification_source');
 const evidenceMatches=a?(source?.text??p.text).includes(q.evidence):p.text.includes(q.evidence)||p.comments.some(c=>c.text.includes(q.evidence));
 if(q.category!=='irrelevant'&&(!q.evidence||!evidenceMatches))throw Error('qualification_evidence');
 const aiOffer=q.category==='ai_automation';
 const separateSpeaker=!!source?.authorId&&!!p.authorId&&source.authorId!==p.authorId;
 const closed=requesterRefused(p,a?.sourceCommentId)||(!separateSpeaker&&closingComment(p.text,aiOffer))||
   (source&&closingComment(source.text,aiOffer))||
   resolvedByAuthor(p,source?source.authorId??'':p.authorId,aiOffer);
 if(closed){
  q.category='irrelevant';q.score=0;q.suggestedComment='';
  q.reason='The requester reported a resolution or declined contact.';
  if(a)a.signal='irrelevant';
 }
 if(a){
  if(a.purposeEvidence&&!(source?.text??p.text).includes(a.purposeEvidence))throw Error('qualification_purpose_evidence');
  // A vendor describing its audience's pain is not a prospect seeking our help.
  if(a.postPurpose==='vendor_promotion'){q.category='irrelevant';a.signal='irrelevant';}
  if((q.category==='irrelevant')!==(a.signal==='irrelevant'))throw Error('qualification_signal');
  if(q.category!=='irrelevant'&&(!a.possibleHelp.trim()||!a.discoveryQuestion.trim()))throw Error('qualification_hypothesis');
  if(a.buyerContext)a.buyerContext=buyerContext(a,q.evidence,source?.text??p.text);
  // Latent problems can rank highly without purchase intent. Weak evidence stays below default SMS priority.
  q.score=q.category==='irrelevant'?0:Math.min(a.solutionFit,a.confidence==='low'?59:a.confidence==='medium'?89:100,a.postPurpose==='general_discussion'||a.postPurpose==='unclear'?69:100);
  if(q.category==='irrelevant'){a.solutionFit=0;a.buyingIntent=0;q.suggestedComment='';}
 }
 return q;
}
// The worker resolves the durable receipts per selected speaker, including
// same-author replies with new IDs. Never let the model decide consent.
export function requesterRefused(p:Post,id?:string|null){
 if(!id)return !!p.postContactDeclined;
 const author=p.comments.find(c=>c.id===id)?.authorId;
 return !!p.declinedCommentIds?.includes(id)||!!p.postContactDeclined&&(!author||!p.authorId||author===p.authorId);
}
export function closingComment(text:string,aiOffer=false) {
 return closureKind(text,aiOffer)!==null;
}
// Require the whole request to match. A workflow complaint such as
// "stop sending me invoices" can describe a different problem.
function directOptOut(line:string){
 const request=line.replace(/^please,? /,'').replace(/,? please$/,'');
 if(/^(?:leave (?:me|us) alone|(?:take (?:me|us) off(?: of)?|remove (?:me|us) from) (?:your|the|this) (?:(?:mailing|email|contact|call|marketing|outreach) )?lists?)$/.test(request))return true;
 if(/^(?:stop sending|(?:do not|don't) send) (?:me|us) (?:(?:any(?: more)?|more|further) )?(?:dms|pms|(?:direct |private |text )?messages|texts|emails)(?: again| anymore)?$/.test(request))return true;
 return /^(?:stop (?:contacting|messaging|calling|texting|emailing|dm['-]?ing)|(?:do not|don't) (?:contact|message|call|email|dm|text))(?: (?:me|us))?(?: again| anymore| now| about this(?: post)?)?$/.test(request) ||
   /^(?:stop reaching|(?:do not|don't) reach) out(?: to (?:me|us))?(?: again| anymore)?$/.test(request);
}
export function closureKind(text:string,aiOffer=false) {
 // Only direct statements count. Quoted advice, negative statements and
 // questions about finding someone must not close a live request.
 // Mask quoted examples before splitting at sentence boundaries, including
 // multi-sentence quotes. Keep contractions such as "don't" intact.
 const parts=text.replace(/^[ \t]*>[^\r\n]*/gm,' ')
   .replace(/“[^”]*”|"[^"]*"|(?<![\p{L}\p{N}])['‘].*?['’](?![\p{L}\p{N}])/gu,'[quoted].')
   .replace(/[’]/g,"'").replace(/\b(?:edit(?:ed)?|update(?:d)?)(?:\s*#?\d+)?\s*[:–—-]\s*/gi,'\n')
   .split(/[\r\n;]+|(?<=[.?!])\s+|(?<!\b(?:said|says?|wrote|writes?|replied|told (?:me|us))),\s*(?=(?:please |do not |don't |stop |no (?:more )?|still looking|(?:we |i )?found someone))/i);
 let closed=false;
 for(const part of parts){
   const line=part.toLowerCase().trim().replace(/\s+/g,' ')
     .replace(/^(?:no )?(?:thanks|thank you)(?: everyone| all)?[,! ]+/,'')
     .replace(/[,!.\s]+$/,'').replace(/[,! ]+(?:thanks|thank you)(?: everyone| all)?$/,'');
   if(!line||line.includes('?'))continue;
   if(directOptOut(line))return 'declined';
   if(/^(?:please )?no (?:more )?(?:pitches|solicitations|vendors|dms|messages)(?: please)?$/.test(line))return 'declined';
   if(aiOffer&&/^(?:no ai|(?:i|we) (?:don't|do not) want (?:any )?ai|(?:(?:i'm|we're|i am|we are) )?not interested in ai)(?: please)?$/.test(line))return 'declined';
   if(/^(?:solved|resolved|(?:the )?position (?:is |has been )?filled|(?:(?:i|we)(?:'ve| have)? )?(?:found someone|hired someone|got (?:it|this) covered)|(?:(?:we're|we are|i'm|i am) )?(?:all set|no longer looking)|no longer needed|(?:i|we) no longer need (?:this|help))(?: now| already| for this| to help)?$/.test(line))closed=true;
   if(/^(?:(?:we're|we are|i'm|i am) )?(?:still looking|looking again|reopened|back to looking)\b/.test(line))closed=false;
 }
 return closed?'resolved':null;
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
