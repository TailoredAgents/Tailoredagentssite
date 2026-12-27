-- Ownership survives Stop, completion and worker restarts. No engine is a catch-all.
ALTER TABLE assistant_chat_threads ADD COLUMN runtime_route text
 CHECK(runtime_route IN ('responses','managed-meeting-v1','openclaw','quarantined'));

CREATE FUNCTION assistant_legacy_route(state jsonb, meeting uuid)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
 SELECT CASE
  WHEN meeting IS NOT NULL AND state->>'runtime'='managed-meeting-v1'
   AND state->>'meetingId'=meeting::text THEN 'managed-meeting-v1'
  -- Old resume code serialized a null checkpoint as JSON null.
  WHEN meeting IS NULL AND (state IS NULL OR state='null'::jsonb OR (
    jsonb_typeof(state)='object' AND NOT state ? 'runtime'
    AND jsonb_typeof(state->'input')='array' AND jsonb_typeof(state->'instructions')='string'
    AND jsonb_typeof(state->'step')='number' AND state->>'step' ~ '^[0-9]+$'
  )) THEN 'responses'
  ELSE 'quarantined' END
$$;

WITH evidence AS (
 SELECT t.thread_id, assistant_legacy_route(t.engine_state,r.meeting_id) AS route
 FROM assistant_chat_turns t LEFT JOIN assistant_meeting_runs r ON r.turn_id=t.id
), classified AS (
 SELECT thread_id, CASE WHEN min(route)=max(route) THEN min(route) ELSE 'quarantined' END AS route
 FROM evidence GROUP BY thread_id
)
UPDATE assistant_chat_threads h SET runtime_route=c.route FROM classified c WHERE c.thread_id=h.id;
-- Empty historical threads have no proof of ownership. Keep the records intact.
UPDATE assistant_chat_threads SET runtime_route='quarantined' WHERE runtime_route IS NULL;
ALTER TABLE assistant_chat_threads ALTER COLUMN runtime_route SET NOT NULL,
 ALTER COLUMN runtime_route SET DEFAULT 'responses';

CREATE FUNCTION assistant_freeze_thread_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (NEW.runtime_route,NEW.workspace_id,NEW.user_id) IS DISTINCT FROM
    (OLD.runtime_route,OLD.workspace_id,OLD.user_id) THEN
   RAISE EXCEPTION 'Cannot reassign an assistant thread';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER assistant_thread_owner BEFORE UPDATE OF runtime_route,workspace_id,user_id
 ON assistant_chat_threads FOR EACH ROW EXECUTE FUNCTION assistant_freeze_thread_owner();

-- Updatable views keep claim, billing, wakeup, control and cleanup on the same predicate.
-- Check both the durable route and the current checkpoint, even after migration.
CREATE VIEW assistant_owned_turns AS
 SELECT t.* FROM assistant_chat_turns t WHERE EXISTS (
  SELECT 1 FROM assistant_chat_threads h
  LEFT JOIN assistant_meeting_runs r ON r.turn_id=t.id
  WHERE h.id=t.thread_id AND h.runtime_route IN ('responses','managed-meeting-v1')
   AND h.runtime_route=assistant_legacy_route(t.engine_state,r.meeting_id)
   AND (t.grant_id IS NULL OR EXISTS (SELECT 1 FROM assistant_grants g
    WHERE g.id=t.grant_id AND g.workspace_id=h.workspace_id AND g.user_id=h.user_id))
 );
CREATE VIEW assistant_responses_turns AS
 SELECT * FROM assistant_owned_turns WHERE engine_state->>'runtime' IS NULL;
CREATE VIEW assistant_managed_turns AS
 SELECT * FROM assistant_owned_turns WHERE engine_state->>'runtime'='managed-meeting-v1';
