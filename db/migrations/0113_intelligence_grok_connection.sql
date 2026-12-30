-- One private destination per workspace. A replacement gets a new identity
-- and starts disabled. The secret envelope is never part of the settings JSON.
CREATE TABLE intelligence_grok_connections (
  workspace_id uuid PRIMARY KEY REFERENCES intelligence_settings(workspace_id) ON DELETE CASCADE,
  id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  credentials text NOT NULL,
  activated_at timestamptz,
  approved_by text REFERENCES "user"(id) ON DELETE SET NULL,
  daily_limit integer CHECK (daily_limit BETWEEN 1 AND 1000),
  include_summary boolean NOT NULL DEFAULT false,
  CHECK (activated_at IS NULL OR daily_limit IS NOT NULL)
);

-- Write before any network request. Never reuse attempts as proof of receipt.
-- Retain attempt identity across credential rotation and disconnection.
CREATE TABLE intelligence_grok_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES intelligence_settings(workspace_id) ON DELETE CASCADE,
  connection_id uuid NOT NULL,
  handoff_id uuid UNIQUE,
  evidence_version integer,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  status text NOT NULL DEFAULT 'sending' CHECK (status IN ('sending','accepted','rejected','unknown')),
  http_status integer CHECK (http_status BETWEEN 100 AND 599),
  CHECK ((handoff_id IS NULL) = (evidence_version IS NULL)),
  FOREIGN KEY (workspace_id,handoff_id,evidence_version)
    REFERENCES intelligence_grok_handoffs(workspace_id,id,evidence_version) ON DELETE CASCADE
);
CREATE INDEX intelligence_grok_attempt_history ON intelligence_grok_attempts(workspace_id,started_at DESC);
CREATE INDEX intelligence_grok_latest_test ON intelligence_grok_attempts(connection_id,started_at DESC)
  WHERE handoff_id IS NULL;
