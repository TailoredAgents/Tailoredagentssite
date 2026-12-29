import { notFound } from 'next/navigation';
import { z } from 'zod';
import { SalesAccessError } from '@/lib/sales/data';
import { requireDashboardContext } from '@/lib/dashboard/data';
import { getAgreement } from '@/lib/revenue-share/service';
import { AgreementReview } from '@/components/revenue-share/agreement-admin';
import '@/components/revenue-share/workspace.css';
export const metadata = { title: 'Review agreement' };
export default async function AgreementPage({ params }: { params: Promise<{ id: string }> }) {
  const c = await requireDashboardContext(),
    { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const data = await getAgreement(c, id).catch((e) => {
    if (e instanceof SalesAccessError) notFound();
    throw e;
  });
  return (
    <div className="agent-workspace">
      <AgreementReview data={JSON.parse(JSON.stringify(data))} currentUserId={c.user.id} />
    </div>
  );
}
