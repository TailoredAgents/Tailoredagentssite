import 'server-only';
import type {DashboardContext} from '@/lib/dashboard/data';
import {getDatabasePool} from '@/lib/dashboard/db';
import {requireSource,scopes} from '@/lib/conversations/access';
import {originVisible} from './managed/origin';
import type {RoutineSource} from './routine-contract';
export type VisionOrigin={kind:'vision';id:string;leadId:string};
/** A saved brief is historical, but reading it still requires access to its source records. */
export async function routineDocumentVisible(c:DashboardContext,sources:(RoutineSource|{kind:'managed';id:string}|VisionOrigin)[]):Promise<boolean>{
 const db=getDatabasePool();
 let current:Awaited<ReturnType<typeof scopes>>|undefined;
 for(const s of sources){const values=[c.workspace.id,c.user.id,s.id];let allowed=false;
  if(s.kind==='vision'){
   try{
    current??=await scopes(c);
    const row=await requireSource(c,s.id,current);
    allowed=(row.channel==='email'||row.channel==='call')&&!!(await db.query(
     `SELECT 1 FROM crm_conversation_sources s
      JOIN crm_conversations t ON s.conversation_id=t.id AND t.workspace_id=s.workspace_id
      JOIN leads l ON l.id=t.lead_id AND l.workspace_id=t.workspace_id
      WHERE s.workspace_id=$1 AND s.id=$2 AND l.id=$3 AND s.deleted_at IS NULL
      AND t.deleted_at IS NULL AND t.merged_into_id IS NULL AND l.anonymized_at IS NULL`,
     [c.workspace.id,s.id,s.leadId])).rowCount;
   }catch{return false;}
  }
  if(s.kind==='managed')allowed=await originVisible(c,s.id);
  if(s.kind==='task')allowed=!!(await db.query('SELECT 1 FROM crm_tasks t JOIN crm_opportunities o ON o.id=t.opportunity_id AND o.workspace_id=t.workspace_id JOIN crm_businesses b ON b.id=o.business_id AND b.workspace_id=t.workspace_id WHERE t.workspace_id=$1 AND t.owner_user_id=$2 AND t.id=$3 AND b.anonymized_at IS NULL',values)).rowCount;
  if(s.kind==='project')allowed=!!(await db.query('SELECT 1 FROM projects WHERE workspace_id=$1 AND owner_user_id=$2 AND id=$3',values)).rowCount;
  if(s.kind==='milestone')allowed=!!(await db.query('SELECT 1 FROM project_milestones m JOIN projects p ON p.id=m.project_id WHERE p.workspace_id=$1 AND p.owner_user_id=$2 AND m.id=$3',values)).rowCount;
  if(s.kind==='booking')allowed=!!(await db.query('SELECT 1 FROM booking_slots b JOIN smart_card_profiles p ON p.workspace_id=b.workspace_id AND p.slug=b.profile_slug WHERE b.workspace_id=$1 AND lower(p.email)=lower($2) AND b.id=$3',[c.workspace.id,c.user.email,s.id])).rowCount;
  if(s.kind==='conversation'){
   allowed=!!(await db.query('SELECT 1 FROM crm_conversation_sources s JOIN crm_conversations c ON c.id=s.conversation_id AND c.workspace_id=s.workspace_id WHERE s.workspace_id=$1 AND c.owner_user_id=$2 AND s.id=$3 AND s.visible AND c.deleted_at IS NULL AND c.merged_into_id IS NULL',values)).rowCount;
   if(allowed)try{await requireSource(c,s.id,await scopes(c));}catch{return false;}
  }
  if(!allowed)return false;
 }
 return true;
}
