-- A single reviewed installation. Ordinary sessions and native background grants retain their limits.
CREATE TABLE assistant_sales_installations (
 workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE
   CHECK(workspace_id='00000000-0000-4000-8000-000000000001'),
 id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
 user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 approved_by text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 callback text NOT NULL CHECK(callback LIKE 'https://%'),
 admin_paused boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE assistant_consents ADD COLUMN sales_installation uuid;
ALTER TABLE assistant_grants ADD COLUMN sales_installation uuid,
 DROP CONSTRAINT assistant_grants_authority_check, DROP CONSTRAINT assistant_background_identity;
ALTER TABLE assistant_grants
 ADD CONSTRAINT assistant_grants_authority_check CHECK(authority IN ('session','background','sales_booking')),
 ADD CONSTRAINT assistant_background_identity CHECK(
   (authority='session' AND sales_installation IS NULL) OR
   (session_id IS NULL AND identity_kind IS NOT NULL AND identity_credential IS NOT NULL AND consented_session_id IS NOT NULL AND (
    (authority='background' AND client_id='ta_native_background' AND sales_installation IS NULL) OR
    (authority='sales_booking' AND client_id LIKE 'ta_client_%' AND sales_installation IS NOT NULL
     AND scopes=ARRAY['sales-booking:write']::text[] AND workspace_id='00000000-0000-4000-8000-000000000001')
   ))
 );
CREATE UNIQUE INDEX assistant_one_sales_grant ON assistant_grants(workspace_id)
 WHERE authority='sales_booking' AND revoked_at IS NULL;

-- A change and later restoration must never resurrect an old token family.
CREATE FUNCTION revoke_sales_installation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE assistant_grants SET revoked_at=now() WHERE sales_installation=OLD.id AND revoked_at IS NULL;
 RETURN OLD;
END $$;
CREATE TRIGGER revoke_sales_installation AFTER DELETE ON assistant_sales_installations
 FOR EACH ROW EXECUTE FUNCTION revoke_sales_installation();

CREATE FUNCTION invalidate_sales_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='workspace_memberships' THEN
  DELETE FROM assistant_sales_installations WHERE workspace_id=OLD.workspace_id AND (user_id=OLD.user_id OR approved_by=OLD.user_id);
 ELSIF TG_TABLE_NAME='workspaces' THEN
  DELETE FROM assistant_sales_installations WHERE workspace_id=OLD.id;
 ELSIF TG_TABLE_NAME='user' THEN
  DELETE FROM assistant_sales_installations WHERE user_id=OLD.id OR approved_by=OLD.id;
 ELSIF TG_TABLE_NAME='account' THEN
  IF OLD."providerId"='credential' THEN
   UPDATE assistant_grants SET revoked_at=now() WHERE user_id=OLD."userId" AND authority='sales_booking' AND identity_kind='password' AND revoked_at IS NULL;
  END IF;
 ELSE
  UPDATE assistant_grants SET revoked_at=now() WHERE user_id=OLD.user_id AND authority='sales_booking' AND identity_kind='mail' AND revoked_at IS NULL;
 END IF;
 RETURN NULL;
END $$;
CREATE TRIGGER sales_member_edited AFTER UPDATE OF workspace_id,user_id,role,status ON workspace_memberships
 FOR EACH ROW WHEN ((OLD.workspace_id,OLD.user_id,OLD.role,OLD.status) IS DISTINCT FROM (NEW.workspace_id,NEW.user_id,NEW.role,NEW.status))
 EXECUTE FUNCTION invalidate_sales_identity();
CREATE TRIGGER sales_member_deleted AFTER DELETE ON workspace_memberships FOR EACH ROW EXECUTE FUNCTION invalidate_sales_identity();
CREATE TRIGGER sales_workspace_disabled AFTER UPDATE OF status ON workspaces
 FOR EACH ROW WHEN (NEW.status<>'active') EXECUTE FUNCTION invalidate_sales_identity();
CREATE TRIGGER sales_email_changed AFTER UPDATE OF email,"emailVerified" ON "user"
 FOR EACH ROW WHEN ((OLD.email,OLD."emailVerified") IS DISTINCT FROM (NEW.email,NEW."emailVerified")) EXECUTE FUNCTION invalidate_sales_identity();
CREATE TRIGGER sales_credential_changed AFTER UPDATE OF "password","providerId","userId",id ON "account"
 FOR EACH ROW WHEN ((OLD.password,OLD."providerId",OLD."userId",OLD.id) IS DISTINCT FROM (NEW.password,NEW."providerId",NEW."userId",NEW.id)) EXECUTE FUNCTION invalidate_sales_identity();
CREATE TRIGGER sales_credential_deleted AFTER DELETE ON "account" FOR EACH ROW EXECUTE FUNCTION invalidate_sales_identity();
CREATE TRIGGER sales_mapping_changed AFTER UPDATE OF mail_user_id,user_id OR DELETE ON mail_dashboard_identities
 FOR EACH ROW EXECUTE FUNCTION invalidate_sales_identity();

CREATE FUNCTION audit_sales_revocation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO assistant_activity(id,grant_id,tool,outcome) VALUES(gen_random_uuid(),NEW.id,'sales_access:revoked','succeeded');
 UPDATE assistant_tokens SET expires_at=least(expires_at,now()) WHERE grant_id=NEW.id;
 UPDATE assistant_grants SET expires_at=least(expires_at,now()) WHERE id=NEW.id;
 RETURN NULL;
END $$;
CREATE TRIGGER sales_revoked AFTER UPDATE OF revoked_at ON assistant_grants FOR EACH ROW
 WHEN (NEW.authority='sales_booking' AND OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL)
 EXECUTE FUNCTION audit_sales_revocation();
