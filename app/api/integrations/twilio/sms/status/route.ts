import { receiveIncomingSmsAlertStatus } from "@/lib/sms/alerts";
import { receiveEmployeeNotificationStatus } from "@/lib/assistant/employee-notifications";
import { receiveLeadAlertStatus } from "@/lib/meta/lead-alerts";
import {receiveIntelligenceAlertStatus} from '@/lib/intelligence/alerts';
import { ZodError } from "zod";
import { handleSmsWebhook, TwilioWebhookError } from "@/lib/twilio/webhook";
import { receiveSmsStatus, SmsInputError } from "@/lib/sms/service";
import { SmsAccessError } from "@/lib/sms/data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  return handleSmsWebhook(request, "status", async (params, attemptId) => {
    try {
      if (await receiveEmployeeNotificationStatus(attemptId!, params)) return;
      if (await receiveIncomingSmsAlertStatus(attemptId!, params)) return;
      if (await receiveLeadAlertStatus(attemptId!, params)) return;
      if (await receiveIntelligenceAlertStatus(attemptId!, params)) return;
      return await receiveSmsStatus(attemptId!, params);
    } catch (error) {
      if (error instanceof SmsInputError || error instanceof ZodError)
        throw new TwilioWebhookError(400, "invalid_message");
      if (error instanceof SmsAccessError)
        throw new TwilioWebhookError(403, "message_not_allowed");
      throw error;
    }
  });
}
