import { beforeAll, beforeEach, afterAll, afterEach, describe, it, expect, vi } from 'vitest';
import { randomUUID, createHash, randomBytes } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { installationState, manageSalesInstallation } from '@/lib/assistant/durable-sales';
import { saveMailDashboardSession } from '@/lib/dashboard/mail-identity';
import { POST as tokenEndpoint } from '@/app/oauth/operations/token/route';
import { POST as revokeEndpoint } from '@/app/oauth/operations/revoke/route';
import type { Pool } from 'pg';
import type { DashboardContext } from '@/lib/dashboard/data';
import { getDatabasePool } from '@/lib/dashboard/db';
import {
  registerClient,
  validateAuthorization,
  createConsent,
  finishConsent,
  exchange,
} from '@/lib/assistant/oauth';
import { POST } from '@/app/api/mcp/operations/route';
import { POST as salesPost } from '@/app/api/mcp/sales/route';
import { GET as salesMetadata } from '@/app/.well-known/oauth-protected-resource/api/mcp/sales/route';
import { GET as metadata } from '@/app/.well-known/oauth-protected-resource/api/mcp/operations/route';
import { GET as issuer } from '@/app/.well-known/oauth-authorization-server/route';
import { POST as booking } from '@/app/api/smart-cards/booking/route';
import { getCardProfile, resolveCard } from '@/lib/smart-cards/data';
import { vcard } from '@/lib/smart-cards/validation';
import { configureDiscovery, discoverySettings } from './discovery';
import { alexSettings, configureAlex } from './alex';
import { changeCalendar } from './calendar';
import { getCalendarEntry, bookConsultation } from './staff';
import { verifiedTechnicalSlots } from './edith';
import { salesIdentity } from '@/lib/assistant/sales-access';

vi.mock('server-only', () => ({}));
const url = process.env.TA_BOOKING_TEST;
const workspace = '00000000-0000-4000-8000-000000000001';
const person = (id: string, role: DashboardContext['role']): DashboardContext => ({
  user: { id, name: id, email: id === 'owner' ? 'owner@example.test' : id + '@tailoredagents.com' },
  workspace: { id: workspace, name: 'TA', slug: 'tailored-agents' },
  role,
});
const owner = person('owner', 'owner'),
  alex = person('alex', 'member'),
  austin = person('austin', 'owner'),
  jeffrey = person('jeffrey', 'member');
const origin = 'http://localhost:3462',
  resource = origin + '/api/mcp/operations',
  callback = 'https://fictional.example/callback';
const scope = 'sales-booking:write',
  events = 'sales-events:read',
  mirror = 'operations:read';
const timezone = 'America/New_York',
  day = new Date(Date.now() + 4 * 86400000).toISOString().slice(0, 10);
const listing = { host: 'alex', day, timezone };
const contact = { name: 'Morgan Example', phone: '+12025550114', consent: true, timezone, host: 'alex' };
const source = randomUUID(),
  leadId = randomUUID(),
  opportunityId = randomUUID(),
  assigned = { leadId, opportunityId };
