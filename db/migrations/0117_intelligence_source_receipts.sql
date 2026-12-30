-- No change to previous trial authorizations, identities or field evidence.
ALTER TABLE intelligence_settings ADD COLUMN independent_sources boolean NOT NULL DEFAULT false;
ALTER TABLE intelligence_sources ADD COLUMN coverage_hold uuid;
ALTER TABLE intelligence_run_sources
  ADD COLUMN quiet_verified_at timestamptz,
  ADD COLUMN outside_textless integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT intelligence_outside_textless CHECK (outside_textless BETWEEN 0 AND returned),
  ADD CONSTRAINT intelligence_quiet_only_empty CHECK (quiet_verified_at IS NULL OR
    (coverage='empty' AND returned=0 AND control_matched IS NULL AND since_at IS NOT NULL));
