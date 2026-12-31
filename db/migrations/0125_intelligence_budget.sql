-- No existing budget or permission changes. Keep the normal saved allowance
-- intact so reverting the option never resets spend or raises a lower limit.
ALTER TABLE intelligence_settings
  ADD COLUMN expanded_budget boolean NOT NULL DEFAULT false,
  ADD COLUMN budget_revision uuid,
  ADD CONSTRAINT intelligence_expanded_budget_scope CHECK (
    NOT expanded_budget OR (
      workspace_id='00000000-0000-4000-8000-000000000001'
      AND budget_revision IS NOT NULL AND monthly_limit_micros=50000000
      AND pilot_reviewed_at IS NOT NULL AND adaptive IS TRUE AND alerts_enabled IS FALSE
    )
  );
