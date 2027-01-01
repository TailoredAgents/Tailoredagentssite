-- Keep each next step attached to its original list entry and existing CRM record.
ALTER TABLE outreach_members
 ADD COLUMN opportunity_id uuid,
 ADD COLUMN partner_prospect_id uuid REFERENCES crm_partner_prospects(id) ON DELETE SET NULL,
 ADD COLUMN callback_task_id uuid REFERENCES crm_tasks(id) ON DELETE SET NULL,
 ADD FOREIGN KEY (opportunity_id,workspace_id) REFERENCES crm_opportunities(id,workspace_id)
   ON DELETE SET NULL (opportunity_id);
ALTER TABLE outreach_attempts ADD COLUMN request_hash text;
CREATE UNIQUE INDEX outreach_wrap_retries ON outreach_attempts(actor_user_id,event_key)
 WHERE request_hash IS NOT NULL;
