import { timingSafeEqual } from "node:crypto";
import { privateJson } from "@/lib/reporting/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(request: Request) {
  const expected = Buffer.from((process.env.FACTORY_WORKER_SECRET || process.env.SEARCH_CONSOLE_SYNC_SECRET || "").trim());
  const supplied = Buffer.from(request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "");
  if (expected.length < 32 || expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    return privateJson({ ok: false }, 401);
  }
  // Previously deployed schedulers can still call this endpoint during rollout.
  return privateJson({ ok: true, status: "retired", checked: 0, more: false });
}
