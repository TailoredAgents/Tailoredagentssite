import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { betterAuth } from "better-auth";
import { mailAuthPlugin } from "@/lib/dashboard/mail-auth-plugin";
import { POST as signIn } from "@/app/api/dashboard/sign-in/route";
import { POST as authPost } from "@/app/api/auth/[...all]/route";
import { GET as mobile } from "@/app/api/mobile/v1/route";

import { POST as submitChat, GET as readChat } from "@/app/api/assistant/chat/route";
import { answerVoiceTurn } from "@/lib/assistant/voice-conversation";
import { advanceVisionTurn, type ChatEngine } from "@/lib/assistant/chat-runner";
import type { Principal } from "@/lib/assistant/oauth";
import { AssistantError } from "@/lib/assistant/config";
import { WORK_MAX_STEPS } from "@/lib/assistant/assignment-contract";

// The same dashboard cookie and role gate as the mobile views. Stand in for
// Postgres, the worker scheduler, grant resolution and model. Exercise actual
// HTTP parsing, turn creation, history construction, worker dispatch and reply.
const voice = vi.hoisted(() => ({
  connect: vi.fn(),
  schedule: [] as (() => Promise<void>)[], worker: vi.fn(), db: vi.fn(),
  principal: vi.fn(), state: vi.fn(), provider: vi.fn(), validate: vi.fn(),
}));
vi.mock("next/server", async original => ({
  ...await original<typeof import("next/server")>(),
  after: (job: () => Promise<void>) => voice.schedule.push(job),
}));
vi.mock("@/lib/assistant/chat-store", async original => ({
  ...await original<typeof import("@/lib/assistant/chat-store")>(),
  connectNative: voice.connect,
  nativePrincipal: voice.principal, chatState: voice.state, assertTurnActive: voice.validate,
}));
vi.mock("@/lib/assistant/access", async original => ({
  ...await original<typeof import("@/lib/assistant/access")>(),
  asAssistant: (p: Principal, _: unknown, __: boolean, fn: (user: Principal) => unknown) => fn(p),
}));
vi.mock("@/lib/assistant/chat-provider", () => ({requestChatResponse: voice.provider}));
vi.mock("@/lib/assistant/chat-worker", () => ({runAssistantWorker: voice.worker}));
vi.mock("@/lib/smart-cards/http", async original => ({
  ...await original<typeof import("@/lib/smart-cards/http")>(), cardRateLimit: vi.fn(),
}));

// Exercise the actual route handlers, Mail plugin, cookie library, grant check,
// membership lookup and sign-out. Only storage, Mail and CRM records are fixtures.
const fixtures = vi.hoisted(() => ({
  headers: new Headers(), auth: vi.fn(), query: vi.fn(), resolveUser: vi.fn(), inbox: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => fixtures.headers }));
vi.mock("@/lib/dashboard/db", () => ({ getDatabasePool: () => ({
  query: (sql: string, args: unknown[]) => sql.includes("assistant_") ? voice.db(sql,args) : fixtures.query(sql,args),
  connect: async () => ({ query: voice.db, release: vi.fn() }),
}) }));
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

test("initial phone access is authenticated, create-only and cannot request optional scopes", async () => {
  const cookie = await login("owner");
  const user = team.get("owner@example.invalid")!;
  const setup = (auth: string, extra = {}) => {
    fixtures.headers = new Headers({cookie: auth});
    return submitChat(post("/api/assistant/chat", {operation:"connectIfMissing", ...extra}, auth));
  };
  expect((await setup("")).status).toBe(401);
  for (const extra of [{mode:"direct"}, {background:true}, {conversations:true}, {userId:"other"}, {email:true}]) {
    expect((await setup(cookie,extra)).status).toBe(400);
  }
  expect(voice.connect).not.toHaveBeenCalled();
  voice.state.mockResolvedValueOnce({connection:{mode:"read"}});
  expect((await setup(cookie)).status).toBe(200);
  expect(voice.connect).toHaveBeenCalledWith(expect.objectContaining({user:expect.objectContaining({id:user})}),
    expect.any(String), "read", false, {onlyIfMissing:true});
  voice.connect.mockRejectedValueOnce(new AssistantError("connection_changed", "Refresh access.", 409));
  expect((await setup(cookie)).status).toBe(409);
  expect(voice.connect).toHaveBeenCalledTimes(2);
  expect(voice.provider).not.toHaveBeenCalled();
  expect(voice.schedule).toHaveLength(0);
});

