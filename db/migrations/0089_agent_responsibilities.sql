-- One current instruction per private pilot thread. The thread owns employee/workspace scope.
CREATE TABLE assistant_responsibilities (
 thread_id uuid PRIMARY KEY REFERENCES assistant_chat_threads(id) ON DELETE CASCADE,
 grant_id uuid NOT NULL REFERENCES assistant_grants(id) ON DELETE CASCADE,
 turn_id uuid NOT NULL UNIQUE REFERENCES assistant_chat_turns(id) ON DELETE CASCADE,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 state text NOT NULL CHECK(state IN ('checking','waiting','paused','cancelled','completed','blocked')),
 deadline timestamptz,
 timezone text NOT NULL,
 source_hash text NOT NULL,
 scan_at timestamptz,
 inconclusive boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((state='waiting')=(scan_at IS NOT NULL)),
 CHECK(state<>'waiting' OR deadline IS NOT NULL)
);
CREATE INDEX assistant_responsibilities_due ON assistant_responsibilities(scan_at) WHERE state='waiting';
