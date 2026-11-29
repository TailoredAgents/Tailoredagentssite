CREATE TABLE intelligence_settings (
 workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
 enabled boolean NOT NULL DEFAULT false, alerts_enabled boolean NOT NULL DEFAULT false,
 monthly_limit_micros bigint NOT NULL DEFAULT 50000000 CHECK(monthly_limit_micros BETWEEN 0 AND 50000000),
 minimum_score integer NOT NULL DEFAULT 80 CHECK(minimum_score BETWEEN 0 AND 100),
 interval_minutes integer NOT NULL DEFAULT 360 CHECK(interval_minutes BETWEEN 60 AND 1440),
 recipient_user_id text REFERENCES "user"(id) ON DELETE SET NULL, recipient_phone text NOT NULL DEFAULT '',
 focus text NOT NULL DEFAULT 'Custom AI agents, business automation, connected software, integrations, websites and referral or white-label partnerships.',
 next_run_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE intelligence_sources (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 url text NOT NULL, name text NOT NULL, enabled boolean NOT NULL DEFAULT true,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(workspace_id,url), UNIQUE(workspace_id,id)
);
CREATE TABLE intelligence_spend (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 month date NOT NULL, kind text NOT NULL CHECK(kind IN ('collection','ai','sms')),
 reserved_micros bigint NOT NULL CHECK(reserved_micros>=0), created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX intelligence_spend_month ON intelligence_spend(workspace_id,month);
CREATE TABLE intelligence_runs (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 spend_id uuid NOT NULL REFERENCES intelligence_spend(id), source_snapshot jsonb NOT NULL,
 status text NOT NULL DEFAULT 'starting' CHECK(status IN ('starting','running','importing','completed','failed','unknown')),
 provider_id text UNIQUE, dataset_id text, item_offset integer NOT NULL DEFAULT 0,
 imported integer NOT NULL DEFAULT 0, error_code text, lease_token uuid, lease_until timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX intelligence_one_active_run ON intelligence_runs(workspace_id) WHERE status IN ('starting','running','importing','unknown');
CREATE TABLE intelligence_opportunities (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 source_id uuid NOT NULL, source_key text NOT NULL, post_url text NOT NULL, original_text text NOT NULL,
 author_name text NOT NULL DEFAULT '', author_id text NOT NULL DEFAULT '', comments jsonb NOT NULL DEFAULT '[]',
 posted_at timestamptz, time_verified boolean NOT NULL DEFAULT false,
 qualification_status text NOT NULL DEFAULT 'pending' CHECK(qualification_status IN ('pending','working','completed','failed')),
 qualification jsonb, score integer CHECK(score BETWEEN 0 AND 100), error_code text,
 status text NOT NULL DEFAULT 'new' CHECK(status IN ('new','reviewing','contacted','replied','dismissed','converted')),
 draft text NOT NULL DEFAULT '', notes text NOT NULL DEFAULT '', revision integer NOT NULL DEFAULT 1,
 lead_id uuid REFERENCES leads(id) ON DELETE CASCADE, lease_token uuid, lease_until timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,source_key), FOREIGN KEY(workspace_id,source_id) REFERENCES intelligence_sources(workspace_id,id), UNIQUE(workspace_id,id)
);
CREATE INDEX intelligence_queue ON intelligence_opportunities(workspace_id,status,score DESC);
CREATE INDEX intelligence_pending ON intelligence_opportunities(created_at) WHERE qualification_status='pending';
CREATE TABLE intelligence_alerts (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 opportunity_id uuid NOT NULL UNIQUE, recipient_user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE, recipient_phone text NOT NULL,
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','sending','accepted','delivered','failed','unknown','cancelled')),
 body text NOT NULL, provider_sid text UNIQUE, account_sid text, sender_phone text, error_code text,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(workspace_id,opportunity_id) REFERENCES intelligence_opportunities(workspace_id,id) ON DELETE CASCADE
);
CREATE FUNCTION erase_intelligence_for_anonymized_lead() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 DELETE FROM intelligence_opportunities WHERE lead_id=NEW.id;
 RETURN NEW;
END;
$$;
CREATE TRIGGER intelligence_anonymized_lead AFTER UPDATE OF anonymized_at ON leads
FOR EACH ROW WHEN(NEW.anonymized_at IS NOT NULL) EXECUTE FUNCTION erase_intelligence_for_anonymized_lead();
