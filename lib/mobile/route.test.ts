import { beforeEach, expect, test, vi } from "vitest";
import { GET } from "@/app/api/mobile/v1/route";
import { projectInbox } from "./inbox";
import type { ConversationWorkspace } from "@/lib/conversations/types";

const api = vi.hoisted(() => ({
  register: vi.fn(), commercial: vi.fn(),
  auth: vi.fn(), overview: vi.fn(), sales: vi.fn(), inbox: vi.fn(), finance: vi.fn(),
  bookings: vi.fn(), calendar: vi.fn(), clients: vi.fn(), projects: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/revenue-share/register", () => ({ agreementRegister: api.register }));
vi.mock("@/lib/commercial/service", () => ({ commercialWorkspace: api.commercial }));
vi.mock("@/lib/partners/service", () => ({ partnersWorkspace: vi.fn() }));
vi.mock("@/lib/client-services/service", () => ({ listClientServices: vi.fn() }));
vi.mock("@/lib/dashboard/data", () => ({ getOptionalDashboardContext: api.auth, getDashboardOverview: api.overview }));
vi.mock("@/lib/commercial/access", () => ({ canBrowseFinance: api.finance }));
vi.mock("@/lib/conversations/data", () => ({ listConversationWorkspace: api.inbox }));
vi.mock("@/lib/operations/data", () => ({ listClients: api.clients, listProjects: api.projects }));
vi.mock("@/lib/sales/data", () => ({ getSalesToday: api.sales }));
vi.mock("@/lib/booking/calendar", () => ({ upcomingBookings: api.bookings, getBookingCalendar: api.calendar }));
vi.mock("@/lib/smart-cards/types", () => ({ CARD_WORKSPACE: "demo" }));

const employee = { user: { id: "one", name: "Demo", email: "private@example.invalid" }, workspace: { id: "demo" }, role: "viewer" };
const get = (params: string) => GET(new Request("https://example.invalid/api/mobile/v1?view=" + params));
const id = "00000000-0000-4000-8000-000000000001";
beforeEach(() => {
  vi.resetAllMocks();
  api.auth.mockResolvedValue(employee);
});

test("revocation precedes every data read and never caches a response", async () => {
  api.auth.mockResolvedValue(null);
  for (const view of ["profile", "home", "inbox", "calendar", "clients", "projects"]) {
    const result = await get(view);
    expect(result.status).toBe(401);
    expect(result.headers.get("cache-control")).toContain("no-store");
  }
  for (const [name, method] of Object.entries(api)) if (name !== "auth") expect(method).not.toHaveBeenCalled();
});

test("server profile gates finance independently and omits private identity fields", async () => {
  api.finance.mockRejectedValue(new Error("offline"));
  expect(await (await get("profile")).json()).toEqual({ id: "one", name: "Demo", workspace: "demo", role: "viewer", finance: false });
  api.finance.mockResolvedValue(true);
  expect((await (await get("profile")).json()).finance).toBe(true);
});

test("finance and agreements refuse direct access and strip private terms when authorized", async () => {
  api.finance.mockResolvedValue(false);
  for (const view of ["finance", "agreements"]) expect((await get(view)).status).toBe(403);
  expect(api.register).not.toHaveBeenCalled();
  expect(api.commercial).not.toHaveBeenCalled();
  api.finance.mockResolvedValue(true);
  api.register.mockResolvedValue({ items: [{ id, name: "Example", stage: "draft", terms: "private" }] });
  api.commercial.mockResolvedValue({ documents: [{ id, title: "Example", status: "draft", version: 2, terms: "private" }] });
  for (const view of ["finance", "agreements"]) {
    const value = await (await get(view)).json();
    expect(value.items[0].title).toBe("Example");
    expect(JSON.stringify(value)).not.toContain("private");
  }
});

test("rejects identity overrides, forged views, malformed records and oversized searches", async () => {
  for (const extra of ["role=owner", "userId=two", "workspace=other", "filter=all", "conversation=bad", "q=" + "a".repeat(121)]) {
    expect((await get("inbox&" + extra)).status).toBe(400);
  }
  expect(api.inbox).not.toHaveBeenCalled();
});

test("Home keeps employee scope and distinguishes unavailable sections from empty ones", async () => {
  api.sales.mockRejectedValue(new Error("secret failure"));
  api.overview.mockResolvedValue({ followUps: [], upcomingProjects: [{ id, name: "Example", dueAt: "2027-01-03" }] });
  api.bookings.mockResolvedValue([]);
  const result = await (await get("home")).json();
  for (const read of [api.overview, api.sales, api.bookings]) expect(read).toHaveBeenCalledWith(employee, "mine");
  expect(result.unavailable).toEqual(["Sales"]);
  expect(result.items).toHaveLength(1);
  expect(JSON.stringify(result)).not.toContain("secret");
});

test("no implicit selected conversation, other draft, raw source or grant escapes", async () => {
  const data = {
    items: [{ id, title: "Example", private: "hidden" }], sync: [], pages: 1, total: 1,
    selected: { conversation: { id }, sources: [{ mailRecord: { draft: { id, to: "test@example.invalid", text: "Draft", private: "hidden" } } }],
      timeline: [{ id, channel: "email", emailMessage: { attachments: [{ filename: "hidden" }] } }] },
  } as unknown as ConversationWorkspace;
  expect(projectInbox(data).drafts).toEqual([]);
  expect(projectInbox(data, "other").timeline).toEqual([]);
  api.inbox.mockResolvedValue(data);
  const response = await (await get("inbox&conversation=" + id)).json();
  expect(response.items).toEqual([]);
  expect(response.drafts[0].text).toBe("Draft");
  expect(response.timeline[0].attachments).toBe(1);
  expect(JSON.stringify(response)).not.toContain("hidden");
  expect((await get("inbox&conversation=" + id.replace(/1$/, "2"))).status).toBe(404);
});

test("calendar uses the dashboard range and never turns a hold into a booked meeting", async () => {
  api.calendar.mockResolvedValue({ slots: [{ id, person: "Demo", status: "pending", startsAt: "2027-01-01T13:00:00Z" }], tasks: [] });
  const result = await (await get("calendar&span=day&date=2027-01-01")).json();
  expect(api.calendar).toHaveBeenCalledWith(employee, { start: "2027-01-01", end: "2027-01-02" });
  expect(result.items[0].detail).toBe("Demo · pending");
});
