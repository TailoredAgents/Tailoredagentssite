-- Only notes explicitly saved by the fictional preference pilot enter managed context.
ALTER TABLE assistant_memories ADD COLUMN managed_style boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX assistant_active_style ON assistant_memories(workspace_id,user_id)
 WHERE managed_style AND archived_at IS NULL;
