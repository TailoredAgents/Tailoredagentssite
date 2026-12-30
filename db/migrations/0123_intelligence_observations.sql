-- No active windows or spending changes on installation. Keep every closed receipt.
CREATE TABLE intelligence_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES intelligence_settings(workspace_id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL,
  deadline timestamptz NOT NULL,
  ceiling_micros integer NOT NULL CHECK (ceiling_micros BETWEEN 1 AND 750000),
  source_ids uuid[] NOT NULL CHECK (cardinality(source_ids) BETWEEN 1 AND 25),
  closed_at timestamptz,
  reason text,
  CHECK (deadline > started_at AND deadline <= started_at + interval '90 minutes'),
  UNIQUE (workspace_id,id)
);
CREATE UNIQUE INDEX intelligence_one_observation ON intelligence_observations(workspace_id) WHERE closed_at IS NULL;
ALTER TABLE intelligence_spend ADD COLUMN observation_id uuid,
  ADD FOREIGN KEY (workspace_id,observation_id) REFERENCES intelligence_observations(workspace_id,id);
CREATE INDEX intelligence_observation_spend ON intelligence_spend(observation_id) WHERE observation_id IS NOT NULL;
