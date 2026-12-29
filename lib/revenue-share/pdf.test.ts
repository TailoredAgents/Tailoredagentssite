import { expect, it, vi } from 'vitest';
import { agreementPdf } from './pdf';
import { digest } from './core';

vi.mock('server-only', () => ({}));

it('keeps the standard closing clause with both signer lines near a page boundary', async () => {
  const body = [
    'Sample agreement',
    ...Array.from({ length: 38 }, (_, i) => 'Scope line ' + (i + 1)),
    '7. General. ' + 'This is example text for a clause. '.repeat(8),
    'Company representative: Example Person, Director',
    'Recruiter signer: Second Person, Individual',
  ].join('\n');
  const { bytes } = await agreementPdf({ id: 'sample', body, digest: digest(body) }, []);
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = getDocument({ data: new Uint8Array(bytes) });
  try {
    const document = await task.promise;
    expect(document.numPages).toBe(3);
    const page = await document.getPage(2);
    const text = (await page.getTextContent()).items.map((item) => ('str' in item ? item.str : '')).join(' ');
    expect(text).toContain('7. General.');
    expect(text).toContain('Company representative: Example Person');
    expect(text).toContain('Recruiter signer: Second Person');
  } finally {
    await task.destroy();
  }
});
