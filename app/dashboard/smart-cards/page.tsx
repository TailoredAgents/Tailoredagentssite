import { revalidatePath } from 'next/cache';
import { DiscoveryHosts } from '@/components/smart-cards/discovery-hosts';
import { configureDiscovery, discoverySettings } from '@/lib/booking/discovery';
import { AlexHours } from '@/components/smart-cards/alex-hours';
import { alexSettings, configureAlex } from '@/lib/booking/alex';
import { CardError } from '@/lib/smart-cards/http';
import type { Metadata } from 'next';
import { requireDashboardContext } from '@/lib/dashboard/data';
import { getCardsDashboard } from '@/lib/smart-cards/data';
import { SmartCardsDashboard } from '@/components/smart-cards/dashboard';
import './smart-cards.css';
export const metadata: Metadata = { title: 'Smart Cards' };
async function saveHours(_: string, form: FormData) {
  'use server';
  const context = await requireDashboardContext();
  try {
    await configureAlex(context, form);
  } catch (e) {
    return e instanceof CardError ? e.message : 'Unable to save. Refresh and check your access.';
  }
  revalidatePath('/dashboard/smart-cards');
  return 'Settings saved.';
}
async function saveDiscovery(_: string, form: FormData) {
  'use server';
  const context = await requireDashboardContext();
  try {
    await configureDiscovery(context, form);
  } catch (e) {
    return e instanceof CardError
      ? e.message
      : 'Unable to update hosts. Refresh and check the date and your access.';
  }
  revalidatePath('/dashboard/smart-cards');
  revalidatePath('/book/alex');
  return 'Discovery settings saved.';
}
export default async function SmartCardsPage() {
  const context = await requireDashboardContext();
  const data = await getCardsDashboard(context);
  const settings = await alexSettings(context);
  const hosts = await discoverySettings(context);
  return (
    <>
      <header className="dashboard-topbar">
        <div>
          <span>Workspace</span>
          <strong>Smart Cards</strong>
        </div>
      </header>
      <div className="dashboard-content">
        <section className="dashboard-page-heading">
          <div>
            <span>Every introduction has a next step</span>
            <h1>Smart Cards</h1>
            <p>Your team’s digital profiles, permanent card links, and the conversations they start.</p>
          </div>
        </section>
        {settings && <AlexHours settings={settings} save={saveHours} />}
        {hosts && <DiscoveryHosts settings={hosts} save={saveDiscovery} />}
        <SmartCardsDashboard data={data} />
      </div>
    </>
  );
}
