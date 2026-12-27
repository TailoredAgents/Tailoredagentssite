import 'server-only';
import type { Principal } from './oauth';
import { asAssistant } from './access';
import { AssistantError } from './config';
import { getSalesRecord } from '@/lib/sales/data';
import { getClientService } from '@/lib/client-services/service';
import { getProject } from '@/lib/operations/data';
import { getStatement } from '@/lib/partners/service';

export const checks = ['callback', 'opportunity', 'project', 'incident', 'statement'] as const;
const missing = () =>
  new AssistantError('record_unavailable', 'The record is unavailable for this check.', 404);
// Project only the evidence needed for a second check. A callback result never authorizes a call.
export async function checkRecord(p: Principal, kind: (typeof checks)[number], id: string) {
  return asAssistant(p, ['operations:read'], false, async ({ context: c }) => {
    if (kind === 'statement') {
      const { full, statement, items } = await getStatement(c, id);
      if (!full) throw missing();
      const cents = items.reduce((sum: number, item: { amount_cents: number }) => sum + item.amount_cents, 0);
      if (!Number.isSafeInteger(cents) || !Number.isSafeInteger(Number(statement.total_cents)))
        throw missing();
      return {
        kind,
        status: statement.status,
        items: items.length,
        sumCents: cents,
        differenceCents: Number(statement.total_cents) - cents,
        readOnly: true,
      };
    }
    if (kind === 'incident') {
      const { service, incidents } = await getClientService(c, id);
      if (service.owner_user_id !== c.user.id) throw missing();
      const open = incidents.filter((i) => i.status === 'open');
      return {
        kind,
        health: service.health,
        visibleOpen: open.length,
        mayBeIncomplete: incidents.length === 100,
        assignedToYou: open
          .filter((i) => i.owner_user_id === c.user.id)
          .slice(0, 10)
          .map((i) => ({ next: i.next_action, due: i.due_at })),
      };
    }
    if (kind === 'project') {
      const project = await getProject(c, id);
      if (!project || project.owner_user_id !== c.user.id) throw missing();
      return {
        kind,
        status: project.status,
        due: project.dueAt,
        completedAt: project.completedAt,
        milestones: project.milestones
          .slice(0, 20)
          .map((m) => ({ title: m.title, status: m.status, due: m.dueAt })),
        total: project.milestones.length,
      };
    }
    const o = await getSalesRecord(c, id);
    if (!o || o.ownerId !== c.user.id || o.business.anonymizedAt || o.closedAt) throw missing();
    const tasks = o.tasks
      .filter((t) => t.ownerId === c.user.id)
      .slice(0, 10)
      .map((t) => ({ title: t.title, due: t.dueAt, status: t.status }));
    if (kind === 'callback')
      return {
        kind,
        tasks,
        callPreferences: o.channelPreferences.filter((x) => x.channel === 'call').map((x) => x.status),
        blocked: o.channelPreferences.some((x) => x.channel === 'call' && x.status === 'blocked'),
        authorizesCall: false,
      };
    return { kind, title: o.title, stage: o.stage, tasks };
  });
}
