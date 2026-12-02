ALTER TABLE outreach_attempts ADD COLUMN phone text;
ALTER TABLE outreach_attempts ADD COLUMN call_id uuid REFERENCES voice_calls(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX outreach_attempt_call ON outreach_attempts(call_id) WHERE call_id IS NOT NULL;
CREATE INDEX outreach_attempt_history ON outreach_attempts(member_id, occurred_at DESC);
ALTER TABLE outreach_members ADD COLUMN worked_at timestamptz;
ALTER TABLE outreach_members ADD COLUMN wrong_phones text[] NOT NULL DEFAULT '{}';
