import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { Clock3, Phone } from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';
import { getCardProfile } from '@/lib/smart-cards/data';
import { cardPortraits } from '@/lib/smart-cards/portraits';
import { Scheduler } from './scheduler';
import styles from './schedule.module.css';

export const dynamic = 'force-dynamic';
const title = 'Book a discovery call through Alex Stanton';
const description = 'Choose a time for a 30-minute discovery call with Tailored Agents.';
export const metadata: Metadata = {
  title,
  description,
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
  alternates: { canonical: '/book/alex' },
  openGraph: { title, description, url: '/book/alex', images: ['/c/alex/share-image'] },
  twitter: { card: 'summary_large_image', title, description, images: ['/c/alex/share-image'] },
};
export default async function Booking() {
  if (process.env.TA_SALES_BOOKING_ENABLED !== 'true') notFound();
  const profile = await getCardProfile('alex');
  if (!profile) notFound();
  return (
    <div className={styles.shell}>
      <div className={styles.frame}>
        <header>
          <Link href="/c/alex" aria-label="Alex’s Tailored Agents card">
            <BrandLogo compact />
          </Link>
        </header>
        <div className={styles.panel}>
          <aside>
            <Link href="/c/alex" className={styles.person}>
              <Image src={cardPortraits.alex!.image} alt="" width={72} height={72} loading="eager" />
              <span>
                <strong>{profile.display_name}</strong>
                <small>{profile.title} · Tailored Agents</small>
              </span>
            </Link>
            <h1>Let’s talk about your project.</h1>
            <p>
              Tell us what’s taking up your team’s time. We’ll pick one place where automation or custom
              software could help.
            </p>
            <div className={styles.facts}>
              <span>
                <Clock3 size={18} />
                30 minutes
              </span>
              <span>
                <Phone size={17} />
                Phone call
              </span>
            </div>
          </aside>
          <Scheduler />
        </div>
        <footer>
          Need a different time or help changing a booking?{' '}
          <a href={'mailto:' + profile.email}>{profile.email}</a>
        </footer>
      </div>
    </div>
  );
}
