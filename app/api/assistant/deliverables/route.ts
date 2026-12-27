import { z } from 'zod';
import { headers } from 'next/headers';
import { after } from 'next/server';
import { getOptionalDashboardContext } from '@/lib/dashboard/data';
import { getDashboardAuth } from '@/lib/dashboard/auth';
import { AssistantError, json, privateHeaders } from '@/lib/assistant/config';
import { body, checkOrigin, endpoint } from '@/lib/assistant/http';
import { nativePrincipal } from '@/lib/assistant/chat-store';
import { workView, workAction } from '@/lib/assistant/work-versions';
import { questionAction, questionFile, questionList, questionOptions } from '@/lib/assistant/private-questions';
import { cardRateLimit } from '@/lib/smart-cards/http';

export const runtime = 'nodejs';
export const maxDuration = 180;

async function identity() {
  const context = await getOptionalDashboardContext();
  const session = await getDashboardAuth()?.api.getSession({ headers: await headers() });
  if (!context || !session || session.user.id !== context.user.id)
    throw new AssistantError('unauthorized', 'Sign in again to use Vision.', 401);
  return { context, sessionId: session.session.id };
}
export async function GET(request: Request) {
  return endpoint(async () => {
    const { context, sessionId } = await identity(),
      q = new URL(request.url).searchParams;
    if (q.has('file')) {
      const file = await questionFile(context, z.uuid().parse(q.get('file')));
      // Render text as inert text, never as HTML on the dashboard origin.
      const mime = ['txt', 'md', 'csv'].includes(file.document.extension)
        ? 'text/plain; charset=utf-8'
        : file.mime;
      const inline =
        q.has('preview') &&
        ['application/pdf', 'image/png', 'image/jpeg', 'text/plain; charset=utf-8'].includes(mime);
      const name = encodeURIComponent(file.document.name).replaceAll("'", '%27');
      return new Response(new Uint8Array(file.bytes), {
        headers: {
          ...privateHeaders,
          'Content-Type': inline ? mime : 'application/octet-stream',
          'Content-Security-Policy': "sandbox; default-src 'none'",
          'Content-Disposition': (inline ? 'inline' : 'attachment') + "; filename*=UTF-8''" + name,
        },
      });
    }
    if (q.has('options')) return json(await questionOptions(context));
    if (q.has('questions'))
      return json(await questionList(context, '', q.has('id') ? z.uuid().parse(q.get('id')) : undefined));
    return json(await workView(await nativePrincipal(context, sessionId), z.uuid().parse(q.get('briefId'))));
  });
}
export async function POST(request: Request) {
  return endpoint(async () => {
    checkOrigin(request, true);
    const { context, sessionId } = await identity();
    const raw = await body(request, 16000);
    if (raw.operation === 'searchQuestions') {
      await cardRateLimit('assistant:question-search', context.user.id, 100, 60);
      return json(await questionList(context, z.string().max(160).parse(raw.search)));
    }
    await cardRateLimit('assistant:deliverables', context.user.id, 30, 60);
    if (['ask', 'reply', 'revoke'].includes(String(raw.operation))) await questionAction(context, raw);
    else {
      const run = await workAction(await nativePrincipal(context, sessionId), raw);
      if (run) after(run);
    }
    return json({ ok: true });
  });
}
