import type { DashboardContext } from '@/lib/dashboard/data';
import { CARD_WORKSPACE } from '@/lib/smart-cards/types';
import { AssistantError, isSalesScope, supportedScopes, type AssistantScope } from './config';

export function salesIdentity(context: DashboardContext, scopes: AssistantScope[]) {
  if (!scopes.some(isSalesScope)) return;
  if (
    scopes.length !== 1 ||
    !supportedScopes().includes(scopes[0]) ||
    context.workspace.id !== CARD_WORKSPACE ||
    context.user.email.trim().toLowerCase() !== 'alex@tailoredagents.com' ||
    context.role !== 'member'
  ) {
    throw new AssistantError(
      'access_denied',
      'This scheduling permission is unavailable for this account.',
      403,
    );
  }
}
