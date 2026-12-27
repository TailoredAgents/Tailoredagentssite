CREATE TABLE assistant_project_spaces (
 id uuid PRIMARY KEY,workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 project_id uuid NOT NULL REFERENCES projects ON DELETE CASCADE,sponsor text NOT NULL REFERENCES "user" ON DELETE CASCADE,
 members text[] NOT NULL,revision integer NOT NULL DEFAULT 1,epoch text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL,closed_at timestamptz
);
CREATE INDEX assistant_space_project ON assistant_project_spaces(workspace_id,project_id) WHERE closed_at IS NULL;
CREATE UNLOGGED TABLE assistant_space_access (
 id uuid PRIMARY KEY REFERENCES assistant_project_spaces ON DELETE CASCADE
);
CREATE TABLE assistant_space_entries (
 id uuid PRIMARY KEY,space_id uuid NOT NULL REFERENCES assistant_project_spaces ON DELETE CASCADE,
 author text NOT NULL REFERENCES "user" ON DELETE CASCADE,
 decision text NOT NULL CHECK(length(decision) BETWEEN 1 AND 1800),
 document_id uuid REFERENCES assistant_documents ON DELETE SET NULL,document_revision integer,document_hash text,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assistant_entries_space ON assistant_space_entries(space_id,created_at);
CREATE INDEX assistant_entries_doc ON assistant_space_entries(document_id) WHERE document_id IS NOT NULL;
