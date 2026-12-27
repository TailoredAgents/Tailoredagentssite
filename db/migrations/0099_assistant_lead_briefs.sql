-- Read-only Responses side work. A revision is immutable input with its own
-- provider receipt. Neither the legacy turn queue nor a Gateway can claim it.
CREATE TABLE assistant_lead_briefs (
 id uuid PRIMARY KEY,
 thread_id uuid NOT NULL REFERENCES assistant_chat_threads(id) ON DELETE CASCADE,
 grant_id uuid REFERENCES assistant_grants(id) ON DELETE SET NULL,
 lead_id uuid NOT NULL,
 sources boolean NOT NULL,
 message text NOT NULL CHECK (length(message) BETWEEN 1 AND 8000),
 instructions text NOT NULL CHECK (length(instructions) BETWEEN 1 AND 16000),
 replaces uuid UNIQUE REFERENCES assistant_lead_briefs(id) ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'queued' CHECK (status IN
   ('queued','reading','writing','completed','replaced','stopped','failed','unknown')),
 token uuid, lease_until timestamptz,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), finished_at timestamptz,
 answer text, evidence_hash text
);
CREATE INDEX assistant_lead_brief_history ON assistant_lead_briefs(thread_id,created_at DESC);
CREATE INDEX assistant_lead_brief_ready ON assistant_lead_briefs(created_at)
 WHERE status IN ('queued','reading','writing');

-- Share the existing per-workspace reservation, usage, and reporting ledger.
-- Exactly one owner per request. Briefs never have tools or follow-up provider steps.
ALTER TABLE assistant_chat_requests
 ALTER COLUMN turn_id DROP NOT NULL,
 ADD COLUMN brief_id uuid UNIQUE REFERENCES assistant_lead_briefs(id) ON DELETE CASCADE,
 ADD CONSTRAINT assistant_request_owner CHECK (
   (turn_id IS NOT NULL AND brief_id IS NULL) OR
   (turn_id IS NULL AND brief_id IS NOT NULL AND step=0)
 );
