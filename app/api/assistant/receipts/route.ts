import { headers } from 'next/headers';
import { getDashboardAuth } from '@/lib/dashboard/auth';
import { getOptionalDashboardContext } from '@/lib/dashboard/data';
import { AssistantError, json } from '@/lib/assistant/config';
import { endpoint } from '@/lib/assistant/http';
import { contactReceipts } from '@/lib/assistant/contact-receipts';
import { nativePrincipal } from '@/lib/assistant/chat-store';

export function GET() {
  return endpoint(async () => {
    const c = await getOptionalDashboardContext();
    const session = await getDashboardAuth()?.api.getSession({ headers: await headers() });
    if (!c || session?.user.id !== c.user.id)
      throw new AssistantError('unauthorized', 'Sign in to check receipts.', 401);
    return json(await contactReceipts(await nativePrincipal(c, session.session.id)));
  });
}
