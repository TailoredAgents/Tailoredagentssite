import 'server-only';

import { cohort,cohortMembers,needsControl } from './cohort';
import { staffed } from './adaptive';
import { z } from 'zod';
import type { DashboardContext } from '@/lib/dashboard/data';
import { insertAuditLog } from '@/lib/dashboard/db';
import { AssistantError } from '@/lib/assistant/config';
import { access, batchLimit, lockSettings, transaction } from './service';
import {allowanceDecision,readAllowance} from './allowance';

const grant=z.strictObject({id:z.uuid(),url:z.string().url(),reference:z.string().trim().min(5).max(240),
  permitted:z.literal(true),minute:z.iso.datetime().optional(),control:z.string().regex(/^\d{5,30}$/).optional()});
const cohortApproval=z.object({operation:z.literal('startCohort'),groups:z.array(grant).length(6),
  evidence:z.string().trim().min(5).max(240),reviewed:z.literal(true),approvePaidCohort:z.literal(true),
  minimumScore:z.number().int().min(75).max(100),reviewTestId:z.uuid().optional(),
  privateReviewOnly:z.literal(true).optional(), independent:z.literal(true).optional()}).strict();
const approval = z.strictObject({
  operation:z.literal('startBatchPilot'),
  groups: z.array(z.strictObject({id:z.uuid(),url:z.string().url()})).length(2),
  evidence:z.string().trim().min(5).max(240),
  reviewed:z.literal(true),
  approvePaidPair:z.literal(true),
  reviewTestId:z.uuid().optional(),
});

