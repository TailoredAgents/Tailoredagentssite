CREATE TABLE assistant_booking_watches (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 user_id text NOT NULL REFERENCES "user" ON DELETE CASCADE,
 grant_id uuid REFERENCES assistant_grants ON DELETE SET NULL, lead_id uuid NOT NULL REFERENCES leads ON DELETE CASCADE,
 original_owner text, due_at timestamptz NOT NULL, timezone text NOT NULL, next_check timestamptz,
 revision integer NOT NULL DEFAULT 1, state text NOT NULL DEFAULT 'watching'
 CHECK(state IN ('watching','paused','access','transferred','uncertain','booked','reminded','cancelled','done')),
 checked_at timestamptz, booking_id uuid, reminded_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assistant_booking_due ON assistant_booking_watches(next_check) WHERE next_check IS NOT NULL;
CREATE UNIQUE INDEX assistant_one_booking_watch ON assistant_booking_watches(workspace_id,user_id,lead_id)
 WHERE state NOT IN ('booked','cancelled','done');
