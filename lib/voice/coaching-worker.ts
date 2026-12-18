import "server-only";
import {z} from "zod";
import type {DashboardContext} from "@/lib/dashboard/data";
import {getDatabasePool} from "@/lib/dashboard/db";
import {getVoiceConfiguration} from "@/lib/voice-provider/config";
import {analysisConfigured} from "./analysis-provider";
import {evaluate,model,referralTerms,reviewCall,source,type Assessment} from "./coaching";

function policy(){
  const env=process.env,config=getVoiceConfiguration();
  const workspace=z.uuid().safeParse(env.OUTREACH_COACHING_WORKSPACE);
  const ids=z.array(z.uuid()).min(1).safeParse(env.OUTREACH_COACHING_PILOT_IDS?.split(",").map(id=>id.trim()));
  const methods=z.array(z.enum(["browser","phone"])).min(1).safeParse(env.OUTREACH_COACHING_METHODS?.split(","));
  const cap=Number(env.OUTREACH_COACHING_MAX_REQUESTS);
  if(!config.restReady||!analysisConfigured()||!workspace.success||!ids.success||!methods.success||!Number.isSafeInteger(cap)||cap<=0)return;
  return {workspace:workspace.data,cap,scope:[workspace.data,config.accountSid,config.phoneNumber,ids.data,methods.data]};
}

const allowed=`s.workspace_id=$1 AND s.account_sid=$2 AND s.phone=$3 AND s.recording_id=ANY($4::uuid[])
  AND s.method=ANY($5::text[])`;
// Resolve only the external terms approved when the dial began. Never expose
// internal compensation, sandbox programs or unapproved changes to coaching.
const offer=`(SELECT jsonb_build_object('rate',p.settings->'partnerRateBps','months',p.settings->'partnerMonths')
  FROM voice_call_recordings r JOIN voice_calls c ON c.id=r.call_id AND c.workspace_id=r.workspace_id
  JOIN crm_agent_programs p ON p.workspace_id=c.workspace_id AND p.mode='live' AND p.approved_at<=c.created_at
  WHERE r.id=s.recording_id AND r.workspace_id=s.workspace_id ORDER BY p.version DESC LIMIT 1)`;
const promptVersion=3;
const current=`FROM outreach_coaching_sources s JOIN outreach_coaching h USING(recording_id,version,revision)
  WHERE ${allowed} AND h.model=$6 AND h.rubric=1 AND h.prompt=${promptVersion}`;

// One reservation per revision. An interrupted request requires human reconciliation.
async function reserve(p:NonNullable<ReturnType<typeof policy>>){
  const db=await getDatabasePool().connect();
  try{
    await db.query("BEGIN");
    const claim=await db.query(`INSERT INTO outreach_coaching(recording_id,revision,model,prompt)
      SELECT s.recording_id,s.revision,$6,${promptVersion} FROM outreach_coaching_sources s WHERE ${allowed}
      AND NOT EXISTS(SELECT FROM outreach_coaching h WHERE h.recording_id=s.recording_id
       AND (h.state='disputed' OR (h.revision=s.revision AND h.model=$6 AND h.prompt=${promptVersion} AND h.rubric=1)))
      ORDER BY s.recording_id LIMIT 1 ON CONFLICT DO NOTHING RETURNING id`,[...p.scope,model]);
    if(!claim.rowCount){await db.query("ROLLBACK");return;}
    const usage=await db.query(`INSERT INTO outreach_coaching_usage(workspace_id,reserved) VALUES($1,1)
      ON CONFLICT(workspace_id) DO UPDATE SET reserved=outreach_coaching_usage.reserved+1
      WHERE outreach_coaching_usage.reserved<$2 RETURNING reserved`,[p.workspace,p.cap]);
    if(!usage.rowCount){await db.query("ROLLBACK");return;}
    await db.query("COMMIT");
    return claim.rows[0].id as string;
  }catch(error){await db.query("ROLLBACK");throw error;}
  finally{db.release();}
}

