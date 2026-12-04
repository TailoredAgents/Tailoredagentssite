-- Private configuration is entered through Finance; no commercial terms are seeded.
CREATE TABLE crm_agent_programs (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id),
 version integer NOT NULL CHECK(version>0), mode text NOT NULL CHECK(mode IN ('test','live')),
 settings jsonb NOT NULL, templates jsonb NOT NULL, fingerprint text NOT NULL,
 approved_by text REFERENCES "user"(id), approved_at timestamptz,
 created_by text NOT NULL REFERENCES "user"(id), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,mode,version), UNIQUE(workspace_id,id)
);
CREATE TABLE crm_agent_identities (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id),
 email text NOT NULL CHECK(email=lower(email)), name text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('partner','recruiter','customer')),
 partner_id uuid REFERENCES crm_referral_partners(id), user_id text REFERENCES "user"(id), client_id uuid REFERENCES clients(id),
 disabled_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 CHECK((kind='partner' AND partner_id IS NOT NULL AND user_id IS NULL AND client_id IS NULL) OR
 (kind='recruiter' AND user_id IS NOT NULL AND partner_id IS NULL AND client_id IS NULL) OR
 (kind='customer' AND client_id IS NOT NULL AND partner_id IS NULL AND user_id IS NULL)),
 UNIQUE(workspace_id,id), UNIQUE(workspace_id,kind,partner_id), UNIQUE(workspace_id,kind,user_id), UNIQUE(workspace_id,kind,client_id)
);
CREATE TABLE crm_agent_agreements (
 id uuid PRIMARY KEY REFERENCES crm_commercial_documents(id), workspace_id uuid NOT NULL,
 program_id uuid NOT NULL, identity_id uuid NOT NULL,
 kind text NOT NULL CHECK(kind IN ('external_referral','internal_commission','customer_service')),
 fields jsonb NOT NULL, body text NOT NULL, digest text NOT NULL,
 representative_id text NOT NULL REFERENCES "user"(id), representative_name text NOT NULL, representative_title text NOT NULL,
 status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','sent','completed','declined','void','expired')),
 invite_hash text UNIQUE, expires_at timestamptz, completed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(workspace_id,program_id) REFERENCES crm_agent_programs(workspace_id,id),
 FOREIGN KEY(workspace_id,identity_id) REFERENCES crm_agent_identities(workspace_id,id), UNIQUE(workspace_id,id)
);
CREATE TABLE crm_agent_signatures (
 id uuid PRIMARY KEY, agreement_id uuid NOT NULL REFERENCES crm_agent_agreements(id),
 role text NOT NULL CHECK(role IN ('representative','counterparty','paper_evidence')),
 name text NOT NULL, document_digest text NOT NULL, consent text NOT NULL,
 authentication jsonb NOT NULL, signature_image bytea, signed_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(agreement_id,role)
);
CREATE TABLE crm_agent_artifacts (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), agreement_id uuid REFERENCES crm_agent_agreements(id),
 identity_id uuid NOT NULL REFERENCES crm_agent_identities(id),
 kind text NOT NULL CHECK(kind IN ('executed_pdf','paper_agreement','tax_document')),
 ciphertext bytea NOT NULL, digest text NOT NULL, key_id text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), CHECK(octet_length(ciphertext)<=8500000)
);
CREATE UNIQUE INDEX crm_agent_executed_pdf ON crm_agent_artifacts(agreement_id) WHERE kind='executed_pdf';
CREATE TABLE crm_agent_auth_challenges (
 id uuid PRIMARY KEY, identity_id uuid NOT NULL REFERENCES crm_agent_identities(id), agreement_id uuid REFERENCES crm_agent_agreements(id),
 code_hash text NOT NULL, attempts integer NOT NULL DEFAULT 0, expires_at timestamptz NOT NULL,
 consumed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE crm_agent_sessions (
 token_hash text PRIMARY KEY, identity_id uuid NOT NULL REFERENCES crm_agent_identities(id),
 agreement_id uuid REFERENCES crm_agent_agreements(id), expires_at timestamptz NOT NULL, verified_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE crm_agent_rate_limits (key text PRIMARY KEY, window_start timestamptz NOT NULL, count integer NOT NULL);
CREATE TABLE crm_agent_outbox (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), identity_id uuid REFERENCES crm_agent_identities(id),
 dedupe_key text NOT NULL UNIQUE, ciphertext bytea NOT NULL, key_id text NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','sent','failed','uncertain')),
 attempts integer NOT NULL DEFAULT 0, lease_until timestamptz, last_error text, created_at timestamptz NOT NULL DEFAULT now(), available_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE crm_agent_recruitments (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id),
 partner_identity_id uuid NOT NULL REFERENCES crm_agent_identities(id), recruiter_identity_id uuid NOT NULL REFERENCES crm_agent_identities(id),
 partner_agreement_id uuid NOT NULL REFERENCES crm_agent_agreements(id), recruiter_agreement_id uuid NOT NULL REFERENCES crm_agent_agreements(id),
 referral_code text NOT NULL UNIQUE, created_by text NOT NULL REFERENCES "user"(id), created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(workspace_id,partner_identity_id,partner_agreement_id), UNIQUE(workspace_id,id)
);
CREATE TABLE crm_agent_departures (
 identity_id uuid PRIMARY KEY REFERENCES crm_agent_identities(id), departed_on date NOT NULL,
 reason text NOT NULL, recorded_by text NOT NULL REFERENCES "user"(id), recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE crm_commission_policies DROP CONSTRAINT crm_commission_policies_convention_check;
ALTER TABLE crm_commission_policies ADD CONSTRAINT crm_commission_policies_convention_check CHECK(convention IN ('calendar-month-v2','agent-service-v3'));
CREATE TABLE crm_agent_enrollments (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), program_id uuid NOT NULL REFERENCES crm_agent_programs(id),
 client_id uuid NOT NULL REFERENCES clients(id), customer_agreement_id uuid NOT NULL REFERENCES crm_agent_agreements(id),
 recruitment_id uuid NOT NULL, referral_id uuid NOT NULL REFERENCES crm_referral_submissions(id),
 policy_id uuid NOT NULL UNIQUE REFERENCES crm_commission_policies(id),
 external_entitlement_id uuid NOT NULL REFERENCES crm_customer_entitlements(id), recruiter_entitlement_id uuid NOT NULL REFERENCES crm_customer_entitlements(id),
 mode text NOT NULL CHECK(mode IN ('test','live')), stripe_account text NOT NULL,
 stripe_customer text, stripe_subscription text, recurring_price text, setup_price text,
 first_paid_on date, first_charge_id text,
 hold text, approved_by text NOT NULL REFERENCES "user"(id), approved_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(workspace_id,recruitment_id) REFERENCES crm_agent_recruitments(workspace_id,id),
 UNIQUE(workspace_id,client_id,mode), UNIQUE(stripe_account,mode,stripe_customer), UNIQUE(stripe_account,mode,stripe_subscription)
);
CREATE TABLE crm_agent_payees (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), identity_id uuid NOT NULL REFERENCES crm_agent_identities(id),
 recipient_id uuid NOT NULL REFERENCES crm_commission_recipients(id), mode text NOT NULL CHECK(mode IN ('test','live')),
 stripe_account text NOT NULL, stripe_recipient text, payout_method text,
 readiness text NOT NULL DEFAULT 'not_started', tax_status text NOT NULL DEFAULT 'missing' CHECK(tax_status IN ('missing','review','ready','hold')),
 tax_classification text, tax_reviewed_by text REFERENCES "user"(id), tax_reviewed_at timestamptz,
 checked_at timestamptz, UNIQUE(identity_id,mode), UNIQUE(stripe_account,mode,stripe_recipient)
);
CREATE TABLE crm_agent_provider_operations (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), mode text NOT NULL CHECK(mode IN ('test','live')),
 kind text NOT NULL, dedupe_key text NOT NULL UNIQUE, input jsonb NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','running','succeeded','failed','uncertain')),
 provider_id text, result jsonb, last_error text, lease_until timestamptz, attempts integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE crm_agent_payouts (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), payee_id uuid NOT NULL REFERENCES crm_agent_payees(id),
 statement_id uuid NOT NULL UNIQUE REFERENCES crm_referral_statements(id), cycle date NOT NULL,
 amount_cents bigint NOT NULL CHECK(amount_cents>0), mode text NOT NULL CHECK(mode IN ('test','live')),
 status text NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','held','processing','posted','failed','returned','canceled','uncertain')),
 provider_id text UNIQUE, operation_id uuid UNIQUE REFERENCES crm_agent_provider_operations(id),
 last_error text, provider_snapshot jsonb, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(payee_id,cycle)
);
CREATE TABLE crm_agent_balances (
 enrollment_id uuid PRIMARY KEY REFERENCES crm_agent_enrollments(id),
 calculated_at timestamptz NOT NULL DEFAULT now(), as_of date NOT NULL,
 forecast jsonb NOT NULL, earned jsonb NOT NULL, holds jsonb NOT NULL, source_fingerprint text NOT NULL
);
CREATE TABLE crm_agent_statement_cycles (
 statement_id uuid PRIMARY KEY REFERENCES crm_referral_statements(id),
 workspace_id uuid NOT NULL REFERENCES workspaces(id), payee_id uuid NOT NULL REFERENCES crm_agent_payees(id), cycle date NOT NULL,
 UNIQUE(payee_id,cycle)
);
CREATE TABLE crm_agent_controls (
 workspace_id uuid NOT NULL REFERENCES workspaces(id), mode text NOT NULL CHECK(mode IN ('test','live')),
 billing_enabled boolean NOT NULL DEFAULT false, posting_enabled boolean NOT NULL DEFAULT false,
 payouts_enabled boolean NOT NULL DEFAULT false, funding_enabled boolean NOT NULL DEFAULT false,
 financial_account text, company_payout_method text, fee_reserve_cents bigint NOT NULL DEFAULT 0 CHECK(fee_reserve_cents>=0),
 acceptance_evidence text NOT NULL DEFAULT '', updated_by text REFERENCES "user"(id), updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,mode)
);
CREATE TABLE crm_agent_funding_snapshots (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), mode text NOT NULL,
 available_cents bigint NOT NULL, reserved_cents bigint NOT NULL, withdrawable_cents bigint NOT NULL,
 evidence jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE crm_agent_events (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), kind text NOT NULL,
 target_id uuid, actor_id text, details jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE crm_agent_provider_events (
 workspace_id uuid NOT NULL REFERENCES workspaces(id), event_id text NOT NULL, mode text NOT NULL,
 type text NOT NULL, object_id text, received_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(workspace_id,event_id)
);
CREATE TABLE crm_agent_referral_intake (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id), recruitment_id uuid NOT NULL REFERENCES crm_agent_recruitments(id),
 name text NOT NULL, organization text NOT NULL, email text NOT NULL, message text NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected')),
 enrollment_id uuid REFERENCES crm_agent_enrollments(id), reviewed_by text REFERENCES "user"(id), reviewed_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION preserve_agent_evidence() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Agreement evidence is append-only'; END $$;
