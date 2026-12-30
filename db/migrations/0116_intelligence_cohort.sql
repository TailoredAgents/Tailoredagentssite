-- Keep the completed pair and its spend window available for audit.
ALTER TABLE intelligence_settings
  ADD COLUMN cohort_controls jsonb,
  ADD COLUMN previous_pair jsonb,
  ADD COLUMN alex_minimum_score smallint NOT NULL DEFAULT 75 CHECK (alex_minimum_score BETWEEN 75 AND 100),
  DROP CONSTRAINT intelligence_batch_window,
  ADD CONSTRAINT intelligence_batch_window CHECK (
    (batch_started_at IS NULL AND batch_until IS NULL AND batch_sources IS NULL AND previous_pair IS NULL) OR
    (batch_started_at IS NOT NULL AND batch_until IS NOT NULL AND batch_sources IS NOT NULL
      AND batch_until = batch_started_at + interval '30 minutes'
      AND ((cardinality(batch_sources)=2 AND previous_pair IS NULL AND batch_sources[1]<>batch_sources[2])
        OR (cardinality(batch_sources)=6 AND previous_pair IS NOT NULL)))
  );

ALTER TABLE intelligence_run_sources ADD COLUMN control_matched boolean,
  ADD COLUMN missing_text integer NOT NULL DEFAULT 0
  CHECK (missing_text >= 0 AND missing_text <= rejected);
