import 'server-only';
import {z} from 'zod';
import type {DashboardContext} from '@/lib/dashboard/data';
import {insertAuditLog} from '@/lib/dashboard/db';
import {AssistantError} from '@/lib/assistant/config';
import {access,lockSettings,transaction} from './service';
import {allowanceDecision,readAllowance} from './allowance';
import {observationGroups,observationPlan} from './observation-plan';
import {closeObservation,observation} from './observation';
import {staffed} from './adaptive';

const request=z.discriminatedUnion('operation',[
  z.object({operation:z.literal('stopObservation'),id:z.uuid()}).strict(),
  z.object({operation:z.literal('startObservation'),previous:z.uuid().nullable(),
    minutes:z.number().int().min(1).max(90),ceilingMicros:z.number().int().min(47000).max(750000),
    evidence:z.string().trim().min(10).max(240),paid:z.literal(true),
    groups:z.array(z.object({id:z.uuid(),url:z.url(),permitted:z.literal(true),
      tier:z.enum(['fast','standard'])}).strict()).length(observationPlan.length)}).strict()
]);

export async function manageObservation(c:DashboardContext,input:unknown) {
  const v=request.parse(input),ws=c.workspace.id;
  const fail=(reason:string)=>new AssistantError('observation_unavailable',reason,409);
  return transaction(async db=>{
    await access(db,c,'admin');
    const s=await lockSettings(db,ws);
    const last=await observation(db,ws);
    if(v.operation==='stopObservation'){
      if(v.id!==last?.id)throw fail('Refresh the current observation.');
      if(last.closed)return;
      await closeObservation(db,ws,v.id,'manual');
      await insertAuditLog(db,{workspaceId:ws,actorUserId:c.user.id,action:'intelligence.observation_stopped',
        targetType:'integration',metadata:{id:v.id}});
      return;
    }
    if(s.expanded_budget||(last&&!last.closed)||v.previous!==(last?.id??null)||last?.pending||
      s.enabled||s.alerts_enabled||!s.adaptive||!s.pilot_reviewed_at||s.provider_block||s.minimum_score!==75||
      process.env.LEAD_INTELLIGENCE_ENABLED!=='true'||!process.env.APIFY_API_TOKEN?.trim()||!process.env.OPENAI_API_KEY?.trim())
      throw fail('Refresh and check monitoring, the prior observation, worker, delivery and score settings.');
    const ready=await db.query(`SELECT 1 WHERE
      NOT EXISTS (SELECT 1 FROM intelligence_runs WHERE workspace_id=$1 AND status IN ('starting','running','importing','unknown'))
      AND NOT EXISTS (SELECT 1 FROM intelligence_spend WHERE workspace_id=$1 AND reserved_micros>0
        AND actual_micros IS NULL AND (kind='collection' OR observation_id IS NOT NULL OR created_at>=date_trunc('day',now(),'America/New_York')))
      AND NOT EXISTS (SELECT 1 FROM intelligence_opportunities WHERE workspace_id=$1 AND qualification_status IN ('pending','working'))
      AND NOT EXISTS (SELECT 1 FROM intelligence_alerts WHERE workspace_id=$1 AND status IN ('queued','sending'))
      AND NOT EXISTS (SELECT 1 FROM intelligence_grok_connections WHERE workspace_id=$1 AND activated_at IS NOT NULL)
      AND NOT EXISTS (SELECT 1 FROM intelligence_grok_attempts WHERE workspace_id=$1 AND status='sending')`,[ws]);
    if(!ready.rowCount)throw fail('Check pending reviews, delivery, accepted runs and unresolved charges.');
    if(allowanceDecision(await readAllowance(db,ws,s),'collection',v.ceilingMicros))
      throw fail('Insufficient daily or monthly room including existing holds.');
    const rows=(await db.query(`SELECT id,url,research_pass,research_key,research_rank,enabled,archived_at,coverage_hold,
      approved_until>now() AS active,checkpoint_at>now() AS future FROM intelligence_sources WHERE workspace_id=$1 FOR UPDATE`,[ws])).rows;
    const groups=observationGroups(rows);
    if(rows.some(g=>g.enabled||g.active)||groups.some((g,i)=>!g||g.archived_at||g.research_pass!==68||g.future||
      g.id!==v.groups[i].id||g.url!==v.groups[i].url||v.groups[i].tier!==observationPlan[i][3]))
      throw fail('Verify the exact paused primary groups, tiers and individual permissions.');
    if(groups.every(g=>g?.coverage_hold))throw fail('Resolve source coverage holds before starting.');
    const now=(await db.query('SELECT now() AS start')).rows[0].start;
    if(!staffed(now)||!staffed(new Date(now.getTime()+v.minutes*60000-1)))
      throw fail('The complete observation must fit within staffed hours, 9 AM to 6 PM Eastern.');
    const ids=v.groups.map(g=>g.id).sort();
    const {rows:[o]}=await db.query(`INSERT INTO intelligence_observations(workspace_id,started_at,deadline,ceiling_micros,source_ids)
      VALUES($1,now(),now()+make_interval(mins=>$2),$3,$4) RETURNING id,started_at,deadline`,[ws,v.minutes,v.ceilingMicros,ids]);
    for(const [i,g] of v.groups.entries()){
      // A new watch can limit its lookback but cannot clear an old hold or claim the gap.
      await db.query(`UPDATE intelligence_sources SET tier=$3,enabled=true,approval_ref=$4,
        approved_until=(SELECT deadline FROM intelligence_observations WHERE id=$5),
        next_due_at=now()+make_interval(secs=>$6::double precision),
        restart_since=CASE WHEN coverage_hold IS NULL THEN greatest(restart_since,now()-interval '30 minutes') ELSE restart_since END
        WHERE workspace_id=$1 AND id=$2`,[ws,g.id,g.tier,v.evidence,o.id,i/1000]);
    }
    await db.query('UPDATE intelligence_settings SET enabled=true,next_run_at=now(),collection_block_reason=NULL,updated_at=now() WHERE workspace_id=$1',[ws]);
    await insertAuditLog(db,{workspaceId:ws,actorUserId:c.user.id,action:'intelligence.observation_started',
      targetType:'integration',metadata:{...v,...o}});
  });
}
