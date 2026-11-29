-- Existing schedules stay unchanged until an owner chooses the daytime option.
ALTER TABLE intelligence_settings DROP CONSTRAINT intelligence_settings_interval_minutes_check;
ALTER TABLE intelligence_settings ADD CONSTRAINT intelligence_settings_interval_minutes_check CHECK(interval_minutes BETWEEN 30 AND 1440);
ALTER TABLE intelligence_runs ADD COLUMN lookback_hours integer NOT NULL DEFAULT 48 CHECK(lookback_hours BETWEEN 2 AND 48);
-- NULL distinguishes historical runs whose duplicate counts were not recorded.
ALTER TABLE intelligence_runs ADD COLUMN new_posts integer;
ALTER TABLE intelligence_runs ADD COLUMN duplicate_posts integer;
CREATE INDEX intelligence_completed_sources ON intelligence_runs(workspace_id,created_at DESC) WHERE status='completed' AND error_code IS NULL;
