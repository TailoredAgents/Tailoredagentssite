-- Opt-in single-question pilot. Never copy transcript text into the queue or chat history.
CREATE TABLE assistant_meeting_runs (
 turn_id uuid PRIMARY KEY REFERENCES assistant_chat_turns(id) ON DELETE CASCADE,
 meeting_id uuid NOT NULL,
 revision integer NOT NULL,
 transcript_hash text NOT NULL,
 stage text NOT NULL DEFAULT 'queued' CHECK(stage IN ('queued','creating','observing','submitting','cleaning','deleted','review')),
 session_id text UNIQUE,
 provider_turn text,
 call_id text,
 evidence jsonb,
 events jsonb NOT NULL DEFAULT '[]',
 next_check timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes',
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assistant_meeting_pending ON assistant_meeting_runs(next_check)
 WHERE stage NOT IN ('deleted','review');

-- Gate new pilot questions on a recent poll by a compatible worker.
CREATE TABLE assistant_meeting_worker (
 runtime text PRIMARY KEY,
 seen_at timestamptz NOT NULL DEFAULT now()
);
