import { test, expect, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';

test('Vision team handoff returns to the sender after manual completion', async ({
  page,
  browser,
  baseURL,
}, info) => {
  test.setTimeout(240000);
  const connectionString =
    process.env.REPORTING_TEST_DATABASE_URL ??
    'postgresql://ta_test@127.0.0.1:55432/ta_reporting_browser_test';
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
    const style = settings.getByRole('region', { name: 'Reply preferences' });
    await style.getByLabel('Length').selectOption('Short');
    await style.getByRole('button', { name: 'Save for me' }).click();
    await expect(style).toContainText('Saved for you · Short');
    await style.getByRole('button', { name: 'Forget reply preferences' }).click();
    await expect(style).toContainText('Reply preferences cleared');
    await settings.getByLabel('How should the assistant work?').selectOption('direct');
    await settings.getByLabel('Authorize these permissions for 30 days, including after I sign out').check();
    await settings.getByLabel('Run recurring work while I’m away').check();
    await settings.getByRole('button', { name: /Enable my assistant|Update my access/ }).click();
    await expect(settings.getByText(/Direct actions enabled/).first()).toBeVisible();
    await expect
      .poll(async () => (await (await page.request.get('/api/assistant/chat')).json()).connection?.background)
      .toBe(true);
    await page.goto('/dashboard/assistant?lead=00000000-0000-4000-8000-000000000317');
    await expect(chat.getByText(/Ask about · Summit/)).toBeVisible();
    await chat
      .getByLabel('Message your assistant')
      .fill('Prepare my lead brief. Dayton only. Private aside.');
    await chat.getByRole('button', { name: 'Send', exact: true }).click();
    await chat.getByRole('button', { name: 'Check for a booking' }).click({ timeout: 20000 });
    const watch = chat.getByRole('region', { name: 'Appointment watches' });
    await watch
      .getByLabel(/Check on/)
      .fill(new Date(Date.now() + 86400000 * 4).toISOString().slice(0, 10) + 'T10:00');
    await watch.getByRole('button', { name: 'Set private reminder' }).click();
    await expect(watch).toContainText('Watch saved');
    await chat.getByRole('button', { name: 'Close booking check' }).click();
    await chat.getByRole('button', { name: 'Hand off to a teammate' }).click({ timeout: 20000 });
    const modal = page.getByRole('dialog', { name: 'Prepare team handoff' });
    await modal.getByRole('combobox', { name: 'Teammate' }).selectOption('phase-two-receiver');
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
    await expect(await myWork(page)).toContainText('To receiver', { timeout: 25000 });
    const receipts = page.getByRole('region', { name: 'Communication receipts' });
    await receipts.locator('summary').click();
    await expect(receipts.getByText(/Checking a receipt never/)).toBeVisible();
    const watches = page.getByRole('region', { name: 'Appointment watches' });
    await watches.getByRole('button', { name: 'Pause watch' }).click();
    await expect(watches.getByRole('button', { name: 'Resume with my access' })).toBeVisible();
    const cancellation = page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/assistant/watches') &&
        response.request().method() === 'POST' &&
        response.request().postDataJSON().operation === 'cancel',
    );
    await watches.getByRole('button', { name: 'Cancel watch' }).click();
    expect((await cancellation).ok()).toBe(true);
    await expect(watches.getByText('Cancelled', { exact: true }).first()).toBeVisible();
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
    await expect(inbox).toContainText('From sender', { timeout: 25000 });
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
    await exerciseSavedWork(page);
    const clientId = randomUUID(),
      projectId = randomUUID(),
      label = 'Delivery ' + info.project.name;
    await db.query(
      "INSERT INTO clients(id,workspace_id,name) SELECT $1,workspace_id,'Demo customer' FROM workspace_memberships WHERE user_id='preview-owner'",
      [clientId],
    );
    await db.query(
      "INSERT INTO projects(id,workspace_id,client_id,name,owner_user_id) SELECT $1,workspace_id,id,$3,'phase-two-sender' FROM clients WHERE id=$2",
      [projectId, clientId, label],
    );
    await page.goto('/dashboard/assistant?view=work');
    const spaces = (p: Page) => p.getByRole('region', { name: 'Project spaces' });
    await spaces(page).getByRole('button', { name: 'New project space' }).click();
    await spaces(page).getByLabel('Project to sponsor').selectOption(projectId);
    await spaces(page)
      .getByLabel(/receiver@example.test/)
      .check();
    await spaces(page).getByRole('button', { name: 'Create for selected members' }).click();
    await spaces(page).getByLabel('Decision for these members').fill('Check the revised scope');
    await spaces(page).getByRole('button', { name: 'Share with these members' }).click();
    await expect(spaces(page).getByText('Check the revised scope')).toBeVisible();
    await receiver.goto('/dashboard/assistant?view=work');
    await spaces(receiver)
      .getByRole('button', { name: label + ' · sender' })
      .click();
    await expect(spaces(receiver).getByText('Check the revised scope')).toBeVisible();
    await expect((await peer.request.get('/api/assistant/spaces')).json()).resolves.toEqual([]);
    await spaces(page).getByRole('button', { name: 'Remove receiver' }).click();
    await expect(spaces(page).getByRole('button', { name: 'Remove receiver' })).toHaveCount(0);
    await spaces(receiver).getByRole('button', { name: 'Refresh spaces' }).click();
    await expect(spaces(receiver)).not.toContainText(label);
    await spaces(page).getByText('Close this space').click();
    await spaces(page).getByRole('button', { name: 'Close for everyone' }).click();
    await expect(spaces(page)).not.toContainText(label);
    await exerciseQuestions(page, receiver, peer, info.project.name, baseURL!);
  } finally {
    await recipient.close();
    await third.close();
    await db.end();
  }
});

