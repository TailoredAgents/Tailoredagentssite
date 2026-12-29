-- Publication and discovery are separate clocks. No historical review, delivery
-- or comment time is inferred from a mutable updated_at or Twilio status.
ALTER TABLE intelligence_opportunities
 ADD COLUMN canonical_post_id text,
 ADD COLUMN evidence_version integer NOT NULL DEFAULT 1,
 ADD COLUMN candidate_comment_ids text[] NOT NULL DEFAULT '{}',
 ADD COLUMN evidence_discovered_at timestamptz,
 ADD COLUMN reviewed_at timestamptz,
 ADD COLUMN event_at timestamptz,
 ADD COLUMN event_discovered_at timestamptz;
UPDATE intelligence_opportunities SET evidence_discovered_at=created_at;
ALTER TABLE intelligence_opportunities
 ALTER COLUMN evidence_discovered_at SET DEFAULT now(),
 ALTER COLUMN evidence_discovered_at SET NOT NULL;

-- Prefer a thread with an existing receipt. Keep duplicate historical records
-- and their CRM links untouched. Only the canonical row accepts new observations.
WITH matches AS (
 SELECT o.id,substring(o.post_url from '/posts/([A-Za-z0-9]+)/') post_id,
 row_number() OVER (PARTITION BY o.workspace_id,substring(o.post_url from '/posts/([A-Za-z0-9]+)/')
   ORDER BY (a.id IS NOT NULL) DESC,(o.lead_id IS NOT NULL) DESC,o.created_at,o.id) AS n
 FROM intelligence_opportunities o LEFT JOIN intelligence_alerts a ON a.opportunity_id=o.id
)
UPDATE intelligence_opportunities o SET canonical_post_id=m.post_id FROM matches m
 WHERE o.id=m.id AND m.n=1 AND m.post_id IS NOT NULL;
CREATE UNIQUE INDEX intelligence_canonical_post ON intelligence_opportunities(workspace_id,canonical_post_id);
CREATE INDEX intelligence_urgent_events ON intelligence_opportunities(workspace_id,event_at DESC)
 WHERE qualification_status='completed' AND status IN ('new','reviewing');

-- Remember previously seen comment IDs after inline comments rotate out of view.
-- No additional author names or post bodies in the receipt table.
CREATE TABLE intelligence_seen_comments (
 opportunity_id uuid NOT NULL REFERENCES intelligence_opportunities(id) ON DELETE CASCADE,
 comment_id text NOT NULL,
 first_seen_at timestamptz,
 PRIMARY KEY(opportunity_id,comment_id)
);
INSERT INTO intelligence_seen_comments(opportunity_id,comment_id)
 SELECT o.id,item->>'id' FROM intelligence_opportunities o CROSS JOIN LATERAL jsonb_array_elements(o.comments) item
 WHERE length(item->>'id')>0 ON CONFLICT DO NOTHING;

ALTER TABLE intelligence_alerts
 ADD COLUMN event_at timestamptz,
 ADD COLUMN event_discovered_at timestamptz,
 ADD COLUMN reviewed_at timestamptz,
 ADD COLUMN accepted_at timestamptz,
 ADD COLUMN delivered_at timestamptz;
