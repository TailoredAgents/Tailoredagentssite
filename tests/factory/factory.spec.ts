import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";

async function control(request: APIRequestContext, action = "inspect") {
  const response = await request.post("http://127.0.0.1:3181/control", {headers:{authorization:"Bearer factory-synthetic-control"},data:{action}});
  expect(response.ok()).toBeTruthy();
  return response.json();
}
async function signIn(page: Page, role = "owner") {
  page.setDefaultTimeout(20000);
  await page.goto("/sign-in");
  await page.getByLabel("Team email").fill(`${role}@example.test`);
  await page.getByLabel("Password",{exact:true}).fill("Factory-test-password-2026");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

const db = new Pool({ connectionString: "postgresql://ta_test@127.0.0.1:55433/ta_factory_browser_test", max: 1 });
test.afterAll(async () => { await db.end(); });
test.beforeEach(async ({ request }) => { await control(request, "reset"); });

test("removes builder entry points and returns old bookmarks to Sales", async ({ page, request }) => {
  const { leadId } = await control(request, "enabled");
  await signIn(page);
  await page.goto("/dashboard/sales");
  await expect(page.locator('a[href*="/sales/factory"]')).toHaveCount(0);
  const menu = page.getByRole("button", {name: "Menu", exact: true});
  // The server-rendered navigation can appear before its event handlers attach.
  await expect(async () => {
    if (await menu.isVisible()) await menu.click();
    const finder = page.getByRole("dialog", { name: "Find a page" });
    if (!await finder.isVisible()) await page.getByRole("button", {name: /Find a page/}).click({timeout: 1500});
    await expect(finder).toBeVisible({ timeout: 1000 });
  }).toPass({timeout: 20000});
  await page.getByRole("searchbox", {name:"Search dashboard pages"}).fill("Website Builder");
  await expect(page.getByText(/No pages match/)).toBeVisible();
  await page.keyboard.press("Escape");
  for (const path of ["sales", "sales/today", "sales/mockups", "leads/" + leadId]) {
    await page.goto("/dashboard/" + path);
    await expect(page.locator("h1").first()).toBeVisible();
    await expect(page.locator('a[href*="/sales/factory"]')).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(/Website Builder|Create website mockup|Open website project|Saved website previews/i);
  }
  for (const suffix of ["", "/new", "/settings"]) {
    await page.goto("/dashboard/sales/factory" + suffix);
    await expect(page).toHaveURL(/\/dashboard\/sales$/);
  }
  expect((await request.post("/api/cron/factory")).status()).toBe(401);
  const response = await request.post("/api/cron/factory", {headers:{authorization:"Bearer factory-browser-local-worker-secret-1234567890"}});
  expect(await response.json()).toMatchObject({ok:true, status:"retired", checked:0, more:false});
  const state = await control(request);
  expect(state).toMatchObject({calls:0, projects:[], jobs:[], builds:[]});
});

async function savedPreview(lead: string) {
  const ws = "00000000-0000-4000-8000-000000000001";
  const [project, job, plan, approval, version] = Array.from({length:5}, () => randomUUID());
  await db.query("INSERT INTO factory_projects(id,workspace_id,lead_id,status) VALUES($1,$2,$3,'approved')", [project,ws,lead]);
  await db.query("INSERT INTO factory_jobs(id,workspace_id,project_id,kind,status,request_key) VALUES($1,$2,$3,'research','succeeded','fixture')", [job,ws,project]);
  await db.query("INSERT INTO factory_plans(id,workspace_id,project_id,version,content,change_summary,job_id) VALUES($1,$2,$3,1,'{}','Saved plan',$4)", [plan,ws,project,job]);
  await db.query("INSERT INTO factory_build_requests(id,workspace_id,project_id,plan_id,status) VALUES($1,$2,$3,$4,'ready')", [approval,ws,project,plan]);
  const result = await db.query(`INSERT INTO factory_build_versions(id,workspace_id,project_id,build_request_id,version,status,stage,source_key,storage_prefix,preview_token,ready_at)
    VALUES($1,$2,$3,$4,1,'ready','verify','fixture/source.zip','fixture/',repeat('a',48),now()) RETURNING preview_slug`, [version,ws,project,approval]);
  return { project, version, slug: result.rows[0].preview_slug };
}

for (const role of ["owner", "viewer"]) {
  test("keeps existing previews and sharing permissions for " + role, async ({page,request}) => {
    const {leadId} = await control(request);
    const {project,version,slug} = await savedPreview(leadId);
    await signIn(page,role);
    await page.goto("/dashboard/sales/factory/" + project);
    await expect(page).toHaveURL(new RegExp("/dashboard/leads/" + leadId + "$"));
    await page.getByText("Saved website previews (1)", {exact:true}).click();
    const view = page.getByRole("link",{name:"View website",exact:true});
    await expect(view).toHaveAttribute("href","https://www.tailoredagents.com/preview/" + slug);
    await expect(page.getByRole("link",{name:"Download source ZIP"})).toHaveAttribute("href","/api/dashboard/factory/builds/" + version + "/source");
    const sharing = page.getByRole("button",{name:"Turn off preview sharing"});
    if (role === "viewer") {
      await expect(sharing).toHaveCount(0);
    } else {
      await sharing.click();
      await expect(view).toHaveCount(0);
      await page.getByRole("button",{name:"Renew preview sharing for 90 days"}).click();
      await expect(view).toBeVisible();
    }
    expect((await control(request)).calls).toBe(0);
  });
}
