-- Separate prospects from financial access. A team member can work their own
-- referrals without receiving a grant on agreements, statements or banking.
CREATE TABLE crm_partner_prospects (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 recruiter_id text REFERENCES "user"(id) ON DELETE SET NULL,
 source_key text NOT NULL,
 source text NOT NULL CHECK(source IN ('Outreach','Inbox')),
 name text NOT NULL, organization text NOT NULL DEFAULT '', email text NOT NULL DEFAULT '',
 phone text NOT NULL DEFAULT '', address text NOT NULL DEFAULT '', title text NOT NULL DEFAULT '',
 next_step boolean NOT NULL DEFAULT false,
 submitted_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now(),
 partner_id uuid REFERENCES crm_referral_partners(id),
 agreement_id uuid UNIQUE,
 authorized_email text, authorized_sender text REFERENCES "user"(id) ON DELETE SET NULL,
 UNIQUE(workspace_id,source_key),
 FOREIGN KEY(workspace_id,agreement_id) REFERENCES crm_agent_agreements(workspace_id,id)
);
CREATE INDEX partner_prospect_queue ON crm_partner_prospects(workspace_id,recruiter_id,updated_at DESC);
