CREATE TABLE outreach_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 160),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(id, workspace_id)
);
CREATE UNIQUE INDEX outreach_list_names ON outreach_lists(workspace_id, lower(name));

CREATE TABLE outreach_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id uuid NOT NULL,
  workspace_id uuid NOT NULL,
  identity_key text NOT NULL,
  details jsonb NOT NULL,
  business_id uuid,
  contact_id uuid,
  assigned_user_id text REFERENCES "user"(id) ON DELETE SET NULL,
  outcome text,
  callback_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(list_id, identity_key),
  FOREIGN KEY(list_id, workspace_id) REFERENCES outreach_lists(id, workspace_id) ON DELETE CASCADE,
  FOREIGN KEY(business_id, workspace_id) REFERENCES crm_businesses(id, workspace_id) ON DELETE CASCADE,
  FOREIGN KEY(contact_id, workspace_id) REFERENCES contacts(id, workspace_id) ON DELETE CASCADE
);
CREATE INDEX outreach_callback_queue ON outreach_members(list_id, callback_at);
CREATE TABLE outreach_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES outreach_members(id) ON DELETE CASCADE,
  actor_user_id text REFERENCES "user"(id) ON DELETE SET NULL,
  event_key text NOT NULL,
  outcome text,
  note text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(member_id,event_key)
);
