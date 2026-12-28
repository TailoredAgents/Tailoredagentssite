import { checkVision } from '@/lib/assistant/openclaw/vision-check';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// One fixed, cost-free self-test per deployment process, shared across callers.
let probe: ReturnType<typeof checkVision> | undefined;
const headers = { 'Cache-Control': 'no-store' };

export async function GET() {
  try {
    probe ??= checkVision().catch((error) => {
      setTimeout(() => {
        probe = undefined;
      }, 60_000).unref();
      throw error;
    });
    const result = await probe;
    if (
      !process.env.OPENAI_API_KEY?.trim() ||
      process.env.ASSISTANT_CHAT_ENABLED === 'false' ||
      process.env.OPERATIONS_ASSISTANT_ENABLED === 'false'
    )
      throw Error('unavailable');
    return Response.json(result, { headers });
  } catch {
    return Response.json({ status: 'unavailable' }, { status: 503, headers });
  }
}
