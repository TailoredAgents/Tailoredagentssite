import 'server-only';
import {randomUUID} from 'node:crypto';
import {getDatabasePool} from '@/lib/dashboard/db';
import {transaction,reserve,lockSettings} from './service';
import {apify,startCollection,qualifyPost} from './provider';
import {normalizePost,facebookUrl,type Post} from './contract';
import {runAlert} from './alerts';

type Source={id:string;url:string};
const providerId=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9]{5,40}$/.test(v);
export async function importPost(workspaceId:string,source:Source,raw:unknown){
 const p=normalizePost(raw,source.url);await getDatabasePool().query(`INSERT INTO intelligence_opportunities(id,workspace_id,source_id,source_key,post_url,original_text,author_name,author_id,comments,posted_at,time_verified)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10,$11) ON CONFLICT(workspace_id,source_key) DO UPDATE SET comments=EXCLUDED.comments,updated_at=now()`,[randomUUID(),workspaceId,source.id,p.key,p.url,p.text,p.authorName,p.authorId,JSON.stringify(p.comments),p.postedAt,p.timeVerified]);
}
async function collect(){
 const pool=getDatabasePool();
 // Expired creation leases are uncertain, never an excuse for a second charged POST.
 await pool.query("UPDATE intelligence_runs SET status='unknown',error_code='collection_start_unknown',updated_at=now() WHERE status='starting' AND lease_until<now()");
 const job=await transaction(async db=>{
 const row=(await db.query(`SELECT r.* FROM intelligence_runs r JOIN intelligence_settings s ON s.workspace_id=r.workspace_id JOIN workspaces w ON w.id=r.workspace_id AND w.status='active' WHERE s.enabled AND r.status IN ('running','importing') AND (r.lease_until IS NULL OR r.lease_until<now()) ORDER BY r.created_at LIMIT 1 FOR UPDATE OF r SKIP LOCKED`)).rows[0];
 if(row){row.token=randomUUID();await db.query("UPDATE intelligence_runs SET lease_token=$2,lease_until=now()+interval '2 minutes' WHERE id=$1",[row.id,row.token]);return row;}
 if(!process.env.APIFY_API_TOKEN)return null;
 const s=(await db.query(`SELECT s.* FROM intelligence_settings s JOIN workspaces w ON w.id=s.workspace_id AND w.status='active' WHERE s.enabled AND s.next_run_at<=now() AND EXISTS(SELECT 1 FROM intelligence_sources g WHERE g.workspace_id=s.workspace_id AND g.enabled) AND NOT EXISTS(SELECT 1 FROM intelligence_runs r WHERE r.workspace_id=s.workspace_id AND r.status IN ('starting','running','importing','unknown')) ORDER BY s.next_run_at LIMIT 1 FOR UPDATE OF s SKIP LOCKED`)).rows[0];if(!s)return null;
 await db.query("UPDATE intelligence_settings SET next_run_at=now()+interval '1 minute'*interval_minutes WHERE workspace_id=$1",[s.workspace_id]);
 const spend=await reserve(db,s.workspace_id,'collection',500000);if(!spend)return null;
 const sources=(await db.query('SELECT id,url FROM intelligence_sources WHERE workspace_id=$1 AND enabled ORDER BY id LIMIT 25',[s.workspace_id])).rows as Source[];
 const id=randomUUID(),token=randomUUID();await db.query("INSERT INTO intelligence_runs(id,workspace_id,spend_id,source_snapshot,lease_token,lease_until) VALUES($1,$2,$3,$4::jsonb,$5,now()+interval '2 minutes')",[id,s.workspace_id,spend,JSON.stringify(sources),token]);return {id,workspace_id:s.workspace_id,status:'starting',source_snapshot:sources,spend_id:spend,token};
 });if(!job)return false;
 const sources=job.source_snapshot as Source[];
 try{
 if(job.status==='starting'){
 const r=await startCollection(sources.map(s=>s.url));if(!providerId(r?.id)||!providerId(r?.defaultDatasetId))throw Error('invalid_provider_identity');
 await pool.query("UPDATE intelligence_runs SET provider_id=$2,dataset_id=$3,status='running',lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_token=$4 AND status IN ('starting','unknown')",[job.id,r.id,r.defaultDatasetId,job.token]);return true;
 }
 if(!providerId(job.provider_id)||!providerId(job.dataset_id))throw Error('invalid_provider_identity');
 if(job.status==='running'){
 const r=(await apify(`actor-runs/${job.provider_id}`)).data;
 if(r?.id!==job.provider_id||r?.defaultDatasetId!==job.dataset_id)throw Error('invalid_provider_identity');
 if(['READY','RUNNING','ABORTING','TIMING-OUT'].includes(r.status)){await pool.query('UPDATE intelligence_runs SET lease_until=NULL WHERE id=$1 AND lease_token=$2',[job.id,job.token]);return true;}
 if(!['SUCCEEDED','FAILED','TIMED-OUT','ABORTED'].includes(r.status))throw Error('unknown_provider_status');
 // Only release the unused reservation when the provider confirms a final cost.
 await transaction(async db=>{await lockSettings(db,job.workspace_id);if(typeof r.usageTotalUsd==='number'&&Number.isFinite(r.usageTotalUsd)&&r.usageTotalUsd>=0){const cost=Math.ceil(r.usageTotalUsd*1e6);await db.query('UPDATE intelligence_spend SET reserved_micros=$2 WHERE id=$1',[job.spend_id,cost]);if(cost>500000)await db.query('UPDATE intelligence_settings SET enabled=false WHERE workspace_id=$1',[job.workspace_id]);}
 await db.query("UPDATE intelligence_runs SET status=$3,error_code=$4,lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_token=$2",[job.id,job.token,r.status==='SUCCEEDED'?'importing':'failed',r.status==='SUCCEEDED'?null:'provider_run_failed']);});return true;
 }
 const offset=Number(job.item_offset),limit=Math.min(100,500-offset);
 const rows=await apify(`datasets/${job.dataset_id}/items?format=json&clean=true&offset=${offset}&limit=${limit}`);
 if(!Array.isArray(rows)||rows.length>limit)throw Error('invalid_dataset');let imported=0,rejected=0;
 for(const raw of rows){
 let source:Source|undefined;try{const input=facebookUrl(raw.inputUrl||raw.facebookUrl,true);source=sources.find(s=>s.url===input);}catch{}
 if(!source){rejected++;continue;}
 // A group paused while a collection was running no longer imports new opportunities.
 if(!(await pool.query('SELECT 1 FROM intelligence_sources WHERE workspace_id=$1 AND id=$2 AND enabled',[job.workspace_id,source.id])).rowCount)continue;
 try{await importPost(job.workspace_id,source,raw);imported++;}catch(e){if(e instanceof Error&&(e.message.includes('Post')||e.message.includes('URL')||e.message.includes('post')||e.name==='ZodError'))rejected++;else throw e;}
 }
 const done=rows.length<limit||offset+rows.length>=500;
 await pool.query("UPDATE intelligence_runs SET item_offset=item_offset+$3,imported=imported+$4,status=$5,error_code=COALESCE($6,error_code),lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_token=$2",[job.id,job.token,rows.length,imported,done?'completed':'importing',rejected?'some_rows_rejected':null]);
 }catch{await pool.query("UPDATE intelligence_runs SET status=$3,error_code=$4,lease_until=NULL,updated_at=now() WHERE id=$1 AND lease_token=$2",[job.id,job.token,job.status==='starting'?'unknown':'failed',job.status==='starting'?'collection_start_unknown':'collection_read_failed']);}
 return true;
}
async function qualify(){
 if(!process.env.OPENAI_API_KEY)return false;const pool=getDatabasePool();
 await pool.query("UPDATE intelligence_opportunities SET qualification_status='failed',error_code='qualification_unknown',lease_until=NULL WHERE qualification_status='working' AND lease_until<now()");
 const job=await transaction(async db=>{
 const o=(await db.query(`SELECT o.*,s.focus FROM intelligence_opportunities o JOIN intelligence_settings s ON s.workspace_id=o.workspace_id JOIN workspaces w ON w.id=o.workspace_id AND w.status='active' JOIN intelligence_sources g ON g.id=o.source_id AND g.enabled WHERE s.enabled AND o.qualification_status='pending' AND o.status<>'dismissed' ORDER BY o.created_at LIMIT 1 FOR UPDATE OF o SKIP LOCKED`)).rows[0];if(!o)return null;
 const spend=await reserve(db,o.workspace_id,'ai',10000);if(!spend)return null;const token=randomUUID();await db.query("UPDATE intelligence_opportunities SET qualification_status='working',lease_token=$2,lease_until=now()+interval '2 minutes' WHERE id=$1",[o.id,token]);return {...o,token,spend};
 });if(!job)return false;
 const p:Post={key:job.source_key,url:job.post_url,text:job.original_text,authorName:job.author_name,authorId:job.author_id,postedAt:job.posted_at?.toISOString()??null,timeVerified:job.time_verified,comments:job.comments};
 try{const result=await qualifyPost(p,job.focus),q=result.qualification;await transaction(async db=>{await lockSettings(db,job.workspace_id);if(result.costMicros!==null){await db.query('UPDATE intelligence_spend SET reserved_micros=$2 WHERE id=$1',[job.spend,result.costMicros]);if(result.costMicros>10000)await db.query('UPDATE intelligence_settings SET enabled=false WHERE workspace_id=$1',[job.workspace_id]);}await db.query("UPDATE intelligence_opportunities SET qualification_status='completed',qualification=$3::jsonb,score=$4,draft=CASE WHEN revision=$6 THEN $5 ELSE draft END,revision=revision+1,error_code=NULL,updated_at=now() WHERE id=$1 AND lease_token=$2 AND qualification_status='working'",[job.id,job.token,JSON.stringify(q),q.score,q.suggestedComment,job.revision]);});}
 catch{await pool.query("UPDATE intelligence_opportunities SET qualification_status='failed',error_code='qualification_failed',updated_at=now() WHERE id=$1 AND lease_token=$2 AND qualification_status='working'",[job.id,job.token]);}return true;
}
/** Bounded parallel qualification; the existing cron can drain another batch only after progress. */
export async function runIntelligenceWorker(){
 if(process.env.LEAD_INTELLIGENCE_ENABLED!=='true')return {checked:0,more:false};
 const results=await Promise.allSettled([collect(),qualify(),qualify(),qualify()]);
 const alert=await runAlert().catch(()=>false);
 return {checked:results.filter(r=>r.status==='fulfilled'&&r.value).length+Number(alert),failed:results.filter(r=>r.status==='rejected').length,more:results.slice(1).every(r=>r.status==='fulfilled'&&r.value===true)};
}
