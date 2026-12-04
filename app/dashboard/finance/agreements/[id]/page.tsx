import {requireDashboardContext} from '@/lib/dashboard/data';
import {getAgreement} from '@/lib/revenue-share/service';
import {AgreementReview} from '@/components/revenue-share/agreement-admin';
import '@/components/revenue-share/workspace.css';
export const metadata={title:'Review agreement'};
export default async function AgreementPage({params}:{params:Promise<{id:string}>}){const c=await requireDashboardContext(),{id}=await params,data=await getAgreement(c,id);return <div className="agent-workspace"><AgreementReview data={JSON.parse(JSON.stringify(data))} currentUserId={c.user.id}/></div>;}
