import { z } from 'zod';
import { SalesAccessError } from '@/lib/sales/data';
import { notFound } from 'next/navigation';
import { currentPortal } from '@/lib/revenue-share/http';
import { signingDocument } from '@/lib/revenue-share/signing';
import { PortalLogin, SigningView } from '@/components/revenue-share/portal';
import '@/components/revenue-share/workspace.css';
export const metadata = { title: 'Agreement record', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default async function AgreementPage({ params }: { params: Promise<{ id: string }> }) {
  const s = await currentPortal(),
    { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const agreement = s
    ? await signingDocument(s, id).catch((error) => {
        if (error instanceof SalesAccessError) notFound();
        throw error;
      })
    : null;
  return (
    <div className="agent-workspace">
      <a href="/partner-portal">← Your portal</a>
      {s ? <SigningView agreement={JSON.parse(JSON.stringify(agreement))} /> : <PortalLogin />}
    </div>
  );
}
