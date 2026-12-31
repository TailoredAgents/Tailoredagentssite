-- Metadata only. No historical grants, spend, checkpoints or holds are rewritten.
SET LOCAL lock_timeout='3s';
ALTER TABLE intelligence_run_sources
  ADD COLUMN empty_review text CHECK (empty_review IN ('filtered','unproven','access','missing','exhausted')),
  ADD COLUMN filtered_latest timestamptz,
  ADD COLUMN empty_step smallint CHECK (empty_step BETWEEN 1 AND 2),
  DROP CONSTRAINT one_recovery_step,
  ADD CONSTRAINT bounded_recovery_step CHECK (recovery_after IS NULL OR (
    NOT access_issue AND (
      (recovery_of IS NULL AND cardinality(photo_ids)>0 AND coverage='invalid')
      OR (coverage='empty' AND returned=0 AND empty_review IS NOT DISTINCT FROM 'filtered'
        AND filtered_latest IS NOT NULL AND filtered_latest<since_at AND empty_step IS NOT NULL
        AND (recovery_of IS NULL)=(empty_step=1) AND control_matched IS NULL)
    ))) NOT VALID;
