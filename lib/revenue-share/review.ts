import 'server-only';
import { z } from 'zod';
import type { DashboardContext } from '@/lib/dashboard/data';
import { finance } from './service';

const reviewTables = `
   WITH active_staff AS (
    SELECT m.user_id,(m.role IN ('owner','admin') OR coalesce(f.permission='manage',false)) can_sign
    FROM workspace_memberships m LEFT JOIN crm_finance_access f ON f.workspace_id=m.workspace_id AND f.user_id=m.user_id
    WHERE m.workspace_id=$1 AND m.status='active' AND m.role IN ('owner','admin','member')
   ), live AS (
    SELECT a.*,i.name,i.disabled_at,i.user_id,i.client_id,i.partner_id FROM crm_agent_agreements a
    JOIN crm_agent_programs p ON p.id=a.program_id AND p.mode='live'
    JOIN crm_agent_identities i ON i.id=a.identity_id WHERE a.workspace_id=$1
   ), flags AS (
    SELECT 'client' record,c.id::text id,c.name,reason
    FROM clients c CROSS JOIN LATERAL (VALUES
      ('Confirm the account manager',NOT EXISTS(SELECT FROM active_staff m WHERE m.user_id=c.account_manager_user_id)),
      ('Check for exactly one primary contact with an email',
       (SELECT count(*)<>1 OR count(nullif(btrim(email),''))<>1 FROM contacts t WHERE t.workspace_id=$1 AND t.client_id=c.id AND t.is_primary)),
      ('Locate the signed service agreement or verify an outside contract',
       NOT EXISTS(SELECT FROM live a WHERE a.client_id=c.id AND a.status='completed'))
    ) checks(reason,flagged) WHERE c.workspace_id=$1 AND c.status='active' AND flagged
    UNION ALL
    SELECT 'partner',p.id::text,p.name,'Confirm the partner agreement or manual ledger arrangement'
    FROM crm_referral_partners p WHERE p.workspace_id=$1
     AND NOT EXISTS(SELECT FROM live a WHERE a.partner_id=p.id AND a.status='completed')
     AND NOT EXISTS(SELECT FROM crm_referral_agreements r WHERE r.workspace_id=$1 AND r.partner_id=p.id AND r.status='active')
    UNION ALL
    SELECT 'identity',coalesce(i.user_id,i.partner_id::text,i.client_id::text),i.name,'Confirm that the shared email may access each linked portal identity'
    FROM crm_agent_identities i WHERE i.workspace_id=$1 AND i.disabled_at IS NULL
     AND EXISTS(SELECT FROM crm_agent_identities j WHERE j.workspace_id=i.workspace_id AND j.email=i.email AND j.disabled_at IS NULL AND j.id<>i.id)
    UNION ALL
    SELECT 'agreement',a.id::text,a.name,'Check signer access, recruiter departure or representative authority'
    FROM live a WHERE a.status IN ('draft','sent') AND
     (a.disabled_at IS NOT NULL OR NOT EXISTS(SELECT FROM active_staff m WHERE m.user_id=a.representative_id AND m.can_sign)
      OR (a.user_id IS NOT NULL AND (NOT EXISTS(SELECT FROM active_staff m WHERE m.user_id=a.user_id)
          OR EXISTS(SELECT FROM crm_agent_departures d WHERE d.identity_id=a.identity_id))))
    UNION ALL
    SELECT 'agreement',a.id::text,a.name,'Check signed PDF and matching signature evidence'
    FROM live a WHERE a.status='completed' AND (
     encode(sha256(convert_to(a.body,'UTF8')),'hex')<>a.digest
     OR NOT EXISTS(SELECT FROM crm_agent_artifacts b WHERE b.agreement_id=a.id AND b.identity_id=a.identity_id AND b.workspace_id=a.workspace_id AND b.kind='executed_pdf')
     OR NOT ((SELECT count(*) FROM crm_agent_signatures s WHERE s.agreement_id=a.id AND s.document_digest=a.digest
        AND s.role IN ('representative','counterparty'))=2 OR
        (EXISTS(SELECT FROM crm_agent_signatures s WHERE s.agreement_id=a.id AND s.document_digest=a.digest AND s.role='paper_evidence')
         AND EXISTS(SELECT FROM crm_agent_artifacts b WHERE b.agreement_id=a.id AND b.identity_id=a.identity_id AND b.workspace_id=a.workspace_id AND b.kind='paper_agreement'))))
   )
`;

