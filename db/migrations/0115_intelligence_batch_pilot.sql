-- A bounded follow-up is independent of the approval for ongoing service.
-- Existing runs, reservations, source permissions and counters stay untouched.
ALTER TABLE intelligence_settings
  ADD COLUMN batch_started_at timestamptz,
  ADD COLUMN batch_until timestamptz,
  ADD COLUMN batch_sources uuid[],
  ADD COLUMN batch_test_id uuid,
  ADD CONSTRAINT intelligence_batch_window CHECK (
    (batch_started_at IS NULL AND batch_until IS NULL AND batch_sources IS NULL) OR
    (batch_started_at IS NOT NULL AND batch_until IS NOT NULL AND batch_sources IS NOT NULL
      AND batch_until = batch_started_at + interval '30 minutes'
      AND cardinality(batch_sources) = 2 AND batch_sources[1] <> batch_sources[2])
  );
