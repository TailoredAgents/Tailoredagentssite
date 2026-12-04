import {currentPortal} from '@/lib/revenue-share/http';
import {portalData} from '@/lib/revenue-share/portal';
import {PortalLogin,RecipientPortal} from '@/components/revenue-share/portal';
import '@/components/revenue-share/workspace.css';
export const metadata={title:'Private partner portal',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function PortalPage(){const session=await currentPortal();return <div className="agent-workspace">{session&&!session.agreementId?<RecipientPortal data={JSON.parse(JSON.stringify(await portalData(session)))}/>:<><header className="agent-heading"><div><span className="agent-eyebrow">Tailored Agents</span><h1>Your private portal</h1><p>View agreements, finish payment setup, and track your records.</p></div></header><PortalLogin/></>}</div>;}
