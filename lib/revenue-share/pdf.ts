import 'server-only';
import { readFile } from 'node:fs/promises';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { digest } from './core';
import { checkPrintable } from './preflight';

export type SignatureEvidence = {
  role: string;
  name: string;
  signed_at: Date | string;
  document_digest: string;
  consent: string;
  authentication: Record<string, unknown>;
  signature_image?: Uint8Array | null;
};
export async function agreementPdf(
  agreement: { id: string; body: string; digest: string },
  signatures: SignatureEvidence[],
) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(await readFile(process.cwd() + '/assets/assistant/NotoSans-Regular.ttf'), {
    subset: true,
  });
  await checkPrintable([agreement.body, ...signatures.map((s) => s.name + ' ' + s.consent)].join('\n'));
  pdf.setTitle('Signed agreement');
  pdf.setAuthor('Tailored Agents');
  pdf.setSubject(`Agreement ${agreement.id}; document SHA-256 ${agreement.digest}`);

  const ink = rgb(0.08, 0.17, 0.25),
    accent = rgb(0.03, 0.36, 0.4),
    muted = rgb(0.26, 0.35, 0.41),
    border = rgb(0.8, 0.86, 0.88);
  const newPage = () => {
    const p = pdf.addPage([612, 792]);
    p.drawText('TAILORED AGENTS', { x: 48, y: 751, size: 10, font, color: accent });
    p.drawText('PRIVATE   /   AGREEMENT RECORD', { x: 413, y: 751, size: 9, font, color: muted });
    p.drawLine({ start: { x: 48, y: 738 }, end: { x: 564, y: 738 }, color: accent, thickness: 1.5 });
    return p;
  };
  let page = newPage(),
    y = 706;
  function room(minY = 60) {
    if (y < minY) {
      page = newPage();
      y = 706;
    }
  }
  function line(s: string, size = 10, color = ink) {
    room();
    page.drawText(s, { x: 48, y, size, font, color });
    y -= size + 5;
  }
  function paragraph(s: string) {
    let current = '';
    for (const word of s.split(/\s+/)) {
      if (font.widthOfTextAtSize(word, 10) > 510) {
        if (current) line(current);
        current = '';
        for (const letter of word) {
          if (font.widthOfTextAtSize(current + letter, 10) > 510) {
            line(current);
            current = '';
          }
          current += letter;
        }
      } else if (current && font.widthOfTextAtSize(current + ' ' + word, 10) > 510) {
        line(current);
        current = word;
      } else current += (current ? ' ' : '') + word;
    }
    line(current);
  }
  const paragraphs = agreement.body.split('\n');
  if (paragraphs[0] === 'SANDBOX · TEST DOCUMENT') line(paragraphs.shift()!, 10, accent);
  for (const [index, p] of paragraphs.entries()) {
    if (index === 0 && font.widthOfTextAtSize(p, 15) <= 510) {
      line(p, 15);
      y -= 8;
      continue;
    }
    if (/^\d+\. /.test(p)) {
      y -= 6;
      room(105);
    }
    paragraph(p);
  }
  page = newPage();
  y = 706;
  line('Signature and completion record', 18);
  y -= 6;
  paragraph(`Agreement ID: ${agreement.id}`);
  paragraph(`Document SHA-256: ${agreement.digest}`);
  for (const s of signatures) {
    if (s.document_digest !== agreement.digest) throw new Error('Signature evidence does not match the document.');
    room(300);
    y -= 12;
    page.drawLine({ start: { x: 48, y: y + 9 }, end: { x: 564, y: y + 9 }, color: border, thickness: 1 });
    y -= 12;
    const paper = s.role === 'paper_evidence',
      company = s.role === 'representative';
    line(company ? 'Company representative' : paper ? 'Paper signatures verified by' : 'Counterparty', 12, accent);
    paragraph(s.name);
    const timestamp = new Date(s.signed_at).toISOString().slice(0, 19).replace('T', ' ');
    line(`${paper ? 'Verified' : 'Signed'} on ${timestamp} UTC`, 9, muted);
    // Staff IDs, authentication metadata and private paper review notes stay in Finance.
    paragraph(
      paper
        ? `Paper document SHA-256: ${s.authentication.paperDigest}`
        : company
          ? 'Verified through a signed-in company account.'
          : 'Verified by email code.',
    );
    y -= 4;
    paragraph(s.consent);
    if (s.signature_image) {
      const img = await pdf.embedPng(s.signature_image);
      room(130);
      const size = img.scaleToFit(220, 70);
      page.drawImage(img, { x: 48, y: y - size.height, ...size });
      y -= size.height + 10;
    }
  }
  for (const [i, p] of pdf.getPages().entries()) {
    p.drawLine({ start: { x: 48, y: 43 }, end: { x: 564, y: 43 }, color: border, thickness: 1 });
    p.drawText(`Agreement ${agreement.id}`, { x: 48, y: 26, size: 8, font, color: muted });
    const counter = `Page ${i + 1} of ${pdf.getPageCount()}`;
    p.drawText(counter, { x: 564 - font.widthOfTextAtSize(counter, 8), y: 26, size: 8, font, color: muted });
  }
  const bytes = await pdf.save();
  return { bytes, digest: digest(bytes) };
}
