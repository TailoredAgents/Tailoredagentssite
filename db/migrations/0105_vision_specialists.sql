-- Each specialist is an optional, single-response child of a leased employee turn.
-- Its input remains in the parent's checkpoint. The paid result stays in the existing ledger.
CREATE TABLE assistant_vision_children (
  id uuid PRIMARY KEY,
  turn_id uuid NOT NULL UNIQUE REFERENCES assistant_chat_turns(id) ON DELETE CASCADE,
  parent_step integer NOT NULL CHECK(parent_step BETWEEN 0 AND 35),
  call_id text NOT NULL CHECK(length(call_id) BETWEEN 1 AND 256),
  specialty text NOT NULL CHECK(specialty IN ('reviewer','analyst','writer')),
  input_digest text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  request_id uuid REFERENCES assistant_chat_requests(id) ON DELETE SET NULL
);
