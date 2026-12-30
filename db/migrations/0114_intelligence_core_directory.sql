-- A retired source retains its immutable identity and all historical joins.
ALTER TABLE intelligence_sources
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN research_key text,
  ADD COLUMN research_pass integer,
  ADD COLUMN research_rank integer,
  ADD COLUMN research_cases integer,
  ADD COLUMN research_weeks integer,
  ADD COLUMN research_rules text,
  ADD CONSTRAINT intelligence_retired_source_paused CHECK (
    archived_at IS NULL OR (NOT enabled AND approval_ref IS NULL AND approved_until IS NULL)
  );
CREATE UNIQUE INDEX intelligence_research_identity ON intelligence_sources(workspace_id,research_key)
  WHERE research_key IS NOT NULL;
