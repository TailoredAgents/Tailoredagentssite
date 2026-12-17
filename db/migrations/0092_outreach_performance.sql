-- Keep the originating attempt and the human result distinct. No inferred historical links.
ALTER TABLE outreach_attempts
  ADD COLUMN tracking_started boolean NOT NULL DEFAULT false,
  ADD COLUMN prospect_started timestamptz,
  ADD COLUMN prospect_answered timestamptz,
  ADD COLUMN prospect_ended timestamptz,
  ADD COLUMN prospect_seconds integer CHECK (prospect_seconds >= 0),
  ADD COLUMN prospect_status text,
  ADD COLUMN source_call_id uuid REFERENCES voice_calls(id) ON DELETE SET NULL,
  ADD COLUMN booking_id uuid REFERENCES booking_slots(id) ON DELETE SET NULL,
  ADD COLUMN answered_by text CHECK (answered_by IN ('Staff','Owner','Decision-maker','Unknown')),
  ADD COLUMN callback_due timestamptz,
  ADD COLUMN follows_up uuid REFERENCES outreach_attempts(id) ON DELETE SET NULL,
  ADD COLUMN internal_test boolean NOT NULL DEFAULT false;
ALTER TABLE outreach_attempts ALTER COLUMN tracking_started SET DEFAULT true;
CREATE UNIQUE INDEX outreach_result_per_call ON outreach_attempts(source_call_id) WHERE source_call_id IS NOT NULL;
CREATE INDEX outreach_actor_calls ON outreach_attempts(actor_user_id,occurred_at) WHERE tracking_started;
CREATE INDEX outreach_followup_calls ON outreach_attempts(follows_up) WHERE follows_up IS NOT NULL;
