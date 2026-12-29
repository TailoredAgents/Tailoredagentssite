import 'server-only';
import { readFile } from 'node:fs/promises';
import fontkit from '@pdf-lib/fontkit';
import { fail } from './core';
import { kinds, type AgreementKind } from './contract';
import { starterTemplates } from './templates';

// Each standard field must survive customization. Never make private fields
// available to another kind of contract, even if the author edits the text.
const slots = (body: string) => new Set(body.match(/\{\{[a-z_]+\}\}/g) ?? []);
export function checkTemplate(kind: AgreementKind, body: string) {
  const required = slots(starterTemplates[kind]),
    supplied = slots(body);
  const label = kind.replaceAll('_', ' ');
  if (/[{}]/.test(body.replace(/\{\{[a-z_]+\}\}/g, ''))) fail(`Check the braces in the ${label} template.`);
  for (const field of supplied)
    if (!required.has(field)) fail(`Unsupported or private field in ${label}: ${field}.`);
  for (const field of required) if (!supplied.has(field)) fail(`Restore ${field} in the ${label} template.`);
}
let glyphs: Promise<Set<number>> | undefined;
export async function checkPrintable(body: string) {
  glyphs ??= readFile(process.cwd() + '/assets/assistant/NotoSans-Regular.ttf').then(
    (bytes) => new Set(fontkit.create(bytes).characterSet),
  );
  const supported = await glyphs;
  const invalid = [...body].find((c) => !['\r', '\n', '\t'].includes(c) && !supported.has(c.codePointAt(0)!));
  if (invalid)
    fail(
      `The PDF font cannot display U+${invalid.codePointAt(0)!.toString(16).toUpperCase()}. Review the wording before signing.`,
    );
}
export async function checkProgram(templates: Record<AgreementKind, string>) {
  for (const kind of kinds) {
    checkTemplate(kind, templates[kind]);
    await checkPrintable(templates[kind]);
  }
}
export async function checkDocument(body: string) {
  if (/\{\{|\}\}/.test(body)) fail('Replace all unfilled template fields before signing.');
  await checkPrintable(body);
}
