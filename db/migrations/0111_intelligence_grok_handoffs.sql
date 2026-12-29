-- A local reference to reviewed evidence. No external recipient, message
-- contents, authorization or transport is implied by creating this record.
CREATE TABLE intelligence_grok_handoffs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL,
  opportunity_id uuid NOT NULL,
  signal_key text NOT NULL CHECK (signal_key='post' OR signal_key LIKE 'comment:%'),
  evidence_version integer NOT NULL CHECK (evidence_version>0),
  event_at timestamptz NOT NULL,
  prepared_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(workspace_id,opportunity_id,signal_key),
  UNIQUE(workspace_id,id,evidence_version),
  FOREIGN KEY (workspace_id,opportunity_id)
    REFERENCES intelligence_opportunities(workspace_id,id) ON DELETE CASCADE
);
CREATE INDEX intelligence_grok_recent ON intelligence_grok_handoffs(workspace_id,event_at DESC);

-- Reserved for verified acknowledgments from a future authorized connector.
-- A duplicate receipt cannot certify another handoff, and acknowledging an
-- obsolete version cannot mark the current evidence delivered.
CREATE TABLE intelligence_grok_receipts (
  workspace_id uuid NOT NULL,
  handoff_id uuid PRIMARY KEY,
  evidence_version integer NOT NULL,
  provider_receipt_id text NOT NULL CHECK (length(trim(provider_receipt_id)) BETWEEN 1 AND 240),
  delivered_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id,provider_receipt_id),
  FOREIGN KEY (workspace_id,handoff_id,evidence_version)
    REFERENCES intelligence_grok_handoffs(workspace_id,id,evidence_version) ON DELETE CASCADE
);
CREATE INDEX intelligence_grok_delivered ON intelligence_grok_receipts(workspace_id,delivered_at DESC);
