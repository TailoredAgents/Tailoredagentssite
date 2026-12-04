import {notFound} from 'next/navigation';
import {referralLink} from '@/lib/revenue-share/referrals';
import {ReferralForm} from '@/components/revenue-share/referral-form';
import '@/components/revenue-share/workspace.css';
export const metadata={title:'An introduction to Tailored Agents',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function ReferralPage({params}:{params:Promise<{code:string}>}){const {code}=await params,r=await referralLink(code);if(!r)notFound();return <div className="agent-workspace"><header className="agent-heading"><div><span className="agent-eyebrow">Tailored Agents</span><h1>Let’s put your workflows to work.</h1><p>Introduced by {r.name}. Tell us about your business and where custom AI or automation could help.</p></div></header><ReferralForm code={code}/></div>;}
