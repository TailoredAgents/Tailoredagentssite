-- First observed human milestones survive CRM status changes. Never infer them
-- from an imported post, a delivered notification or the date of migration.
CREATE TABLE intelligence_sales_events (
  workspace_id uuid NOT NULL,
  opportunity_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('acknowledged','contacted','replied','booked','met','converted')),
  actor_user_id text REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  scheduled_for timestamptz,
  PRIMARY KEY (workspace_id, opportunity_id, kind),
  FOREIGN KEY (workspace_id, opportunity_id)
    REFERENCES intelligence_opportunities(workspace_id, id) ON DELETE CASCADE,
  CHECK ((kind = 'booked') = (scheduled_for IS NOT NULL))
);
CREATE INDEX intelligence_sales_period ON intelligence_sales_events(workspace_id, created_at, kind);

-- An employee confirms that a LinkedIn activity is another reference to a
-- conversation we already track. One thread cannot create two outcomes.
CREATE TABLE intelligence_linkedin_discussions (
  workspace_id uuid NOT NULL,
  activity_id text NOT NULL CHECK (activity_id ~ '^[0-9]{6,25}$'),
  opportunity_id uuid NOT NULL,
  actor_user_id text REFERENCES "user"(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, activity_id),
  FOREIGN KEY (workspace_id, opportunity_id)
    REFERENCES intelligence_opportunities(workspace_id, id) ON DELETE CASCADE
);
CREATE INDEX intelligence_linkedin_opportunity ON intelligence_linkedin_discussions(workspace_id, opportunity_id);
