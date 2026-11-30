-- Preserve the allowance amount while recording which costs are provider-confirmed.
ALTER TABLE intelligence_spend ADD COLUMN actual_micros bigint CHECK(actual_micros>=0);
ALTER TABLE intelligence_spend ADD CONSTRAINT intelligence_spend_workspace_id UNIQUE(workspace_id,id);
ALTER TABLE intelligence_alerts ADD COLUMN spend_id uuid UNIQUE;
ALTER TABLE intelligence_alerts ADD COLUMN cost_checked_at timestamptz;
ALTER TABLE intelligence_alerts ADD COLUMN cost_error_code text;
ALTER TABLE intelligence_alerts ADD CONSTRAINT intelligence_alert_spend_workspace
 FOREIGN KEY(workspace_id,spend_id) REFERENCES intelligence_spend(workspace_id,id);
CREATE INDEX intelligence_alert_cost_pending ON intelligence_alerts(cost_checked_at) WHERE provider_sid IS NOT NULL;
-- Before this migration only provider-confirmed collection/AI costs could reduce
-- their initial reservation. Equal/greater values stay unknown rather than guessed.
UPDATE intelligence_spend SET actual_micros=reserved_micros
 WHERE (kind='ai' AND reserved_micros<10000) OR (kind='collection' AND reserved_micros<500000);
-- Old alert/reservation rows were created in one transaction, using the same now().
-- Link only an exact, unambiguous one-to-one match; never guess by ordering/proximity.
UPDATE intelligence_alerts a SET spend_id=s.id FROM intelligence_spend s
 WHERE a.spend_id IS NULL AND s.kind='sms' AND s.workspace_id=a.workspace_id AND s.created_at=a.created_at
 AND (SELECT count(*) FROM intelligence_spend x WHERE x.workspace_id=a.workspace_id AND x.kind='sms' AND x.created_at=a.created_at)=1
 AND (SELECT count(*) FROM intelligence_alerts x WHERE x.workspace_id=a.workspace_id AND x.created_at=a.created_at)=1;
