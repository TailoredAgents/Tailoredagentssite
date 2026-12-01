import { z } from "zod";
import { getOptionalDashboardContext } from "@/lib/dashboard/data";
import { resolveDashboardConfiguration } from "@/lib/dashboard/config";
import { readSmallJson } from "@/lib/dashboard/mail-identity";
import { SalesAccessError } from "@/lib/sales/data";
import { SalesInputError } from "@/lib/sales/service";
import { importOutreachCsv } from "@/lib/outreach/import";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== resolveDashboardConfiguration().baseUrl)
    return Response.json({error:"Open Outreach in the dashboard."},{status:403});
  const context = await getOptionalDashboardContext();
  if (!context) return Response.json({error:"Sign in to import."},{status:401});
  let input;
  try {
    input = z.object({listName:z.string().trim().min(1).max(160),csv:z.string().min(1)}).parse(await readSmallJson(request.body, 5 * 1024 * 1024));
  } catch { return Response.json({error:"Choose a list name and a CSV up to 2 MB."},{status:400}); }
  try {
    return Response.json(await importOutreachCsv(context,input.listName,input.csv));
  } catch (e) {
    if (e instanceof SalesAccessError || e instanceof SalesInputError)
      return Response.json({error:e.message},{status:e instanceof SalesAccessError ? 403 : 400});
    throw e;
  }
}
