-- Keep only the current presentation choices, never the original example or transcript.
CREATE TABLE assistant_reply_style (
 workspace_id uuid NOT NULL REFERENCES workspaces ON DELETE CASCADE,
 user_id text NOT NULL REFERENCES "user" ON DELETE CASCADE,
 revision uuid UNIQUE NOT NULL, epoch text NOT NULL, choices jsonb,
 PRIMARY KEY(workspace_id,user_id)
);
CREATE UNLOGGED TABLE assistant_style_access (
 revision uuid PRIMARY KEY REFERENCES assistant_reply_style(revision) ON DELETE CASCADE
);
