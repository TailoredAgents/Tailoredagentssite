// Use the same durable decision at review and at every handoff. Never infer
// consent from newer wording. Speaker hashes stay in the database. A comment
// receipt can outlive the 20 comments retained for model context.
const selected = "o.qualification->'assessment'->>'sourceCommentId'";
function blocked(id: string, author: string) {
  return `(
    (o.post_contact_declined IS TRUE AND
      (${id} IS NULL OR nullif(o.author_id,'') IS NULL OR nullif(${author},'') IS NULL OR o.author_id=${author}))
    OR EXISTS (
      SELECT 1 FROM intelligence_seen_comments refused
      WHERE refused.opportunity_id=o.id AND refused.contact_declined IS TRUE
        AND (refused.comment_id=${id} OR nullif(${author},'') IS NULL OR refused.author_hash IS NULL
          OR refused.author_hash=sha256(convert_to(${author},'UTF8')))
    )
  )`;
}

const post = blocked('NULL::text', 'o.author_id');
const reply = blocked("candidate->>'id'", "candidate->>'authorId'");

export const refusalProjection = `${post} AS requester_declined,
  ARRAY(SELECT candidate->>'id' FROM jsonb_array_elements(o.comments) candidate WHERE ${reply}) AS declined_comments`;

// A missing selected comment cannot prove a separate requester.
export const requesterDeclined = `(CASE WHEN ${selected} IS NULL THEN ${post}
  ELSE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(o.comments) candidate
    WHERE candidate->>'id'=${selected} AND NOT ${reply}) END)`;
