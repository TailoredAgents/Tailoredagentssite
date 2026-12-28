import { configuredGateway } from '@/lib/assistant/openclaw/private-gateway';
import { checkVision } from '@/lib/assistant/openclaw/vision-check';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Coalesce concurrent probes and bound anonymous checks, including after a private restart.
let probe: ReturnType<typeof checkVision> | undefined;
const headers = { 'Cache-Control': 'no-store' };

export async function GET() {
  try {
    probe ??= checkVision(configuredGateway()).then(
      (result) => {
        setTimeout(() => { probe = undefined; }, 300_000).unref();
        return result;
      },
      (error) => {
        setTimeout(() => { probe = undefined; }, 60_000).unref();
        throw error;
      },
    );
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
