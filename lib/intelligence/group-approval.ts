import 'server-only';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {AssistantError} from '@/lib/assistant/config';
import type {DashboardContext} from '@/lib/dashboard/data';
import {insertAuditLog} from '@/lib/dashboard/db';
import {access,lockSettings,transaction} from './service';
import {budgetWorkspace,expandedLimits,readAllowance} from './allowance';
import {requireNoObservation} from './observation';
import {filteredCandidates} from './empty-review';
import {filteredWindow} from './filtered-window';
import {inspectAccessLog} from './access-log';
import {readRunLog} from './provider';
import {approvedAddress,receiptUrl,reservedAddresses,verifiedName} from './source-alias';
import {numericAlias} from './research-pool';
import {watchScope,doorScope} from './contract';
import {numericGroup,selectedScope} from './thedoor';

const schema=z.strictObject({
  operation:z.literal('authorizeGroups'),revision:z.uuid(),until:z.iso.datetime({offset:true}),
  reference:z.string().trim().min(5).max(240),publicAndAuthorized:z.literal(true),
  scope:z.enum([watchScope,doorScope]),approvePaidCollection:z.literal(true),verifiedDistinct:z.literal(true),
  freshOnly:z.literal(true).optional(),
  groups:z.array(z.strictObject({
    name:z.string().trim().min(1).max(100),tier:z.enum(['fast','standard','slow']),
    url:z.string().refine(approvedAddress),
    // null means definitely new. A saved group also needs its exact last paid run.
    previous:z.strictObject({id:z.uuid(),provider:z.string().regex(/^[a-zA-Z0-9]{5,40}$/)}).nullable(),
  })).min(1).max(20),
});
const conflict=()=>new AssistantError('source_conflict','Check for duplicate names, aliases, archived groups or changes to the last receipt. Nothing was added.',409);
const missing=(name:string)=>new AssistantError('source_proof',name+' needs a settled, identifiable filtered result without access warnings. Nothing was added.',409);
const key=(v:string)=>v.normalize('NFKC').replace(/\s+/g,' ').trim().toLowerCase();
// Existing verified named identities may only use their saved URL.
const excluded=new Set([numericAlias,...reservedAddresses]);

