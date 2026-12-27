import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';

test('Vision team handoff returns to the sender after manual completion', async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(180000);
  const connectionString =
    process.env.REPORTING_TEST_DATABASE_URL ?? 'postgresql://ta_test@127.0.0.1:55432/ta_reporting_browser_test';
  const url = new URL(connectionString);
  if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.pathname !== '/ta_reporting_browser_test')
    throw Error('Use disposable fixtures');
  const db = new Pool({ connectionString });
  const summary = 'Check Dayton availability · ' + info.project.name;
  const recipient = await browser.newContext({ baseURL, viewport: page.viewportSize() }),
    third = await browser.newContext({ baseURL, viewport: page.viewportSize() });
  async function login(p: Page, name: string) {
    await p.goto('/sign-in');
    await p.getByLabel('Team email').fill(name + '@example.test');
    await p.getByLabel('Password', { exact: true }).fill('Reporting-test-password-2026');
    await p.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(p).toHaveURL(/\/dashboard$/, { timeout: 45000 });
  }
  async function myWork(p: Page) {
    await p.goto('/dashboard/assistant');
    const chat = p.getByRole('region', { name: 'Employee assistant' });
    await chat.getByLabel('Assistant options').click();
    await chat.getByRole('button', { name: /My work/ }).click();
    return p.getByRole('region', { name: 'Team handoffs' }).getByRole('article').filter({ hasText: summary });
  }
  try {
    for (const name of ['sender', 'receiver', 'peer']) {
      const id = 'phase-two-' + name;
      const created = await db.query(
        'INSERT INTO "user"(id,name,email,"emailVerified") VALUES($1,$2,$3,true) ON CONFLICT(id) DO NOTHING',
        [id, name, name + '@example.test'],
      );
      if (!created.rowCount) continue;
      await db.query(
        `INSERT INTO account(id,"accountId","providerId","userId",password) SELECT $1,$2,'credential',$2,password FROM account WHERE "userId"='preview-owner' LIMIT 1`,
        [randomUUID(), id],
      );
      await db.query(
        `INSERT INTO workspace_memberships(id,workspace_id,user_id,role,status) SELECT $1,workspace_id,$2,'member','active' FROM workspace_memberships WHERE user_id='preview-owner'`,
        [randomUUID(), id],
      );
    }
    await db.query(
      `INSERT INTO assistant_chat_settings(workspace_id,monthly_limit_micros,updated_by,uncapped) SELECT workspace_id,25000000,user_id,false FROM workspace_memberships WHERE user_id='preview-owner' ON CONFLICT DO NOTHING`,
    );
    page.setDefaultTimeout(30000);
    await login(page, 'sender');
    await page.goto('/dashboard/assistant');
    const chat = page.getByRole('region', { name: 'Employee assistant' }),
      settings = page.getByRole('tabpanel', { name: 'Settings', exact: true });
    await chat.getByLabel('Assistant options').click();
    await chat.getByRole('button', { name: 'Settings', exact: true }).click();
    await settings.getByLabel('How should the assistant work?').selectOption('direct');
    await settings.getByLabel('Authorize these permissions for 30 days, including after I sign out').check();
    await settings.getByRole('button', { name: /Enable my assistant|Update my access/ }).click();
    await expect(settings.getByText(/Direct actions enabled/).first()).toBeVisible();
    await expect
      .poll(async () => (await (await page.request.get('/api/assistant/chat')).json()).connection?.background)
      .toBe(true);
    await page.goto('/dashboard/assistant?lead=00000000-0000-4000-8000-000000000317');
    await expect(chat.getByText(/Ask about · Summit/)).toBeVisible();
    await chat.getByLabel('Message your assistant').fill('Prepare my lead brief. Dayton only. Private aside.');
    await chat.getByRole('button', { name: 'Send', exact: true }).click();
    await chat.getByRole('button', { name: 'Hand off to a teammate' }).click({ timeout: 20000 });
    const modal = page.getByRole('dialog', { name: 'Prepare team handoff' });
    await modal.getByRole('combobox',{name:'Teammate'}).selectOption('phase-two-receiver');
    await modal.getByLabel('What should they do?').fill(summary);
    await modal.getByLabel('Shared context').fill('First site only.');
    await modal.locator('[name=dueAtLocal]').fill('2031-12-01T12:00');
    expect(await modal.evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(true);
    await modal.getByRole('button', { name: 'Review handoff' }).click();
    const review = chat.getByRole('region', { name: 'Action review' });
    await expect(review).toContainText('receiver@example.test');
    await expect(review).toContainText('First site only.');
    await expect(review).not.toContainText('Private aside');
    const count = async () =>
      (await db.query('SELECT id FROM crm_relationship_handoffs WHERE next_action=$1', [summary])).rowCount;
    expect(await count()).toBe(0);
    await review.getByRole('checkbox').check();
    await review.getByRole('button', { name: 'Approve and share handoff' }).click();
    await expect(chat.getByLabel('Team handoff update')).toContainText('Awaiting acceptance');
    const saved = page.url();
    await expect(await myWork(page)).toContainText('To receiver');
    const peer = await third.newPage();
    await login(peer, 'peer');
    await peer.goto('/dashboard?scope=team');
    const card = (p: Page) => p.locator('.relationship-handoff').filter({ hasText: summary });
    await expect(card(peer)).toContainText('First site only.');
    await expect(card(peer)).not.toContainText('Private aside');
    await expect(card(peer).getByRole('button', { name: 'Accept handoff' })).toHaveCount(0);
    const receiver = await recipient.newPage();
    await login(receiver, 'receiver');
    const inbox = await myWork(receiver);
    await expect(inbox).toContainText('From sender');
    await expect(inbox.getByText('Original chat')).toHaveCount(0);
    await receiver.goto('/dashboard');
    await card(receiver).getByRole('button', { name: 'Accept handoff' }).click();
    await card(receiver).getByText('Complete handoff', { exact: true }).click();
    await card(receiver).locator('textarea[name=note]').first().fill('Tuesday is available.');
    await card(receiver).getByRole('button', { name: 'Mark completed' }).click();
    await expect(card(receiver)).toHaveCount(0);
    await page.goto(saved);
    await expect(chat.getByLabel('Team handoff update')).toContainText('Tuesday is available.');
    await page.reload();
    await expect(chat.getByText('Tuesday is available.', { exact: true })).toHaveCount(1);
    expect(await count()).toBe(1);
  } finally {
    await recipient.close();
    await third.close();
    await db.end();
  }
});
