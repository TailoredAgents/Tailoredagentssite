-- A comment ID identifies a thread reply, not a particular revision. Retain
-- fingerprints and timing when its text rotates out of the review window.
CREATE FUNCTION intelligence_comment_fingerprint(body text) RETURNS bytea
  LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT sha256(convert_to(lower(trim(regexp_replace(body,'[[:space:]]+',' ','g'))),'UTF8'))
$$;

ALTER TABLE intelligence_seen_comments
  ADD COLUMN text_hash bytea,
  ADD COLUMN prior_hashes bytea[] NOT NULL DEFAULT '{}',
  ADD COLUMN author_hash bytea,
  ADD COLUMN meaningful boolean,
  ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  ADD COLUMN changed_at timestamptz,
  ADD COLUMN last_observed_at timestamptz,
  ADD COLUMN published_at timestamptz;

-- Backfill only the evidence actually stored. Older, rotated-out IDs have
-- no baseline text. Missing times remain unknown, including first_seen_at.
UPDATE intelligence_seen_comments seen SET
  text_hash = intelligence_comment_fingerprint(c->>'text'),
  author_hash = sha256(convert_to(nullif(c->>'authorId',''),'UTF8')),
  last_observed_at = seen.first_seen_at,
  published_at = CASE WHEN c->>'timeVerified'='true'
    AND c->>'postedAt' ~ 'Z$' AND pg_input_is_valid(c->>'postedAt','timestamptz')
    THEN (c->>'postedAt')::timestamptz END
FROM intelligence_opportunities o, LATERAL jsonb_array_elements(o.comments) c
WHERE o.id=seen.opportunity_id AND c->>'id'=seen.comment_id AND length(c->>'text')>0;
