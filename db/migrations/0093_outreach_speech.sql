-- Opt-in recordings only. Never infer timestamps from old text.
CREATE TABLE outreach_speech (
  recording_id uuid NOT NULL,
  workspace_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1,
  method text NOT NULL CHECK(method IN ('browser','phone')),
  state text NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','running','ready','failed','paused')),
  lease uuid,
  lease_until timestamptz,
  attempts int NOT NULL DEFAULT 0,
  audio_hash text,
  segments jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(segments)='array'),
  issue text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(recording_id,version),
  FOREIGN KEY(recording_id,workspace_id) REFERENCES voice_call_recordings(id,workspace_id) ON DELETE CASCADE
);
CREATE INDEX outreach_speech_queue ON outreach_speech(updated_at) WHERE state IN ('queued','running');
-- Cumulative input seconds, including reservations whose outcome is unknown.
-- Counters survive source removal and never contain recording or caller IDs.
CREATE TABLE outreach_speech_usage (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  reserved_seconds bigint NOT NULL DEFAULT 0,
  confirmed_seconds bigint NOT NULL DEFAULT 0,
  CHECK (confirmed_seconds BETWEEN 0 AND reserved_seconds)
);
CREATE FUNCTION purge_outreach_speech() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM outreach_speech WHERE recording_id=NEW.id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER purge_outreach_speech AFTER UPDATE OF status,expires_at ON voice_call_recordings
  FOR EACH ROW WHEN (NEW.status <> 'ready' OR NEW.expires_at <= now()) EXECUTE FUNCTION purge_outreach_speech();
