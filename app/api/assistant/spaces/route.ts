import { z } from 'zod';
import { getOptionalDashboardContext } from '@/lib/dashboard/data';
import { AssistantError, json, privateHeaders } from '@/lib/assistant/config';
import { body, checkOrigin, endpoint } from '@/lib/assistant/http';
import { spaceList, spaceOptions, spaceDetail, spaceFile, spaceAction } from '@/lib/assistant/project-spaces';
import { cardRateLimit } from '@/lib/smart-cards/http';
async function identity() {
  const c = await getOptionalDashboardContext();
  if (!c) throw new AssistantError('unauthorized', 'Sign in to use project spaces.', 401);
  return c;
}
export function GET(request: Request) {
  return endpoint(async () => {
    const c = await identity(),
      q = new URL(request.url).searchParams;
    if (q.has('options')) return json(await spaceOptions(c));
    if (!q.has('id')) return json(await spaceList(c));
    const id = z.uuid().parse(q.get('id'));
    if (!q.has('file')) return json(await spaceDetail(c, id));
    const result = await spaceFile(c, id, z.uuid().parse(q.get('file')));
    return new Response(new Uint8Array(result.bytes), {
      headers: {
        ...privateHeaders,
        'Content-Type': 'application/octet-stream',
        'Content-Security-Policy': "sandbox; default-src 'none'",
        'Content-Disposition':
          "attachment; filename*=UTF-8''" + encodeURIComponent(result.document.name).replaceAll("'", '%27'),
      },
    });
  });
}
export function POST(request: Request) {
  return endpoint(async () => {
    checkOrigin(request, true);
    const c = await identity();
    await cardRateLimit('assistant:spaces', c.user.id, 50, 3600);
    await spaceAction(c, await body(request, 12000));
    return json({ ok: true });
  });
}
