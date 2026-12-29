import 'server-only';
import { z } from 'zod';
import type { DashboardContext } from '@/lib/dashboard/data';
import { kindSchema, modeSchema } from './contract';
import { finance } from './service';

const pagination = { q: z.string().trim().max(120).optional(), page: z.int().min(1).max(10000).default(1) };
export const registerQuery = z
  .object({
    ...pagination,
    party: z.string().min(1).max(200).optional(),
    representative: z.string().min(1).max(200).optional(),
    kind: kindSchema.optional(),
    mode: modeSchema.optional(),
    stage: z.enum(['draft', 'released', 'sent', 'attention', 'completed', 'void']).optional(),
  })
  .strict();

export async function agreementRegister(c: DashboardContext, input: unknown) {
  const v = registerQuery.parse(input);
  return finance(c, false, async (db) => {
    const rows = (
      await db.query(
        `WITH records AS (
   SELECT a.id,a.kind,i.client_id,i.partner_id,p.mode,p.version,a.created_at,a.representative_name,a.representative_id,
    a.fields->>'legalName' AS legal_name,a.fields->>'signerName' AS signer_name,i.name,i.email,
    o.status AS delivery,a.expires_at,a.completed_at,
    CASE WHEN a.status='sent' AND a.expires_at<=now() THEN 'expired' ELSE a.status END status,
    CASE WHEN a.status='draft' AND s.id IS NOT NULL THEN 'released'
         WHEN a.status IN ('declined','expired') OR (a.status='sent' AND
          (a.expires_at<=now() OR o.status IN ('failed','uncertain') OR o.status IS NULL)) THEN 'attention'
         ELSE a.status END stage
   FROM crm_agent_agreements a JOIN crm_agent_identities i ON i.id=a.identity_id
   JOIN crm_agent_programs p ON p.id=a.program_id
   LEFT JOIN crm_agent_signatures s ON s.agreement_id=a.id AND s.role='representative'
   LEFT JOIN crm_agent_outbox o ON o.workspace_id=a.workspace_id AND o.dedupe_key='agreement-invite:'||a.id::text||':'||a.invite_hash
   WHERE a.workspace_id=$1 AND ($2::text IS NULL OR a.kind=$2) AND ($3::text IS NULL OR p.mode=$3)
    AND ($7::text IS NULL OR coalesce(i.client_id::text,i.partner_id::text,i.user_id)=$7)
    AND ($8::text IS NULL OR a.representative_id=$8)
  )
  SELECT *,count(*) OVER()::int AS matches FROM records
  WHERE ($4::text IS NULL OR stage=$4)
   AND strpos(lower(concat_ws(' ',id,legal_name,name,email,signer_name,representative_name)),lower($5))>0
  ORDER BY created_at DESC,id LIMIT 25 OFFSET $6`,
        [c.workspace.id, v.kind, v.mode, v.stage, v.q ?? '', (v.page - 1) * 25, v.party, v.representative],
      )
    ).rows;
    return {
      page: v.page,
      items: rows,
      total: rows[0]?.matches ?? 0,
      hasMore: (rows[0]?.matches ?? 0) > v.page * 25,
    };
  });
}

export const directoryQuery = z.object({ ...pagination, kind: kindSchema, mode: modeSchema }).strict();
export const parties = {
  customer_service: 'customer',
  internal_commission: 'recruiter',
  external_referral: 'partner',
} as const;
export async function agreementDirectory(c: DashboardContext, input: unknown) {
  const v = directoryQuery.parse(input),
    kind = parties[v.kind];
  return finance(c, false, async (db) => {
    const programs = (
      await db.query(
        `SELECT id,mode,version,settings->'company'->>'legalName' company,approved_at
   FROM crm_agent_programs WHERE workspace_id=$1 AND mode=$2 AND approved_at IS NOT NULL ORDER BY version DESC LIMIT 50`,
        [c.workspace.id, v.mode],
      )
    ).rows;
    const representatives = (
      await db.query(
        `SELECT m.user_id id,u.name FROM workspace_memberships m JOIN "user" u ON u.id=m.user_id
    LEFT JOIN crm_finance_access f ON f.workspace_id=m.workspace_id AND f.user_id=m.user_id
    WHERE m.workspace_id=$1 AND m.status='active' AND (m.role IN ('owner','admin') OR (m.role='member' AND f.permission='manage'))
    ORDER BY u.name,m.user_id LIMIT 500`,
        [c.workspace.id],
      )
    ).rows;
    const rows = (
      await db.query(
        `WITH parties AS (
    SELECT id::text,name,status FROM clients WHERE workspace_id=$1 AND $2='customer'
    UNION ALL SELECT id::text,concat_ws(' · ',name,nullif(organization,'')),'partner' FROM crm_referral_partners WHERE workspace_id=$1 AND $2='partner'
    UNION ALL SELECT m.user_id,u.name,m.status FROM workspace_memberships m JOIN "user" u ON u.id=m.user_id
      WHERE m.workspace_id=$1 AND $2='recruiter' AND m.status='active' AND m.role IN ('owner','admin','member')
   )
   SELECT p.id AS "entityId",p.name,p.status,i.id AS "identityId",i.email,i.name AS contact,
    (i.disabled_at IS NOT NULL OR d.identity_id IS NOT NULL) AS blocked
   FROM parties p LEFT JOIN crm_agent_identities i ON i.workspace_id=$1 AND i.kind=$2
     AND coalesce(i.client_id::text,i.partner_id::text,i.user_id)=p.id
   LEFT JOIN crm_agent_departures d ON d.identity_id=i.id
   WHERE strpos(lower(concat_ws(' ',p.id,p.name,i.email,i.name)),lower($3))>0
   ORDER BY p.name,p.id LIMIT 26 OFFSET $4`,
        [c.workspace.id, kind, v.q ?? '', (v.page - 1) * 25],
      )
    ).rows;
    return {
      mode: v.mode,
      kind: v.kind,
      programs,
      representatives,
      items: rows.slice(0, 25),
      page: v.page,
      hasMore: rows.length > 25,
    };
  });
}
