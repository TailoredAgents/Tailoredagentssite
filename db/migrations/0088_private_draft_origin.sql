-- Keep the origin even if history is removed. An absent originating turn denies reads.
ALTER TABLE inbox_drafts ADD COLUMN managed_turn_id uuid;
