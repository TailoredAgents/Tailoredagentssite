-- Old grants remain on their original route. A change to the server setting
-- alone must never transfer an approval to a different collection vendor.
SET LOCAL lock_timeout='3s';
ALTER TABLE intelligence_sources ADD COLUMN thedoor_approved_at timestamptz;
