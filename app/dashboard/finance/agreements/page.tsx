import { notFound } from 'next/navigation';
import { requireDashboardContext } from '@/lib/dashboard/data';
import { SalesAccessError } from '@/lib/sales/data';
import { paperworkReview, reviewQuery } from '@/lib/revenue-share/review';
import { agentWorkspace } from '@/lib/revenue-share/service';
import { agreementRegister, registerQuery } from '@/lib/revenue-share/register';
import { commercialWorkspace } from '@/lib/commercial/service';
import { AgreementAdmin } from '@/components/revenue-share/admin';
import '@/components/revenue-share/workspace.css';
export const metadata = { title: 'Agreements & revenue sharing' };
export default async function AgreementsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const c = await requireDashboardContext(),
    params = await searchParams;
  const parsed = registerQuery.safeParse({
    q: params.q || undefined,
    kind: params.kind || undefined,
    mode: params.mode || undefined,
    stage: params.stage || undefined,
    page: Number(params.page || 1),
    party: params.party || undefined,
    representative: params.representative || undefined,
  });
  if (!parsed.success) notFound();
  const data = await agentWorkspace(c).catch((e) => {
    if (e instanceof SalesAccessError) notFound();
    throw e;
  });
  const review = reviewQuery.safeParse({ page: Number(params.check || 1) });
  if (!review.success) notFound();
  const [choices, register, checks] = await Promise.all([
    commercialWorkspace(c),
    agreementRegister(c, parsed.data),
    paperworkReview(c, review.data),
  ]);
  return (
    <div className="agent-workspace">
      <AgreementAdmin
        data={JSON.parse(
          JSON.stringify({ ...data, choices, register, checks, filters: parsed.data, currentUserId: c.user.id }),
        )}
      />
    </div>
  );
}
