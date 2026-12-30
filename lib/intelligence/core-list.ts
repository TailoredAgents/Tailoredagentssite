import { z } from 'zod';
import { facebookUrl } from './contract';

const positive = z.number().int().positive().max(1_000_000);
const count = z.number().int().min(0).max(1_000_000);
const group = z
  .object({
    rank: positive,
    key: z.string().regex(/^[EG]\d{4,6}$/),
    name: z.string().trim().min(1).max(100),
    url: z.string().max(300),
    visibility: z.literal('public'),
    enabled: z.literal(false),
    cases: count,
    weeks: count,
    rules: z.string().trim().min(1).max(600),
  })
  .strict();
const coreList = z
  .object({
    tier: z.literal('A · Core'),
    pass: positive,
    expected: positive,
    groups: z.array(group).min(1).max(1000),
  })
  .strict();

export type CoreList = z.infer<typeof coreList>;
export function readCoreList(value: unknown): CoreList {
  const list = coreList.parse(value);
  if (list.expected !== list.groups.length) throw Error('Incomplete core list');
  const keys = new Set<string>(),
    urls = new Set<string>();
  for (const [index, g] of list.groups.entries()) {
    const identity = g.url.toLowerCase();
    if (
      g.rank !== index + 1 ||
      keys.has(g.key) ||
      urls.has(identity) ||
      facebookUrl(g.url, true) !== g.url ||
      g.weeks > g.cases ||
      (!g.weeks && g.cases)
    )
      throw Error('Check rank, evidence and group identity');
    keys.add(g.key);
    urls.add(identity);
  }
  return list;
}
export function directoryPreview(
  sources: { id: string; name?: string; url: string; research_pass?: number | null }[],
  list: CoreList,
) {
  const proposed = new Set(list.groups.map((g) => g.url.toLowerCase()));
  const removed = sources.filter((s) => !proposed.has(s.url.toLowerCase()));
  const kept = sources.length - removed.length;
  return {
    removed,
    kept,
    added: list.groups.length - kept,
    current: sources.map((s) => s.id).sort(),
    pass: Math.max(0, ...sources.map((s) => s.research_pass ?? 0)),
  };
}