async function exerciseSavedWork(page: Page) {
  const open = page.getByRole('button', { name: 'Brief & reply', exact: true });
  await open.click();
  const panel = page.getByRole('dialog', { name: 'Brief and reply' });
  await expect(panel).toContainText('Link an incoming email');
  await panel.getByRole('button', { name: 'Close work' }).click();
  // The password-only browser fixture has no Mail login. Exercise the remaining
  // UI with a scripted contract. The database tests run the real save path.
  const sourceId = randomUUID(),
    versions: Record<string, unknown>[] = [];
  await page.route('**/api/assistant/deliverables*', async (route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      if (!req.url().includes('briefId=')) return route.continue();
      return route.fulfill({
        json: {
          enabled: true,
          reviewEnabled: true,
          sources: [{ id: sourceId, label: 'Demo thread' }],
          versions,
        },
      });
    }
    const data = req.postDataJSON();
    if (data.operation === 'prepare')
      versions.unshift({
        sourceId,
        version: versions.length + 1,
        id: data.id,
        state: 'prepared',
        current: true,
        draftOK: true,
        hash: 'a'.repeat(64),
        instruction: data.instruction,
        proposal: {
          to: 'casey@example.test',
          title: 'Discovery',
          subject: 'Re: Discovery',
          brief: versions.length ? 'Dayton only.' : 'Confirm the pilot.',
          reply: 'Could we confirm the pilot?',
          references: [{ index: 0, quote: 'Dayton first.' }],
          links: ['/dashboard/inbox'],
        },
      });
    if (data.operation === 'save')
      Object.assign(versions[0], { state: 'saved', fileId: randomUUID(), fileOK: true });
    if (data.operation === 'review')
      Object.assign(versions[0], { review: 'issues', issues: ['Pricing needs confirmation.'] });
    return route.fulfill({ json: { ok: true } });
  });
  await open.click();
  await panel.getByRole('button', { name: 'Prepare preview' }).click();
  await expect(panel).toContainText('casey@example.test');
  await panel.getByRole('button', { name: 'Save PDF and unsent draft' }).click();
  await panel.getByRole('button', { name: 'Run independent check' }).click();
  await expect(panel).toContainText('Pricing needs confirmation.');
  await panel.getByLabel('What should change in both?').fill('Actually, Dayton only.');
  await panel.getByRole('button', { name: 'Revise both' }).click();
  await expect(panel).toContainText('Version 2');
  await expect(panel).toContainText('Earlier versions');
  expect(await panel.evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(true);
  await panel.getByRole('button', { name: 'Close work' }).click();
  await page.unroute('**/api/assistant/deliverables*');
}
async function exerciseQuestions(page: Page, receiver: Page, peer: Page, viewport: string, base: string) {
  const fileName = 'Research-' + viewport + '.txt',
    source = 'Fictional lead evidence';
  const upload = await page.request.post('/api/assistant/documents', {
    headers: { origin: base, 'idempotency-key': randomUUID(), 'x-file-name': fileName },
    data: Buffer.from(source),
  });
  expect(upload.status()).toBe(202);
  const file = (await upload.json()).document;
  const api = '/api/assistant/deliverables';
  await expect
    .poll(
      async () =>
        (await (await page.request.get(api + '?options=1')).json()).files?.some(
          (f: { id: string }) => f.id === file.id,
        ),
      { timeout: 25000 },
    )
    .toBe(true);
  const work = '/dashboard/assistant?view=work';
  await page.goto(work);
  const text = 'Restricted date for ' + viewport;
  await page.getByRole('button', { name: 'Ask privately' }).click();
  const modal = page.getByRole('dialog', { name: 'Ask privately' });
  await modal.getByRole('combobox', { name: 'Teammate' }).selectOption('phase-two-receiver');
  await modal.getByRole('textbox', { name: 'Question' }).fill(text);
  await modal.getByRole('combobox', { name: /Private file/ }).selectOption(file.id);
  await modal.getByRole('button', { name: 'Share privately' }).click();
  await expect(modal).not.toBeVisible();
  const id = (await (await page.request.get(api + '?questions=1')).json()).items.find(
    (i: { question: string }) => i.question === text,
  ).id;
  const target = api + '?file=' + id;
  expect((await peer.request.get(target)).status()).toBe(404);
  expect((await peer.request.get(api + '?questions=1&id=' + id)).status()).toBe(200);
  expect((await (await peer.request.get(api + '?questions=1&id=' + id)).json()).items).toEqual([]);
  await receiver.goto(work);
  await receiver.locator('summary').filter({ hasText: text }).click();
  expect((await (await receiver.request.get(target)).body()).toString()).toBe(source);
  await receiver.getByLabel('Private reply').fill('Tuesday works.');
  await receiver.getByRole('button', { name: 'Reply privately' }).click();
  await expect(receiver.getByText(/You · Tuesday works/)).toBeVisible();
  await page.reload();
  await page.locator('summary').filter({ hasText: text }).click();
  await expect(page.getByText(/receiver · Tuesday works/)).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Withdraw access' }).click();
  await expect(page.locator('summary').filter({ hasText: text })).toHaveCount(0);
  expect((await receiver.request.get(target)).status()).toBe(404);
}
