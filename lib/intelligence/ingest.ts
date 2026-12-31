import 'server-only';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {canonicalPostId, closingComment, closureKind, normalizePost, type Qualification, type ThreadComment} from './contract';
import {transaction} from './service';

type Source = {id:string;url:string};
type Writer = Pick<PoolClient,'query'>;

// Prioritize newly observed replies as well as freshly published posts. No claim
// of verified publication is made for undated comments here.
export const reviewOrder = `CASE
  WHEN cardinality(o.candidate_comment_ids)>0 OR o.post_changed_at IS NOT NULL THEN o.evidence_discovered_at
  WHEN o.time_verified AND o.posted_at<=now() THEN o.posted_at
  ELSE o.created_at END DESC, o.id`;

// Only suppress unambiguous reactions and empty/link-only comments. A short
// question or "Help!" still deserves consideration, even without AI keywords.
export function substantiveComment(text:string) {
  const body=text.replace(/https?:\/\/\S+/gi,'').replace(/[\p{P}\p{S}\s]+/gu,' ').trim();
  return /[\p{L}\p{N}]/u.test(body) &&
    !/^(?:ok(?:ay)?|following|follow|f|bump|thanks(?: so much)?|thank you(?: so much)?|congrats|agreed|same|great post|dm me|sent (?:a )?dm|interested|yes|no)$/i.test(body);
}

export function mergeComments(old:ThreadComment[],incoming:ThreadComment[],newIds:Set<string>,pending:string[],edits=new Set<string>(),speakers=new Set<string>()) {
  const entries=new Map(old.map(c=>[c.id,c]));
  // Replacement must take precedence over the older text. A substantive
  // comment edited down to a reaction also withdraws the prior evidence.
  for(const c of incoming)if(newIds.has(c.id))entries.set(c.id,c);
  const fresh = incoming.filter(c=>newIds.has(c.id)&&(substantiveComment(c.text)||edits.has(c.id)));
  const priority=(c:ThreadComment)=>edits.has(c.id)?3:closingComment(c.text,true)?2:1;
  const time=(c:ThreadComment)=>c.timeVerified&&c.postedAt?Date.parse(c.postedAt):0;
  fresh.sort((a,b)=>priority(b)-priority(a)||time(b)-time(a));
  const queue=[...new Set([...fresh.map(c=>c.id),...pending])];
  // Keep one closing statement from each known requester without letting
  // unrelated commenters crowd out an edited request.
  const closures=new Map<string,string>();
  for(const c of entries.values()){
    if(c.authorId&&speakers.has(c.authorId)&&closingComment(c.text,true))closures.set(c.authorId,c.id);
  }
  const ids=[...new Set([...closures.values(),...queue,...entries.keys()])].slice(0,20);
  return {
    comments:ids.flatMap(id=>entries.get(id)??[]),
    pending:queue.filter(id=>ids.includes(id)),
    changed:fresh.some(c=>ids.includes(c.id))
  };
}