export const reviewQuery = z.object({ page: z.int().min(1).max(10000).default(1) }).strict();
// Review signals only. Imported contracts or a shared office inbox can be
// legitimate. Never merge, change an entitlement or contact anyone from here.
export async function paperworkReview(c: DashboardContext, input: unknown) {
  const { page } = reviewQuery.parse(input);
  return finance(c, false, async (db) => {
    const rows = (
      await db.query<{ record: string; id: string; name: string; reason: string; matches: number }>(
        `
   ${reviewTables}
   SELECT *,count(*) OVER()::int matches FROM flags ORDER BY record,name,id,reason LIMIT 25 OFFSET $2
  `,
        [c.workspace.id, (page - 1) * 25],
      )
    ).rows;
    return { items: rows, total: rows[0]?.matches ?? 0, page, hasMore: (rows[0]?.matches ?? 0) > page * 25 };
  });
}

// Only aggregate controlled categories. Do not copy row names, addresses, terms,
// free-text errors or identifiers into a file that might leave Finance.
export async function paperworkSummary(c: DashboardContext): Promise<string> {
  return finance(c, false, async (db) => {
    const { rows } = await db.query<{ line: string }>(
      `${reviewTables},
       records AS (
         SELECT p.mode,a.kind,
           CASE WHEN a.status='sent' AND a.expires_at<=now() THEN 'expired'
                WHEN a.status='draft' AND EXISTS(SELECT FROM crm_agent_signatures s WHERE s.agreement_id=a.id
                  AND s.role='representative') THEN 'signed draft'
                ELSE a.status END AS stage,
           CASE WHEN a.status='sent' THEN coalesce(o.status,'missing') END AS delivery
         FROM crm_agent_agreements a JOIN crm_agent_programs p ON p.id=a.program_id AND p.workspace_id=$1
         LEFT JOIN crm_agent_outbox o ON o.workspace_id=$1 AND o.dedupe_key='agreement-invite:'||a.id::text||':'||a.invite_hash
         WHERE a.workspace_id=$1
       ), report(section, line) AS (
         SELECT 0,'Captured at '||to_char(statement_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS "UTC"')
         UNION ALL SELECT 1,'Active client records  '||count(*) FROM clients WHERE workspace_id=$1 AND status='active'
         UNION ALL SELECT 1,'Inactive or other clients  '||count(*) FROM clients WHERE workspace_id=$1 AND status IS DISTINCT FROM 'active'
         UNION ALL SELECT 1,'Referral partner records  '||count(*) FROM crm_referral_partners WHERE workspace_id=$1
         UNION ALL SELECT 1,'Active team accounts  '||count(*) FROM active_staff
         UNION ALL SELECT 1,'Accounts with technical signing access  '||count(*) FROM active_staff WHERE can_sign
         UNION ALL SELECT 1,'Active manual referral arrangements  '||count(*) FROM crm_referral_agreements WHERE workspace_id=$1 AND status='active'
         UNION ALL SELECT 2, upper(m.mode)||'   /   latest version '||coalesce(max(p.version)::text,'none')
           ||'   /   latest approved version '||coalesce((max(p.version) FILTER(WHERE p.approved_at IS NOT NULL))::text,'none')
           FROM (VALUES('live'),('test')) m(mode) LEFT JOIN crm_agent_programs p ON p.workspace_id=$1 AND p.mode=m.mode GROUP BY m.mode
         UNION ALL SELECT 3,upper(m.mode)||' agreements  '||count(r.kind)
           FROM (VALUES('live'),('test')) m(mode) LEFT JOIN records r ON r.mode=m.mode GROUP BY m.mode
         UNION ALL SELECT 4,concat_ws('   /   ',upper(mode),kind,stage,delivery)||'   ·   '||count(*)
           FROM records GROUP BY mode,kind,stage,delivery
         UNION ALL SELECT 5,'Checks requiring review  '||count(*) FROM flags
         UNION ALL SELECT 6,reason||'   ·   '||count(*) FROM flags GROUP BY reason
       )
       SELECT line FROM report ORDER BY section, line`,
      [c.workspace.id],
    );
    return [
      'TAILORED AGENTS   /   PRIVATE FINANCE SUMMARY',
      ...rows.map((r) => r.line),
      '',
      'Includes all register pages. Directory counts include any demo records.',
      'Record checks cover active clients, partners, shared addresses and live agreement evidence.',
      'Email status sent means provider acceptance. Verify inbox receipt separately.',
      'Confirm outside documents, authority, artifact recovery and legal review independently.',
      'https://www.tailoredagents.com/dashboard/finance/agreements#checks',
      '',
    ].join('\n');
  });
}
