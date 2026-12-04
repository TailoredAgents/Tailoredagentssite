import {requireDashboardContext} from '@/lib/dashboard/data';
import {agentWorkspace} from '@/lib/revenue-share/service';
import {commercialWorkspace} from '@/lib/commercial/service';
import {AgreementAdmin} from '@/components/revenue-share/admin';
import '@/components/revenue-share/workspace.css';
export const metadata={title:'Agreements & revenue sharing'};
export default async function AgreementsPage(){const c=await requireDashboardContext(),data=await agentWorkspace(c),choices=await commercialWorkspace(c);return <div className="agent-workspace"><AgreementAdmin data={JSON.parse(JSON.stringify({...data,choices,currentUserId:c.user.id}))}/></div>;}
