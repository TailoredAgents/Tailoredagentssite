-- A new monitoring window does not establish coverage of the intervening
-- history. Keep its start separate from the last verified checkpoint.
ALTER TABLE intelligence_sources ADD COLUMN restart_since timestamptz;
ALTER TABLE intelligence_run_sources
  ADD COLUMN gap_from timestamptz,
  ADD CONSTRAINT intelligence_gap_order CHECK (
    gap_from IS NULL OR (since_at IS NOT NULL AND gap_from < since_at)
  );
CREATE INDEX intelligence_gap_history ON intelligence_run_sources(source_id,since_at DESC)
  WHERE gap_from IS NOT NULL;
