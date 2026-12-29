import 'server-only';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {canonicalPostId, closingComment, normalizePost, type Qualification, type ThreadComment} from './contract';
import {transaction} from './service';

type Source = {id:string;url:string};
type Writer = Pick<PoolClient,'query'>;

// Prioritize newly observed replies as well as freshly published posts. No claim
// of verified publication is made for undated comments here.
export const reviewOrder = `CASE
  WHEN cardinality(o.candidate_comment_ids)>0 THEN o.evidence_discovered_at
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
    closing:closingComment(c.text,true),published:c.timeVerified?c.postedAt:null
  }));
  // The opportunity row lock serializes observations. Use the run start for
  // ordering and preserve publication and first discovery on every edit.
  // The outer join sees the statement's pre-write receipt, including whether
  // the superseded evidence was substantive after it rotated out of context.
  const result=await db.query(`WITH incoming AS (
    SELECT * FROM jsonb_to_recordset($2::jsonb)
      AS c(id text,body text,actor text,meaningful boolean,closing boolean,published timestamptz)
  ), stored AS (
    INSERT INTO intelligence_seen_comments AS seen
      (opportunity_id,comment_id,first_seen_at,text_hash,author_hash,meaningful,published_at,last_observed_at)
    SELECT $1,id,now(),intelligence_comment_fingerprint(body),sha256(convert_to(actor,'UTF8')),
           meaningful,published,coalesce($3::timestamptz,clock_timestamp()) FROM incoming
    ON CONFLICT (opportunity_id,comment_id) DO UPDATE SET
      version=seen.version+CASE WHEN seen.text_hash IS NULL THEN 0 ELSE 1 END,
      prior_hashes=CASE WHEN seen.text_hash IS NULL THEN seen.prior_hashes
        ELSE array_prepend(seen.text_hash,seen.prior_hashes[1:15]) END,
      text_hash=excluded.text_hash,meaningful=excluded.meaningful,
      author_hash=coalesce(seen.author_hash,excluded.author_hash),
      last_observed_at=excluded.last_observed_at,
      changed_at=CASE WHEN seen.text_hash IS NOT NULL THEN now() ELSE seen.changed_at END
    WHERE seen.text_hash IS DISTINCT FROM excluded.text_hash
      AND (seen.author_hash IS NULL OR excluded.author_hash IS NULL OR seen.author_hash=excluded.author_hash)
      AND (seen.last_observed_at IS NULL OR seen.last_observed_at<=excluded.last_observed_at)
      AND (NOT (excluded.text_hash=ANY(seen.prior_hashes)) OR
        EXISTS(SELECT 1 FROM incoming i WHERE i.id=excluded.comment_id AND i.closing))
    RETURNING comment_id,first_seen_at,published_at,changed_at
  )
  SELECT s.*,prev.meaningful AS previous_meaningful,
    prev.comment_id IS NOT NULL AS existing,prev.text_hash IS NOT NULL AS known
  FROM stored s LEFT JOIN intelligence_seen_comments prev
    ON prev.opportunity_id=$1 AND prev.comment_id=s.comment_id`,[opportunityId,JSON.stringify(input),observedAt??null]);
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

export async function importPost(workspaceId:string,source:Source,raw:unknown,db?:Writer,observedAt?:Date):Promise<boolean> {
  if (!db) return transaction(client=>importPost(workspaceId,source,raw,client,observedAt));
  const p=normalizePost(raw,source.url);
  const postId=canonicalPostId(p.url);
  const created=await db.query(`INSERT INTO intelligence_opportunities
   (id,workspace_id,source_id,source_key,canonical_post_id,post_url,original_text,author_name,author_id,posted_at,time_verified)
   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING RETURNING id,created_at`,
   [randomUUID(),workspaceId,source.id,p.key,postId,p.url,p.text,p.authorName,p.authorId,p.postedAt,p.timeVerified]);
  const inserted=created.rows.length===1;
  if (!p.comments.length) return inserted;
  const o=created.rows[0]??(await db.query(`SELECT id,comments,candidate_comment_ids,author_id,
    qualification->'assessment'->>'sourceCommentId' AS selected_comment_id FROM intelligence_opportunities
    WHERE workspace_id=$1 AND canonical_post_id=$2 FOR UPDATE`,[workspaceId,postId])).rows[0];
  if (!o) throw Error('canonical_post_missing');
  const {incoming,edits}=await observeComments(db,o.id,o.comments??[],p.comments,observedAt);
  if(!incoming.length)return inserted;
  const selected=o.comments?.find((c:ThreadComment)=>c.id===o.selected_comment_id);
  const speakers=new Set<string>([o.author_id||p.authorId,selected?.authorId].filter(Boolean));
  const merged=mergeComments(o.comments??[],incoming,new Set(incoming.map(c=>c.id)),o.candidate_comment_ids??[],edits,speakers);
  if (!inserted&&!merged.changed) return false;
  // Keep a running lease valid for cost settlement. Its result will be discarded
  // if another observation arrived, and the updated snapshot gets one new review.
  await db.query(`UPDATE intelligence_opportunities SET comments=$2::jsonb,candidate_comment_ids=$3,
    evidence_version=evidence_version+$4,evidence_discovered_at=now(),revision=revision+$4,
    draft=CASE WHEN draft=qualification->>'suggestedComment' THEN '' ELSE draft END,
    qualification=NULL,score=NULL,reviewed_at=NULL,event_at=NULL,event_discovered_at=NULL,
    qualification_status=CASE WHEN qualification_status='working' THEN 'working' ELSE 'pending' END,
    error_code=CASE WHEN qualification_status='working' THEN 'review_superseded' END,updated_at=now()
    WHERE id=$1 AND status NOT IN ('dismissed','converted')`,
   [o.id,JSON.stringify(merged.comments),inserted?[]:merged.pending,inserted?0:1]);
  return inserted;
}

type ReviewLease={
  id:string; token:string; revision:number; evidence_version:number; comments:ThreadComment[];
  posted_at:Date|null; time_verified:boolean; created_at:Date;
};
export function selectedEvent(job:Pick<ReviewLease,'comments'|'posted_at'|'time_verified'|'created_at'>,id?:string|null) {
  const comment=id?job.comments.find(c=>c.id===id):undefined;
  const discovered=id?comment?.firstSeenAt:job.created_at;
  const published=id?(comment?.timeVerified?comment.postedAt:null):(job.time_verified?job.posted_at:null);
  // A missing, future or conflicting time can never grant alert eligibility.
  const valid=published && discovered && new Date(published).getTime()<=new Date(discovered).getTime();
  return {at:valid?published:null,discovered:comment?.changedAt??discovered??null};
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
}
