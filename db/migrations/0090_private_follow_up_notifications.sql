-- Route only terminal follow-ups to the private feed, using the existing unique turn event.
-- Other turns retain the notification preferences installed in 0060.
CREATE OR REPLACE FUNCTION assistant_routine_notification_policy() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 wake text;
 current_state text;
BEGIN
 IF NEW.source_type='turn' THEN
  SELECT COALESCE(r.notify,true),t.engine_state #>> '{brief,followUp,trigger}',a.state
  INTO NEW.external_allowed,wake,current_state
  FROM assistant_chat_turns t LEFT JOIN assistant_routines r ON r.id=t.routine_id
  LEFT JOIN assistant_responsibilities a ON a.turn_id=t.id WHERE t.id=NEW.source_id;
  NEW.external_allowed=COALESCE(NEW.external_allowed,true);
  IF wake IS NOT NULL THEN
   IF current_state IS NULL OR current_state IN ('waiting','paused','cancelled') OR wake='employee' THEN
    RETURN NULL;
   END IF;
   NEW.external_allowed=false;
   IF NEW.category='completed' AND wake='deadline' THEN
    NEW.source_type='reminder';
    NEW.category='reminder';
   END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;
