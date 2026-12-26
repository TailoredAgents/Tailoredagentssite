import { expect, test, vi } from 'vitest';
import { shareImage } from './share-image';

const person = { slug: 'sample', display_name: 'Alex Sample', title: 'Designer' };
const png = (bytes = 4) => new Response(new Uint8Array(bytes), {
  headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300', 'X-Robots-Tag': 'noindex' },
});

test('concurrent and later previews share a render but each has its own body', async () => {
  const render = vi.fn(async () => png());
  const results = await Promise.all(Array.from({ length: 12 }, () => shareImage('card', person, render)));
  results.push(await shareImage('card', person, render));
  expect(render).toHaveBeenCalledTimes(1);
  for (const response of results) {
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300');
    expect((await response.arrayBuffer()).byteLength).toBe(4);
  }
});

test('different layouts, public names, portraits and job titles invalidate the artwork', async () => {
  const render = vi.fn(async () => png());
  const p = { ...person, slug: 'second' };
  for (const layout of ['card', 'insurance', 'freight'] as const) await shareImage(layout, p, render);
  await shareImage('card', { ...p, title: 'Engineer' }, render);
  await shareImage('insurance', { ...p, display_name: 'Robin' }, render);
  await shareImage('insurance', { ...p, slug: 'third' }, render);
  expect(render).toHaveBeenCalledTimes(6);
});

test('failed and oversized renders are evicted, as are old variants', async () => {
  const p = { ...person, slug: 'fourth' };
  const render = vi.fn(async () => png()).mockRejectedValueOnce(Error('unavailable'))
    .mockResolvedValueOnce(png(1024 * 1024 + 1));
  await expect(shareImage('card', p, render)).rejects.toThrow('unavailable');
  await shareImage('card', p, render);
  await shareImage('card', p, render);
  expect(render).toHaveBeenCalledTimes(3);
  for (let i=0; i<12; i++) await shareImage('card', { ...p, slug: 'variant'+i }, async () => png());
  await shareImage('card', p, render);
  expect(render).toHaveBeenCalledTimes(4);
});
