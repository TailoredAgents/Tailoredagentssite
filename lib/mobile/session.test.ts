import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { betterAuth } from "better-auth";
import { mailAuthPlugin } from "@/lib/dashboard/mail-auth-plugin";
import { POST as signIn } from "@/app/api/dashboard/sign-in/route";
import { POST as authPost } from "@/app/api/auth/[...all]/route";
import { GET as mobile } from "@/app/api/mobile/v1/route";

// Exercise the actual route handlers, Mail plugin, cookie library, grant check,
// membership lookup and sign-out. Only storage, Mail and CRM records are fixtures.
const fixtures = vi.hoisted(() => ({
  headers: new Headers(), auth: vi.fn(), query: vi.fn(), resolveUser: vi.fn(), inbox: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => fixtures.headers }));
vi.mock("@/lib/dashboard/db", () => ({ getDatabasePool: () => ({ query: fixtures.query }) }));
vi.mock("@/lib/dashboard/auth", () => ({ getDashboardAuth: fixtures.auth }));
vi.mock("@/lib/dashboard/mail-identity", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/dashboard/mail-identity")>(),
  resolveMailDashboardUser: fixtures.resolveUser,
}));
vi.mock("@/lib/conversations/data", () => ({ listConversationWorkspace: fixtures.inbox }));

const origin = "https://www.tailoredagents.com";
const team = new Map<string, string>();
const roles = new Map<string, string>();
const active = new Map<string, string>();
const saved = new Map<string, { mail_user_id: string; grant_encrypted: string }>();
const secret = () => randomBytes(32).toString("base64url");

beforeAll(async () => {
  const key = secret();
  vi.stubEnv("DATABASE_URL", "postgres://unused.invalid/fictional");
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("BETTER_AUTH_SECRET", key);
  vi.stubEnv("MAIL_AUTH_SECRET", secret());
  vi.stubEnv("DASHBOARD_AUTH_MODE", "mail");
  vi.stubEnv("MAIL_AUTH_URL", "https://mail.tailoredagents.com/api/dashboard-auth");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url !== "https://mail.tailoredagents.com/api/dashboard-auth") throw new Error("No network in this test");
    const input = JSON.parse(String(init.body));
    if (input.action === "revoke") {
      active.delete(input.token);
      return Response.json({ ok: true });
    }
    const token = input.action === "login" ? secret() : input.token;
    const email = input.action === "login" ? input.email : active.get(token);
    if (!team.has(email)) return Response.json({ error: "session_expired" }, { status: 401 });
    active.set(token, email);
    return Response.json({ user: { id: email, email, name: "Fictional teammate", isAdmin: false },
      expiresAt: new Date(Date.now() + 60000).toISOString(), token });
  });
  const auth = betterAuth({ baseURL: origin, secret: key, plugins: [mailAuthPlugin()],
    session: { expiresIn: 14 * 86400, updateAge: 86400 } });
  fixtures.auth.mockReturnValue(auth);
  const { internalAdapter } = await auth.$context;
  for (const role of ["owner", "member"]) {
    const email = role + "@example.invalid";
    const user = await internalAdapter.createUser({ email, name: role, emailVerified: true }, { method: "admin" });
    team.set(email, user.id);
    roles.set(user.id, role);
  }
  fixtures.resolveUser.mockImplementation(({ email }) => team.get(email));
  fixtures.query.mockImplementation(async (sql: string, args: string[]) => {
    const [id, user, value] = args;
    if (sql.includes("INSERT INTO mail_dashboard_sessions")) {
      saved.set(id, { mail_user_id: user, grant_encrypted: value });
      return { rows: [] };
    }
    if (sql.includes("FROM mail_dashboard_sessions")) {
      const row = saved.get(id);
      return { rows: row && (!user || team.get(row.mail_user_id) === user) ? [row] : [] };
    }
    if (sql.includes("FROM workspace_memberships")) {
      return { rows: roles.has(id) ? [{ workspace_id: "fictional", workspace_name: "Demo", workspace_slug: "demo", role: roles.get(id) }] : [] };
    }
    if (sql.includes("FROM crm_finance_access")) return { rowCount: 0 };
    throw new Error("Unexpected storage request");
  });
  fixtures.inbox.mockImplementation(({ user }: { user: { id: string } }) => ({
    items: [{ id: "demo", title: "Example", preview: roles.get(user.id) + " only" }],
    sync: [], selected: null, pages: 1, total: 1,
  }));
});
afterAll(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function post(path: string, body: object, cookie = "") {
  return new Request(origin + path, { method: "POST", body: JSON.stringify(body),
    headers: { origin, cookie, "Content-Type": "application/json" } });
}
async function login(role: string) {
  const response = await signIn(post("/api/dashboard/sign-in", { email: role + "@example.invalid", password: secret() }));
  expect(response.status).toBe(200);
  const session = response.headers.getSetCookie().find(c => c.startsWith("__Secure-better-auth.session_token="));
  expect(Boolean(session)).toBe(true);
  const attributes = session!.split(";").slice(1).map(s => s.trim().toLowerCase());
  expect(attributes).toEqual(expect.arrayContaining(["secure", "httponly", "path=/"]));
  expect(attributes.some(a => a.startsWith("domain="))).toBe(false);
  return session!.split(";")[0];
}
async function read(cookie: string, view = "profile") {
  fixtures.headers = new Headers({ cookie });
  return mobile(new Request(origin + "/api/mobile/v1?view=" + view, { headers: fixtures.headers }));
}

test("sign-out revokes the original session and a member cannot inherit owner previews or finance", async () => {
  const owner = await login("owner");
  const profile = await (await read(owner)).json();
  expect(profile).toEqual({ id: team.get("owner@example.invalid"), workspace: "fictional", name: "owner", role: "owner", finance: true });
  expect((await (await read(owner, "inbox")).json()).items[0].preview).toBe("owner only");
  expect((await authPost(post("/api/auth/sign-out", {}, owner))).status).toBe(200);
  expect(active.size).toBe(0);
  expect((await read(owner, "inbox")).status).toBe(401);
  expect((await read(owner)).status).toBe(401);
  expect((await read("", "inbox")).status).toBe(401);
  const member = await login("member");
  expect(await (await read(member)).json()).toEqual({
    id: team.get("member@example.invalid"), name: "member", role: "member", workspace: "fictional", finance: false,
  });
  expect((await read(member, "finance")).status).toBe(403);
  expect((await read(member, "agreements")).status).toBe(403);
  const result = await read(member, "inbox");
  expect(result.headers.get("cache-control")).toContain("no-store");
  expect((await result.json()).items[0].preview).toBe("member only");
  expect(fixtures.inbox).toHaveBeenCalledTimes(2);
  const memberId = team.get("member@example.invalid")!;
  roles.delete(memberId);
  expect((await read(member, "inbox")).status).toBe(401);
  roles.set(memberId, "member");
  active.clear();
  expect((await read(member, "inbox")).status).toBe(401);
  expect(fixtures.inbox).toHaveBeenCalledTimes(2);
});
