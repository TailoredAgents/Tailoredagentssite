import { handleMcp, describeMcp, rejectDelete } from '@/lib/assistant/mcp-handler';
import { resourceUri } from '@/lib/assistant/config';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export function POST(request: Request) {
  return handleMcp(request, resourceUri());
}
export function GET() {
  return describeMcp(resourceUri());
}
export const DELETE = rejectDelete;
