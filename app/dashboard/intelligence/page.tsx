import {requireDashboardContext} from '@/lib/dashboard/data';
import {workspace} from '@/lib/intelligence/service';
import {IntelligenceWorkspace} from '@/components/intelligence/workspace';
import {z} from 'zod';
import './intelligence.css';
export const metadata={title:'Opportunity Scraper'};
export default async function Page({searchParams}:{searchParams:Promise<{opportunity?:string}>}){
 const c=await requireDashboardContext(),p=await searchParams,id=z.uuid().safeParse(p.opportunity);
 const data=await workspace(c,1,'active',id.success?id.data:undefined);
 return <><header className="dashboard-topbar"><div><span>Sales & prospects</span><strong>Opportunity Scraper</strong></div></header><main className="dashboard-content intelligence"><IntelligenceWorkspace initial={data}/></main></>;
}