async function observeComments(db:Writer,opportunityId:string,old:ThreadComment[],comments:ThreadComment[],observedAt?:Date){
  const input=comments.map(c=>({
    id:c.id,body:c.text,actor:c.authorId||null,meaningful:substantiveComment(c.text),
    closure:closureKind(c.text,true),published:c.timeVerified?c.postedAt:null
  }));
  // The parent lock serializes this batch. Advance the observation watermark
  // even for unchanged text, without counting that as a new review or edit.
  const result=await db.query(`WITH incoming AS (
    SELECT c.*,intelligence_comment_fingerprint(body) AS fingerprint,
      sha256(convert_to(actor,'UTF8')) AS speaker,coalesce($3::timestamptz,clock_timestamp()) AS observed
    FROM jsonb_to_recordset($2::jsonb)
      AS c(id text,body text,actor text,meaningful boolean,closure text,published timestamptz)
  ), compared AS (
    SELECT i.*,s.comment_id IS NOT NULL AS existing,s.text_hash IS NOT NULL AS known,
      s.meaningful AS previous_meaningful,
      intelligence_revision_action(s.text_hash,s.prior_hashes,s.candidate_hash,i.fingerprint,
        s.last_observed_at,i.observed,i.closure IS NOT NULL,
        $3 IS NOT NULL AND NOT s.contact_declined AND s.author_hash=i.speaker AND s.published_at=i.published) AS action
    FROM incoming i LEFT JOIN intelligence_seen_comments s ON s.opportunity_id=$1 AND s.comment_id=i.id
    WHERE s.author_hash IS NULL OR i.speaker IS NULL OR s.author_hash=i.speaker
  ), observed AS (
    UPDATE intelligence_seen_comments s SET
      last_observed_at=c.observed,
      candidate_hash=CASE WHEN c.action='confirm' THEN c.fingerprint END,
      contact_declined=CASE WHEN c.action='replace' THEN coalesce(s.contact_declined,false) OR c.closure IS NOT DISTINCT FROM 'declined' ELSE s.contact_declined END,
      author_hash=coalesce(s.author_hash,c.speaker),
      text_hash=CASE WHEN c.action='replace' THEN c.fingerprint ELSE s.text_hash END,
      meaningful=CASE WHEN c.action='replace' THEN c.meaningful ELSE s.meaningful END,
      version=s.version+CASE WHEN c.action='replace' AND c.known THEN 1 ELSE 0 END,
      prior_hashes=CASE WHEN c.action='replace' AND c.known THEN array_prepend(s.text_hash,s.prior_hashes[1:15]) ELSE s.prior_hashes END,
      changed_at=CASE WHEN c.action='replace' AND c.known THEN now() ELSE s.changed_at END
    FROM compared c WHERE s.opportunity_id=$1 AND s.comment_id=c.id AND c.action<>'ignore'
    RETURNING s.comment_id,s.first_seen_at,s.published_at,s.changed_at
  ), added AS (
    INSERT INTO intelligence_seen_comments
      (opportunity_id,comment_id,first_seen_at,text_hash,author_hash,meaningful,published_at,last_observed_at,contact_declined)
    SELECT $1,id,now(),fingerprint,speaker,meaningful,published,observed,closure IS NOT DISTINCT FROM 'declined'
    FROM compared WHERE NOT existing
    RETURNING comment_id,first_seen_at,published_at,changed_at
  )
  SELECT r.*,c.previous_meaningful,c.existing,c.known
  FROM (SELECT * FROM observed UNION ALL SELECT * FROM added) r JOIN compared c ON c.id=r.comment_id
  WHERE c.action='replace'`,[opportunityId,JSON.stringify(input),observedAt??null]);
  const prior=new Map(old.map(c=>[c.id,c]));
  const receipts=new Map(result.rows.map(row=>[row.comment_id,row]));
  const edits=new Set<string>();
  const incoming:ThreadComment[]=[];
  for(const c of comments){
    const row=receipts.get(c.id);
    if(!row)continue;
    const previous=prior.get(c.id);
    // A legacy ID with no retained text can only establish a baseline.
    // An explicit resolution still takes priority over a stale assessment.
    if(row.existing&&!row.known&&!closingComment(c.text,true))continue;
    if(row.existing&&(row.previous_meaningful||substantiveComment(previous?.text??'')||substantiveComment(c.text)))edits.add(c.id);
    const published=row.published_at?.toISOString()??null;
    incoming.push({...c,authorId:c.authorId||previous?.authorId,author:c.author||previous?.author||'',
      postedAt:published,timeVerified:!!published&&new URL(c.url).searchParams.get('comment_id')===c.id,
      firstSeenAt:row.first_seen_at?.toISOString()??null,changedAt:row.changed_at?.toISOString()??null});
  }
  return {incoming,edits};
}

