import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/cron/search-console/route';
import { runScheduledWorkers } from '../../scripts/scheduled-workers.mjs';

vi.mock('server-only', () => ({}));
const worker = vi.hoisted(() => vi.fn());
vi.mock('@/lib/intelligence/worker', () => ({ runIntelligenceWorker: worker }));
const endpoint = 'https://www.tailoredagents.com/api/cron/search-console';
const secret = 'fictional-worker-credential-for-tests-only';
const id = 'ad1d8a3b-9d13-40ee-b30c-cb154d23d339';
const extra = 'x-ta-intelligence-after';
const receipt = 'x-ta-intelligence-receipt';

beforeEach(() => {
  vi.stubEnv('SEARCH_CONSOLE_SYNC_SECRET', secret);
  worker.mockReset().mockResolvedValue({ checked: 1, failed: 0, more: false });
});
afterEach(() => vi.unstubAllEnvs());

it('routes the signed additional batch separately from a receipt through the real scheduled command', async () => {
  const fetcher = vi.fn(async (url: URL, options: RequestInit) => {
    if (!new Headers(options.headers).has(extra)) {
      return Response.json({ok:true, intelligence:{firstBatch:id, checked:1}});
    }
    return POST(new Request(url, options));
  });
  const result = await runScheduledWorkers({
    SEARCH_CONSOLE_SYNC_URL:endpoint, SEARCH_CONSOLE_SYNC_SECRET:secret, MEETING_WORKER_ENABLED:'false',
  }, { fetcher, log:vi.fn() });
  expect(result).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(worker).toHaveBeenCalledExactlyOnceWith(undefined, id);
});

it('rejects unauthenticated, malformed or ambiguous requests without invoking the worker', async () => {
  const call = (headers: Record<string,string>) => POST(new Request(endpoint, {method:'POST', headers}));
  expect((await call({[extra]:id})).status).toBe(401);
  const authorization = 'Bearer '+secret;
  expect((await call({authorization,[extra]:'invalid'})).status).toBe(400);
  expect((await call({authorization,[extra]:id,[receipt]:id})).status).toBe(400);
  expect(worker).not.toHaveBeenCalled();
  expect((await call({authorization,[receipt]:id})).status).toBe(200);
  expect(worker).toHaveBeenCalledExactlyOnceWith(id);
});
