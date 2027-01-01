import { z } from "zod";
import { ACTOR, facebookUrl } from "./contract";
import {doorActor,doorBuild,doorId,doorRequest} from './thedoor';
import {doorScope} from './contract';
import type { AdaptiveCollection } from "./provider";

export const MEMO_ACTOR_ID = "k2EGGSGLdqsrWoS6q";
const runSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9]{5,40}$/),
  actId: z.enum([MEMO_ACTOR_ID,doorId]),
  startedAt: z.string().datetime(),
  defaultDatasetId: z.string().regex(/^[A-Za-z0-9]{5,40}$/),
  defaultKeyValueStoreId: z.string().regex(/^[A-Za-z0-9]{5,40}$/),
});
const historyPage = z.object({data: z.object({
  total: z.number().int().nonnegative(),
  items: z.array(runSchema).max(100),
  offset: z.number().int().nonnegative().optional(),
  count: z.number().int().nonnegative().optional(),
})});
const adaptiveInput = z.object({
  maxItems: z.number().int().positive(),
  onlyPostsNewerThanHours: z.number().int().positive(),
  dateWindowTrailingPages:z.number().int().optional(),
  viewOption: z.literal("CHRONOLOGICAL"),
  monitoringMode: z.literal(false),
  includeComments: z.literal(true),
  fetchAllComments: z.literal(false),
  includeCommentReplies: z.literal(false),
});
const runDetail = runSchema.extend({options: z.object({
  maxTotalChargeUsd: z.number().positive(),
  restartOnError: z.literal(false),
})});
type ReadProvider = (path: string) => Promise<unknown>;
/** Read-only reconciliation. No replacement POST; incomplete/ambiguous evidence stays held. */
export async function inspectUnknownStart(
  createdAt: Date | string, urls: string[], read: ReadProvider, now = new Date(), adaptive?: AdaptiveCollection, door=false,
): Promise<{kind: "absent"} | {kind: "found"; providerId: string; datasetId: string} | null> {
  const created = new Date(createdAt).getTime();
  if (!Number.isFinite(created) || !Number.isFinite(now.getTime()) || now.getTime() - created < 3600000) return null;
  const min = created - 300000, max = created + 300000;
  const expected = urls.map(url=>facebookUrl(url,true)).sort();
  if (!expected.length || new Set(expected).size !== expected.length) return null;
  const candidates: z.infer<typeof runSchema>[] = [];
  const seen = new Set<string>();
  let total: number | undefined;
  let complete = false, previousTime = Infinity;
  for (let offset = 0; offset < 1000; offset += 100) {
    const page = historyPage.parse(await read(`actors/${door?doorActor:ACTOR}/runs?limit=100&desc=true&offset=${offset}`)).data;
    // A moving or short page can skip a run, giving spurious proof that a charge never happened.
    total ??= page.total;
    if (total !== page.total || page.items.length !== Math.min(100,total - offset) ||
      (page.count !== undefined && page.count !== page.items.length) ||
      (page.offset !== undefined && page.offset !== offset)) return null;
    for (const run of page.items) {
      if (run.actId!==(door?doorId:MEMO_ACTOR_ID)||seen.has(run.id)) return null;
      seen.add(run.id);
      const started = Date.parse(run.startedAt);
      if (started > previousTime) throw Error("collection_history_order");
      previousTime = started;
      if (started >= min && started <= max) candidates.push(run);
    }
    if (previousTime < min || offset + page.items.length >= page.total) { complete = true; break; }
    if (page.items.length === 0) break;
  }
  if (!complete) return null;
  const matches: z.infer<typeof runSchema>[] = [];
  for (const run of candidates) {
    const raw = await read("key-value-stores/" + run.defaultKeyValueStoreId + "/records/INPUT");
    if(door){
      if(!adaptive)return null;
      const target=doorRequest(expected.map(url=>({url,scope:doorScope})),adaptive);
      const args=z.record(z.string(),z.unknown()).parse(raw);
      const urls=z.array(z.string()).parse(args.url).sort();
      if(JSON.stringify(urls)!==JSON.stringify(expected))continue;
      if(Object.entries(target.input).some(([k,v])=>k!=='url'&&args[k]!==v)||
         Object.keys(args).some(k=>!Object.hasOwn(target.input,k)))return null;
      const detail=z.object({data:runDetail.extend({buildId:z.literal(doorBuild),options:runDetail.shape.options.extend({memoryMbytes:z.literal(1024)})})})
        .parse(await read("actor-runs/"+run.id)).data;
      if(detail.actId!==doorId||detail.id!==run.id||detail.defaultDatasetId!==run.defaultDatasetId||
        detail.defaultKeyValueStoreId!==run.defaultKeyValueStoreId||detail.startedAt!==run.startedAt||
        detail.options.maxTotalChargeUsd!==adaptive.holdMicros/1e6)return null;
      matches.push(run);
      continue;
    }
    const input = z.object({startUrls: z.array(z.object({url: z.string().url()})).min(1)})
      .parse(raw);
    const actual = input.startUrls.map(s => facebookUrl(s.url,true)).sort();
    if (JSON.stringify(actual) !== JSON.stringify(expected)) continue;
    if (adaptive) {
      // Identical group sets may recur within minutes. A conflicting candidate
      // must block recovery rather than count as evidence for a missing run.
      const settings = adaptiveInput.safeParse(raw);
      if (!settings.success || settings.data.maxItems !== adaptive.depth ||
          (settings.data.dateWindowTrailingPages??5)!==(adaptive.trailingPages??5) ||
          settings.data.onlyPostsNewerThanHours !== adaptive.hours) return null;
      const detail = z.object({data:runDetail}).parse(await read("actor-runs/"+run.id)).data;
      if (detail.id !== run.id || detail.defaultDatasetId !== run.defaultDatasetId ||
          detail.defaultKeyValueStoreId !== run.defaultKeyValueStoreId || detail.startedAt !== run.startedAt ||
          detail.options.maxTotalChargeUsd !== adaptive.holdMicros / 1e6) return null;
    }
    matches.push(run);
  }
  if (matches.length > 1) return null;
  const match = matches[0];
  if (match) return {kind: "found", providerId: match.id, datasetId: match.defaultDatasetId};
  if(door)return null; // Never infer a free TheDoor start from absent history.
  // Absence in a much older, possibly pruned history requires manual reconciliation.
  return now.getTime() - created <= 24 * 3600000 ? {kind: "absent"} : null;
}