let pool: Pool;
async function connect(who = alex, permission = scope, direct = permission === scope) {
  const client = await registerClient({ client_name: 'Fictional connector', redirect_uris: [callback] });
  const verifier = randomBytes(32).toString('base64url');
  const request = await validateAuthorization({
    client_id: client.client_id,
    redirect_uri: callback,
    response_type: 'code',
    resource,
    scope: permission,
    state: 'test-state',
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  });
  const nonce = await createConsent(request, who, who.user.id);
  const location = new URL(await finishConsent(nonce, who, who.user.id, [permission], true, direct));
  const tokens = await exchange({
    grant_type: 'authorization_code',
    client_id: client.client_id,
    code: location.searchParams.get('code')!,
    redirect_uri: callback,
    code_verifier: verifier,
    resource,
  });
  return tokens.access_token;
}
const workResource = origin + '/api/mcp/sales';
async function rpc(token: string, method: string, params?: unknown, managed = false) {
  const response = await (managed ? salesPost : POST)(
    new Request(managed ? workResource : resource, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + token,
        accept: 'application/json, text/event-stream',
        'content-type': 'application/json',
        'mcp-protocol-version': '2025-03-26',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    }),
  );
  return response.json();
}
async function call(token: string, name: string, args: unknown = {}) {
  const response = await rpc(token, 'tools/call', { name, arguments: args });
  expect(response.result?.isError, JSON.stringify(response)).not.toBe(true);
  expect(response.result?.structuredContent, JSON.stringify(response)).toBeDefined();
  return response.result.structuredContent.data;
}
async function web(input: unknown) {
  const response = await booking(
    new Request(origin + '/api/smart-cards/booking', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }),
  );
  return { http: response.status, ...(await response.json()) };
}
const choose = (slot: { id: string; startsAt: string }) => ({
  ...contact,
  slotId: slot.id,
  startsAt: slot.startsAt,
  idempotencyKey: randomUUID(),
});
async function hours(operation = 'publish', who = alex, cap = '5') {
  const f = new FormData();
  for (const [k, v] of Object.entries({
    operation,
    opens: '09:00',
    closes: '16:00',
    confirmed: 'on',
    cap,
    version: (await alexSettings(owner))!.version,
  }))
    f.set(k, v);
  for (let i = 1; i <= 7; i++) f.append('days', String(i));
  return configureAlex(who, f);
}
async function slots() {
  return (await web({ operation: 'slots', ...listing })).slots;
}
async function pinApple() {
  const { rows } = await pool.query(
    "SELECT id FROM assistant_grants WHERE user_id='austin' ORDER BY created_at DESC LIMIT 1",
  );
  vi.stubEnv('TA_EDITH_MIRROR_GRANT_ID', rows[0].id);
}
function edith() {
  vi.stubEnv('TA_EDITH_FREEBUSY_ENABLED', 'true');
  vi.stubEnv('TA_EDITH_FREEBUSY_ORIGIN', 'https://fictional.example');
  vi.stubEnv('TA_EDITH_FREEBUSY_GRANT', 'x'.repeat(43));
  const fn = vi.fn(async (_url: URL, _options: RequestInit) =>
    Response.json({ status: 'verified', checkedAt: new Date().toISOString(), busy: [] }),
  );
  vi.stubGlobal('fetch', fn);
  return fn;
}
describe.skipIf(!url)('Sales booking with disposable TA calendar', () => {
  beforeAll(async () => {
    const target = new URL(url!);
    if (
      !['localhost', '127.0.0.1'].includes(target.hostname) ||
      target.pathname !== '/ta_booking_test' ||
      target.search ||
      target.hash
    )
      throw Error('Dedicated local ta_booking_test required.');
    vi.stubEnv('DATABASE_URL', url);
    vi.stubEnv('BETTER_AUTH_URL', origin);
    vi.stubEnv('DASHBOARD_AUTH_MODE', 'password');
    vi.stubEnv(
      'DASHBOARD_ALLOWED_EMAILS',
      'owner@example.test,alex@tailoredagents.com,austin@tailoredagents.com',
    );
    vi.stubEnv('BETTER_AUTH_SECRET', 'synthetic-assistant-only-secret-at-least32');
    for (const name of [
      'TA_SALES_BOOKING_ENABLED',
      'TA_SALES_BOOKING_MCP',
      'TA_SALES_EVENTS_MCP',
      'OPERATIONS_ASSISTANT_ENABLED',
      'OPERATIONS_ASSISTANT_WRITES_ENABLED',
      'OPERATIONS_ASSISTANT_DIRECT_ENABLED',
    ])
      vi.stubEnv(name, 'true');
    pool = getDatabasePool();
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
    await pool.query(
      'CREATE TABLE schema_migrations(filename text PRIMARY KEY,applied_at timestamptz DEFAULT now())',
    );
    for (const filename of (await readdir('db/migrations')).filter((x) => x.endsWith('.sql')).sort()) {
      await pool.query(await readFile('db/migrations/' + filename, 'utf8'));
      await pool.query('INSERT INTO schema_migrations(filename) VALUES($1)', [filename]);
    }
    for (const u of [owner, alex, austin, jeffrey]) {
      await pool.query('INSERT INTO "user"(id,name,email) VALUES($1,$2,$3)', [
        u.user.id,
        u.user.name,
        u.user.email,
      ]);
      await pool.query(
        "INSERT INTO workspace_memberships(id,workspace_id,user_id,role,status) VALUES($1,$2,$3,$4,'active')",
        [randomUUID(), workspace, u.user.id, u.role],
      );
      await pool.query(
        `INSERT INTO "session"(id,"userId",token,"expiresAt") VALUES($1,$1,$2,now()+interval '2 days')`,
        [u.user.id, randomUUID()],
      );
    }
    await pool.query(
      "INSERT INTO intelligence_sources(id,workspace_id,url,name,enabled) VALUES($1,$2,'https://example.test/group','Fictional',false)",
      [source, workspace],
    );
    expect(await getCardProfile('alex')).toBeNull();
    expect(
      (await pool.query("SELECT * FROM booking_schedules WHERE profile_slug='alex'")).rows[0],
    ).toMatchObject({
      opens_minute: 540,
      closes_minute: 1020,
      sales_days: [1, 2, 3, 4, 5, 6],
      slot_minutes: 30,
      daily_cap: 16,
    });
  }, 60000);
  beforeEach(async () => {
    vi.stubEnv('TA_EDITH_FREEBUSY_ENABLED', 'false');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => {
        throw Error('Unexpected network call');
      }),
    );
    await pool.query('TRUNCATE leads,request_rate_limits CASCADE');
    await pool.query(
      'UPDATE sales_discovery_policy SET training=false,verified_through=null,jeffrey_user_id=null',
    );
    await pool.query('UPDATE booking_schedules SET generated_through=null');
    await pool.query(
      `INSERT INTO leads(id,workspace_id,submission_id,name,organization,email,phone,owner_user_id,delivery_status) VALUES($1,$2,'synthetic-1','Morgan Example','Example',NULL,$3,'alex','not_configured')`,
      [leadId, workspace, contact.phone],
    );
    await pool.query(
      `INSERT INTO intelligence_opportunities(id,workspace_id,source_id,source_key,post_url,original_text,lead_id,status) VALUES($1,$2,$3,'fixture','https://example.test/post','Private note',$4,'converted')`,
      [opportunityId, workspace, source, leadId],
    );
    await hours();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  async function setHosts(who: DashboardContext, op: string, through = day, version?: string) {
    const form = new FormData();
    form.set('routing', op);
    form.set('confirmed', 'on');
    form.set('through', through);
    form.set('revision', version ?? String((await discoverySettings(who))?.revision));
    await configureDiscovery(who, form);
  }
  async function startTraining() {
    const provider = edith();
    await setHosts(jeffrey, 'verify');
    await setHosts(owner, 'training');
    return provider;
  }
  const routed = (slot: { id: string; startsAt: string; discoveryHost: string }, phone: string) => ({
    ...choose(slot),
    discoveryHost: slot.discoveryHost,
    phone,
    operation: 'book',
  });
  it('requires owner activation, Jeffrey’s own bounded confirmation and fresh checks independent of the TA defaults', async () => {
    expect((await discoverySettings(owner))?.training).toBe(false);
    await expect(setHosts(owner, 'verify')).rejects.toThrow();
    await expect(setHosts(jeffrey, 'verify', '2020-01-01')).rejects.toThrow();
    await expect(setHosts(jeffrey, 'training')).rejects.toThrow();
    await expect(setHosts(alex, 'training')).rejects.toThrow();
    await expect(setHosts(owner, 'training')).rejects.toThrow();
    await setHosts(jeffrey, 'verify');
    await expect(setHosts(owner, 'training')).rejects.toThrow();
    const provider = edith();
    await expect(setHosts(owner, 'training', day, '0')).rejects.toThrow();
    await setHosts(owner, 'training');
    expect((await slots())[0]).toMatchObject({ discoveryHost: 'austin', shadow: 'alex' });
    provider.mockResolvedValue(Response.json({ status: 'unknown' }));
    expect((await slots())[0].discoveryHost).toBe('jeffrey');
    await setHosts(jeffrey, 'withdraw');
    expect(await slots()).toEqual([]);
    await setHosts(owner, 'alex');
    expect((await slots())[0].discoveryHost).toBeUndefined();
  });
  it('balances discovery calls across channels, rejects stale host consent and keeps one internal invitation per booking', async () => {
    await startTraining();
    const t = await connect();
    const [first, stale] = await slots();
    expect(first.discoveryHost).toBe('austin');
    const v = routed(first, '+12025550151');
    expect((await web({ ...v, discoveryHost: undefined })).status).toBe('conflict');
    const booked = await web(v);
    expect(booked).toMatchObject({
      host: 'austin',
      status: 'confirmed',
      shadow: 'alex',
      notificationSent: false,
    });
    expect((await web(v)).bookingId).toBe(booked.bookingId);
    const conflict = await web(routed(stale, '+12025550152'));
    expect(conflict.status).toBe('conflict');
    expect(conflict.alternatives[0].discoveryHost).toBe('jeffrey');
    const [second] = (await call(t, 'sales_availability', listing)).slots;
    const secondInput = { ...choose(second), ...assigned, discoveryHost: second.discoveryHost };
    expect((await call(t, 'sales_book', secondInput)).host).toBe('jeffrey');
    const roster = async () =>
      (
        await pool.query(`SELECT b.host,b.owner_id,l.owner_user_id,b.training,s.profile_slug,s.event_title,s.id
     FROM sales_bookings b JOIN leads l ON b.lead_id=l.id JOIN booking_slots s ON s.shadow_booking_id=b.id ORDER BY b.starts_at`)
      ).rows;
    const rows = await roster();
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.host)).toEqual(['austin', 'jeffrey']);
    for (const r of rows)
      expect(r).toMatchObject({
        training: true,
        owner_id: 'alex',
        owner_user_id: 'alex',
        profile_slug: 'alex',
      });
    expect(JSON.stringify(rows)).not.toContain(contact.phone);
    await expect(changeCalendar(owner, { operation: 'close', id: rows[0].id })).rejects.toThrow();
    expect((await slots())[0].discoveryHost).toBe('austin');
    const entry = await getCalendarEntry(owner, second.id);
    const moveTarget = (
      await pool.query("SELECT id FROM booking_slots WHERE profile_slug='jeffrey' AND starts_at=$1", [
        (await slots())[0].startsAt,
      ])
    ).rows[0];
    await hours('publish', alex, '2');
    expect(await slots()).toEqual([]);
    await bookConsultation(
      owner,
      {
        bookingId: second.id,
        expectedUpdatedAt: entry!.updatedAt,
        profile: 'jeffrey',
        slotId: moveTarget.id,
      },
      true,
    );
    expect((await roster())[1].id).toBe(rows[1].id);
    await changeCalendar(owner, { operation: 'cancel', id: moveTarget.id, contacted: 'on' });
    expect(await roster()).toHaveLength(1);
    expect((await slots())[0].discoveryHost).toBe('jeffrey');
    await setHosts(owner, 'alex');
    expect((await web({ operation: 'status', idempotencyKey: v.idempotencyKey })).host).toBe('austin');
    expect((await slots()).some((s: { startsAt: string }) => s.startsAt === first.startsAt)).toBe(false);
  });
  it('limits host choices to exact shadow and verified intervals without revealing busy times', async () => {
    const provider = await startTraining();
    const [first, second] = await slots();
    provider.mockResolvedValueOnce(
      Response.json({
        status: 'verified',
        checkedAt: new Date().toISOString(),
        busy: [{ start: first.startsAt, end: first.endsAt }],
      }),
    );
    const listed = await web({ operation: 'slots', ...listing, timezone: 'America/Los_Angeles' });
    expect(listed.slots[0]).toMatchObject({ discoveryHost: 'jeffrey', startsAt: first.startsAt });
    expect(listed.slots[1]).toMatchObject({ discoveryHost: 'austin', startsAt: second.startsAt });
    expect(JSON.stringify(listed)).not.toMatch(/checkedAt|busy|calendar_id|@tailoredagents/);
    await pool.query('UPDATE sales_discovery_policy SET verified_through=$1::date-1', [day]);
    provider.mockResolvedValueOnce(Response.json({ status: 'unknown' }));
    expect(await slots()).toEqual([]);
    await pool.query('UPDATE sales_discovery_policy SET verified_through=$1::date', [day]);
    const block = await changeCalendar(owner, {
      operation: 'create_event',
      profile: 'alex',
      title: 'Internal',
      kind: 'busy',
      startsAt: second.startsAt,
      endsAt: second.endsAt,
    });
    expect((await slots()).some((s: { startsAt: string }) => s.startsAt === second.startsAt)).toBe(false);
    await changeCalendar(owner, { operation: 'close', id: block.id });
  });
  it('serializes competing offers and fails closed on stale or late private availability', async () => {
    const provider = await startTraining();
    const [first, second] = await slots();
    const ok = () => Response.json({ status: 'verified', checkedAt: new Date().toISOString(), busy: [] });
    const a = routed(first, '+12025550154'),
      b = routed(second, '+12025550155');
    provider.mockResolvedValueOnce(ok()).mockResolvedValueOnce(Response.json({ status: 'unknown' }));
    expect((await web(a)).status).toBe('manual_review');
    expect((await pool.query('SELECT id FROM sales_bookings')).rowCount).toBe(0);
    provider
      .mockResolvedValueOnce(ok())
      .mockResolvedValueOnce(ok())
      .mockResolvedValueOnce(Response.json({ status: 'unknown' }));
    const race = await Promise.all([web(a), web(b)]);
    expect(race.map((r) => r.status).sort()).toEqual(['conflict', 'pending']);
    expect(
      (await pool.query('SELECT id FROM booking_slots WHERE shadow_booking_id IS NOT NULL')).rowCount,
    ).toBe(1);
    expect((await slots())[0].discoveryHost).toBe('jeffrey');
  });
  describe('owner-approved lasting booking access', () => {
    const grantForm = async (who: DashboardContext, op: string) => {
      const info = await installationState(who);
      const f = new FormData();
      f.set('operation', op);
      f.set('confirmed', 'on');
      f.set('callback', callback);
      if (info?.row) {
        f.set('installation', info.row.id);
        if (info.row.grant_id) f.set('grant', info.row.grant_id);
      }
      await manageSalesInstallation(who, f);
    };
    async function issue(redirect = callback, permission = scope, direct = true) {
      const client = await registerClient({ client_name: 'Fictional Grok', redirect_uris: [redirect] });
      const verifier = randomBytes(32).toString('base64url');
      const request = await validateAuthorization({
        client_id: client.client_id,
        redirect_uri: redirect,
        response_type: 'code',
        resource,
        scope: permission,
        state: 'only-a-test',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
      });
      const nonce = await createConsent(request, alex, alex.user.id);
      const location = new URL(
        await finishConsent(nonce, alex, alex.user.id, [permission], true, direct, true),
      );
      const tokens = await exchange({
        grant_type: 'authorization_code',
        client_id: client.client_id,
        code: location.searchParams.get('code')!,
        redirect_uri: redirect,
        code_verifier: verifier,
        resource,
      });
      return { ...tokens, client_id: client.client_id };
    }
    async function rotate(
      t: { client_id: string; refresh_token: string },
      extra: Record<string, string> = {},
    ) {
      const response = await tokenEndpoint(
        new Request(origin + '/oauth/operations/token', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'refresh_token',
            client_id: t.client_id,
            refresh_token: t.refresh_token,
            resource,
            ...extra,
          }),
        }),
      );
      return response.json();
    }
    beforeEach(async () => {
      vi.stubEnv('TA_SALES_BOOKING_DURABLE', 'true');
      vi.stubEnv('TA_SALES_BOOKING_GROK_REDIRECT', callback);
      await pool.query(
        `INSERT INTO "account"(id,"userId","providerId","accountId",password) VALUES('sales-test-credential','alex','credential','alex','synthetic-local-placeholder')`,
      );
    });
    afterEach(async () => {
      vi.restoreAllMocks();
      vi.stubEnv('TA_SALES_BOOKING_DURABLE', 'false');
      vi.stubEnv('DASHBOARD_AUTH_MODE', 'password');
      await pool.query(
        "DELETE FROM assistant_sales_installations;DELETE FROM mail_dashboard_identities WHERE user_id='alex'; DELETE FROM \"account\" WHERE id='sales-test-credential';UPDATE workspace_memberships SET role='member',status='active' WHERE user_id='alex'",
      );
      await pool.query(
        `INSERT INTO "session"(id,"userId",token,"expiresAt") VALUES('alex','alex',$1,now()+interval '2 days') ON CONFLICT(id) DO UPDATE SET "expiresAt"=EXCLUDED."expiresAt"`,
        [randomUUID()],
      );
    });
    async function managedLink(extra: Record<string, string> = {}, who = alex) {
      const { client_id } = await registerClient({
        client_name: 'Fictional sales',
        redirect_uris: [callback],
      });
      const verifier = randomBytes(32).toString('base64url');
      const request = await validateAuthorization({
        client_id,
        redirect_uri: callback,
        response_type: 'code',
        resource: workResource,
        state: 'fixture',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256',
        ...extra,
      });
      const nonce = await createConsent(request, who, who.user.id);
      const code = new URL(await finishConsent(nonce, who, who.user.id, [], true)).searchParams.get('code');
      const tokens = await exchange({
        grant_type: 'authorization_code',
        client_id,
        resource: workResource,
        code,
        code_verifier: verifier,
        redirect_uri: callback,
      });
      return { ...tokens, client_id };
    }
    async function enableManaged() {
      await pool.query(
        "INSERT INTO assistant_sales_installations(workspace_id,user_id,approved_by,access_scope) VALUES($1,'alex','austin','sales-work:write')",
        [workspace],
      );
      return managedLink();
    }
    const crm = async (token: string, name: string, args: unknown = {}, error = false) => {
      const res = await rpc(token, 'tools/call', { name, arguments: args }, true);
      if (error) {
        expect(res.result?.isError).toBe(true);
        return null;
      }
      expect(res.result?.isError, JSON.stringify(res.result?.content)).not.toBe(true);
      return res.result.structuredContent.data;
    };
    it('links one managed account with an isolated audience, no finance tools and no generic scope', async () => {
      expect((await (await salesMetadata()).json()).scopes_supported).toEqual(['sales-work:write']);
      await expect(managedLink()).rejects.toThrow();
      const old = await connect(alex, mirror);
      const grant = await enableManaged();
      expect(grant.scope).toBe('sales-work:write');
      await expect(managedLink({}, owner)).rejects.toThrow();
      await expect(managedLink({ scope: mirror })).rejects.toThrow();
      await expect(managedLink({ scope: 'sales-work:write', resource })).rejects.toThrow();
      await expect(issue()).rejects.toThrow();
      expect((await rpc(grant.access_token, 'tools/list')).error).toBe('invalid_token');
      expect((await rpc(old, 'tools/list', undefined, true)).error).toBe('invalid_token');
      const names = (await rpc(grant.access_token, 'tools/list', undefined, true)).result.tools.map(
        (x: { name: string }) => x.name,
      );
      expect(names).toHaveLength(13);
      expect(names).toContain('sales_capture_lead');
      expect(names.join(' ')).not.toMatch(/financ|bill|invoice|stripe|send|mail|admin|operation|agreement/);
      expect((await rotate(grant)).error).toBe('invalid_grant');
      expect((await rotate(grant, { resource: workResource, scope: mirror })).error).toBe('invalid_scope');
      const renewed = await rotate(grant, { resource: workResource });
      expect(renewed.scope).toBe(grant.scope);
      vi.stubEnv('TA_SALES_BOOKING_GROK_REDIRECT', 'https://wrong.example/cb');
      expect((await rotate({ ...grant, ...renewed }, { resource: workResource })).error).toBe(
        'invalid_grant',
      );
    });
    it('recognizes original opportunities and adds a phone to an email-only lead with legacy booking disabled', async () => {
      vi.stubEnv('TA_SALES_BOOKING_MCP', 'false');
      try {
        const grant = await enableManaged();
        const t = grant.access_token;
        const result = await crm(t, 'sales_search', { opportunityId });
        expect(result.items[0]).toMatchObject({ leadId, mine: true });
        expect(JSON.stringify(result)).not.toContain('Private note');
        expect((await crm(t, 'sales_search', { query: '202-555-0114' })).items[0].leadId).toBe(leadId);
        await crm(t, 'sales_capture_lead', { name: 'Incomplete', idempotencyKey: randomUUID() }, true);
        const email = 'contact-only@example.test';
        const created = await crm(t, 'sales_capture_lead', { email, idempotencyKey: randomUUID() });
        const target = { leadId: created.leadId };
        const record = await crm(t, 'sales_record', target);
        expect(record).toMatchObject({ email, phone: null });
        const edit = { ...target, revision: record.revision, idempotencyKey: randomUUID() };
        await crm(t, 'sales_update_lead', { ...edit, phone: contact.phone }, true);
        await crm(t, 'sales_update_lead', { ...edit, phone: '+12025550149', name: 'Robin Sample' });
        expect((await crm(t, 'sales_search', { query: email })).items[0]).toMatchObject(target);
        expect(await crm(t, 'sales_record', target)).toMatchObject({ email, phone: '+12025550149' });
        await pool.query(`DELETE FROM "session" WHERE id='alex'`);
        await pool.query(
          "UPDATE assistant_grants SET created_at=now()-interval '45 days' WHERE scopes=ARRAY['sales-work:write']::text[]",
        );
        const renewed = await rotate(grant, { resource: workResource, scope: grant.scope });
        expect(renewed.scope).toBe(grant.scope);
        expect(await crm(renewed.access_token, 'sales_record', target)).toMatchObject({ email });
      } finally {
        vi.stubEnv('TA_SALES_BOOKING_MCP', 'true');
      }
    });
    it('captures one conversation, edits the record and manages notes, follow-ups, handoffs and an agreed meeting', async () => {
      const { access_token: t } = await enableManaged();
      const input = {
        idempotencyKey: randomUUID(),
        name: 'Sample Casey',
        phone: '+12025550181',
        description: 'Interested in automation',
        organization: 'Fictional Sales',
      };
      const [a, b] = await Promise.all([
        crm(t, 'sales_capture_lead', input),
        crm(t, 'sales_capture_lead', input),
      ]);
      expect(a.leadId).toBe(b.leadId);
      expect(a.replayed).not.toBe(b.replayed);
      await crm(t, 'sales_capture_lead', { ...input, phone: '+12025550182' }, true);
      await crm(t, 'sales_capture_lead', { ...input, idempotencyKey: randomUUID() }, true);
      const target = { leadId: a.leadId };
      expect((await crm(t, 'sales_search', { query: 'Casey' })).items[0]).toMatchObject({
        ...target,
        mine: true,
      });
      const record = await crm(t, 'sales_record', target);
      const edit = {
        ...target,
        idempotencyKey: randomUUID(),
        revision: record.revision,
        email: 'casey@example.test',
        stage: 'discovery',
        nextAction: 'Discuss timing',
      };
      await crm(t, 'sales_update_lead', edit);
      await crm(t, 'sales_update_lead', { ...edit, idempotencyKey: randomUUID() }, true);
      for (const kind of ['draft', 'conversation'])
        await crm(t, 'sales_note', {
          ...target,
          idempotencyKey: randomUUID(),
          kind,
          body: 'A fictional summary',
        });
      const dueAt = new Date(Date.now() + 3600000).toISOString();
      const saved = await crm(t, 'sales_follow_up', {
        ...target,
        idempotencyKey: randomUUID(),
        dueAt,
        title: 'Discuss next steps',
      });
      const agenda = await crm(t, 'sales_agenda');
      const task = agenda.items.find((item: { taskId: string }) => item.taskId === saved.objectId);
      expect(task.leadId).toBe(a.leadId);
      await crm(t, 'sales_complete_task', {
        ...target,
        idempotencyKey: randomUUID(),
        revision: task.revision,
        taskId: task.taskId,
        outcome: 'Follow-up completed in fixture',
      });
      const handoff = await crm(t, 'sales_handoff', {
        ...target,
        idempotencyKey: randomUUID(),
        dueAt,
        recipientUserId: 'austin',
        nextAction: 'Review technical fit',
      });
      expect(handoff.notificationSent).toBe(false);
      const v = { ...choose((await slots())[0]), ...target, name: input.name, phone: input.phone };
      await crm(t, 'sales_book', { ...v, consent: false }, true);
      expect((await crm(t, 'sales_book', v)).status).toBe('confirmed');
      const result = await crm(t, 'sales_record', target);
      expect(result).toMatchObject({ stage: 'discovery', email: edit.email });
      expect(result.bookings).toHaveLength(1);
      expect(result.notes).toHaveLength(3);
      expect(JSON.stringify(result)).not.toMatch(/value_cents|commission|invoice|bank|mailbox/);
      expect(
        (await pool.query('SELECT COUNT(*)::int n FROM leads WHERE phone=$1', [input.phone])).rows[0].n,
      ).toBe(1);
      await grantForm(owner, 'pause');
      await crm(t, 'sales_note', { ...target, idempotencyKey: randomUUID(), body: 'blocked' }, true);
      await grantForm(owner, 'resume');
      await pool.query("UPDATE leads SET owner_user_id='owner' WHERE id=$1", [a.leadId]);
      await crm(t, 'sales_record', target, true);
      await crm(t, 'sales_capture_lead', input, true);
      const team = await crm(t, 'sales_search', { query: 'Casey', team: true });
      expect(team.items[0].mine).toBe(false);
      expect(JSON.stringify(team)).not.toContain(input.phone);
    });
    it('requires an owner, a verified exact redirect, direct opt-in and one sales scope', async () => {
      await expect(issue()).rejects.toThrow();
      await expect(grantForm(alex, 'approve')).rejects.toThrow();
      await grantForm(owner, 'approve');
      await expect(issue('https://other.example/callback')).rejects.toThrow();
      await expect(issue(callback, 'operations:read')).rejects.toThrow();
      await expect(issue(callback, events)).rejects.toThrow();
      await expect(issue(callback, scope, false)).rejects.toThrow();
      await expect(connect()).rejects.toThrow();
      await expect(connect(owner, scope)).rejects.toThrow();
      const tokens = await issue();
      expect(tokens.expires_in).toBe(600);
      expect((await rotate(tokens, { scope: 'operations:read' })).error).toBe('invalid_scope');
      expect((await rotate(tokens, { client_id: 'other' })).error).toBe('invalid_grant');
      expect((await rotate(tokens, { resource: 'https://other.example/api' })).error).toBeDefined();
      const grant = (
        await pool.query('SELECT * FROM assistant_grants WHERE client_id=$1', [tokens.client_id])
      ).rows[0];
      expect(grant).toMatchObject({
        session_id: null,
        authority: 'sales_booking',
        scopes: [scope],
        user_id: 'alex',
      });
      await expect(
        pool.query("UPDATE assistant_grants SET scopes=ARRAY['operations:write'] WHERE id=$1", [grant.id]),
      ).rejects.toThrow();
      expect((await rpc(tokens.access_token, 'tools/list')).result.tools).toHaveLength(4);
    });
    it('renews past day 30 without a session, expires the previous access token and books only assigned leads', async () => {
      await grantForm(owner, 'approve');
      const normal = await connect(alex, mirror),
        first = await issue();
      await pool.query(`UPDATE assistant_grants SET created_at=now()-interval '45 days', expires_at=expires_at-interval '45 days' WHERE authority='sales_booking';
       UPDATE assistant_tokens SET created_at=now()-interval '45 days', expires_at=expires_at-interval '45 days' WHERE grant_id IN (SELECT id FROM assistant_grants WHERE authority='sales_booking');
       DELETE FROM "session" WHERE "userId"='alex'`);
      expect((await rpc(normal, 'tools/list')).error).toBe('invalid_token');
      expect((await rpc(first.access_token, 'tools/list')).error).toBe('invalid_token');
      const current = await rotate(first);
      expect(current.expires_in).toBe(600);
      expect(current.refresh_token !== first.refresh_token).toBe(true);
      const v = { ...choose((await slots())[0]), ...assigned };
      expect((await call(current.access_token, 'sales_book', { ...v, leadId: randomUUID() })).status).toBe(
        'manual_review',
      );
      expect((await call(current.access_token, 'sales_book', v)).status).toBe('confirmed');
      expect(
        (await pool.query("SELECT 1 FROM assistant_activity WHERE tool='sales_access:rotated'")).rowCount,
      ).toBeGreaterThan(0);
    });
    it('revokes a replayed token family after a lost response and keeps a replacement independent', async () => {
      await grantForm(owner, 'approve');
      const original = await issue();
      const lost = await rotate(original);
      expect((await rpc(original.access_token, 'tools/list')).error).toBe('invalid_token');
      expect((await rotate(original)).error).toBe('invalid_grant');
      expect((await rotate({ ...original, ...lost })).error).toBe('invalid_grant');
      expect((await rpc(lost.access_token, 'tools/list')).error).toBe('invalid_token');
      const reconnected = await issue();
      const newer = await issue();
      expect((await rotate(reconnected)).error).toBe('invalid_grant');
      expect((await rpc(newer.access_token, 'tools/list')).result.tools.length).toBe(4);
      const response = await revokeEndpoint(
        new Request(origin + '/oauth/operations/revoke', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: newer.refresh_token, client_id: newer.client_id }),
        }),
      );
      expect(response.ok).toBe(true);
      expect((await rotate(newer)).error).toBe('invalid_grant');
    });
    it('respects both owners of the pause controls, identity rotation and permanent revocation', async () => {
      await grantForm(owner, 'approve');
      const grant = await issue();
      await grantForm(owner, 'pause');
      await grantForm(alex, 'resume');
      expect((await call(grant.access_token, 'sales_availability', listing)).canBook).toBe(false);
      expect(
        (await rpc(grant.access_token, 'tools/call', { name: 'sales_booking_link', arguments: assigned }))
          .result.isError,
      ).toBe(true);
      await grantForm(owner, 'resume');
      await grantForm(alex, 'pause');
      expect((await call(grant.access_token, 'sales_availability', listing)).canBook).toBe(false);
      await grantForm(alex, 'resume');
      expect((await call(grant.access_token, 'sales_availability', listing)).canBook).toBe(true);
      vi.stubEnv('TA_SALES_BOOKING_DURABLE', 'false');
      expect((await rotate(grant)).error).toBe('access_denied');
      vi.stubEnv('TA_SALES_BOOKING_DURABLE', 'true');
      await pool.query(`UPDATE "account" SET password='rotated-example' WHERE "userId"='alex'`);
      expect((await rotate(grant)).error).toBe('invalid_grant');
      const next = await issue();
      await grantForm(alex, 'revoke');
      expect((await rotate(next)).error).toBe('invalid_grant');
      await expect(issue()).rejects.toThrow();
    });
    it('binds approval to the original owner, Alex and workspace and audits disconnects', async () => {
      await grantForm(owner, 'approve');
      const old = await issue();
      await expect(
        grantForm({ ...alex, workspace: { ...alex.workspace, id: randomUUID() } }, 'pause'),
      ).rejects.toThrow();
      await pool.query("UPDATE workspace_memberships SET role='admin' WHERE user_id='owner'");
      await pool.query("UPDATE workspace_memberships SET role='owner' WHERE user_id='owner'");
      expect((await rotate(old)).error).toBe('invalid_grant');
      await expect(issue()).rejects.toThrow();
      await grantForm(owner, 'approve');
      const replaced = await issue();
      await pool.query(
        `UPDATE "user" SET email='changed@example.test' WHERE id='alex'; UPDATE "user" SET email='alex@tailoredagents.com' WHERE id='alex'`,
      );
      expect((await rotate(replaced)).error).toBe('invalid_grant');
      expect(
        (
          await pool.query(
            "SELECT 1 FROM assistant_activity a JOIN assistant_grants g ON a.grant_id=g.id WHERE g.client_id=$1 AND a.tool='sales_access:revoked'",
            [replaced.client_id],
          )
        ).rowCount,
      ).toBe(1);
      await grantForm(owner, 'approve');
      const active = await issue();
      await grantForm(alex, 'revoke');
      expect((await rotate(active)).error).toBe('invalid_grant');
      expect(
        (
          await pool.query(
            "SELECT 1 FROM audit_logs WHERE action='sales_installation.revoke' AND actor_user_id='alex'",
          )
        ).rowCount,
      ).toBeGreaterThan(0);
    });
    it('invalidates grants even after role or membership is restored', async () => {
      for (const update of ["role='viewer'", "status='suspended'"]) {
        await grantForm(owner, 'approve');
        const grant = await issue();
        await pool.query('UPDATE workspace_memberships SET ' + update + " WHERE user_id='alex'");
        await pool.query(
          "UPDATE workspace_memberships SET role='member',status='active' WHERE user_id='alex'",
        );
        expect((await rotate(grant)).error).toBe('invalid_grant');
      }
    });
    it('checks the current Mail binding without reusable Mail credentials and fails closed during an outage', async () => {
      await grantForm(owner, 'approve');
      const mailId = randomUUID();
      await pool.query("INSERT INTO mail_dashboard_identities(mail_user_id,user_id) VALUES($1,'alex')", [
        mailId,
      ]);
      vi.stubEnv('DASHBOARD_AUTH_MODE', 'mail');
      const bridge = 'http://127.0.0.1:3462/api/dashboard-auth';
      vi.stubEnv('MAIL_AUTH_URL', bridge);
      vi.stubEnv('MAIL_AUTH_SECRET', randomBytes(32).toString('hex'));
      const identity = {
        user: { id: mailId, name: 'Fictional Member', email: alex.user.email, isAdmin: false },
        expiresAt: new Date(Date.now() + 3600000).toISOString(),
      };
      const token = randomBytes(32).toString('hex');
      await saveMailDashboardSession('alex', { ...identity, token });
      let online = true,
        generation = 'a'.repeat(48),
        inspections = 0;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string, options: RequestInit) => {
          expect(url).toBe(bridge);
          if (!online) throw Error('simulated provider outage');
          const body = JSON.parse(String(options.body));
          if (body.action === 'inspect' && body.token === token) {
            inspections++;
            return Response.json(identity);
          }
          expect(body).toEqual({ action: 'sales_booking_identity' });
          return Response.json({ id: mailId, generation });
        }),
      );
      const grant = await issue();
      await pool.query(`DELETE FROM "session" WHERE id='alex'`);
      online = false;
      expect((await rotate(grant)).error).toBe('temporarily_unavailable');
      online = true;
      const refreshed = await rotate(grant);
      expect(refreshed.expires_in).toBe(600);
      expect(inspections).toBe(1);
      generation = 'b'.repeat(48);
      expect((await rotate({ ...grant, ...refreshed })).error).toBe('invalid_grant');
      expect(
        (await pool.query('SELECT revoked_at FROM assistant_grants WHERE client_id=$1', [grant.client_id]))
          .rows[0].revoked_at,
      ).toBeTruthy();
    });
  });
  afterAll(async () => {
    await pool?.end();
    vi.unstubAllEnvs();
  });
  it('gates the draft, publication, binding and vCard', async () => {
    await hours('hide', owner);
    expect(await resolveCard('alex-personal')).toBeNull();
    await expect(hours('publish', austin)).resolves.toBeUndefined();
    await expect(hours('publish', person('stranger', 'admin'))).rejects.toThrow();
    const profile = await getCardProfile('alex');
    expect(profile).toMatchObject({ email: alex.user.email, phone: '', display_name: 'Alex Stanton' });
    expect(vcard(profile!)).not.toContain('TEL;');
    expect((await resolveCard('alex-personal'))?.profile_slug).toBe('alex');
    await hours('save');
    expect(await getCardProfile('alex')).toBeNull();
    expect((await web({ operation: 'slots', ...listing })).http).toBe(403);
  });
  it('discovers Streamable HTTP, limits tools to individual consent and enforces revocation', async () => {
    expect((await (await metadata()).json()).resource).toBe(resource);
    expect((await (await issuer()).json()).code_challenge_methods_supported).toEqual(['S256']);
    await expect(connect(owner)).rejects.toThrow();
    await expect(connect(alex, scope + ' operations:read')).rejects.toThrow();
    expect(() =>
      salesIdentity({ ...alex, workspace: { ...alex.workspace, id: randomUUID() } }, [scope]),
    ).toThrow();
    const token = await connect(alex, scope, false);
    expect(
      (
        await rpc(token, 'initialize', {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'synthetic', version: '1' },
        })
      ).result.serverInfo.name,
    ).toContain('Scheduling');
    expect((await rpc(token, 'tools/list')).result.tools.map((t: { name: string }) => t.name)).toEqual([
      'sales_availability',
      'sales_booking_link',
      'sales_book',
      'sales_booking_status',
    ]);
    expect((await call(token, 'sales_availability', listing)).canBook).toBe(false);
    expect(
      (await rpc(token, 'tools/call', { name: 'sales_booking_link', arguments: assigned })).result.isError,
    ).toBe(true);
    await pool.query("UPDATE assistant_grants SET revoked_at=now() WHERE user_id='alex'");
    expect((await rpc(token, 'tools/list')).error).toBe('invalid_token');
  });
  it('serializes a real public vs MCP race and rejects stale times with alternatives', async () => {
    const token = await connect(),
      available = await call(token, 'sales_availability', listing);
    const v = choose(available.slots[0]);
    const [a, b] = await Promise.all([
      web({ ...v, operation: 'book', phone: '+12025550117' }),
      call(token, 'sales_book', { ...v, ...assigned }),
    ]);
    expect([a.status, b.status].sort()).toEqual(['confirmed', 'conflict']);
    expect((a.status === 'conflict' ? a : b).alternatives.length).toBeGreaterThan(0);
    expect((await pool.query("SELECT * FROM booking_slots WHERE status='booked'")).rowCount).toBe(1);
    expect((await pool.query('SELECT * FROM leads')).rowCount).toBe(a.status === 'confirmed' ? 2 : 1);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('reconciles lost acknowledgements and preserves the original opportunity with a scoped link', async () => {
    const token = await connect(),
      available = await slots();
    const made = await call(token, 'sales_booking_link', assigned);
    expect(made.bookingUrl).not.toContain(leadId);
    const invite = made.bookingUrl.split('#invite=')[1];
    const v = { operation: 'book', ...choose(available[0]), invite };
    expect((await web({ ...v, consent: false })).http).toBe(400);
    expect((await web({ ...v, leadId })).http).toBe(400);
    expect((await web({ ...v, host: 'austin' })).http).toBe(400);
    expect((await web({ ...v, phone: '+12025550112' })).status).toBe('manual_review');
    expect((await web({ ...v, invite: undefined })).status).toBe('manual_review');
    await web(v); // drop the response
    const check = await web({ operation: 'status', idempotencyKey: v.idempotencyKey });
    expect(check.status).toBe('confirmed');
    expect((await web(v)).bookingId).toBe(check.bookingId);
    expect((await web({ ...v, name: 'Someone else' })).status).toBe('key_conflict');
    expect((await web({ ...v, ...choose(available[1]) })).status).toBe('manual_review');
    expect((await call(token, 'sales_booking_status', { idempotencyKey: v.idempotencyKey })).status).toBe(
      'unknown',
    );
    expect((await pool.query('SELECT * FROM leads')).rowCount).toBe(1);
    expect(
      (
        await pool.query(
          "SELECT * FROM intelligence_sales_events WHERE opportunity_id=$1 AND kind='booked'",
          [opportunityId],
        )
      ).rowCount,
    ).toBe(1);
  });
  it('requires the correct owner, exact agreement, original ID and role, including after a transfer', async () => {
    const token = await connect(),
      times = await slots(),
      v = { ...choose(times[0]), ...assigned };
    expect((await call(token, 'sales_book', { ...v, opportunityId: randomUUID() })).status).toBe(
      'manual_review',
    );
    expect((await call(token, 'sales_book', { ...v, startsAt: times[1].startsAt })).status).toBe('conflict');
    expect(
      (await rpc(token, 'tools/call', { name: 'sales_book', arguments: { ...v, consent: false } })).result
        .isError,
    ).toBe(true);
    const first = await call(token, 'sales_book', v);
    expect(first.status).toBe('confirmed');
    expect((await call(token, 'sales_book', v)).bookingId).toBe(first.bookingId);
    expect((await call(token, 'sales_book', { ...v, name: 'Changed' })).status).toBe('key_conflict');
    await pool.query("UPDATE leads SET owner_user_id='owner'");
    expect((await call(token, 'sales_booking_status', { idempotencyKey: v.idempotencyKey })).status).toBe(
      'unknown',
    );
    expect((await call(token, 'sales_book', { ...v, ...choose(times[2]) })).status).toBe('manual_review');
    await pool.query("UPDATE workspace_memberships SET role='viewer' WHERE user_id='alex'");
    try {
      expect((await rpc(token, 'tools/list')).error).toBe('access_denied');
      expect((await web({ operation: 'slots', ...listing })).http).toBe(403);
    } finally {
      await pool.query("UPDATE workspace_memberships SET role='member' WHERE user_id='alex'");
    }
  });
  it('applies the daily cap and Eastern hours around DST in the visitor zone', async () => {
    await hours('publish', alex, '1');
    const times = await slots();
    expect(times.length).toBe(14);
    expect((await web({ operation: 'book', ...choose(times[0]), phone: '+12025550113' })).status).toBe(
      'confirmed',
    );
    expect(await slots()).toEqual([]);
    const converted =
      await pool.query(`SELECT ((d::date+make_interval(mins=>opens_minute)) AT TIME ZONE 'America/New_York') AS instant
   FROM booking_schedules CROSS JOIN unnest(ARRAY['2027-03-13','2027-03-14','2027-11-06','2027-11-07']) d WHERE profile_slug='alex' ORDER BY d`);
    expect(converted.rows.map((r) => r.instant.getUTCHours())).toEqual([14, 13, 13, 14]);
  });
  it('fails closed for disabled, stale, malformed, oversized and newly busy technical times', async () => {
    const token = await connect(),
      technical = { ...listing, host: 'austin' };
    expect((await call(token, 'sales_availability', technical)).status).toBe('manual_review');
    const provider = edith();
    const available = await call(token, 'sales_availability', technical);
    const first = available.slots[0];
    expect(Object.keys(JSON.parse(String(provider.mock.calls[0][1].body)))).toEqual(['start', 'end']);
    expect(
      await verifiedTechnicalSlots([
        { ...first, endsAt: new Date(Date.parse(first.startsAt) + 8 * 86400000).toISOString() },
      ]),
    ).toBeNull();
    expect(provider).toHaveBeenCalledTimes(1);
    const v = { ...choose(first), ...assigned, host: 'austin' };
    for (const data of [
      { status: 'unknown' },
      { status: 'verified', checkedAt: new Date(Date.now() + 60000).toISOString(), busy: [] },
      { status: 'verified', checkedAt: new Date(Date.now() - 16000).toISOString(), busy: [] },
      { status: 'verified', checkedAt: new Date().toISOString(), busy: [], title: 'private' },
    ]) {
      provider.mockResolvedValueOnce(Response.json(data));
      expect((await call(token, 'sales_book', v)).status).toBe('manual_review');
    }
    provider.mockResolvedValueOnce(
      Response.json({
        status: 'verified',
        checkedAt: new Date().toISOString(),
        busy: [{ start: first.startsAt, end: first.endsAt }],
      }),
    );
    expect((await call(token, 'sales_book', v)).status).toBe('conflict');
    expect((await pool.query('SELECT * FROM sales_bookings')).rowCount).toBe(0);
    provider
      .mockResolvedValueOnce(
        Response.json({ status: 'verified', checkedAt: new Date().toISOString(), busy: [] }),
      )
      .mockResolvedValueOnce(Response.json({ status: 'unknown' }));
    expect((await call(token, 'sales_book', v)).status).toBe('pending');
    const apple = await connect(austin, mirror);
    await pinApple();
    const calendar = await call(apple, 'list_calendar_events');
    expect(calendar.slots.filter((s: { bookingId?: string }) => s.bookingId)).toEqual([]);
  });
  it('keeps a verified Austin booking identity across a move and explicit cancellation', async () => {
    const provider = edith(),
      token = await connect(),
      apple = await connect(austin, mirror);
    await pinApple();
    const times = (await call(token, 'sales_availability', { ...listing, host: 'austin' })).slots;
    const [initial, target] = times;
    const saved = await call(token, 'sales_book', { ...choose(initial), ...assigned, host: 'austin' });
    const snapshot = async () =>
      (await call(apple, 'list_calendar_events')).slots.filter(
        (s: { bookingId?: string }) => s.bookingId === saved.bookingId,
      );
    const [original] = await snapshot();
    const previous = await getCalendarEntry(owner, initial.id);
    const move = {
      bookingId: initial.id,
      expectedUpdatedAt: previous?.updatedAt,
      slotId: target.id,
      profile: 'austin',
    };
    provider.mockResolvedValueOnce(Response.json({ status: 'unknown' }));
    await expect(bookConsultation(owner, move, true)).rejects.toThrow();
    expect(await snapshot()).toEqual([original]);
    await bookConsultation(owner, move, true);
    const [moved] = await snapshot();
    expect(moved).toMatchObject({ status: 'booked', startsAt: target.startsAt, id: target.id });
    expect(Date.parse(moved.updatedAt)).toBeGreaterThan(Date.parse(original.updatedAt));
    await changeCalendar(owner, { operation: 'cancel', id: target.id, contacted: 'on' });
    const [cancelled] = await snapshot();
    expect(cancelled).toMatchObject({
      status: 'cancelled',
      startsAt: target.startsAt,
      endsAt: target.endsAt,
      profile: 'austin',
    });
    expect(Date.parse(cancelled.updatedAt)).toBeGreaterThan(Date.parse(moved.updatedAt));
    expect(await snapshot()).toEqual([cancelled]);
  });
  it('removes expired or reassigned links and enforces the real consent boundaries', async () => {
    const token = await connect();
    const link = async () =>
      (await call(token, 'sales_booking_link', assigned)).bookingUrl.split('#invite=')[1];
    const input = { operation: 'book', ...choose((await slots())[0]), invite: await link() };
    await pool.query("UPDATE sales_booking_links SET expires_at=now()-interval '1 hour'");
    expect((await web(input)).status).toBe('manual_review');
    input.invite = await link();
    await pool.query("UPDATE leads SET owner_user_id='owner'");
    expect((await web(input)).status).toBe('manual_review');
    expect((await pool.query('SELECT * FROM sales_bookings')).rowCount).toBe(0);
    expect((await web({ ...input, timezone: 'EST' })).http).toBe(400);
    const response = await booking(
      new Request(origin + '/api/smart-cards/booking', {
        method: 'POST',
        headers: { origin: 'https://untrusted.example', 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }),
    );
    expect(response.status).toBe(403);
  });
  it('checks activation, a blocked slot, minimum notice, visitor-local date and actual recurring DST', async () => {
    const first = (await slots())[0];
    const blocked = await changeCalendar(owner, {
      operation: 'publish',
      mode: 'blocked',
      profile: 'alex',
      startsAt: first.startsAt,
      minutes: 30,
    });
    expect(blocked.id).toBeTruthy();
    expect((await web({ ...choose(first), operation: 'book', phone: '+12025550116' })).status).toBe(
      'conflict',
    );
    const tokyo = await web({ operation: 'slots', ...listing, timezone: 'Asia/Tokyo' });
    expect(tokyo.slots.length).toBeGreaterThan(0);
    for (const item of tokyo.slots)
      expect(
        new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo' }).format(new Date(item.startsAt)),
      ).toBe(day);
    const today = await web({ operation: 'slots', host: 'alex', timezone });
    for (const item of today.slots) expect(Date.parse(item.startsAt)).toBeGreaterThan(Date.now() + 7199000);
    const rows = await pool.query(
      "SELECT starts_at, ends_at FROM booking_slots WHERE profile_slug='alex' AND recurring ORDER BY starts_at",
    );
    expect(rows.rows.length).toBeGreaterThan(1200);
    for (const item of rows.rows) expect(item.ends_at.getTime() - item.starts_at.getTime()).toBe(1800000);
    vi.stubEnv('TA_SALES_BOOKING_ENABLED', 'false');
    try {
      expect(await getCardProfile('alex')).toBeNull();
      expect((await web({ operation: 'slots', ...listing })).http).toBe(503);
    } finally {
      vi.stubEnv('TA_SALES_BOOKING_ENABLED', 'true');
    }
  });
  it('replays privately with immutable IDs and redacts the new host from mirror cancellations', async () => {
    edith();
    const token = await connect(),
      read = await connect(alex, events),
      apple = await connect(austin, mirror);
    const first = (await call(token, 'sales_availability', { ...listing, host: 'austin' })).slots[0];
    const v = { ...choose(first), ...assigned, host: 'austin' };
    const saved = await call(token, 'sales_book', v);
    expect(saved.status).toBe('confirmed');
    expect((await call(apple, 'whoami')).scopes).toEqual(['operations:read']);
    expect(JSON.stringify(await call(apple, 'list_calendar_events'))).not.toContain(saved.bookingId);
    await pinApple();
    const original = await call(apple, 'list_calendar_events');
    expect(original.truncated).toBe(false);
    expect(original.tasks).toEqual([]);
    expect(original.profiles.filter((s: { slug: string }) => s.slug === 'austin')).toHaveLength(1);
    const originalCopy = original.slots.find((s: { bookingId?: string }) => s.bookingId === saved.bookingId);
    expect(originalCopy).toMatchObject({
      leadId: null,
      name: null,
      phone: null,
      profile: 'austin',
      kind: 'consultation',
      status: 'booked',
      startsAt: first.startsAt,
      isBlock: false,
    });
    const initial = await call(read, 'sales_booking_events');
    expect(initial.events.map((e: { kind: string }) => e.kind)).toEqual(['pending', 'booked']);
    expect(await call(read, 'sales_booking_events')).toEqual(initial);
    const next = (await slots())[2],
      entry = await getCalendarEntry(owner, first.id);
    await bookConsultation(
      owner,
      { bookingId: first.id, expectedUpdatedAt: entry?.updatedAt, slotId: next.id, profile: 'alex' },
      true,
    );
    await changeCalendar(owner, { operation: 'cancel', id: next.id, contacted: 'on' });
    await pool.query("UPDATE leads SET status='lost'");
    const later = await call(read, 'sales_booking_events', { after: initial.next });
    expect(later.events.map((e: { kind: string }) => e.kind)).toEqual(['rescheduled', 'cancelled', 'closed']);
    for (const e of later.events) expect(e).toMatchObject({ bookingId: saved.bookingId, opportunityId });
    const sync = await call(apple, 'list_calendar_events');
    const changes = sync.slots.filter((s: { bookingId?: string }) => s.bookingId);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      startsAt: first.startsAt,
      endsAt: first.endsAt,
      bookingId: saved.bookingId,
      profile: 'austin',
      status: 'cancelled',
    });
    expect(Date.parse(changes[0].updatedAt)).toBeGreaterThan(Date.parse(originalCopy.updatedAt));
    for (const privateData of [leadId, opportunityId, 'alex', contact.phone, contact.name, 'Private note'])
      expect(JSON.stringify(changes)).not.toContain(privateData);
    expect((await call(token, 'sales_booking_status', { idempotencyKey: v.idempotencyKey })).status).toBe(
      'cancelled',
    );
    await pool.query("UPDATE leads SET owner_user_id='owner'");
    expect((await call(read, 'sales_booking_events')).events).toEqual([]);
  });
});
