import 'server-only';
import { createHmac } from 'node:crypto';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { alexAccount, alexEmail } from '@/lib/booking/alex';
import type { DashboardContext } from '@/lib/dashboard/data';
import { getDatabasePool, insertAuditLog } from '@/lib/dashboard/db';
import { isAllowedDashboardEmail, resolveDashboardConfiguration } from '@/lib/dashboard/config';
import { salesMailIdentity, verifyMailDashboardSession } from '@/lib/dashboard/mail-identity';
import { CARD_WORKSPACE } from '@/lib/smart-cards/types';
import { cardAccess } from '@/lib/smart-cards/data';
import { AssistantError, resourceUri, workScope, salesResource, type AssistantScope } from './config';
import { salesIdentity } from './sales-access';
import type { Principal } from './oauth';

type Reader = Pick<PoolClient, 'query'>;
export const bookingScope = 'sales-booking:write';
const deny = () =>
  new AssistantError(
    'access_denied',
    'This booking connection is unavailable. Check Assistant settings.',
    403,
  );
export function reviewedCallback(scope: AssistantScope = bookingScope) {
  if (
    process.env.TA_SALES_BOOKING_DURABLE !== 'true' ||
    (scope !== workScope && process.env.TA_SALES_BOOKING_MCP !== 'true') ||
    process.env.TA_SALES_BOOKING_ENABLED !== 'true'
  )
    return null;
  try {
    const raw = process.env.TA_SALES_BOOKING_GROK_REDIRECT;
    if (!raw || /[?#*]/.test(raw)) return null;
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash || u.href !== raw)
      return null;
    return raw;
  } catch {
    return null;
  }
}
export function isSalesCallback(context: DashboardContext, redirect: string) {
  return (
    context.user.email.toLowerCase() === alexEmail &&
    context.workspace.id === CARD_WORKSPACE &&
    (reviewedCallback() === redirect || reviewedCallback(workScope) === redirect)
  );
}
export async function installationForConsent(
  context: DashboardContext,
  redirect: string,
  scopes: AssistantScope[],
) {
  if (
    scopes.length !== 1 ||
    ![bookingScope, workScope].includes(scopes[0]) ||
    reviewedCallback(scopes[0]) !== redirect ||
    context.role !== 'member' ||
    !isSalesCallback(context, redirect)
  )
    return null;
  return (
    (
      await getDatabasePool().query<{ id: string }>(
        `SELECT id FROM assistant_sales_installations
  WHERE workspace_id=$1 AND user_id=$2 AND (callback=$3 OR callback IS NULL) AND access_scope=$4 AND NOT admin_paused`,
        [CARD_WORKSPACE, context.user.id, redirect, scopes[0]],
      )
    ).rows[0]?.id ?? null
  );
}
export async function installationState(c: DashboardContext) {
  if (
    c.workspace.id !== CARD_WORKSPACE ||
    !(
      ['owner', 'admin'].includes(c.role) ||
      (c.role === 'member' && c.user.email.toLowerCase() === alexEmail)
    )
  )
    return null;
  const row = (
    await getDatabasePool().query<{
      id: string;
      callback: string | null;
      access_scope: AssistantScope;
      admin_paused: boolean;
      grant_id: string | null;
      exchanged: boolean;
      writes_paused: boolean | null;
    }>(
      `
 SELECT i.id,i.callback,i.access_scope,i.admin_paused,g.id grant_id,g.writes_paused,g.last_used_at IS NOT NULL exchanged
 FROM assistant_sales_installations i LEFT JOIN assistant_grants g ON g.sales_installation=i.id AND g.revoked_at IS NULL
 WHERE i.workspace_id=$1 AND ($2 OR i.user_id=$3)`,
      [c.workspace.id, c.role !== 'member', c.user.id],
    )
  ).rows[0];
  const callback = row
    ? reviewedCallback(row.access_scope)
    : (reviewedCallback() ?? reviewedCallback(workScope));
  if (!row && (!callback || c.role !== 'owner')) return null;
  return {
    row,
    role: c.role,
    managed: row ? row.access_scope === workScope : !reviewedCallback() && !!reviewedCallback(workScope),
    configured: !!callback && (!row?.callback || row.callback === callback),
    callback: row?.callback ?? callback,
  };
}

export async function manageSalesInstallation(c: DashboardContext, form: FormData) {
  const op = z.enum(['approve', 'pause', 'resume', 'revoke']).parse(form.get('operation'));
  const db = await getDatabasePool().connect();
  try {
    await db.query('BEGIN');
    const role = await cardAccess(c, false, db);
    const admin = role === 'owner' || role === 'admin';
    const row = (
      await db.query<{ id: string; user_id: string; admin_paused: boolean }>(
        `SELECT id,user_id,admin_paused FROM assistant_sales_installations
   WHERE workspace_id=$1 FOR UPDATE`,
        [CARD_WORKSPACE],
      )
    ).rows[0];
    let target = row?.id;
    if (op === 'approve') {
      const requested = form.get('managed') === 'yes' ? workScope : bookingScope;
      const callback = reviewedCallback(requested);
      if (
        role !== 'owner' ||
        !callback ||
        row ||
        form.get('confirmed') !== 'on' ||
        form.get('callback') !== callback
      )
        throw deny();
      const user = await alexAccount(db, requested !== workScope);
      target = (
        await db.query(
          `INSERT INTO assistant_sales_installations(workspace_id,user_id,approved_by,callback,access_scope)
     VALUES($1,$2,$3,$4,$5) RETURNING id`,
          [CARD_WORKSPACE, user, c.user.id, callback, requested],
        )
      ).rows[0].id;
    } else {
      if (
        !row ||
        form.get('installation') !== row.id ||
        (!admin && (role !== 'member' || row.user_id !== c.user.id))
      )
        throw deny();
      if (op === 'revoke') {
        await db.query('DELETE FROM assistant_sales_installations WHERE id=$1', [row.id]);
      } else if (admin) {
        await db.query('UPDATE assistant_sales_installations SET admin_paused=$2 WHERE id=$1', [
          row.id,
          op === 'pause',
        ]);
      } else {
        const updated = await db.query(
          'UPDATE assistant_grants SET writes_paused=$2 WHERE sales_installation=$1 AND revoked_at IS NULL AND id=$3',
          [row.id, op === 'pause', z.uuid().parse(form.get('grant'))],
        );
        if (!updated.rowCount) throw deny();
      }
    }
    await insertAuditLog(db, {
      workspaceId: CARD_WORKSPACE,
      actorUserId: c.user.id,
      action: 'sales_installation.' + op,
      targetType: 'sales_installation',
      targetId: target,
    });
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
}

// Neither the password verifier nor the Mail identity generation is stored in the grant.
async function binding(db: Reader, userId: string, kind: string) {
  const config = resolveDashboardConfiguration();
  if (config.authMode !== kind || !config.authSecret) return null;
  const mac = createHmac('sha256', config.authSecret).update(
    'ta:sales-booking:v1:' + userId + ':' + kind + ':',
  );
  if (kind === 'password') {
    if (!isAllowedDashboardEmail(alexEmail)) return null;
    const accounts = await db.query<{ id: string; password: string }>(
      `SELECT id,password FROM "account" WHERE "userId"=$1 AND "providerId"='credential' AND password IS NOT NULL`,
      [userId],
    );
    if (accounts.rowCount !== 1 || !accounts.rows[0].password) return null;
    return mac.update(JSON.stringify([accounts.rows[0].id, accounts.rows[0].password])).digest('hex');
  }
  if (kind !== 'mail') return null;
  const identity = await salesMailIdentity();
  if (!identity) return null;
  const linked = await db.query(
    'SELECT 1 FROM mail_dashboard_identities WHERE user_id=$1 AND mail_user_id=$2',
    [userId, identity.id],
  );
  return linked.rowCount === 1
    ? mac.update(JSON.stringify([identity.id, identity.generation])).digest('hex')
    : null;
}

export async function createSalesGrant(
  db: PoolClient,
  c: DashboardContext,
  sessionId: string,
  grantId: string,
  consent: { client_id: string; redirect_uri: string; sales_installation: string | null; scopes: string[] },
  scopes: AssistantScope[],
  direct: boolean,
) {
  salesIdentity(c, scopes);
  if (
    !direct ||
    scopes.length !== 1 ||
    ![bookingScope, workScope].includes(scopes[0]) ||
    consent.scopes.length !== 1 ||
    consent.scopes[0] !== scopes[0] ||
    !consent.sales_installation ||
    consent.redirect_uri !== reviewedCallback(scopes[0]) ||
    !consent.client_id.startsWith('ta_client_')
  )
    throw deny();
  const id = await alexAccount(db, scopes[0] !== workScope);
  if (id !== c.user.id) throw deny();
  const active = await db.query(
    `SELECT 1 FROM assistant_sales_installations i JOIN "session" s ON s."userId"=i.user_id
 JOIN assistant_clients client ON client.id=$6 AND client.redirect_uris ? $4
 WHERE i.workspace_id=$1 AND i.user_id=$2 AND i.id=$3 AND (i.callback=$4 OR i.callback IS NULL) AND i.access_scope=$7 AND NOT i.admin_paused
 AND s.id=$5 AND s."expiresAt">now() FOR UPDATE OF i FOR SHARE OF s,client`,
    [
      CARD_WORKSPACE,
      id,
      consent.sales_installation,
      consent.redirect_uri,
      sessionId,
      consent.client_id,
      scopes[0],
    ],
  );
  if (active.rowCount !== 1) throw deny();
  const kind = resolveDashboardConfiguration().authMode;
  const credential = await binding(db, id, kind);
  if (!credential || (kind === 'mail' && !(await verifyMailDashboardSession(sessionId, id, alexEmail, db))))
    throw deny();
  await db.query('UPDATE assistant_sales_installations SET callback=$2 WHERE id=$1 AND callback IS NULL', [
    consent.sales_installation,
    consent.redirect_uri,
  ]);
  // Reconnecting explicitly rotates the entire installation credential family.
  await db.query(
    'UPDATE assistant_grants SET revoked_at=now() WHERE sales_installation=$1 AND revoked_at IS NULL',
    [consent.sales_installation],
  );
  await db.query(
    `INSERT INTO assistant_grants(id,client_id,user_id,workspace_id,scopes,resource,expires_at,direct_actions,
   authority,identity_kind,identity_credential,consented_session_id,sales_installation)
 VALUES($1,$2,$3,$4,ARRAY[$10::text],$5,'9999-12-31T00:00:00Z',true,'sales_booking',$6,$7,$8,$9)`,
    [
      grantId,
      consent.client_id,
      id,
      CARD_WORKSPACE,
      scopes[0] === workScope ? salesResource() : resourceUri(),
      kind,
      credential,
      sessionId,
      consent.sales_installation,
      scopes[0],
    ],
  );
  await insertAuditLog(db, {
    workspaceId: CARD_WORKSPACE,
    actorUserId: id,
    action: 'sales_installation.consent',
    targetType: 'assistant_grant',
    targetId: grantId,
  });
}

export class SalesIdentityChanged extends AssistantError {
  constructor() {
    super('invalid_grant', 'Booking access was revoked. Reconnect with a verified account.', 401);
  }
}

type SalesGrant = {
  id: string;
  workspace_id: string;
  client_id: string;
  user_id: string;
  scopes: AssistantScope[];
  expires_at: Date;
  session_id: string | null;
  identity_kind?: string;
  identity_credential?: string;
  sales_installation?: string | null;
  writes_paused: boolean;
  direct_actions: boolean;
};
export async function salesPrincipal(g: SalesGrant, db: Reader): Promise<Principal> {
  const callback = reviewedCallback(g.scopes[0]);
  if (
    !callback ||
    !g.sales_installation ||
    g.workspace_id !== CARD_WORKSPACE ||
    g.session_id ||
    g.scopes.length !== 1 ||
    ![bookingScope, workScope].includes(g.scopes[0]) ||
    !g.identity_kind ||
    !g.identity_credential
  )
    throw deny();
  const row = (
    await db.query(
      `SELECT u.name,u.email,m.role,w.name workspace_name,w.slug,i.admin_paused FROM assistant_sales_installations i
 JOIN "user" u ON u.id=i.user_id JOIN workspaces w ON w.id=i.workspace_id
 JOIN workspace_memberships m ON m.user_id=i.user_id AND m.workspace_id=i.workspace_id
 JOIN workspace_memberships a ON a.user_id=i.approved_by AND a.workspace_id=i.workspace_id AND a.role='owner' AND a.status='active'
 JOIN assistant_clients client ON client.id=$5 AND client.redirect_uris ? i.callback
 WHERE w.status='active' AND m.status='active' AND m.role='member' AND lower(u.email)=$6
 AND i.id=$1 AND i.callback=$2 AND i.workspace_id=$3 AND i.user_id=$4 AND i.access_scope=$7`,
      [g.sales_installation, callback, CARD_WORKSPACE, g.user_id, g.client_id, alexEmail, g.scopes[0]],
    )
  ).rows[0];
  if (!row || g.identity_credential !== (await binding(db, g.user_id, g.identity_kind))) {
    await db.query(
      "UPDATE assistant_grants SET revoked_at=now() WHERE id=$1 AND authority='sales_booking' AND revoked_at IS NULL",
      [g.id],
    );
    throw new SalesIdentityChanged();
  }
  const context = {
    user: { id: g.user_id, email: row.email, name: row.name },
    workspace: { id: CARD_WORKSPACE, name: row.workspace_name, slug: row.slug },
    role: row.role,
  };
  salesIdentity(context, g.scopes);
  return {
    context,
    grantId: g.id,
    clientId: g.client_id,
    sessionId: null,
    authority: 'sales_booking',
    scopes: g.scopes,
    writesPaused: g.writes_paused || row.admin_paused,
    directActions: g.direct_actions,
    expiresAt: g.expires_at,
  };
}
