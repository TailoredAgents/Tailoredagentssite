import {invitation,signingDocument} from '@/lib/revenue-share/signing';
import {currentPortal} from '@/lib/revenue-share/http';
import {PortalLogin,SigningView} from '@/components/revenue-share/portal';
import '@/components/revenue-share/workspace.css';
export const metadata={title:'Review your agreement',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default async function SignPage({params}:{params:Promise<{token:string}>}){const {token}=await params,invite=await invitation(token),session=await currentPortal();let agreement=null;if(invite&&session&&session.identityId===invite.identity_id)agreement=await signingDocument(session,invite.id);else if(session?.agreementId)agreement=await signingDocument(session,session.agreementId).catch(()=>null);return <div className="agent-workspace"><header className="agent-heading"><div><span className="agent-eyebrow">Tailored Agents · Secure signing</span><h1>Your agreement</h1><p>Review the complete terms, sign securely, and keep a copy.</p></div></header>{agreement?<SigningView agreement={JSON.parse(JSON.stringify(agreement))}/>:invite?<PortalLogin invite={token}/>:<section className="agent-card"><h2>This link is no longer available</h2><p>Ask your company representative for a replacement link, or sign in to see completed agreements.</p><a href="/partner-portal">Open private portal</a></section>}</div>;}
