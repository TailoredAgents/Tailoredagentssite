"use server";

import { requireDashboardContext } from "@/lib/dashboard/data";
import { importOutreachCsv } from "./import";

export async function importOutreachFile(form: FormData) {
  const context = await requireDashboardContext();
  const file = form.get("file");
  if (!(file instanceof File) || file.size > 2 * 1024 * 1024)
    throw new Error("Choose a CSV file up to 2 MB.");
  return importOutreachCsv(context, String(form.get("listName") || ""), await file.text());
}