export async function runCoachingWorker(){
  const p=policy(),idle={checked:0,failed:0,more:false};
  if(!p)return idle;
  await getDatabasePool().query(`UPDATE outreach_coaching h SET state='failed'
    FROM outreach_speech s WHERE s.workspace_id=$1 AND s.recording_id=h.recording_id
    AND h.state='pending' AND h.created_at<now()-interval '5 minutes'`,[p.workspace]);
  const id=await reserve(p);
  if(!id)return idle;
  const db=getDatabasePool(),params=[...p.scope,model,id];
  const pending=current+" AND h.id=$7 AND h.state='pending'";
  try{
    const row=(await db.query(`SELECT s.*, ${offer} AS offer `+pending,params)).rows[0];
    const call=source.parse(row);
    const terms=referralTerms(row.offer);
    const response=z.object({
      usage:z.object({input_tokens:z.int().nonnegative(),output_tokens:z.int().nonnegative()}),
      status:z.string(),output:z.array(z.object({type:z.string(),content:z.array(z.object({
        type:z.string(),text:z.string().optional()
      })).optional()}))
    }).parse(await reviewCall(call,terms));
    await db.query(`UPDATE outreach_coaching_usage SET confirmed=confirmed+1,input_tokens=input_tokens+$2,
      output_tokens=output_tokens+$3 WHERE workspace_id=$1`,[p.workspace,response.usage.input_tokens,response.usage.output_tokens]);
    const content=response.output.filter(o=>o.type==="message").flatMap(o=>o.content??[]);
    if(response.status!=="completed"||content.length!==1||content[0].type!=="output_text")throw Error("Incomplete assessment");
    const validated=evaluate(JSON.parse(content[0].text??""),call);
    const result=!terms&&validated?.review.pivot==="terms"?null:validated;
    const updated=await db.query(`UPDATE outreach_coaching SET state=$8,assessment=$9,score=$10
      WHERE id=$7 AND state='pending' AND EXISTS(SELECT 1 ${pending})`,
      [...params,result?"ready":"withheld",result?.review,result?.score]);
    if(!updated.rowCount)throw Error("Source unavailable");
    return {checked:1,failed:0,more:true};
  }catch{
    await db.query("UPDATE outreach_coaching SET state='failed' WHERE id=$1 AND state='pending'",[id]);
    return {checked:1,failed:1,more:true};
  }
}

const personal=current+" AND s.recording_id=$7 AND s.actor_user_id=$8 AND h.state IN ('ready','disputed')";
export async function myCoaching(context:DashboardContext,id:string){
  const p=policy();
  if(!p||p.workspace!==context.workspace.id)return null;
  const row=(await getDatabasePool().query<{id:string;state:string;assessment:Assessment;offer:unknown}>(`SELECT h.id,h.state, ${offer} AS offer,
    h.assessment - 'ratings' AS assessment ${personal}`,[...p.scope,model,id,context.user.id])).rows[0];
  if(!row)return null;
  if(row.state==="disputed")return {id:row.id,feedback:null};
  const {strength,improvement,alternative,pivot}=row.assessment;
  const terms=pivot==="terms"||pivot==="missed"
    ?referralTerms(row.offer):null;
  return {id:row.id,feedback:{strength,improvement,alternative,pivot,terms}};
}

export async function dispute(context:DashboardContext,id:string,review:string,reason:string){
  const p=policy();
  if(!p||p.workspace!==context.workspace.id||!z.uuid().safeParse(id).success||!z.uuid().safeParse(review).success||
    !["speaker","interpretation"].includes(reason))return false;
  const result=await getDatabasePool().query(`UPDATE outreach_coaching SET state='disputed',reason=$10,requested_at=now()
    WHERE id=$9 AND state='ready' AND id IN (SELECT h.id ${personal})`,[...p.scope,model,id,context.user.id,review,reason]);
  return result.rowCount===1;
}
