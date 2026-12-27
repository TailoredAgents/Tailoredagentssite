import { headers } from 'next/headers';
import { getDashboardAuth } from '@/lib/dashboard/auth';
import { getOptionalDashboardContext } from '@/lib/dashboard/data';
import { AssistantError, json } from '@/lib/assistant/config';
import { body, checkOrigin, endpoint } from '@/lib/assistant/http';
import { watchList, changeWatch } from '@/lib/assistant/booking-watch';
import { nativePrincipal } from '@/lib/assistant/chat-store';
import { cardRateLimit } from '@/lib/smart-cards/http';
async function identity() {
  const c = await getOptionalDashboardContext();
  const session = await getDashboardAuth()?.api.getSession({ headers: await headers() });
  if (!c || session?.user.id !== c.user.id)
    throw new AssistantError('unauthorized', 'Sign in to manage appointment watches.', 401);
  return { c, id: session.session.id };
}
export function GET() {
  return endpoint(async () => json(await watchList((await identity()).c)));
}
export function POST(request: Request) {
  return endpoint(async () => {
    checkOrigin(request, true);
    const { c, id } = await identity();
    await cardRateLimit('assistant:watches', c.user.id, 40, 3600);
    const raw = await body(request, 2000);
    await changeWatch(
      c,
      raw,
      ['resume', 'watch'].includes(String(raw.operation)) ? await nativePrincipal(c, id) : undefined,
    );
    return json(await watchList(c));
  });
}
