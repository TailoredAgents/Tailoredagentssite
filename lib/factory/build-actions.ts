"use server";

import { revalidatePath } from "next/cache";
import { requireDashboardContext } from "@/lib/dashboard/data";
import type { OperationActionState } from "@/lib/operations/validation";
import { restoreFactoryPreview, revokeFactoryPreview } from "./build-service";

export async function updatePreviewSharing(_: OperationActionState, form: FormData): Promise<OperationActionState> {
  const context = await requireDashboardContext();
  const intent = form.get("sharing");
  if (intent !== "renew" && intent !== "revoke") return { status: "error", message: "Choose a sharing option." };
  try {
    const change = intent === "renew" ? restoreFactoryPreview : revokeFactoryPreview;
    await change(context, { versionId: form.get("versionId") });
  } catch {
    return { status: "error", message: "Sharing could not be updated. Refresh the prospect and check your access." };
  }
  revalidatePath("/dashboard/leads/[id]", "page");
  return { status: "success", message: intent === "renew" ? "Sharing renewed for 90 days." : "Preview sharing turned off." };
}
