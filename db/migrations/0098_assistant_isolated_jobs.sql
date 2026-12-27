-- Separate from turn leases, assistant_chat_one_running and meeting reservations.
-- No bindings or capabilities are seeded. There is no employee intake in phase 0.
CREATE TABLE assistant_worker_bindings (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id),
 user_id text NOT NULL REFERENCES "user"(id),
 worker_id uuid NOT NULL UNIQUE, gateway_id uuid NOT NULL UNIQUE,
 generation integer NOT NULL DEFAULT 1 CHECK(generation>0),
 config_revision integer NOT NULL DEFAULT 1 CHECK(config_revision>0),
 enabled boolean NOT NULL DEFAULT false, capabilities text[] NOT NULL DEFAULT '{}',
 UNIQUE(workspace_id,user_id), UNIQUE(id,workspace_id,user_id)
);
ALTER TABLE assistant_chat_threads ADD UNIQUE(id,workspace_id,user_id,runtime_route);
CREATE TABLE assistant_worker_threads (
 thread_id uuid PRIMARY KEY, workspace_id uuid NOT NULL, user_id text NOT NULL,
 route text NOT NULL DEFAULT 'openclaw' CHECK(route='openclaw'),
 binding_id uuid NOT NULL, next_sequence bigint NOT NULL DEFAULT 1,
 FOREIGN KEY(thread_id,workspace_id,user_id,route)
   REFERENCES assistant_chat_threads(id,workspace_id,user_id,runtime_route),
 FOREIGN KEY(binding_id,workspace_id,user_id)
   REFERENCES assistant_worker_bindings(id,workspace_id,user_id),
 UNIQUE(thread_id,binding_id)
);
CREATE TABLE assistant_worker_jobs (
 id uuid PRIMARY KEY, thread_id uuid NOT NULL, binding_id uuid NOT NULL,
 FOREIGN KEY(thread_id,binding_id) REFERENCES assistant_worker_threads(thread_id,binding_id),
 grant_id uuid NOT NULL REFERENCES assistant_grants(id),
 capability text NOT NULL, revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','running','stopped','completed','uncertain')),
 deadline timestamptz NOT NULL, budget_micros bigint NOT NULL DEFAULT 0 CHECK(budget_micros>=0),
 lease_generation integer NOT NULL DEFAULT 0, lease_until timestamptz,
 CHECK ((state='running')=(lease_until IS NOT NULL)),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(id,thread_id)
);
CREATE INDEX assistant_worker_claim ON assistant_worker_jobs(binding_id,created_at)
 WHERE state IN ('queued','running');
CREATE TABLE assistant_worker_messages (
 thread_id uuid NOT NULL, sequence bigint NOT NULL, request_id uuid NOT NULL,
 job_id uuid NOT NULL, revision integer NOT NULL, content jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(job_id,thread_id) REFERENCES assistant_worker_jobs(id,thread_id),
 PRIMARY KEY(thread_id,sequence), UNIQUE(thread_id,request_id), UNIQUE(job_id,revision)
);
CREATE TABLE assistant_worker_attempts (
 id uuid PRIMARY KEY, job_id uuid NOT NULL, revision integer NOT NULL,
 FOREIGN KEY(job_id,revision) REFERENCES assistant_worker_messages(job_id,revision),
 lease_generation integer NOT NULL, worker_id uuid NOT NULL, gateway_id uuid NOT NULL,
 generation integer NOT NULL, config_revision integer NOT NULL,
 session_key text NOT NULL UNIQUE, session_id text, submission_id uuid NOT NULL UNIQUE,
 run_id text, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(job_id,lease_generation), UNIQUE(id,job_id,revision),
 UNIQUE(gateway_id,session_id,run_id)
);
-- A child belongs to a specific parent attempt, so superseding the attempt
-- also invalidates the child's authority. No child dispatch in phase 0.
CREATE TABLE assistant_worker_children (
 id uuid PRIMARY KEY, parent_attempt uuid NOT NULL REFERENCES assistant_worker_attempts(id),
 session_key text NOT NULL UNIQUE, deadline timestamptz NOT NULL,
 budget_micros bigint NOT NULL CHECK(budget_micros>=0), stopped_at timestamptz
);
CREATE TABLE assistant_worker_usage (
 attempt_id uuid NOT NULL REFERENCES assistant_worker_attempts(id),
 operation_id uuid NOT NULL, reserved_micros bigint NOT NULL CHECK(reserved_micros>=0),
 settled_micros bigint CHECK(settled_micros BETWEEN 0 AND reserved_micros),
 PRIMARY KEY(attempt_id,operation_id)
);
CREATE TABLE assistant_worker_effects (
 job_id uuid NOT NULL, revision integer NOT NULL, operation_id uuid NOT NULL,
 FOREIGN KEY(job_id,revision) REFERENCES assistant_worker_messages(job_id,revision),
 action_id uuid REFERENCES assistant_actions(id), receipt jsonb,
 PRIMARY KEY(job_id,revision,operation_id)
);
CREATE TABLE assistant_worker_events (
 id uuid PRIMARY KEY, job_id uuid NOT NULL, revision integer NOT NULL, attempt_id uuid NOT NULL,
 FOREIGN KEY(attempt_id,job_id,revision) REFERENCES assistant_worker_attempts(id,job_id,revision),
 kind text NOT NULL, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(job_id,revision,kind)
);
CREATE TABLE assistant_worker_deliveries (
 event_id uuid NOT NULL REFERENCES assistant_worker_events(id), destination text NOT NULL,
 delivered_at timestamptz, PRIMARY KEY(event_id,destination)
);
