-- No existing receipt or permission is eligible for a scheduled recovery.
ALTER TABLE intelligence_sources ADD COLUMN watch_opened_at timestamptz;
ALTER TABLE intelligence_run_sources
  ADD COLUMN access_issue boolean NOT NULL DEFAULT false,
  ADD COLUMN photo_ids text[] NOT NULL DEFAULT '{}',
  ADD COLUMN before_open integer NOT NULL DEFAULT 0 CHECK (before_open BETWEEN 0 AND new_posts),
  ADD COLUMN recovery_after timestamptz,
  ADD COLUMN recovery_of uuid,
  ADD CONSTRAINT one_recovery_step CHECK (recovery_after IS NULL OR
    (recovery_of IS NULL AND NOT access_issue AND cardinality(photo_ids)>0 AND coverage='invalid'));
CREATE UNIQUE INDEX intelligence_one_recovery ON intelligence_run_sources(source_id,recovery_of)
  WHERE recovery_of IS NOT NULL;
