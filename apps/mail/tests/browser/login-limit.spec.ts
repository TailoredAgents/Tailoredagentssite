import { test, expect } from '@playwright/test';
test('Mail countdown and owner-only sign-in unlock preserve account access', async ({
  page,
  browser,
  baseURL,
}) => {
  if (baseURL !== 'http://localhost:8787') throw Error('Only run with disposable local Mail');
  const email = 'local-teammate@tailoredagents.com',
    password = 'Local browser test password';
  const member = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  await member.goto('/login');
  const enter = async (p: typeof page, address: string, pw: string) => {
    await p.getByLabel('Email address').fill(address);
    await p.getByLabel('Password', { exact: true }).fill(pw);
    const response = p.waitForResponse(
      (r) => r.url().endsWith('/api/auth/login') && r.request().method() === 'POST',
    );
    await p.getByRole('button', { name: 'Sign in', exact: true }).click();
    return response;
  };
  const headers = { origin: baseURL, 'content-type': 'application/json' };
  for (let n = 0; n < 10; n++) {
    const r = await member.request.post('/api/auth/login', {
      headers,
      data: { email, password: 'fictional-incorrect' },
    });
    expect(r.status()).toBe(401);
  }
  const blocked = await enter(member, email, password);
  expect(blocked.status()).toBe(429);
  expect(Number(blocked.headers()['retry-after'])).toBeGreaterThan(0);
  await expect(member.getByText(/Try again in \d+:\d\d/)).toBeVisible();
  await page.goto('/login');
  expect((await enter(page, 'local-owner@tailoredagents.com', password)).status()).toBe(200);
  await expect(page).toHaveURL(/\/inbox/);
  await page.goto('/admin');
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Unlock sign-in' }).click();
  await expect(page.getByText(/Account limit cleared/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unlock sign-in' })).toHaveCount(0);
  expect((await enter(member, email, password)).status()).toBe(200);
  await expect(member).toHaveURL(/\/inbox/);
  const denied = await member.request.patch('/api/admin/users/local-owner', {
    headers,
    data: { unlockWindow: 0 },
  });
  expect(denied.status()).toBe(403);
  await member.close();
});
