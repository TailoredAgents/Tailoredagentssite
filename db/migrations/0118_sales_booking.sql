-- Fail on a conflicting identity. Alex's approved public schedule is seeded once.
-- An empty installation remains hidden. Future user edits and unpublishing survive redeploys.
INSERT INTO smart_card_profiles(workspace_id,slug,display_name,title,email,login_email,phone,intro,published)
VALUES ('00000000-0000-4000-8000-000000000001','alex','Alex Stanton','Sales',
 'alex@tailoredagents.com','alex@tailoredagents.com','','Let’s talk about what you want to automate and where to start.',false);
INSERT INTO smart_cards(workspace_id,profile_slug,code,label,kind,active)
VALUES ('00000000-0000-4000-8000-000000000001','alex','alex-personal','Alex Stanton','personal',false);

ALTER TABLE booking_schedules ADD COLUMN sales_days integer[],
 ADD COLUMN daily_cap integer CHECK(daily_cap BETWEEN 1 AND 24),
 ADD CONSTRAINT alex_hours CHECK(profile_slug <> 'alex' OR
 (sales_days IS NOT NULL AND cardinality(sales_days)>0 AND sales_days <@ ARRAY[1,2,3,4,5,6,7]
  AND daily_cap IS NOT NULL AND slot_minutes=30 AND opens_minute>=180));

INSERT INTO booking_schedules(workspace_id,profile_slug,opens_minute,closes_minute,slot_minutes,sales_days,daily_cap)
VALUES('00000000-0000-4000-8000-000000000001','alex',540,1020,30,ARRAY[1,2,3,4,5,6],16);

-- On the initial, explicitly enabled release, publish only with an unambiguous membership.
-- Seed the entire first window here so an overlapping older build cannot generate Sundays.
DO $$
DECLARE ws constant uuid := '00000000-0000-4000-8000-000000000001';
        today date := (now() AT TIME ZONE 'America/New_York')::date;
BEGIN
 IF current_setting('ta.publish_alex',true)='true' AND
   (SELECT count(*) FROM "user" u JOIN workspace_memberships m ON u.id=m.user_id
    JOIN workspaces w ON w.id=m.workspace_id
    WHERE lower(u.email)='alex@tailoredagents.com' AND w.id=ws AND w.status='active'
      AND m.role='member' AND m.status='active')=1 THEN
   PERFORM pg_advisory_xact_lock(hashtextextended('booking-calendar:'||ws,0));
   INSERT INTO booking_slots(id,workspace_id,profile_slug,starts_at,ends_at,status,recurring)
   SELECT gen_random_uuid(),ws,'alex',
     (today+d+make_interval(mins=>t)) AT TIME ZONE 'America/New_York',
     (today+d+make_interval(mins=>t+30)) AT TIME ZONE 'America/New_York','open',true
   FROM generate_series(0,90) d CROSS JOIN generate_series(540,990,30) t
   WHERE extract(isodow FROM today+d) BETWEEN 1 AND 6;
   UPDATE booking_schedules SET generated_through=today+90 WHERE workspace_id=ws AND profile_slug='alex';
   UPDATE smart_card_profiles SET published=true WHERE workspace_id=ws AND slug='alex';
   UPDATE smart_cards SET active=true WHERE workspace_id=ws AND code='alex-personal' AND profile_slug='alex';
 END IF;
END $$;