CREATE TRIGGER agent_signature_immutable BEFORE UPDATE OR DELETE ON crm_agent_signatures FOR EACH ROW EXECUTE FUNCTION preserve_agent_evidence();
CREATE TRIGGER agent_artifact_immutable BEFORE UPDATE OR DELETE ON crm_agent_artifacts FOR EACH ROW EXECUTE FUNCTION preserve_agent_evidence();
CREATE TRIGGER agent_departure_immutable BEFORE UPDATE OR DELETE ON crm_agent_departures FOR EACH ROW EXECUTE FUNCTION preserve_agent_evidence();
CREATE TRIGGER agent_event_immutable BEFORE UPDATE OR DELETE ON crm_agent_events FOR EACH ROW EXECUTE FUNCTION preserve_agent_evidence();
CREATE TRIGGER agent_funding_immutable BEFORE UPDATE OR DELETE ON crm_agent_funding_snapshots FOR EACH ROW EXECUTE FUNCTION preserve_agent_evidence();
CREATE FUNCTION preserve_agent_program() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' OR OLD.approved_at IS NOT NULL THEN RAISE EXCEPTION 'Approved programs are immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER agent_program_immutable BEFORE UPDATE OR DELETE ON crm_agent_programs FOR EACH ROW EXECUTE FUNCTION preserve_agent_program();
CREATE FUNCTION preserve_agent_agreement() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Agreements are preserved'; END IF;
 IF to_jsonb(NEW)-'status'-'invite_hash'-'expires_at'-'completed_at' <> to_jsonb(OLD)-'status'-'invite_hash'-'expires_at'-'completed_at' THEN RAISE EXCEPTION 'Replace the agreement instead of changing its content'; END IF;
 IF OLD.status='completed' AND NEW IS DISTINCT FROM OLD THEN RAISE EXCEPTION 'Completed agreements are immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER agent_agreement_immutable BEFORE UPDATE OR DELETE ON crm_agent_agreements FOR EACH ROW EXECUTE FUNCTION preserve_agent_agreement();
