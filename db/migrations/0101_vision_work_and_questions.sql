-- Immutable proposals and receipts. Only the current version can publish.
CREATE TABLE assistant_work_versions (
 id uuid PRIMARY KEY,
 brief_id uuid NOT NULL REFERENCES assistant_lead_briefs(id) ON DELETE CASCADE,
 grant_id uuid REFERENCES assistant_grants(id) ON DELETE SET NULL,
 version integer NOT NULL CHECK(version>0),
 source_id uuid NOT NULL,
 instruction text NOT NULL,
 evidence_hash text NOT NULL,
 expected_draft jsonb,
 state text NOT NULL CHECK(state IN ('writing','prepared','partial','saved','stopped','failed')),
 proposal jsonb, proposal_hash text,
 file_id uuid UNIQUE REFERENCES assistant_documents(id) ON DELETE SET NULL,
 file_hash text, draft_receipt jsonb,
 review_state text CHECK(review_state IN ('checking','clear','issues','stopped','incomplete')),
 review_result jsonb, review_started timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (brief_id,version)
);
ALTER TABLE assistant_chat_requests DROP CONSTRAINT assistant_request_owner,
 ADD COLUMN work_id uuid REFERENCES assistant_work_versions(id) ON DELETE CASCADE,
 ADD CONSTRAINT assistant_request_owner CHECK (num_nonnulls(turn_id,brief_id,work_id)=1
    AND (brief_id IS NULL OR step=0) AND (work_id IS NULL OR step IN (0,1))),
 ADD UNIQUE(work_id,step);
ALTER TABLE inbox_drafts ADD COLUMN vision_sources jsonb;

-- Participant-only exchanges never enter CRM, shared document ACLs or model history.
CREATE TABLE assistant_questions (
 id uuid PRIMARY KEY,workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 author_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 recipient_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 epoch text NOT NULL,question text NOT NULL CHECK(length(question) BETWEEN 1 AND 2000),
 document_id uuid REFERENCES assistant_documents(id) ON DELETE SET NULL,
 document_hash text,document_revision integer,
 created_at timestamptz NOT NULL DEFAULT now(),revoked_at timestamptz,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '90 days',
 CHECK(author_id<>recipient_id)
);
CREATE INDEX assistant_questions_author ON assistant_questions(workspace_id,author_id,created_at DESC);
CREATE INDEX assistant_questions_recipient ON assistant_questions(workspace_id,recipient_id,created_at DESC);
CREATE INDEX assistant_questions_document ON assistant_questions(document_id) WHERE revoked_at IS NULL;
CREATE TABLE assistant_question_answers (
 id uuid PRIMARY KEY, question_id uuid NOT NULL REFERENCES assistant_questions(id) ON DELETE CASCADE,
 author_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 answer text NOT NULL CHECK(length(answer) BETWEEN 1 AND 2000),created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assistant_question_thread ON assistant_question_answers(question_id,created_at,id);

-- A physical restore or unclean restart loses the live authorizations.
-- Logical restores must omit this table's data and rotate the restore epoch.
CREATE UNLOGGED TABLE assistant_question_access (
 question_id uuid PRIMARY KEY REFERENCES assistant_questions(id) ON DELETE CASCADE
);
