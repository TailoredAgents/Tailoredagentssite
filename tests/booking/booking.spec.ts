import { test, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

for (const [size, width, height] of [
  ['desktop', 1440, 950],
  ['mobile', 390, 844],
] as const) {
  test(size + ' Alex profile, artwork and booking recovery', async ({ page, baseURL }, info) => {
    await page.setViewportSize({ width, height });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let dropped = false;
    await page.route('**/*', async (route) => {
      const req = route.request();
      if (new URL(req.url()).origin !== baseURL) return route.abort();
      if (req.url().endsWith('/api/smart-cards/booking') && req.postDataJSON().operation === 'book') {
        const committed = await route.fetch();
        expect((await committed.json()).status).toBe('confirmed');
        dropped = true;
        return route.abort('failed');
      }
      return route.continue();
    });
    const checkWidth = async () =>
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.goto('/c/alex');
    const portrait = page.getByRole('img', { name: 'Portrait of Alex Stanton' });
    await expect(portrait).toBeVisible();
    await expect
      .poll(() => portrait.evaluate((i) => (i as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0);
    expect(await portrait.getAttribute('src')).toContain('alex-stanton');
    await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Book a call', exact: true })).toHaveAttribute(
      'href',
      '/book/alex',
    );
    await checkWidth();
    await page.screenshot({ path: info.outputPath('card.png') });
    const art = new URL((await page.locator('meta[property="og:image"]').first().getAttribute('content'))!);
    expect(art.pathname).toBe('/c/alex/share-image');
    const png = await page.request.get(art.pathname + art.search);
    expect(png.status()).toBe(200);
    expect(png.headers()['content-type']).toBe('image/png');
    const pixels = await png.body();
    expect([pixels.readUInt32BE(16), pixels.readUInt32BE(20)]).toEqual([1200, 630]);
    await writeFile(info.outputPath('art.png'), pixels);
    const contact = await page.request.get('/c/alex/contact');
    expect(contact.status()).toBe(200);
    const card = await contact.text();
    expect(card).toContain('alex@tailoredagents.com');
    expect(card).not.toContain('TEL;');
    expect((await page.request.get('/api/smart-cards/qr/alex-personal')).ok()).toBe(true);
    await page.getByRole('link', { name: 'Book a 30-minute call' }).click();
    await expect(page).toHaveURL(baseURL + '/book/alex');
    const slot = page.getByRole('button', { name: /\d+:\d+ (AM|PM)/ }).first();
    await expect(slot).toBeVisible();
    await expect(page.getByLabel('Time zone')).toHaveValue('America/Los_Angeles');
    await checkWidth();
    await page.screenshot({ path: info.outputPath('times.png') });
    await slot.click();
    await page.getByLabel('Your name').fill('Fictional Visitor');
    await page.getByLabel('Phone number').fill(size === 'desktop' ? '+12025550128' : '+12025550129');
    await page.getByRole('checkbox').check();
    await checkWidth();
    await page.screenshot({ path: info.outputPath('confirm.png') });
    await page.getByRole('button', { name: 'Confirm call' }).click();
    await expect(page.getByRole('heading', { name: 'Your call is booked.' })).toBeVisible();
    expect(dropped).toBe(true);
    expect(errors).toEqual([]);
  });
}