test("voiceAgent starts the scoped worker before the initial chat response and never changes access",async()=>{
  vi.stubEnv("ASSISTANT_VOICE_AGENT_ENABLED","true");
  vi.stubEnv("OPENAI_API_KEY","synthetic-never-sent");
  const cookie=await login("member"),thread=crypto.randomUUID(),requestId=crypto.randomUUID();
  const ask=(extra:Record<string,unknown>={},session=cookie)=>{
    fixtures.headers=new Headers({cookie:session});
    return submitChat(post("/api/assistant/chat",{operation:"voiceAgent",requestId,threadId:thread,message:"What are you working on?",...extra},session));
  };
  let saved:Record<string,unknown>|undefined,done=false;
  voice.connect.mockClear();
  voice.principal.mockImplementation((context:Principal["context"])=>({context,grantId:"fictional",scopes:["operations:read"],writesPaused:false}));
  voice.db.mockImplementation((sql:string,values:unknown[]=[])=>{
    if(sql.includes("SELECT runtime_route"))return {rows:[{runtime_route:"responses"}]};
    if(sql.includes("SELECT thread_id,user_message"))return {rows:saved?[saved]:[]};
    if(sql.includes("INSERT INTO assistant_chat_turns")){
      const [id,thread_id,,user_message,max_cost_micros,file_ids,budget_managed,engine_state]=values;
      expect(engine_state).toMatchObject({voiceAgent:true,voiceOnly:true,step:WORK_MAX_STEPS});
      saved={id,thread_id,user_message,max_cost_micros,file_ids,budget_managed,engine_state};
    }
    return {rows:[],rowCount:0};
  });
  voice.worker.mockReset().mockImplementation(async(id:string,limit:number,interactive:boolean)=>{
    expect([id,limit,interactive]).toEqual([requestId,30,true]);done=true;
  });
  voice.state.mockImplementation(()=>({turns:[{id:requestId,status:done?"completed":"queued"}]}));
  expect((await ask({},"")).status).toBe(401);
  expect((await ask({directActions:true})).status).toBe(400);
  expect((await ask({grantId:"other"})).status).toBe(400);
  expect(voice.worker).not.toHaveBeenCalled();
  expect(await (await ask()).json()).toMatchObject({turns:[{id:requestId,status:"completed"}]});
  await voice.schedule.shift()!();
  expect((await ask()).status).toBe(200);
  expect((await ask({message:"A changed request"})).status).toBe(409);
  expect(voice.worker).toHaveBeenCalledTimes(1);
  expect(voice.connect).not.toHaveBeenCalled();
  active.clear();
});