// Keep the original publication, discovery and canonical source identity.
// Lock before comparing so simultaneous imports see the last committed edit.
async function observePost(db:Writer,workspaceId:string,source:Source,postId:string,p:ReturnType<typeof normalizePost>,observedAt?:Date) {
  const result=await db.query(`WITH locked AS (
    SELECT id,original_text AS prior_body,post_prior_hashes,post_candidate_hash,post_contact_declined,author_id,posted_at,time_verified,
      intelligence_comment_fingerprint(original_text) AS previous,
      intelligence_comment_fingerprint($4) AS incoming,
      coalesce(post_last_observed_at,created_at) AS last_run,
      coalesce($5::timestamptz,clock_timestamp()) AS observed
    FROM intelligence_opportunities
    WHERE workspace_id=$1 AND canonical_post_id=$2 AND source_id=$3 AND status<>'converted'
      AND (author_id='' OR $6='' OR author_id=$6)
    FOR UPDATE
  ), compared AS (
    SELECT *,intelligence_revision_action(previous,post_prior_hashes,post_candidate_hash,incoming,
      last_run,observed,$7::text IS NOT NULL,$5 IS NOT NULL AND NOT post_contact_declined AND author_id<>'' AND author_id=$6
        AND time_verified AND posted_at=$8::timestamptz) AS action
    FROM locked WHERE observed>=last_run
  )
  UPDATE intelligence_opportunities o SET
    post_last_observed_at=c.observed,
    post_contact_declined=CASE WHEN c.action='replace' THEN coalesce(o.post_contact_declined,false) OR $7 IS NOT DISTINCT FROM 'declined' ELSE o.post_contact_declined END,
    post_candidate_hash=CASE WHEN c.action='confirm' THEN c.incoming WHEN c.action='ignore' THEN o.post_candidate_hash END,
    post_prior_hashes=CASE WHEN c.action='replace' THEN array_prepend(c.previous,o.post_prior_hashes[1:15]) ELSE o.post_prior_hashes END,
    post_version=o.post_version+CASE WHEN c.action='replace' THEN 1 ELSE 0 END,
    post_changed_at=CASE WHEN c.action='replace' THEN now() ELSE o.post_changed_at END,
    original_text=CASE WHEN c.action='replace' THEN $4 ELSE o.original_text END
  FROM compared c WHERE o.id=c.id
  RETURNING o.id,c.prior_body,o.post_contact_declined,o.comments,o.candidate_comment_ids,o.author_id,c.action='replace' AS changed,
    o.qualification->'assessment'->>'sourceCommentId' AS selected_comment_id`,
    [workspaceId,postId,source.id,p.text,observedAt??null,p.authorId,closureKind(p.text,true),p.timeVerified?p.postedAt:null]);
  return result.rows[0];
}

export async function importPost(workspaceId:string,source:Source,raw:unknown,db?:Writer,observedAt?:Date):Promise<boolean> {
  if (!db) return transaction(client=>importPost(workspaceId,source,raw,client,observedAt));
  const p=normalizePost(raw,source.url);
  const postId=canonicalPostId(p.url);
  const created=await db.query(`INSERT INTO intelligence_opportunities
   (id,workspace_id,source_id,source_key,canonical_post_id,post_url,original_text,author_name,author_id,posted_at,time_verified,post_last_observed_at,post_contact_declined)
   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,coalesce($12,clock_timestamp()),$13) ON CONFLICT DO NOTHING RETURNING id`,
   [randomUUID(),workspaceId,source.id,p.key,postId,p.url,p.text,p.authorName,p.authorId,p.postedAt,p.timeVerified,observedAt??null,closureKind(p.text,true)==='declined']);
  const inserted=created.rows.length===1;
  if (inserted&&!p.comments.length) return true;
  const o=created.rows[0]??await observePost(db,workspaceId,source,postId,p,observedAt);
  if (!o) return false;
  return mergeEvidence(db,o,p,inserted,observedAt);
}

// Missing parent text is never a post revision. Only retain replies on an
// already identified thread, under its lock, using the existing author context.
export async function importReplies(db:Writer,workspaceId:string,source:Source,postId:string,
  raw:Record<string,unknown>,observedAt:Date) {
  const o=(await db.query(`SELECT id,original_text AS prior_body,post_contact_declined,comments,candidate_comment_ids,author_id,
      qualification->'assessment'->>'sourceCommentId' AS selected_comment_id
    FROM intelligence_opportunities
    WHERE workspace_id=$1 AND source_id=$2 AND canonical_post_id=$3 AND status<>'converted'
      AND coalesce(post_last_observed_at,created_at)<=$4 FOR UPDATE`,[workspaceId,source.id,postId,observedAt])).rows[0];
  if (!o) return;
  let p;
  try {p=normalizePost({...raw,text:o.prior_body},source.url)} catch {return}
  if (canonicalPostId(p.url)!==postId || !p.comments.length ||
      (o.author_id && p.authorId && o.author_id!==p.authorId)) return;
  await mergeEvidence(db,o,p,false,observedAt);
}

