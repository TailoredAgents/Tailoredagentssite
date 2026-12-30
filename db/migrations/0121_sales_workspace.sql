-- A managed job role, provisioned separately from the provider link. Never widen an existing grant.
ALTER TABLE assistant_sales_installations
 ADD COLUMN access_scope text NOT NULL DEFAULT 'sales-booking:write' CHECK(access_scope IN ('sales-booking:write','sales-work:write')),
 ALTER COLUMN callback DROP NOT NULL,
 ADD CONSTRAINT sales_callback_required CHECK(callback IS NOT NULL OR access_scope='sales-work:write');
ALTER TABLE assistant_grants DROP CONSTRAINT assistant_background_identity;
ALTER TABLE assistant_grants ADD CONSTRAINT assistant_background_identity CHECK(
 (authority='session' AND sales_installation IS NULL AND NOT ('sales-work:write'=ANY(scopes))) OR
 (session_id IS NULL AND identity_kind IS NOT NULL AND identity_credential IS NOT NULL AND consented_session_id IS NOT NULL AND (
   (authority='background' AND client_id='ta_native_background' AND sales_installation IS NULL AND NOT ('sales-work:write'=ANY(scopes))) OR
   (authority='sales_booking' AND left(client_id,10)='ta_client_' AND sales_installation IS NOT NULL
    AND scopes IN (ARRAY['sales-booking:write']::text[],ARRAY['sales-work:write']::text[])
    AND workspace_id='00000000-0000-4000-8000-000000000001')
 ))
);
CREATE TABLE sales_work_receipts (
 workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 request_id uuid NOT NULL,
 fingerprint text NOT NULL,
 lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
 object_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(workspace_id,user_id,request_id)
);
-- Operator-directed rollout for the verified production workspace only. No tokens, no synthetic login.
WITH provisioned AS (
 INSERT INTO assistant_sales_installations(workspace_id,user_id,approved_by,access_scope)
 SELECT w.id,alex.id,sponsor.id,'sales-work:write' FROM workspaces w
 JOIN workspace_memberships m ON m.workspace_id=w.id AND m.status='active' AND m.role='member'
 JOIN "user" alex ON alex.id=m.user_id AND lower(alex.email)='alex@tailoredagents.com'
 JOIN workspace_memberships a ON a.workspace_id=w.id AND a.status='active' AND a.role='owner'
 JOIN "user" sponsor ON sponsor.id=a.user_id AND lower(sponsor.email)='austin@tailoredagents.com'
 WHERE w.id='00000000-0000-4000-8000-000000000001' AND w.status='active'
 AND current_setting('ta.provision_sales_role',true)='true'
 ON CONFLICT(workspace_id) DO NOTHING RETURNING id, workspace_id
)
INSERT INTO audit_logs(id,workspace_id,action,target_type,target_id,metadata)
 SELECT gen_random_uuid(),workspace_id,'sales_installation.role_provisioned','sales_installation',id::text,
 '{"source":"operator_rollout","scope":"sales-work:write","linked":false}'::jsonb FROM provisioned;
