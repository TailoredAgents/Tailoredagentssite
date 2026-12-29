-- Saving a URL, a prior successful scrape, or a rank is never a grant.
ALTER TABLE intelligence_sources
 ADD COLUMN approval_ref text,
 ADD COLUMN approved_until timestamptz,
 ADD CONSTRAINT intelligence_source_approval CHECK ((approval_ref IS NULL) = (approved_until IS NULL) AND length(trim(approval_ref))>0),
 ADD COLUMN tier text NOT NULL DEFAULT 'standard' CHECK(tier IN ('fast','standard','slow')),
 ADD COLUMN next_due_at timestamptz NOT NULL DEFAULT now(),
 ADD COLUMN checkpoint_at timestamptz,
 ADD COLUMN first_window_at timestamptz,
 ADD COLUMN last_dispatch_at timestamptz,
 ADD COLUMN cadence_minutes integer,
 ADD COLUMN scan_depth integer;
CREATE INDEX intelligence_due ON intelligence_sources(workspace_id,next_due_at,id) WHERE enabled AND approval_ref IS NOT NULL;
ALTER TABLE intelligence_settings ADD COLUMN adaptive boolean NOT NULL DEFAULT false, ADD COLUMN provider_block text;
ALTER TABLE intelligence_runs
 DROP CONSTRAINT intelligence_runs_lookback_hours_check,
 ADD CONSTRAINT intelligence_runs_lookback_hours_check CHECK(lookback_hours BETWEEN 1 AND 48),
 ADD COLUMN dataset_total integer CHECK(dataset_total>=0),
 ADD COLUMN requested_since timestamptz,
 ADD COLUMN depth integer NOT NULL DEFAULT 20 CHECK(depth BETWEEN 1 AND 100),
 ADD COLUMN hold_micros integer NOT NULL DEFAULT 500000 CHECK(hold_micros BETWEEN 1 AND 500000),
 ADD COLUMN start_receipt text,
 ADD COLUMN provider_status text,
 ADD COLUMN build_ref text,
 ADD COLUMN billed_events jsonb,
 ADD COLUMN history_checked_at timestamptz,
 ADD COLUMN read_failures int NOT NULL DEFAULT 0;
ALTER TABLE intelligence_run_sources
 ADD COLUMN since_at timestamptz,
 ADD COLUMN cadence_minutes integer,
 ADD COLUMN coverage text CHECK (coverage IN ('covered','empty','limited','invalid','paused','uncertain','gap','failed')),
 ADD COLUMN covered_at timestamptz;
CREATE INDEX intelligence_source_receipts ON intelligence_run_sources(source_id,run_id);
CREATE INDEX intelligence_recent_runs ON intelligence_runs(workspace_id,created_at DESC);
CREATE INDEX intelligence_group_activity ON intelligence_opportunities(workspace_id,source_id,created_at DESC);
ALTER TABLE intelligence_settings ADD COLUMN pilot_reviewed_at timestamptz;