CREATE TABLE sales_booking_links (
 token_hash text PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 owner_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
 lead_id uuid NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
 opportunity_id uuid REFERENCES intelligence_opportunities(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE INDEX sales_link_expiry ON sales_booking_links(expires_at);
CREATE TABLE sales_bookings (
 id uuid PRIMARY KEY, workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 owner_id text REFERENCES "user"(id) ON DELETE SET NULL,
 lead_id uuid NOT NULL UNIQUE REFERENCES leads(id) ON DELETE CASCADE,
 opportunity_id uuid REFERENCES intelligence_opportunities(id) ON DELETE SET NULL,
 slot_id uuid NOT NULL REFERENCES booking_slots(id) ON DELETE CASCADE,
 host text NOT NULL, starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL,
 timezone text NOT NULL, consent_at timestamptz NOT NULL DEFAULT now(),
 channel text NOT NULL CHECK(channel IN ('public','assistant')),
 request_hash text NOT NULL UNIQUE, fingerprint text NOT NULL,
 revision integer NOT NULL DEFAULT 1, status text NOT NULL CHECK(status IN ('confirmed','cancelled','pending')),
 closed_at timestamptz
);
CREATE TABLE sales_booking_events (
 cursor bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 booking_id uuid NOT NULL REFERENCES sales_bookings(id) ON DELETE CASCADE,
 revision integer NOT NULL, kind text NOT NULL CHECK(kind IN ('booked','rescheduled','cancelled','closed','pending')),
 host text NOT NULL, status text NOT NULL,
 starts_at timestamptz NOT NULL, ends_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(booking_id,revision)
);
-- Serialize cursor assignment through commit, including CRM closes outside the calendar lock.
CREATE FUNCTION record_sales_booking_event() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE outcome text;
BEGIN
 IF TG_OP='UPDATE' AND NEW.revision=OLD.revision THEN RETURN NEW; END IF;
 outcome:=CASE WHEN TG_OP='UPDATE' AND NEW.closed_at IS DISTINCT FROM OLD.closed_at THEN 'closed'
   WHEN NEW.status='cancelled' THEN 'cancelled' WHEN NEW.status='pending' THEN 'pending'
   WHEN TG_OP='INSERT' OR (OLD.status='pending' AND OLD.slot_id=NEW.slot_id AND NOT EXISTS
      (SELECT 1 FROM sales_booking_events WHERE booking_id=NEW.id AND status='confirmed')) THEN 'booked'
   ELSE 'rescheduled' END;
 PERFORM pg_advisory_xact_lock(hashtextextended('sales-receipts:'||NEW.workspace_id,0));
 INSERT INTO sales_booking_events(booking_id,revision,kind,host,status,starts_at,ends_at,created_at)
 VALUES(NEW.id,NEW.revision,outcome,NEW.host,NEW.status,NEW.starts_at,NEW.ends_at,
  greatest(date_trunc('milliseconds',clock_timestamp()),
   (SELECT created_at+interval '1 millisecond' FROM sales_booking_events WHERE booking_id=NEW.id AND revision=NEW.revision-1)));
 IF outcome='booked' AND NEW.opportunity_id IS NOT NULL THEN
   INSERT INTO intelligence_sales_events(workspace_id,opportunity_id,kind,scheduled_for,actor_user_id)
   VALUES(NEW.workspace_id,NEW.opportunity_id,'booked',NEW.starts_at,
     CASE WHEN NEW.channel='assistant' THEN NEW.owner_id END) ON CONFLICT DO NOTHING;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER sales_booking_event AFTER INSERT OR UPDATE OF revision ON sales_bookings
 FOR EACH ROW EXECUTE FUNCTION record_sales_booking_event();

-- Existing staff moves detach the previous slot then attach the same lead in one transaction.
CREATE FUNCTION reflect_sales_slot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE sales_bookings SET slot_id=NEW.id,host=NEW.profile_slug,starts_at=NEW.starts_at,ends_at=NEW.ends_at,
   status=CASE WHEN NEW.status='cancelled' THEN 'cancelled' WHEN NEW.profile_slug='austin' THEN 'pending' ELSE 'confirmed' END,
   revision=revision+1
 WHERE workspace_id=NEW.workspace_id AND lead_id=NEW.lead_id
   AND (slot_id<>NEW.id OR NEW.status='cancelled' AND status<>'cancelled');
 RETURN NEW;
END $$;
CREATE TRIGGER sales_slot AFTER UPDATE OF status,lead_id ON booking_slots
 FOR EACH ROW WHEN(NEW.lead_id IS NOT NULL AND NEW.status IN ('booked','cancelled')) EXECUTE FUNCTION reflect_sales_slot();
CREATE FUNCTION close_sales_booking() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE lead uuid;
BEGIN
 IF TG_TABLE_NAME='leads' THEN lead:=NEW.id; ELSE lead:=NEW.lead_id; END IF;
 UPDATE sales_bookings SET closed_at=now(),revision=revision+1
 WHERE workspace_id=NEW.workspace_id AND lead_id=lead AND closed_at IS NULL;
 RETURN NEW;
END $$;
CREATE TRIGGER sales_lead_closed AFTER UPDATE OF status ON leads FOR EACH ROW
 WHEN(NEW.status IN ('won','lost','archived') AND OLD.status<>NEW.status) EXECUTE FUNCTION close_sales_booking();
CREATE TRIGGER sales_crm_closed AFTER UPDATE OF stage,closed_at ON crm_opportunities FOR EACH ROW
 WHEN(NEW.lead_id IS NOT NULL AND (NEW.stage IN ('won','lost','archived') OR NEW.closed_at IS NOT NULL))
 EXECUTE FUNCTION close_sales_booking();
