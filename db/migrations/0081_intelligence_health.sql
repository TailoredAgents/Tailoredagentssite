-- New scan attribution starts here. Historical per-group counts cannot be reconstructed reliably.
CREATE TABLE intelligence_run_sources (
 run_id uuid NOT NULL REFERENCES intelligence_runs(id) ON DELETE CASCADE,
 source_id uuid NOT NULL REFERENCES intelligence_sources(id) ON DELETE CASCADE,
 returned integer NOT NULL DEFAULT 0 CHECK(returned>=0),
 new_posts integer NOT NULL DEFAULT 0 CHECK(new_posts>=0),
 duplicate_posts integer NOT NULL DEFAULT 0 CHECK(duplicate_posts>=0),
 rejected integer NOT NULL DEFAULT 0 CHECK(rejected>=0),
 skipped integer NOT NULL DEFAULT 0 CHECK(skipped>=0),
 PRIMARY KEY(run_id,source_id)
);
ALTER TABLE intelligence_settings ADD COLUMN last_worker_at timestamptz;
ALTER TABLE intelligence_settings ADD COLUMN collection_checked_at timestamptz;
ALTER TABLE intelligence_settings ADD COLUMN collection_block_reason text;
