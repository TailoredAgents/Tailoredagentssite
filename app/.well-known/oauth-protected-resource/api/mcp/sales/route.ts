import { assistantOrigin, salesResource, workScope, json } from '@/lib/assistant/config';
export const dynamic = 'force-dynamic';
export function GET() {
  return json({
    resource: salesResource(),
    authorization_servers: [assistantOrigin()],
    scopes_supported: [workScope],
    bearer_methods_supported: ['header'],
    resource_name: 'Tailored Agents Sales',
    resource_documentation: assistantOrigin() + '/dashboard/assistant?view=settings',
  });
}
