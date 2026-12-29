-- original_text already supplies the current baseline. Leave historical
-- publication, review, delivery and spend records untouched.
ALTER TABLE intelligence_opportunities
  ADD COLUMN post_version integer NOT NULL DEFAULT 1 CHECK (post_version > 0),
  ADD COLUMN post_prior_hashes bytea[] NOT NULL DEFAULT '{}',
  ADD COLUMN post_candidate_hash bytea,
  ADD COLUMN post_contact_declined boolean,
  ADD COLUMN post_last_observed_at timestamptz,
  ADD COLUMN post_changed_at timestamptz;

ALTER TABLE intelligence_seen_comments
  ADD COLUMN candidate_hash bytea,
  ADD COLUMN contact_declined boolean;

-- A run start orders observations, never publication. One cached page cannot
-- reopen a closed request. A return to earlier wording needs the same verified
-- speaker and publication on two distinct later runs. An explicit refusal
-- disables this confirmation path. A closure wins a tie.
CREATE FUNCTION intelligence_revision_action(
  previous bytea, history bytea[], candidate bytea, incoming bytea,
  last_run timestamptz, this_run timestamptz, closing boolean, corroborated boolean
) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE
    WHEN last_run > this_run THEN 'ignore'
    WHEN last_run = this_run AND NOT closing THEN 'ignore'
    WHEN previous = incoming THEN 'keep'
    WHEN previous IS NULL OR closing OR NOT (incoming = ANY(history)) THEN 'replace'
    WHEN corroborated AND candidate = incoming THEN 'replace'
    WHEN corroborated THEN 'confirm'
    ELSE 'keep'
  END
$$;
