ALTER TABLE outreach_members ADD UNIQUE(id,workspace_id);
ALTER TABLE booking_slots
  ADD COLUMN outreach_member_id uuid,
  ADD COLUMN outreach_contact text,
  ADD COLUMN outreach_phone text,
  ADD COLUMN outreach_request_id uuid,
  ADD COLUMN outreach_request_hash text,
  ADD FOREIGN KEY(outreach_member_id,workspace_id)
    REFERENCES outreach_members(id,workspace_id) ON DELETE SET NULL (outreach_member_id);
CREATE UNIQUE INDEX booking_outreach_requests ON booking_slots(workspace_id,outreach_request_id)
  WHERE outreach_request_id IS NOT NULL;
CREATE INDEX booking_outreach_members ON booking_slots(workspace_id,outreach_member_id,starts_at)
  WHERE outreach_member_id IS NOT NULL;
