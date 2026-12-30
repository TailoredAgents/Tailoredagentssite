-- Only an owner switches new sales calls into training. Existing reservations keep their host.
CREATE TABLE sales_discovery_policy (
 workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
 training boolean NOT NULL DEFAULT false,
 jeffrey_user_id text REFERENCES "user"(id) ON DELETE SET NULL,
 verified_through date,
 revision integer NOT NULL DEFAULT 1
);
INSERT INTO sales_discovery_policy(workspace_id)
 SELECT id FROM workspaces WHERE id='00000000-0000-4000-8000-000000000001';

ALTER TABLE sales_bookings ADD COLUMN training boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT training_sales_host CHECK(NOT training OR host IN ('austin','jeffrey'));
CREATE INDEX sales_training_balance ON sales_bookings(workspace_id,host) WHERE training AND status<>'cancelled';

-- The actual host owns the consultation. A single internal invitation also holds Alex's time.
-- Only public teammate names appear on the shadow event. No provider calls or delivery.
ALTER TABLE booking_slots ADD COLUMN shadow_booking_id uuid UNIQUE REFERENCES sales_bookings(id) ON DELETE CASCADE,
 ADD CONSTRAINT sales_shadow_shape CHECK(shadow_booking_id IS NULL OR
 (profile_slug='alex' AND is_block AND NOT recurring AND lead_id IS NULL AND status='blocked'));
CREATE FUNCTION sync_sales_shadow() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT NEW.training THEN RETURN NEW; END IF;
 IF NEW.status='cancelled' THEN
   DELETE FROM booking_slots WHERE shadow_booking_id=NEW.id;
 ELSE
   INSERT INTO booking_slots(id,workspace_id,profile_slug,starts_at,ends_at,status,is_block,event_kind,event_title,shadow_booking_id)
   VALUES(gen_random_uuid(),NEW.workspace_id,'alex',NEW.starts_at,NEW.ends_at,'blocked',true,'meeting',
     CASE WHEN NEW.status='pending' THEN 'Hold · ' ELSE '' END ||
     'Join '||initcap(NEW.host)||' · Sales discovery',NEW.id)
   ON CONFLICT(shadow_booking_id) DO UPDATE SET starts_at=EXCLUDED.starts_at,ends_at=EXCLUDED.ends_at,
    event_title=EXCLUDED.event_title,updated_at=clock_timestamp();
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sales_shadow AFTER INSERT OR UPDATE OF status,slot_id,starts_at,ends_at,host ON sales_bookings
 FOR EACH ROW WHEN(NEW.training) EXECUTE FUNCTION sync_sales_shadow();
