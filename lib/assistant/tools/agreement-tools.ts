import 'server-only';
import { z } from 'zod';
import { once } from '@/lib/relationships/transactions';
import { SalesAccessError } from '@/lib/sales/data';
import {
  cents,
  agreementInput,
  identityInput,
  modeSchema,
  releasedInvitation,
  text,
} from '@/lib/revenue-share/contract';
import { finance, getAgreement, insertAgreement, insertIdentity } from '@/lib/revenue-share/service';
import { fail } from '@/lib/revenue-share/core';
import { releasedAgreement } from '@/lib/revenue-share/signing';
import { deliverAgreementInvitation } from '@/lib/revenue-share/worker';
import { parties } from '@/lib/revenue-share/register';
import { AssistantError, assistantOrigin } from '../config';
import type { Principal } from '../oauth';
import type { ChangeTool } from './changes';

const draft = agreementInput
  .omit({ identityId: true })
  .extend({
    mode: modeSchema,
    representativeLegalName: text(160),
    entityId: text(200),
    recipient: z.email().toLowerCase(),
    identityId: z
      .uuid()
      .nullable()
      .describe('Use null only to register a confirmed new signer on an unlinked CRM record.'),
    fields: agreementInput.shape.fields.extend({
      recurringCents: cents,
      setupCents: cents,
      interval: z.enum(['month', 'year']),
      taxTreatment: z.enum(['not_taxable', 'automatic_tax']),
    }),
  })
  .strict();
const reviewUrl = (id: string) => assistantOrigin() + '/dashboard/finance/agreements/' + id;
async function checked<T>(operation: () => Promise<T>) {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof SalesAccessError) throw new AssistantError('agreement_rejected', error.message, 409);
    throw error;
  }
}

async function draftAction(p: Principal, input: unknown, save: boolean) {
  const v = draft.parse(input),
    kind = parties[v.kind],
    c = p.context,
    ws = c.workspace.id;
  if (kind !== 'customer' && (v.fields.recurringCents || v.fields.setupCents))
    fail('Prices apply only to customer agreements.');
  if (kind !== 'recruiter') z.uuid().parse(v.entityId);
  return finance(c, true, async (db) => {
    const program = (
      await db.query(
        `SELECT id,version FROM crm_agent_programs WHERE workspace_id=$1 AND mode=$2
   AND approved_at IS NOT NULL ORDER BY version DESC LIMIT 1 FOR SHARE`,
        [ws, v.mode],
      )
    ).rows[0];
    if (!program || program.id !== v.programId) fail('Select the current approved program for this environment.');
    const rep = (
      await db.query(
        `SELECT u.name FROM "user" u JOIN workspace_memberships m ON m.user_id=u.id
    LEFT JOIN crm_finance_access f ON f.workspace_id=m.workspace_id AND f.user_id=m.user_id
    WHERE m.workspace_id=$1 AND m.user_id=$2 AND m.status='active' AND
     (m.role IN ('owner','admin') OR (m.role='member' AND f.permission='manage')) FOR SHARE OF m`,
        [ws, v.representativeId],
      )
    ).rows[0];
    if (!rep) fail('Choose an active company representative with Finance management access.');
    const sql =
      kind === 'customer'
        ? 'SELECT name FROM clients WHERE workspace_id=$1 AND id=$2 FOR UPDATE'
        : kind === 'partner'
          ? 'SELECT name,organization FROM crm_referral_partners WHERE workspace_id=$1 AND id=$2 FOR UPDATE'
          : `SELECT u.name,lower(u.email) email FROM workspace_memberships m JOIN "user" u ON u.id=m.user_id
     WHERE m.workspace_id=$1 AND m.user_id=$2 AND m.status='active' AND m.role IN ('owner','admin','member') FOR SHARE OF m,u`;
    const entity = (await db.query(sql, [ws, v.entityId])).rows[0];
    if (!entity) fail('Choose an existing record from the agreement directory.');
    const identity = (
      await db.query(
        `SELECT i.id,i.email,i.disabled_at,d.departed_on FROM crm_agent_identities i
   LEFT JOIN crm_agent_departures d ON d.identity_id=i.id WHERE i.workspace_id=$1 AND i.kind=$2
   AND coalesce(i.client_id::text,i.partner_id::text,i.user_id)=$3 FOR SHARE OF i`,
        [ws, kind, v.entityId],
      )
    ).rows[0];
    if (
      (identity?.id ?? null) !== v.identityId ||
      identity?.disabled_at ||
      identity?.departed_on ||
      (identity && identity.email !== v.recipient) ||
      (!identity && entity.email && entity.email !== v.recipient)
    )
      fail('Check the linked signer, recipient and current status in Finance.');
    if (
      !identity &&
      (
        await db.query(
          'SELECT 1 FROM crm_agent_identities WHERE workspace_id=$1 AND email=$2 AND disabled_at IS NULL',
          [ws, v.recipient],
        )
      ).rowCount
    )
      fail('This address already has portal access. Confirm and link the additional identity in Finance first.');
    if (!save)
      return {
        entity: entity.name,
        organization: entity.organization ?? null,
        representative: rep.name,
        recipient: v.recipient,
        mode: v.mode,
        version: program.version,
        createsContact: !identity,
        notice: 'Draft only. The representative must review and sign in Finance.',
      };
    return once(db, c, 'agent_mcp_draft', v.requestId, v, async () => {
      const contact =
        identity ??
        (await insertIdentity(
          db,
          c,
          identityInput.parse({
            kind,
            entityId: v.entityId,
            email: v.recipient,
            name: v.fields.legalName,
            requestId: v.requestId,
          }),
        ));
      const { id } = await insertAgreement(db, c, agreementInput.parse({ ...v, identityId: contact.id }));
      return { id, reviewUrl: reviewUrl(id), status: 'draft', invitationQueued: false };
    });
  });
}