export async function authorizeGroups(c:DashboardContext,input:unknown){
  const v=schema.parse(input),ws=c.workspace.id;
  const door=v.scope===doorScope;
  if(v.scope!==selectedScope()||(door&&(v.freshOnly||v.groups.some(g=>g.previous||!numericGroup(g.url)))))
    throw new AssistantError('invalid_approval','Use new numeric groups only for this provider. Review existing approvals individually.',400);
  const names=new Set(v.groups.map(g=>key(g.name))),urls=new Set(v.groups.map(g=>g.url));
  if(names.size!==v.groups.length || urls.size!==v.groups.length || v.groups.some(g=>excluded.has(g.url)||(!g.previous&&verifiedName(g.url))))throw conflict();
  const renewals=v.groups.flatMap(g=>g.previous?[g.previous]:[]);
  // Do not let user input select arbitrary logs. Read only the workspace's
  // exact, settled receipt outside the write transaction, then check it again.
  if(v.freshOnly && (renewals.length!==v.groups.length||v.groups.some(g=>verifiedName(g.url))))throw conflict();
  const proof=filteredCandidates(v.freshOnly?'fresh':'renewal')+' AND g.workspace_id=$1 AND g.id=ANY($2::uuid[])';
  const args=[ws,renewals.map(p=>p.id)];
  const owner=async(db:Parameters<typeof access>[0])=>{
    if(await access(db,c,'admin')!=='owner'||ws!==budgetWorkspace)throw new AssistantError('access_denied','Only the workspace owner can approve this list.',403);
  };
  const logs=new Map<string,string>();
  if(renewals.length){
    const prior=await transaction(async db=>{await owner(db);return (await db.query(proof,args)).rows;});
    const ids=[...new Set(renewals.map(p=>p.provider))];
    for(const g of v.groups)if(g.previous&&!prior.some(x=>x.source_id===g.previous?.id&&x.provider_id===g.previous?.provider&&x.url===g.url&&!x.missing))throw missing(g.name);
    for(let i=0;i<ids.length;i+=3)await Promise.all(ids.slice(i,i+3).map(async id=>{
      logs.set(id,await readRunLog(id).catch(()=>''));
    }));
  }
  await transaction(async db=>{
    await owner(db);
    const s=await lockSettings(db,ws);
    await requireNoObservation(db,ws);
    const room=await readAllowance(db,ws,s);
    if(!s.enabled||!s.adaptive||!s.pilot_reviewed_at||s.provider_block||s.alerts_enabled||
       s.budget_revision!==v.revision||room.dailyLimit!==expandedLimits.daily||room.monthlyLimit!==expandedLimits.monthly)
      throw new AssistantError('refresh','Check the current monitoring settings and limits.',409);
    const existing=(await db.query('SELECT id,url,name,archived_at FROM intelligence_sources WHERE workspace_id=$1',[ws])).rows;
    if(existing.filter(x=>!x.archived_at).length+v.groups.length-renewals.length>1000)throw conflict();
    const rows=renewals.length?(await db.query(proof+' FOR UPDATE OF g,x',args)).rows:[];
    const batch=randomUUID();
    for(const g of v.groups){
      const hits=existing.filter(x=>receiptUrl(x.url.toLowerCase())===receiptUrl(g.url)||key(x.name)===key(g.name));
      const id=g.previous?.id??randomUUID();
      if(g.previous){
        if(hits.length!==1||hits[0].id!==id||hits[0].url!==g.url||hits[0].name!==g.name||hits[0].archived_at)throw conflict();
        const x=rows.find(r=>r.source_id===id&&r.provider_id===g.previous?.provider);
        if(!x||x.missing||(x.enabled&&!v.freshOnly&&!verifiedName(g.url)))throw missing(g.name);
        const log=logs.get(x.provider_id)??'';
        if(v.freshOnly){
          const check=inspectAccessLog(log,{created_at:x.start,build_ref:x.build,source_snapshot:x.source_snapshot},x.total);
          if(!check.complete||check.blocked.has(id)||x.warned.some((other:string)=>!check.blocked.has(other)))throw missing(g.name);
        }
        const evidence=filteredWindow(log,x);
        if(evidence.kind!=='filtered')throw missing(g.name);
        // Bind exactly one fresh window to this approval's opening timestamp.
        // last_dispatch_at and the unique recovery index consume it on lease.
        await db.query(`UPDATE intelligence_run_sources SET empty_review='filtered',filtered_latest=$3,
          empty_step=$4,recovery_after=now() WHERE source_id=$1 AND run_id=$2`,[id,x.id,evidence.latest,v.freshOnly?2:1]);
      }else{
        if(hits.length)throw conflict();
        await db.query('INSERT INTO intelligence_sources(id,workspace_id,url,name,enabled) VALUES($1,$2,$3,$4,false)',[id,ws,g.url,g.name]);
      }
      // An explicit second window moves only the forward watch boundary and due time.
      // Matching recovery_after to watch_opened_at prevents automatic chaining on another empty.
      const saved=v.freshOnly?await db.query(`UPDATE intelligence_sources SET watch_opened_at=now(),next_due_at=now()
        WHERE id=$1 AND workspace_id=$2 AND enabled AND tier=$3 AND approved_until>clock_timestamp()
        AND date_trunc('milliseconds',approved_until)=$4::timestamptz AND archived_at IS NULL`,[id,ws,g.tier,v.until]):
        await db.query(`UPDATE intelligence_sources SET enabled=true,tier=$3,approval_ref=$4,approved_until=$5,thedoor_approved_at=CASE WHEN $7 THEN now() END,
        watch_opened_at=now(),next_due_at=now() WHERE id=$1 AND workspace_id=$2 AND (NOT enabled OR ($6 AND tier=$3 AND date_trunc('milliseconds',approved_until)=$5::timestamptz))
        AND archived_at IS NULL AND $5::timestamptz>clock_timestamp()`,[id,ws,g.tier,v.reference,v.until,!!g.previous&&verifiedName(g.url),door]);
      if(saved.rowCount!==1)throw conflict();
      await insertAuditLog(db,{workspaceId:ws,actorUserId:c.user.id,action:v.freshOnly?'intelligence.fresh_window':'intelligence.source_authorized',
        targetType:'intelligence_source',targetId:id,metadata:{...g,batch,scope:v.scope,until:v.until,reference:v.reference,
          publicAndAuthorized:true,verifiedDistinct:true,approvePaidCollection:true,budgetRevision:v.revision}});
    }
  });
}
