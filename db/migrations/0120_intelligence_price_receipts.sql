-- No automatic corrections. Keep the original receipt and post an approved
-- difference against its original accounting day at most once.
ALTER TABLE intelligence_runs ADD COLUMN price_probe jsonb;
ALTER TABLE intelligence_spend
  ADD COLUMN adjusts_spend_id uuid UNIQUE,
  ADD FOREIGN KEY (workspace_id,adjusts_spend_id) REFERENCES intelligence_spend(workspace_id,id) ON DELETE CASCADE,
  ADD CONSTRAINT intelligence_price_delta CHECK (adjusts_spend_id IS NULL OR
    (adjusts_spend_id<>id AND kind='collection' AND actual_micros IS NOT NULL
      AND actual_micros=reserved_micros AND actual_micros>0));
