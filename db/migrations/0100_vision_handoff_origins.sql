-- Only the sender's private conversation needs this association. CRM remains
-- authoritative for the assignment and its one history, including manual edits.
CREATE TABLE assistant_handoff_origins (
 action_id uuid PRIMARY KEY REFERENCES assistant_actions(id) ON DELETE CASCADE,
 request_id uuid UNIQUE NOT NULL,
 thread_id uuid NOT NULL REFERENCES assistant_chat_threads(id) ON DELETE CASCADE,
 turn_id uuid UNIQUE REFERENCES assistant_chat_turns(id) ON DELETE CASCADE,
 brief_id uuid REFERENCES assistant_lead_briefs(id) ON DELETE CASCADE,
 worker_job_id uuid UNIQUE REFERENCES assistant_worker_jobs(id) ON DELETE CASCADE,
 worker_revision integer,
 source_hash text NOT NULL,
 published_id uuid UNIQUE REFERENCES crm_relationship_handoffs(id) ON DELETE SET NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK (published_id IS NULL OR published_id=request_id),
 CHECK (num_nonnulls(turn_id,brief_id,worker_job_id)=1),
 CHECK ((worker_job_id IS NULL)=(worker_revision IS NULL))
);
CREATE INDEX assistant_handoff_conversation ON assistant_handoff_origins(thread_id,created_at DESC);