test("voice uses one authenticated thread, without exposing any tools or crossing accounts", async () => {
  const thread = crypto.randomUUID();
  const ids = [crypto.randomUUID(), crypto.randomUUID()];
  const questions = [
    "I’m preparing a handoff for Jeffrey. Give me one plain-English sentence confirming review the sample Tuesday at 2 Eastern and leave it unsent",
    "Move it to Thursday at 3 and shorten it",
  ];
  const answers = ["Unsent — Jeffrey, please review the sample Tuesday at 2 Eastern.", "Unsent — Jeffrey, review Thursday at 3 Eastern."];
  const member = await login("member");
  const user = team.get("member@example.invalid")!;
  type Row = {id: string; thread_id: string; user_message: string; assistant_message?: string;
    engine_state: ChatEngine; status: string; max_cost_micros: number; file_ids: string[]; budget_managed: boolean};
  const turns: Row[] = [];
  let principal!: Principal;
  let revoked = false;
  const checkOwner = (context: Principal["context"]) => {
    if (context.user.id !== user || context.workspace.id !== "fictional")
      throw new AssistantError("denied", "No such conversation", 403);
  };
  voice.principal.mockImplementation((context: Principal["context"]) => {
    principal = {context, grantId: "sample", scopes: [], writesPaused: false} as unknown as Principal;
    return principal;
  });
  voice.validate.mockImplementation((p: Principal) => {
    checkOwner(p.context);
    if (revoked) throw new AssistantError("stopped", "Stopped", 409);
  });
  voice.state.mockImplementation((context: Principal["context"], _: string, id: string) => {
    checkOwner(context);
    expect(id).toBe(thread);
    return { turns };
  });
  voice.db.mockImplementation((sql: string, args: unknown[] = []) => {
    if (sql.includes("SELECT runtime_route")) return {rows: args[1] === user ? [{runtime_route: "responses"}] : []};
    if (sql.includes("SELECT thread_id,user_message")) return {rows: turns.filter(t => t.id === args[0])};
    if (sql.includes("INSERT INTO assistant_chat_turns")) {
      const [id, thread_id, , user_message, max_cost_micros, file_ids, budget_managed, engine_state] = args;
      expect(engine_state).toMatchObject({voiceOnly: true, step: WORK_MAX_STEPS});
      turns.push({id, thread_id, user_message, max_cost_micros, file_ids, budget_managed, engine_state, status:"queued"} as Row);
    } else if (sql.includes("SELECT t.user_message")) {
      expect(args).toEqual(["fictional", user, thread]);
      return {rows: [...turns].reverse()};
    } else if (sql.includes("UPDATE assistant_responses_turns SET assistant_message")) {
      const row = turns.find(t => t.id === args[0])!;
      row.assistant_message = String(args[1]);
      row.status = String(args[2]);
    } else if (!/^(BEGIN|COMMIT|ROLLBACK|INSERT INTO assistant_chat_threads|UPDATE assistant_chat_threads|SELECT 1 FROM assistant_|SELECT id FROM assistant_owned_turns)/.test(sql)) {
      throw new Error("Unexpected voice storage operation " + sql.slice(0,60));
    }
    return {rows: [], rowCount: 0};
  });
  voice.worker.mockImplementation(async (id: string, limit: number) => {
    expect(limit).toBe(1);
    const row = turns.find(t => t.id === id)!;
    await advanceVisionTurn({} as Parameters<typeof advanceVisionTurn>[0],principal,thread,id,"lease",row.engine_state);
  });
  voice.provider.mockImplementation((_p: Principal, id: string, step: number, payload: Record<string,unknown>) => {
    const i = turns.findIndex(t => t.id === id);
    expect(step).toBe(0);
    expect(payload).toMatchObject({tools: [], tool_choice:"none", parallel_tool_calls:false});
    expect(payload.input).toEqual([
      {role:"user",content:questions[0]},
      ...(i ? [{role:"assistant",content:answers[0]}, {role:"user",content:questions[1]}] : []),
    ]);
    return {output:[{type:"message", content:[{type:"output_text", text:answers[i]}]}]};
  });
  const ask = (i: number, cookie = member, extra = {}) => {
    fixtures.headers = new Headers({cookie});
    return submitChat(post("/api/assistant/chat", {operation:"voice", threadId:thread, requestId:ids[i], message:questions[i], ...extra}, cookie));
  };
  expect((await ask(0, "")).status).toBe(401);
  expect((await ask(0, member, {fileIds:[]})).status).toBe(400);
  roles.set(user,"viewer");
  expect((await ask(0)).status).toBe(403);
  roles.set(user,"member");
  for (let i = 0; i < 2; ++i) {
    const started = performance.now();
    const queued = await ask(i);
    expect(queued.status).toBe(200);
    expect((await queued.json()).turns.at(-1)).toMatchObject({status:"queued", id:ids[i]});
    expect(voice.schedule).toHaveLength(1);
    await voice.schedule.shift()!();
    const result = await readChat(new Request(origin + "/api/assistant/chat?thread=" + thread, {headers:fixtures.headers}));
    const data = await result.json();
    expect(data.turns.at(-1)).toMatchObject({status:"completed", assistant_message:answers[i]});
    console.log("Local voice fixture, turn", i+1, Math.round(performance.now()-started), "ms");
    expect((await ask(i)).status).toBe(200);
    expect(voice.schedule).toHaveLength(0);
  }
  expect((await ask(1, member, {message:"changed"})).status).toBe(409);
  const owner = await login("owner");
  const employeePrincipal = principal;
  expect((await ask(1, owner)).ok).toBe(false);
  expect((await readChat(new Request(origin + "/api/assistant/chat?thread=" + thread, {headers:fixtures.headers}))).status).toBe(403);
  expect((await authPost(post("/api/auth/sign-out", {}, member))).status).toBe(200);
  expect((await ask(1)).status).toBe(401);
  // A revoked lease or role must stop before any additional model request.
  principal = employeePrincipal;
  revoked = true;
  await expect(answerVoiceTurn(principal,thread,ids[1])).rejects.toMatchObject({code:"stopped"});
  await expect(answerVoiceTurn({...principal,writesPaused:true},thread,ids[1])).rejects.toMatchObject({code:"voice_unavailable"});
  expect(turns).toHaveLength(2);
  expect(voice.provider).toHaveBeenCalledTimes(2);
  expect(voice.worker).toHaveBeenCalledTimes(2);
  // A malformed provider response with a proposed action cannot run or persist it.
  revoked = false;
  voice.db.mockResolvedValueOnce({rows:[{user_message:"Send it",status:"queued"}]});
  voice.provider.mockResolvedValueOnce({output:[{type:"function_call",name:"send"}]});
  await expect(answerVoiceTurn(principal,thread,ids[1])).rejects.toMatchObject({code:"voice_output"});
  expect(turns.at(-1)?.assistant_message).toBe(answers[1]);
  // Stop between provider completion and saving the reply.
  voice.db.mockResolvedValueOnce({rows:[{user_message:"Waiting",status:"running"}]});
  voice.provider.mockImplementationOnce(() => {
    revoked = true;
    return {output:[{type:"message",content:[{type:"output_text",text:"Stale"}]}]};
  });
  await expect(answerVoiceTurn(principal,thread,ids[1])).rejects.toMatchObject({code:"stopped"});
  expect(turns.at(-1)?.assistant_message).toBe(answers[1]);
  active.clear();
});
