import { handleMcp, describeMcp, rejectDelete } from '@/lib/assistant/mcp-handler';
import { salesResource } from '@/lib/assistant/config';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
export function POST(request: Request) {
  return handleMcp(request, salesResource());
}
export function GET() {
  return describeMcp(salesResource());
}
export const DELETE = rejectDelete;
