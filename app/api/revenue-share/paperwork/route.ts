import { requireDashboardContext } from '@/lib/dashboard/data';
import { errorResponse } from '@/lib/revenue-share/http';
import { paperworkSummary } from '@/lib/revenue-share/review';

export const runtime = 'nodejs';

export async function GET() {
  const context = await requireDashboardContext();
  try {
    return new Response(await paperworkSummary(context), {
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': 'attachment; filename="paperwork-summary.txt"',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex, nofollow',
        'Referrer-Policy': 'no-referrer',
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