CREATE INDEX agent_outbox_pending ON crm_agent_outbox(status,created_at);
CREATE INDEX agent_operations_pending ON crm_agent_provider_operations(status,created_at);
CREATE INDEX agent_enrollments_workspace ON crm_agent_enrollments(workspace_id,mode);

CREATE FUNCTION preserve_agent_anchor() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
 IF OLD.first_paid_on IS NOT NULL AND (NEW.first_paid_on IS DISTINCT FROM OLD.first_paid_on OR NEW.first_charge_id IS DISTINCT FROM OLD.first_charge_id) THEN RAISE EXCEPTION 'The original customer payment window is immutable'; END IF;
 IF (NEW.workspace_id,NEW.program_id,NEW.client_id,NEW.customer_agreement_id,NEW.recruitment_id,NEW.referral_id,NEW.policy_id,NEW.external_entitlement_id,NEW.recruiter_entitlement_id,NEW.mode,NEW.stripe_account) IS DISTINCT FROM (OLD.workspace_id,OLD.program_id,OLD.client_id,OLD.customer_agreement_id,OLD.recruitment_id,OLD.referral_id,OLD.policy_id,OLD.external_entitlement_id,OLD.recruiter_entitlement_id,OLD.mode,OLD.stripe_account) THEN RAISE EXCEPTION 'Customer attribution and account mapping are immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER agent_enrollment_anchor BEFORE UPDATE ON crm_agent_enrollments FOR EACH ROW EXECUTE FUNCTION preserve_agent_anchor();
