-- A build can migrate before the new worker is serving traffic. Only a
-- regular worker running the new policy may record the start of its window.
SET LOCAL lock_timeout='3s';
ALTER TABLE intelligence_grok_connections ADD COLUMN summary_window_started_at timestamptz;
-- Retain timings with the exact reviewed evidence even after the source changes.
-- Existing handoffs keep unknown times rather than inferred ones.
ALTER TABLE intelligence_grok_handoffs
  ADD COLUMN discovered_at timestamptz,
  ADD COLUMN reviewed_at timestamptz;
