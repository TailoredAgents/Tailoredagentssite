import 'server-only';
import {randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {canonicalPostId, normalizePost, type Qualification, type ThreadComment} from './contract';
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

export function mergeComments(old:ThreadComment[],incoming:ThreadComment[],newIds:Set<string>,pending:string[]) {
  const fresh = incoming.filter(c=>newIds.has(c.id)&&substantiveComment(c.text));
  const queue=[...fresh.map(c=>c.id),...pending];
  const entries=new Map([...incoming,...old].map(c=>[c.id,c]));
  // Rotate evidence while keeping newly discovered replies at the front.
  // Their permanent ID receipts prevent repeats after they leave this window.
  const ids=[...new Set([...queue,...entries.keys()])].slice(0,20);
  return {
    comments:ids.flatMap(id=>entries.get(id)??[]),
    pending:queue.filter(id=>ids.includes(id)),
    changed:fresh.length>0
  };
}

export async function importPost(workspaceId:string,source:Source,raw:unknown,db?:Writer):Promise<boolean> {
  if (!db) return transaction(client=>importPost(workspaceId,source,raw,client));
  const p=normalizePost(raw,source.url);
  const postId=canonicalPostId(p.url);
  const created=await db.query(`INSERT INTO intelligence_opportunities
   (id,workspace_id,source_id,source_key,canonical_post_id,post_url,original_text,author_name,author_id,posted_at,time_verified)
   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING RETURNING id,created_at`,
   [randomUUID(),workspaceId,source.id,p.key,postId,p.url,p.text,p.authorName,p.authorId,p.postedAt,p.timeVerified]);
  const inserted=created.rows.length===1;
  if (!p.comments.length) return inserted;
  const o=created.rows[0]??(await db.query(`SELECT id,comments,candidate_comment_ids FROM intelligence_opportunities
    WHERE workspace_id=$1 AND canonical_post_id=$2 FOR UPDATE`,[workspaceId,postId])).rows[0];
  if (!o) throw Error('canonical_post_missing');
  const seen=await db.query(`INSERT INTO intelligence_seen_comments(opportunity_id,comment_id,first_seen_at)
    SELECT $1,id,now() FROM unnest($2::text[]) AS t(id)
    ON CONFLICT DO NOTHING RETURNING comment_id,first_seen_at`,[o.id,p.comments.map(c=>c.id)]);
  if (!seen.rows.length) return inserted;
  const dates=new Map<string,Date>(seen.rows.map(row=>[row.comment_id,row.first_seen_at]));
  const incoming=p.comments.filter(c=>dates.has(c.id)).map(c=>({...c,firstSeenAt:dates.get(c.id)?.toISOString()}));
  const merged=mergeComments(o.comments??[],incoming,new Set(dates.keys()),o.candidate_comment_ids??[]);
  if (!inserted&&!merged.changed) return false;
  // Keep a running lease valid for cost settlement. Its result will be discarded
  // if another observation arrived, and the updated snapshot gets one new review.
  await db.query(`UPDATE intelligence_opportunities SET comments=$2::jsonb,candidate_comment_ids=$3,
    evidence_version=evidence_version+$4,evidence_discovered_at=now(),
    qualification_status=CASE WHEN qualification_status='working' THEN 'working' ELSE 'pending' END,
    error_code=NULL,updated_at=now()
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
  return {at:valid?published:null,discovered:discovered??null};
}

export async function finishReview(db:Writer,job:ReviewLease,q:Qualification) {
  const event=selectedEvent(job,q.assessment?.sourceCommentId);
  const result=await db.query(`UPDATE intelligence_opportunities
   SET qualification_status='completed',qualification=$3::jsonb,score=$4,
       draft=CASE WHEN revision=$6 AND (revision=1 OR draft=qualification->>'suggestedComment') THEN $5 ELSE draft END,
       revision=revision+1,error_code=NULL,reviewed_at=clock_timestamp(),updated_at=now(),
       event_at=$8,event_discovered_at=$9,lease_token=NULL,lease_until=NULL,candidate_comment_ids='{}'
   WHERE id=$1 AND lease_token=$2 AND qualification_status='working' AND evidence_version=$7`,
   [job.id,job.token,JSON.stringify(q),q.score,q.suggestedComment,job.revision,job.evidence_version,event.at,event.discovered]);
  if (!result.rowCount) {
    await db.query(`UPDATE intelligence_opportunities SET qualification_status='pending',lease_token=NULL,lease_until=NULL
      WHERE id=$1 AND lease_token=$2 AND qualification_status='working' AND evidence_version<>$3`,[job.id,job.token,job.evidence_version]);
  }
}
