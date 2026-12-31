import { runBrief } from "@/lib/assistant/lead-brief";
import { runLeadIntroductionStep } from "@/lib/lead-intro/worker";
import { runIncomingSmsAlertWorker } from "@/lib/sms/alerts";
import { runLeadAlertWorker } from "@/lib/meta/lead-alerts";
import { timingSafeEqual } from "node:crypto";
import { syncAllSearchConsoleConnections } from "@/lib/search-console/sync";
import { runReportingMaintenance } from "@/lib/reporting/maintenance";
import { getDatabasePool } from "@/lib/dashboard/db";
import { privateJson } from "@/lib/reporting/http";
import { runVoiceMaintenance } from "@/lib/voice/maintenance";
import { runCoachingWorker } from "@/lib/voice/coaching-worker";
import { runSpeechWorker } from "@/lib/voice/speech-worker";
import { runCallRecordingWorker } from "@/lib/voice/recording-worker";
import { runMetaLeadWorker } from "@/lib/meta/service";
import { runMetaConversionWorker } from "@/lib/meta/conversions";
import {runClientSuccessWorker} from '@/lib/client-success/worker';
import {clientSuccessRemindersEnabled} from '@/lib/client-success/notifications';
import {runEmployeeNotificationWorker} from '@/lib/assistant/notification-worker';
import {runAssistantWorker} from '@/lib/assistant/chat-worker';
import {runIntelligenceWorker} from '@/lib/intelligence/worker';
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;
export async function POST(request: Request) {
  const expected = Buffer.from(
    process.env.SEARCH_CONSOLE_SYNC_SECRET?.trim() ?? "",
  );
  const supplied = Buffer.from(
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "",
  );
  if (
    expected.length < 32 ||
    expected.length !== supplied.length ||
    !timingSafeEqual(expected, supplied)
  )
    return privateJson({ ok: false }, 401);
  try {
    const receipt=request.headers.get('x-ta-intelligence-receipt');
    const after=request.headers.get('x-ta-intelligence-after');
    if (after!==null) {
      if(receipt!==null || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(after))
        return privateJson({ok:false},400);
      const intelligence=await runIntelligenceWorker(undefined,after);
      return privateJson({ok:true,intelligence,more:false});
    }
    if(receipt!==null){
      if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(receipt))return privateJson({ok:false},400);
      const intelligence=await runIntelligenceWorker(receipt);
      return privateJson({ok:true,intelligence,more:false});
    }
    // Operational deadlines run even if a reporting or paid-assistant lane is unavailable.
    const clientSuccess=await runClientSuccessWorker().catch(()=>{console.error('client_success_worker_failed');return {checked:0,created:0,held:1,disabled:false};});
    const clientAlerts=clientSuccessRemindersEnabled()?await runEmployeeNotificationWorker().catch(()=>({checked:0,failed:1,more:false})):null;
    await runReportingMaintenance();
    // A single leased recording deletion keeps this shared worker bounded.
    // Voice outages must not prevent the reporting queue from advancing.
    let voice = { checked: 0, failed: 0 };
    try {
      voice = await runVoiceMaintenance();
    } catch {
      voice = { checked: 0, failed: 1 };
      console.error("voice_retention_worker_failed");
    }
    const [outcomes,callRecordings,speech,coaching,metaLeads,metaConversions,assistant,intelligence] = await Promise.all([
      syncAllSearchConsoleConnections(),
      runCallRecordingWorker().catch(()=>{console.error("call_recording_worker_failed");return {checked:0,failed:1,more:false};}),
      runCoachingWorker().catch(()=>{console.error("outreach_coaching_worker_failed");return {checked:0,failed:1,more:false};}),
      runSpeechWorker().catch(()=>{console.error("outreach_speech_worker_failed");return {checked:0,failed:1,more:false};}),
      runMetaLeadWorker().catch(()=>{console.error("meta_lead_worker_failed");return {checked:0,failed:1,more:false};}),
      runMetaConversionWorker().catch(()=>{console.error("meta_conversion_worker_failed");return {checked:0,failed:1,more:false};}),
      runAssistantWorker().catch(()=>{console.error('assistant_worker_failed');return {checked:0,failed:1,more:false};}),
      runIntelligenceWorker().catch(()=>{console.error('intelligence_worker_failed');return {checked:0,failed:1,more:false};}),
      runBrief().catch(()=>console.error('assistant_brief_failed')),
    ]);
    const textAlerts = await runIncomingSmsAlertWorker().catch(() => ({ checked: 0, failed: 1, more: false }));
    const leadAlerts = await runLeadAlertWorker().catch(() => ({ checked: 0, failed: 1, more: false }));
    const introductions = await runLeadIntroductionStep().catch(() => ({ checked: 0, failed: 1, more: false }));
    const due = await getDatabasePool()
      .query(`SELECT 1 FROM integration_sync_runs WHERE
      status IN ('queued','retry_wait','running') AND next_attempt_at <= now()
      AND (lease_expires_at IS NULL OR lease_expires_at < now()) LIMIT 1`);
    return privateJson({
      ok: true,
      more: coaching.more || speech.more || intelligence.more || assistant.more || introductions.more || Boolean(due.rowCount) || callRecordings.more || metaLeads.more || metaConversions.more || leadAlerts.more || textAlerts.more,
      assistant,
      intelligence,
      clientSuccess,
      clientAlerts,
      checked: outcomes.length,
      failed: outcomes.filter((outcome) => outcome.status === "failed").length,
      voice,
      callRecordings,
      speech,
      coaching,
      metaLeads,
      metaConversions,
      leadAlerts,
      textAlerts,
      introductions,
    });
  } catch {
    console.error("reporting_worker_failed");
    return privateJson({ ok: false, error: "worker_unavailable" }, 503);
  }
}
