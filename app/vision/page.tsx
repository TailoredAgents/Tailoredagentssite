import { redirect } from 'next/navigation';
import { getOptionalDashboardContext } from '@/lib/dashboard/data';
import { z } from 'zod';

export const dynamic = 'force-dynamic';

// Rebuild the destination from a single allowed target. A link grants no access.
export default async function VisionLaunch({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { thread, action, view } = await searchParams;
  let target = '/dashboard/assistant';
  if (thread === undefined && action === undefined) {
    if (view === 'work' || view === 'files') target += '?view=' + view;
  } else if (action === undefined && z.uuid().safeParse(thread).success) {
    target += '?thread=' + thread;
  } else if (thread === undefined && z.uuid().safeParse(action).success) {
    target += '?action=' + action;
  }
  redirect((await getOptionalDashboardContext()) ? target : '/sign-in?next=' + encodeURIComponent(target));
}