export async function readNativeAgreement(p: Principal, id: string) {
  const { agreement: a, signatures, delivery, released, manage, emailEnabled } = await getAgreement(p.context, id);
  return {
    id,
    kind: a.kind,
    mode: a.mode,
    version: a.version,
    status: a.status,
    expiresAt: a.expires_at,
    completedAt: a.completed_at,
    representative: a.representative_name,
    signer: a.fields.signerName,
    recipient: a.email,
    body: a.body,
    digest: a.digest,
    signatures: signatures.map((s) => ({ role: s.role, signedAt: s.signed_at })),
    reviewUrl: reviewUrl(id),
    releasedToMyAccount: released && manage && a.representative_id === p.context.user.id,
    emailEnabled,
    invitation: delivery
      ? {
          status: delivery.status === 'sent' ? 'provider_accepted' : delivery.status,
          acceptedAt: delivery.accepted_at,
        }
      : null,
  };
}

export function agreementReview(p: Principal, name: string, input: unknown) {
  return checked(async () =>
    name === 'draft_agreement' ? draftAction(p, input, false) : releasedAgreement(p.context, input),
  );
}

export const agreementChanges: ChangeTool[] = [
  {
    name: 'draft_agreement',
    title: 'Create an unsigned agreement',
    scopes: ['agreements:read', 'agreements:write'],
    schema: draft,
    description:
      'Use get_agreement_directory for exact linked records and the newest approved program. Confirm signer email, legal details, authority, service, dates, cancellation and tax review reference. Never include tax IDs or invent terms. Supply integer USD cents (zero for non-customers), interval and reviewed tax treatment. Use the same requestId on retry. Saves a draft only.',
    run: (p, input) => checked(() => draftAction(p, input, true)),
  },
  {
    name: 'send_agreement',
    title: 'Send a released signing invitation',
    external: true,
    scopes: ['agreements:read', 'agreements:send'],
    schema: releasedInvitation,
    description:
      'Issue one invitation for the exact document, environment and email personally signed and released by this representative. Read get_agreement first. Never signs, redirects or resends. Check invitation status separately from execution.',
    async run(p, input) {
      const { id } = await checked(() => releasedAgreement(p.context, input, true));
      await deliverAgreementInvitation(p.context.workspace.id, id);
      const { delivery } = await getAgreement(p.context, id);
      return {
        id,
        reviewUrl: reviewUrl(id),
        invitation: delivery?.status === 'sent' ? 'provider_accepted' : (delivery?.status ?? 'check_record'),
        inboxDeliveryConfirmed: false,
      };
    },
  },
];