export async function startBatchPilot(c:DashboardContext,input:unknown) {
  const next=(input as {operation?:string})?.operation==='startCohort';
  const v=next ? cohortApproval.parse(input) : approval.parse(input), ws=c.workspace.id;
  const fail=()=>new AssistantError('pilot_not_ready',
    next?'Check the nine settled starts, paused sources, individual permissions, controls and staffed window.':'Pause processing and delivery. Review six settled attempts, clear pending work and approve exactly two fast core groups for at least 30 minutes. Refresh and check the pair.',409);
  return transaction(async db=>{
    await access(db,c,'admin');
    const s=await lockSettings(db,ws);
    if(s.enabled || s.alerts_enabled || !s.adaptive || s.pilot_reviewed_at || (next ? !s.batch_started_at || s.previous_pair || s.batch_sources?.length!==2 : s.batch_started_at) ||
       (s.provider_block && s.provider_block!=='pilot_review') ||
       process.env.LEAD_INTELLIGENCE_ENABLED!=='true' || !process.env.APIFY_API_TOKEN?.trim() ||
       !process.env.OPENAI_API_KEY?.trim()) throw fail();
    const ready=await db.query(`SELECT 1 WHERE
      (SELECT count(*) FROM intelligence_runs r WHERE workspace_id=$1 AND EXISTS
        (SELECT 1 FROM intelligence_run_sources x WHERE x.run_id=r.id AND x.since_at IS NOT NULL))=$2
      AND NOT EXISTS (SELECT 1 FROM intelligence_runs WHERE workspace_id=$1
        AND status IN ('starting','running','importing','unknown'))
      AND NOT EXISTS (SELECT 1 FROM intelligence_spend WHERE workspace_id=$1 AND reserved_micros>0
        AND actual_micros IS NULL AND (kind='collection' OR created_at>=date_trunc('day',now(),'America/New_York')))
      AND NOT EXISTS (SELECT 1 FROM intelligence_opportunities WHERE workspace_id=$1
        AND qualification_status IN ('pending','working'))
      AND NOT EXISTS (SELECT 1 FROM intelligence_alerts WHERE workspace_id=$1 AND status IN ('queued','sending'))
      AND NOT EXISTS (SELECT 1 FROM intelligence_grok_connections WHERE workspace_id=$1 AND activated_at IS NOT NULL)`,[ws,next?9:6]);
    if(!ready.rowCount)throw fail();
    if(v.reviewTestId){
      const test=await db.query(`SELECT a.id,a.status,a.handoff_id FROM intelligence_grok_attempts a
        JOIN intelligence_grok_connections c ON c.id=a.connection_id AND c.workspace_id=a.workspace_id
        WHERE a.workspace_id=$1 AND c.activated_at IS NULL ORDER BY a.started_at DESC LIMIT 1`,[ws]);
      const last=test.rows[0];
      if(!last||last.id!==v.reviewTestId||last.status!=='accepted'||last.handoff_id)
        throw new AssistantError('pilot_test','Verify the latest matching test with Alex before approving a handoff.',409);
    }
    if(allowanceDecision(await readAllowance(db,ws,s),'collection',batchLimit))
      throw new AssistantError('pilot_budget','Check daily and monthly headroom before starting the bounded test.',409);
    if ('approvePaidCohort' in v) {
      const now=new Date();
      const controls=v.groups.filter(g=>g.control);
      if (v.groups.some((g,i)=>!!g.minute!==!!g.control || (needsControl(cohort[i][0])&&!g.control) ||
          (!!g.minute && (Date.parse(g.minute)>now.getTime() || Date.parse(g.minute)<now.getTime()-30*60000))) ||
          !staffed(now)||!staffed(new Date(now.getTime()+30*60000)) ||
          (v.reviewTestId&&!v.privateReviewOnly) || new Set(controls.map(g=>g.control)).size!==controls.length) throw fail();
      const rows=(await db.query(`SELECT id,url,research_key,research_rank,research_pass,enabled,approved_until>now() AS active,
          checkpoint_at>now() AS future FROM intelligence_sources WHERE workspace_id=$1 AND archived_at IS NULL FOR UPDATE`,[ws])).rows;
      const selected=cohortMembers(rows);
      if (rows.some(g=>g.enabled||g.active) || selected.some((g,i)=>!g||g.research_pass!==68||g.future||
        v.groups[i].id!==g.id||v.groups[i].url!==g.url)) throw fail();
      const ids=v.groups.map(g=>g.id).sort();
      // All six grants and the paid window are one transaction. Never erase
      // a prior watermark to make a cold group look current.
      for(const g of v.groups) await db.query(`UPDATE intelligence_sources SET tier='fast',enabled=true,coverage_hold=NULL,
        approval_ref=$3,approved_until=now()+interval '30 minutes',next_due_at=now()
        WHERE workspace_id=$1 AND id=$2`,[ws,g.id,g.reference]);
      const {rows:[row]}=await db.query(`UPDATE intelligence_settings SET enabled=true,provider_block=NULL,
        previous_pair=jsonb_build_object('started',batch_started_at,'until',batch_until,
          'sources',batch_sources,'test',batch_test_id),
        collection_block_reason=NULL,batch_started_at=now(),batch_until=now()+interval '30 minutes',
        batch_sources=$2,batch_test_id=$3,alex_minimum_score=$4,cohort_controls=$5,independent_sources=$6,updated_at=now()
        WHERE workspace_id=$1 RETURNING batch_until`,[ws,ids,v.reviewTestId??null,v.minimumScore,JSON.stringify(Object.fromEntries(controls.map(g=>[g.id,{id:g.control,minute:g.minute}]))),!!v.independent]);
      await insertAuditLog(db,{workspaceId:ws,actorUserId:c.user.id,action:'intelligence.cohort_approved',
        targetType:'integration',metadata:{...v,until:row.batch_until,startingAttempts:9,maximumAttempts:12,maximumMicros:batchLimit}});
      return;
    }
    const pair=(await db.query(`SELECT id,url,approval_ref,approved_until>=now()+interval '30 minutes'
      AND tier='fast' AND research_rank IS NOT NULL AND archived_at IS NULL AS valid
      FROM intelligence_sources WHERE workspace_id=$1 AND enabled ORDER BY id FOR UPDATE`,[ws])).rows;
    if(pair.length!==2||pair.some(g=>!g.valid||!g.approval_ref||
      !v.groups.some(p=>p.id===g.id&&p.url===g.url)))throw fail();
    const ids=pair.map(g=>g.id);
    // Shorten grants only. The normal expiry checks stop collection and review
    // even when the operator leaves before the last scheduled pass.
    await db.query(`UPDATE intelligence_sources SET approved_until=now()+interval '30 minutes',
      next_due_at=now() WHERE workspace_id=$1 AND id=ANY($2::uuid[])`,[ws,ids]);
    const {rows:[row]}=await db.query(`UPDATE intelligence_settings SET enabled=true,
      provider_block=NULL,batch_started_at=now(),batch_until=now()+interval '30 minutes',
      batch_sources=$2,batch_test_id=$3,updated_at=now() WHERE workspace_id=$1 RETURNING batch_until`,[ws,ids,v.reviewTestId??null]);
    await insertAuditLog(db,{workspaceId:ws,actorUserId:c.user.id,action:'intelligence.batch_pilot_approved',
      targetType:'integration',metadata:{groups:v.groups,evidence:v.evidence,until:row.batch_until,
        testForOneManualHandoff:v.reviewTestId??null,startingAttempts:6,maximumAttempts:9,maximumMicros:batchLimit}});
  });
}
