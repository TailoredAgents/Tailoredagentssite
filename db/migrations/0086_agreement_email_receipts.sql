-- Provider acceptance is distinct from the recipient's inbox delivery.
ALTER TABLE crm_agent_outbox ADD COLUMN provider_id text;
ALTER TABLE crm_agent_outbox ADD COLUMN provider_status_code integer;
ALTER TABLE crm_agent_outbox ADD COLUMN accepted_at timestamptz;
