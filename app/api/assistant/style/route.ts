import { getOptionalDashboardContext } from '@/lib/dashboard/data';
import { AssistantError, json } from '@/lib/assistant/config';
import { body, checkOrigin, endpoint } from '@/lib/assistant/http';
import { replyStyle, editStyle, styleMethod } from '@/lib/assistant/reply-style';
import { cardRateLimit } from '@/lib/smart-cards/http';
async function identity() {
  const c = await getOptionalDashboardContext();
  if (!c) throw new AssistantError('unauthorized', 'Sign in to manage your preferences.', 401);
  return c;
}
export function GET() {
  return endpoint(async () => json(await replyStyle(await identity())));
}
export function POST(request: Request) {
  return endpoint(async () => {
    checkOrigin(request, true);
    const c = await identity();
    await cardRateLimit('assistant:style', c.user.id, 40, 3600);
    const raw = await body(request, 2000);
    return json(raw.operation === 'method' ? await styleMethod(c, raw) : await editStyle(c, raw));
  });
}
