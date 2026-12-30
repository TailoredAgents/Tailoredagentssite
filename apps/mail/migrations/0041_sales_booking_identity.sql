-- Non-secret identity generation only. This cannot authenticate a session or read a mailbox.
CREATE TABLE sales_booking_identity (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 generation TEXT NOT NULL DEFAULT (lower(hex(randomblob(24))))
);
INSERT INTO sales_booking_identity(user_id) SELECT id FROM users WHERE lower(email)='alex@tailoredagents.com';
CREATE TRIGGER sales_identity_added AFTER INSERT ON users WHEN lower(NEW.email)='alex@tailoredagents.com'
BEGIN
 INSERT INTO sales_booking_identity(user_id) VALUES(NEW.id);
END;
CREATE TRIGGER sales_identity_rotated AFTER UPDATE OF email,password_hash,disabled_at,must_change_password,dashboard_access,is_admin ON users
WHEN (OLD.email IS NOT NEW.email OR OLD.password_hash IS NOT NEW.password_hash OR OLD.disabled_at IS NOT NEW.disabled_at
 OR OLD.must_change_password IS NOT NEW.must_change_password OR OLD.dashboard_access IS NOT NEW.dashboard_access OR OLD.is_admin IS NOT NEW.is_admin)
 AND (lower(OLD.email)='alex@tailoredagents.com' OR lower(NEW.email)='alex@tailoredagents.com')
BEGIN
 DELETE FROM sales_booking_identity WHERE user_id=OLD.id;
 INSERT INTO sales_booking_identity(user_id) SELECT NEW.id WHERE lower(NEW.email)='alex@tailoredagents.com';
END;
