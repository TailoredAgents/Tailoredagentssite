import { test, expect } from '@playwright/test';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { hashPassword } from 'better-auth/crypto';

test('owner approval, Alex opt-in, offline refresh and dashboard disconnect', async ({
  browser,
  request,
  baseURL,
}) => {
  const target = new URL(process.env.TA_BOOKING_TEST!);
  if (
    target.hostname !== '127.0.0.1' ||
    target.pathname !== '/ta_booking_test' ||
    target.search ||
    target.hash ||
    baseURL !== 'http://127.0.0.1:3462'
  )
    throw Error('Local booking fixture only');
  const db = new Pool({ connectionString: target.href });
  const password = randomBytes(32).toString('base64url');
  const callback = 'https://sales-connector.example/callback';
  const resource = baseURL + '/api/mcp/operations';
  const signIn = async (email: string) => {
    const context = await browser.newContext();
    await context.route('**/*', async (route) => {
      const url = route.request().url();
      if (url.startsWith(callback + '?'))
        return route.fulfill({ body: 'Example success', contentType: 'text/plain' });
      if (new URL(url).origin !== baseURL) return route.abort();
      return route.continue();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    await page.goto(baseURL + '/sign-in');
    await page.getByLabel('Team email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    return page;
  };
  const accounts: string[] = [];
  try {
    for (const id of ['owner', 'alex', 'jeffrey']) {
      const credential = randomUUID();
      await db.query(
        `INSERT INTO account(id,"accountId","providerId","userId",password) VALUES($1,$2,'credential',$2,$3)`,
        [credential, id, await hashPassword(password)],
      );
      accounts.push(credential);
    }
    const owner = await signIn('owner@example.test');
    await owner.goto(baseURL + '/dashboard/assistant?view=settings');
    const panel = owner.locator('section[aria-labelledby="sales-connection"]');
    await panel.getByRole('checkbox').check();
    await panel.getByRole('button', { name: 'Approve Alex’s booking connector' }).click();
    await expect(panel).toContainText('Waiting for Alex');
    const registration = await request.post(baseURL + '/oauth/operations/register', {
      data: { client_name: 'Fictional connector', redirect_uris: [callback] },
    });
    expect(registration.status()).toBe(201);
    const { client_id } = await registration.json();
    const verifier = randomBytes(32).toString('base64url');
    const q = new URLSearchParams({
      client_id,
      redirect_uri: callback,
      response_type: 'code',
      resource,
      scope: 'operations:read',
      state: 'fixture',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    });
    const page = await signIn('alex@tailoredagents.com');
    await page.goto(baseURL + '/oauth/operations/authorize?' + q);
    await expect(page.getByRole('heading', { name: 'Booking connection unavailable' })).toBeVisible();
    q.delete('scope');
    await page.goto(baseURL + '/oauth/operations/authorize?' + q);
    await expect(page.locator('input[name^="scope:"]')).toHaveCount(1);
    const ongoing = page.getByRole('checkbox', { name: /Stay connected after I sign out/ });
    await expect(ongoing).not.toBeChecked();
    await expect(page.locator('input[name="scope:sales-booking:write"]')).not.toBeChecked();
    await expect(page.locator('input[name="directActions"]')).not.toBeChecked();
    await page.locator('input[name="scope:sales-booking:write"]').check();
    await page.locator('input[name="directActions"]').check();
    await page.getByRole('button', { name: 'Allow selected access' }).click();
    await expect(ongoing).toBeVisible();
    await ongoing.check();
    await page.getByRole('button', { name: 'Allow selected access' }).click();
    await page.waitForURL((url) => url.origin === 'https://sales-connector.example');
    const code = new URL(page.url()).searchParams.get('code');
    if (!code) throw Error('Expected a local authorization response.');
    await owner.reload();
    await expect(panel).toContainText('Waiting for Grok to finish connecting');
    const response = await request.post(baseURL + '/oauth/operations/token', {
      form: {
        client_id,
        resource,
        grant_type: 'authorization_code',
        redirect_uri: callback,
        code_verifier: verifier,
        code,
      },
    });
    expect(response.status()).toBe(200);
    const tokens = await response.json();
    await page.goto(baseURL + '/dashboard/assistant?view=settings');
    await expect(page.locator('section[aria-labelledby="sales-connection"]')).toContainText(
      'Connected until revoked',
    );
    await page.context().close();
    await db.query(`DELETE FROM "session" WHERE "userId"='alex' AND id<>'alex'`);
    const refresh = async (token: string) =>
      request.post(baseURL + '/oauth/operations/token', {
        form: { grant_type: 'refresh_token', client_id, resource, refresh_token: token },
      });
    const refreshed = await refresh(tokens.refresh_token);
    expect(refreshed.status()).toBe(200);
    const current = await refreshed.json();
    expect(current.scope).toBe('sales-booking:write');
    expect(current.expires_in).toBe(600);
    await owner.reload();
    await panel.getByRole('button', { name: 'Pause booking writes' }).click();
    await expect(panel).toContainText('Administrator paused');
    await panel.getByRole('button', { name: 'Disconnect booking access' }).click();
    await expect(panel.getByRole('button', { name: 'Approve Alex’s booking connector' })).toBeVisible();
    expect((await refresh(current.refresh_token)).status()).toBe(401);
    // The operator can provision the sales role without creating a grant. Link once, without a permission form.
    const sales = baseURL + '/api/mcp/sales';
    q.set('resource', sales);
    const employee = await signIn('alex@tailoredagents.com');
    await employee.setViewportSize({ width: 390, height: 844 });
    await employee.goto(baseURL + '/oauth/operations/authorize?' + q);
    await expect(employee.getByRole('heading', { name: 'Sales connection pending' })).toBeVisible();
    await expect(employee.getByText(/Requested callback/)).toContainText(callback);
    await expect(employee.locator('form')).toHaveCount(0);
    await db.query(
      "INSERT INTO assistant_sales_installations(workspace_id,user_id,approved_by,access_scope) SELECT workspace_id,user_id,'austin','sales-work:write' FROM workspace_memberships WHERE user_id='alex'",
    );
    await employee.reload();
    await expect(employee.getByRole('heading', { name: 'Link your Grok work account' })).toBeVisible();
    await expect(employee.getByRole('checkbox')).toHaveCount(0);
    expect(await employee.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await employee.getByRole('button', { name: 'Link my Grok account' }).click();
    await employee.waitForURL((url) => url.origin === 'https://sales-connector.example');
    const linked = new URL(employee.url()).searchParams.get('code');
    if (!linked) throw Error('Expected sales link');
    const work = await request.post(baseURL + '/oauth/operations/token', {
      form: {
        client_id,
        resource: sales,
        grant_type: 'authorization_code',
        redirect_uri: callback,
        code_verifier: verifier,
        code: linked,
      },
    });
    expect(work.status()).toBe(200);
    const workTokens = await work.json();
    expect(workTokens.scope).toBe('sales-work:write');
    const tools = await request.post(sales, {
      headers: {
        authorization: 'Bearer ' + workTokens.access_token,
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2025-03-26',
      },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/list' },
    });
    expect((await tools.json()).result.tools).toHaveLength(13);
    await employee.goto(baseURL + '/dashboard/assistant?view=settings');
    const salesPanel = employee.locator('section[aria-labelledby="sales-connection"]');
    await expect(salesPanel).toContainText('Connected until revoked');
    await expect(salesPanel).toContainText(sales);
    await salesPanel.getByRole('button', { name: 'Pause sales changes' }).click();
    await expect(salesPanel).toContainText('Alex paused writes');
    await owner.reload();
    await panel.getByRole('button', { name: 'Disconnect sales access' }).click();
    await expect(panel.getByRole('button', { name: 'Approve Alex’s booking connector' })).toBeVisible();
    await owner.goto(baseURL + '/dashboard/smart-cards');
    await owner.getByText('Calendar checks and host assignment').click();
    await expect(owner.getByRole('button', { name: /Split new calls/ })).toBeDisabled();
    const jeffrey = await signIn('jeffrey@tailoredagents.com');
    await jeffrey.setViewportSize({ width: 390, height: 844 });
    await jeffrey.goto(baseURL + '/dashboard/smart-cards');
    await jeffrey.getByText('Calendar checks and host assignment').click();
    await jeffrey
      .getByLabel(/Verified through/)
      .fill(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
    await jeffrey.getByLabel(/checked my Tailored Agents calendar/).check();
    await jeffrey.getByRole('button', { name: 'Confirm my calendar' }).click();
    await expect(jeffrey.getByText(/Team calendar verified through/)).toBeVisible();
    // Simulate an enabled installation when Austin's external calendar is offline.
    await db.query(
      'UPDATE sales_discovery_policy SET training=true,revision=revision+1 WHERE verified_through IS NOT NULL',
    );
    for (const [page, phone] of [
      [owner, '+12025550131'],
      [jeffrey, '+12025550132'],
    ] as const) {
      await page.goto(baseURL + '/book/alex');
      const slot = page.getByRole('button', { name: /Jeffrey/ }).first();
      await expect(slot).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      await slot.click();
      await page.getByLabel('Your name').fill('Sample Visitor');
      await page.getByLabel('Phone number').fill(phone);
      await page.getByLabel(/call from Jeffrey.*Alex joining as an observer/).check();
      await page.getByRole('button', { name: 'Confirm call' }).click();
      await expect(page.getByText(/Jeffrey will call.*Alex is invited/)).toBeVisible();
    }
    await owner.goto(baseURL + '/dashboard/smart-cards');
    await owner.getByText('Calendar checks and host assignment').click();
    await owner.getByRole('button', { name: 'Make Alex primary' }).click();
    await expect(owner.getByText('Alex leads discovery calls.')).toBeVisible();
    await jeffrey.context().close();
    await employee.context().close();
    await owner.context().close();
  } finally {
    await db.query(
      'UPDATE sales_discovery_policy SET training=false,verified_through=null,jeffrey_user_id=null',
    );
    await db.query("DELETE FROM assistant_sales_installations WHERE user_id='alex'");
    await db.query('DELETE FROM account WHERE id=ANY($1::text[])', [accounts]);
    await db.end();
  }
});
