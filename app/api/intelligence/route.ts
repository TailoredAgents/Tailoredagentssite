import {z} from 'zod';
import {getOptionalDashboardContext} from '@/lib/dashboard/data';
import {AssistantError,json} from '@/lib/assistant/config';
import {body,checkOrigin,endpoint,limitRequest} from '@/lib/assistant/http';
import {workspace,changeBudget,saveSettings,source,updateOpportunity,prospect,searchProspects,salesEvent,authorizeSource,resumeProvider,confirmQuiet} from '@/lib/intelligence/service';
import {statuses,doorScope} from '@/lib/intelligence/contract';
import {selectedScope} from '@/lib/intelligence/thedoor';
import {manageGrok} from '@/lib/intelligence/grok-delivery';
import {replaceCore} from '@/lib/intelligence/core-import';
import {reviewAlias} from '@/lib/intelligence/alias-review';
import {authorizeGroups} from '@/lib/intelligence/group-approval';
import {startBatchPilot} from '@/lib/intelligence/batch-pilot';
import {manageObservation} from '@/lib/intelligence/observation-actions';
export const runtime='nodejs';
export const dynamic='force-dynamic';
async function context(){const c=await getOptionalDashboardContext();if(!c)throw new AssistantError('unauthorized','Sign in to continue.',401);return c;}
export async function GET(request:Request){return endpoint(async()=>{const c=await context(),p=new URL(request.url).searchParams;
 if(p.has('search'))return json({prospects:await searchProspects(c,(p.get('search')||'').slice(0,120))});
 const page=z.coerce.number().int().min(1).max(10000).parse(p.get('page')||1),filter=z.enum(['active','all','irrelevant','failed',...statuses]).parse(p.get('filter')||'active'),id=p.get('opportunity');return json(await workspace(c,page,filter,id?z.uuid().parse(id):undefined));});}
export async function POST(request:Request){return endpoint(async()=>{checkOrigin(request,true);const c=await context();await limitRequest(request,'intelligence-write',30);const v=await body(request,request.headers.get('x-core-list')==='1'?1500000:20000);
 if(selectedScope()===doorScope&&['startBatchPilot','startCohort','startObservation','confirmQuiet'].includes(String(v.operation)))
   throw new AssistantError('invalid_approval','Legacy approvals and quiet confirmations are unavailable for TheDoor.',409);
 if(v.operation==='grok')return json(await manageGrok(c,v.connection));
 if(v.operation==='replaceCore')await replaceCore(c,v);
 else if(v.operation==='budget')await changeBudget(c,v);
 else if(v.operation==='settings')await saveSettings(c,v);
 else if(v.operation==='source')await source(c,v);
 else if(v.operation==='authorizeSource')await authorizeSource(c,v);
 else if(v.operation==='reviewAlias')return json(await reviewAlias(c,v));
 else if(v.operation==='authorizeGroups')await authorizeGroups(c,v);
 else if(v.operation==='confirmQuiet')await confirmQuiet(c,v);
 else if(v.operation==='resumeProvider')await resumeProvider(c,v);
 else if(v.operation==='startBatchPilot'||v.operation==='startCohort')await startBatchPilot(c,v);
 else if(v.operation==='startObservation'||v.operation==='stopObservation')await manageObservation(c,v);
 else if(v.operation==='salesEvent')return json(await salesEvent(c,v));
 else if(v.operation==='review')await updateOpportunity(c,v);
 else if(v.operation==='prospect')return json({leadId:await prospect(c,v)});
 else throw new AssistantError('invalid_request','Unknown action.');return json({ok:true});});}
