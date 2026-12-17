-- Private pilot. A changed wrap-up, transcript or actor invalidates the review.
ALTER TABLE outreach_attempts ADD COLUMN coaching_revision integer NOT NULL DEFAULT 1;
CREATE FUNCTION advance_coaching_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.coaching_revision := OLD.coaching_revision + 1;
  RETURN NEW;
END;
$$;
CREATE TRIGGER advance_coaching_revision BEFORE UPDATE OF answered_by,outcome,internal_test ON outreach_attempts
  FOR EACH ROW WHEN ((OLD.answered_by,OLD.outcome,OLD.internal_test) IS DISTINCT FROM
                     (NEW.answered_by,NEW.outcome,NEW.internal_test)) EXECUTE FUNCTION advance_coaching_revision();

CREATE VIEW outreach_coaching_sources AS
SELECT s.workspace_id,s.recording_id,s.version,s.method,s.segments,r.duration,c.actor_user_id,
       l.account_sid,l.phone,b.answered_by,b.outcome,a.follows_up IS NOT NULL AS callback,
       md5(jsonb_build_array(s.segments,s.audio_hash,s.method,c.actor_user_id,a.follows_up,
          b.id,b.answered_by,b.outcome,b.coaching_revision,r.duration,r.recording_sid)::text) AS revision
FROM outreach_speech s
JOIN voice_call_recordings r ON r.id=s.recording_id AND r.workspace_id=s.workspace_id
JOIN voice_calls c ON c.id=r.call_id AND c.workspace_id=s.workspace_id
JOIN voice_conversations t ON t.id=c.voice_conversation_id AND t.deleted_at IS NULL
JOIN voice_lines l ON l.id=c.line_id AND l.workspace_id=c.workspace_id
JOIN voice_line_grants g ON g.line_id=l.id AND g.workspace_id=l.workspace_id AND g.user_id=c.actor_user_id
JOIN workspace_memberships m ON m.workspace_id=c.workspace_id AND m.user_id=c.actor_user_id
JOIN workspaces w ON w.id=m.workspace_id
JOIN outreach_attempts a ON a.call_id=c.id AND a.actor_user_id=c.actor_user_id
JOIN outreach_members p ON p.id=a.member_id AND p.workspace_id=c.workspace_id
JOIN outreach_attempts b ON b.source_call_id=c.id AND b.actor_user_id=c.actor_user_id AND b.member_id=a.member_id
WHERE w.status='active' AND g.can_read AND m.status='active' AND m.role<>'viewer'
  AND c.direction='outbound' AND c.customer_sid IS NOT NULL AND c.parent_sid IS NOT NULL AND c.recording_requested
  AND (c.callback_phone IS NULL OR c.callback_accepted_at IS NOT NULL)
  AND s.method=CASE WHEN c.callback_phone IS NULL THEN 'browser' ELSE 'phone' END
  AND r.recording_sid IS NOT NULL AND r.duration>0 AND r.status='ready' AND r.analysis_status='ready'
  AND r.expires_at>now() AND s.version=1 AND s.state='ready'
  AND NOT a.internal_test AND NOT b.internal_test AND b.answered_by IN ('Owner','Decision-maker','Staff')
  AND b.outcome IN ('Reached owner','Reached staff','Not interested','Do not contact')
  AND NOT (b.outcome='Reached owner' AND b.answered_by='Staff')
  AND NOT (b.outcome='Reached staff' AND b.answered_by<>'Staff');

CREATE TABLE outreach_coaching (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recording_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1,
  revision text NOT NULL,
  model text NOT NULL,
  rubric integer NOT NULL DEFAULT 1,
  prompt integer NOT NULL DEFAULT 1,
  state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','failed','withheld','ready','disputed')),
  assessment jsonb,
  score integer CHECK(score BETWEEN 0 AND 100),
  reason text CHECK(reason IN ('speaker','interpretation')),
  requested_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(recording_id,version,revision,model,rubric,prompt),
  FOREIGN KEY(recording_id,version) REFERENCES outreach_speech(recording_id,version) ON DELETE CASCADE
);
CREATE TABLE outreach_coaching_usage (
  workspace_id uuid PRIMARY KEY REFERENCES workspaces(id) ON DELETE CASCADE,
  reserved integer NOT NULL DEFAULT 0,
  confirmed integer NOT NULL DEFAULT 0,
  input_tokens bigint NOT NULL DEFAULT 0,
  output_tokens bigint NOT NULL DEFAULT 0,
  CHECK(confirmed BETWEEN 0 AND reserved)
);