async function mergeEvidence(db:Writer,o:NonNullable<Awaited<ReturnType<typeof observePost>>>,
  p:ReturnType<typeof normalizePost>,inserted:boolean,observedAt?:Date) {
  // Older detectors can leave null or false flags. Preserve a retained refusal
  // before an edit can overwrite its only surviving text.
  if(!inserted && o.post_contact_declined!==true && closureKind(o.prior_body,true)==='declined'){
    await db.query('UPDATE intelligence_opportunities SET post_contact_declined=true WHERE id=$1',[o.id]);
  }
  const legacy=(o.comments??[]).filter((c:ThreadComment)=>closureKind(c.text,true)==='declined');
  if(legacy.length)await db.query(`UPDATE intelligence_seen_comments SET contact_declined=true
    WHERE opportunity_id=$1 AND contact_declined IS NOT TRUE AND comment_id=ANY($2::text[])`,
    [o.id,legacy.map((c:ThreadComment)=>c.id)]);
  const {incoming,edits}=p.comments.length
    ? await observeComments(db,o.id,o.comments??[],p.comments,observedAt)
    : {incoming:[],edits:new Set<string>()};
  if(!incoming.length&&!o.changed)return inserted;
  const selected=o.comments?.find((c:ThreadComment)=>c.id===o.selected_comment_id);
  const speakers=new Set<string>([o.author_id||p.authorId,selected?.authorId].filter(Boolean));
  const merged=mergeComments(o.comments??[],incoming,new Set(incoming.map(c=>c.id)),o.candidate_comment_ids??[],edits,speakers);
  // Even a refusal outside the model's retained window must retire stale work.
  const refused=incoming.some(c=>closureKind(c.text,true)==='declined');
  if (!inserted&&!o.changed&&!merged.changed&&!refused) return false;
  // Keep a running lease valid for cost settlement. Its result will be discarded
  // if another observation arrived, and the updated snapshot gets one new review.
  await db.query(`UPDATE intelligence_opportunities SET comments=$2::jsonb,candidate_comment_ids=$3,
    evidence_version=evidence_version+$4,evidence_discovered_at=now(),revision=revision+$4,
    draft=CASE WHEN draft=qualification->>'suggestedComment' THEN '' ELSE draft END,
    qualification=NULL,score=NULL,reviewed_at=NULL,event_at=NULL,event_discovered_at=NULL,
    qualification_status=CASE WHEN qualification_status='working' THEN 'working' ELSE 'pending' END,
    error_code=CASE WHEN qualification_status='working' THEN 'review_superseded' END,updated_at=now()
    WHERE id=$1 AND status<>'converted'`,
   [o.id,JSON.stringify(merged.comments),inserted?[]:merged.pending,inserted?0:1]);
  return inserted;
}

type ReviewLease={
  id:string; token:string; revision:number; evidence_version:number; comments:ThreadComment[];
  posted_at:Date|null; time_verified:boolean; created_at:Date; post_changed_at?:Date|null;
};
export function selectedEvent(job:Pick<ReviewLease,'comments'|'posted_at'|'time_verified'|'created_at'|'post_changed_at'>,id?:string|null) {
  const comment=id?job.comments.find(c=>c.id===id):undefined;
  const discovered=id?comment?.firstSeenAt:job.created_at;
  const published=id?(comment?.timeVerified?comment.postedAt:null):(job.time_verified?job.posted_at:null);
  // A missing, future or conflicting time can never grant alert eligibility.
  const valid=published && discovered && new Date(published).getTime()<=new Date(discovered).getTime();
  return {at:valid?published:null,discovered:(id?comment?.changedAt:job.post_changed_at)??discovered??null};
}

export async function finishReview(db:Writer,job:ReviewLease,q:Qualification) {
  const event=selectedEvent(job,q.assessment?.sourceCommentId);
  const result=await db.query(`UPDATE intelligence_opportunities
   SET qualification_status='completed',qualification=$3::jsonb,score=$4,
       draft=CASE WHEN revision=$6 AND (revision=1 OR draft=qualification->>'suggestedComment'
         OR (evidence_version>1 AND qualification IS NULL AND draft='')) THEN $5 ELSE draft END,
       revision=revision+1,error_code=NULL,reviewed_at=clock_timestamp(),updated_at=now(),
       event_at=$8,event_discovered_at=$9,lease_token=NULL,lease_until=NULL,candidate_comment_ids='{}'
   WHERE id=$1 AND lease_token=$2 AND qualification_status='working' AND evidence_version=$7`,
   [job.id,job.token,JSON.stringify(q),q.score,q.suggestedComment,job.revision,job.evidence_version,event.at,event.discovered]);
  if (!result.rowCount) {
    await db.query(`UPDATE intelligence_opportunities SET qualification_status='pending',lease_token=NULL,lease_until=NULL,error_code=NULL
      WHERE id=$1 AND lease_token=$2 AND qualification_status='working' AND evidence_version<>$3`,[job.id,job.token,job.evidence_version]);
  }
  return !!result.rowCount;
}
