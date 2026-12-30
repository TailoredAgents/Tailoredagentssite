import { createRateLimitKey, getIP } from "@better-auth/core/utils/ip";
import { z } from "zod";
import { getDashboardAuth } from "@/lib/dashboard/auth";
import {
  isAllowedDashboardEmail,
  resolveDashboardConfiguration,
} from "@/lib/dashboard/config";
import { getDatabasePool } from "@/lib/dashboard/db";
import { readSmallJson } from "@/lib/dashboard/mail-identity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const credentialsSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(10).max(128),
});

function response(message: string, status: number) {
  return Response.json(
    { message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function accountName(email: string) {
  const localPart = email.split("@")[0] ?? "Team member";
  const name = localPart
    .split(/[._-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
  return name || "Team member";
}

export async function POST(request: Request) {
  const configuration = resolveDashboardConfiguration();
  const auth = getDashboardAuth();
  if (!configuration.ready || !auth) {
    return response("Dashboard authentication is not configured.", 503);
  }
  if (request.headers.get("origin") !== configuration.baseUrl) return response("Please sign in from this website.", 403);
  if (configuration.authMode === "mail") {
    try {
      const body = await readSmallJson(request.body, 4096);
      const result = await auth.handler(new Request(new URL("/api/auth/sign-in/team", configuration.baseUrl), {
        method: "POST", headers: request.headers, body: JSON.stringify(body),
      }));
      // Better Auth's local throttle uses X-Retry-After. Mail supplies the standard header.
      if (result.status === 429 && !result.headers.has("Retry-After")) {
        const headers = new Headers(result.headers);
        let seconds = Number(headers.get("X-Retry-After"));
        if (headers.has("X-Retry-After") && (!Number.isInteger(seconds) || seconds < 1 || seconds > 60)) {
          // pg returns bigint as text. Some Better Auth versions concatenate the window
          // onto that timestamp. Read the same bucket without changing the limit or its expiry.
          headers.delete("X-Retry-After");
          try {
            const key = createRateLimitKey(getIP(request.headers, auth.options) ?? "no-trusted-ip", "/sign-in/team");
            const { rows } = await getDatabasePool().query<{ lastRequest: string }>(
              'SELECT "lastRequest" FROM "rateLimit" WHERE key=$1', [key],
            );
            seconds = Math.ceil((Number(rows[0]?.lastRequest) + 60_000 - Date.now()) / 1000);
          } catch { /* Keep the 429 without a fabricated retry time. */ }
        }
        if (Number.isInteger(seconds) && seconds > 0 && seconds <= 60) headers.set("Retry-After", String(seconds));
        headers.set("Cache-Control", "no-store");
        return new Response(result.body, {status: 429, headers});
      }
      return result;
    } catch { return response("Unable to sign in. Please try again.", 400); }
  }

  let credentials: z.infer<typeof credentialsSchema>;
  try {
    const result = credentialsSchema.safeParse(await readSmallJson(request.body, 4096));
    if (!result.success) return response("Invalid email or password.", 401);
    credentials = {
      email: result.data.email.trim().toLowerCase(),
      password: result.data.password,
    };
  } catch {
    return response("Invalid email or password.", 401);
  }

  if (!isAllowedDashboardEmail(credentials.email)) {
    return response("Invalid email or password.", 401);
  }

  try {
    const pool = getDatabasePool();
    const signIn = () => auth.api.signInEmail({
      body: { ...credentials, rememberMe: true },
      headers: request.headers,
      asResponse: true,
    });
    const existingUser = await pool.query<{ id: string }>(
      `SELECT id FROM "user" WHERE lower(email) = $1 LIMIT 1`,
      [credentials.email],
    );

    if (existingUser.rowCount) {
      return await signIn();
    }

    const userCount = await pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM "user"`,
    );
    const canCreateFirstOwner =
      Number(userCount.rows[0]?.count ?? 0) === 0 &&
      credentials.password === configuration.initialPassword;

    if (!canCreateFirstOwner) {
      return await signIn();
    }

    return await auth.api.signUpEmail({
      body: {
        ...credentials,
        name: accountName(credentials.email),
        rememberMe: true,
      },
      headers: request.headers,
      asResponse: true,
    });
  } catch {
    return response("Invalid email or password.", 401);
  }
}
