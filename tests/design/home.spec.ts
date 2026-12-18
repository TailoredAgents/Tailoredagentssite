import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function signIn(page: Page, role: "owner" | "viewer") {
  await page.goto("/sign-in");
  await page.getByLabel("Team email").fill(role + "@example.test");
  await page.getByLabel("Password", { exact: true }).fill("Reporting-test-password-2026");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test("Home brings daily work and workspace totals together and preserves both old entry points", async ({ page }, info) => {
  await signIn(page, "owner");
  const scope = page.getByRole("navigation", { name: "Daily work scope" });
  await expect(scope.getByRole("link", { name: "Mine" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("#dashboard-nav-daily-work a")).toHaveText(["Home", "Inbox", "Team calendar", "Meetings & notes", "Assistant"]);
  await expect(page.locator("#dashboard-nav-prospecting a")).toHaveText(["Social Opportunities", "Outreach", "Partners"]);
  await expect(page.locator("#dashboard-nav-sales a")).toHaveText(["Leads & prospects", "Deal pipeline"]);
  await expect(page.locator('#dashboard-nav-prospecting a[href="/dashboard/partners"]')).toHaveText("Partners");
  await expect(page.getByRole("heading", { name: "Today’s priorities" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Quick capture", exact: true })).toHaveAttribute("href", "/dashboard/capture");
  await expect(page.getByRole("link", { name: "Walk through the Cedar website preview" })).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Website discovery with Morgan" })).toHaveCount(1);
  const snapshot = page.getByRole("region", { name: "Business snapshot" });
  await expect(snapshot.getByRole("link")).toHaveCount(4);
  const totals = await snapshot.innerText();
  await page.screenshot({ path: info.outputPath("home.png"), scale: "css", fullPage: true });
  const result = await new AxeBuilder({ page }).include(".dashboard-shell").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect.soft(result.violations.map(v => [v.id, v.nodes.map(n => [n.target, n.failureSummary])])).toEqual([]);
  await page.locator("summary").filter({ hasText: "Opportunity queue" }).click();
  await expect(page.getByRole("link", { name: "Full pipeline" })).toBeVisible();
  await page.getByText("Work focus & shortcuts", { exact: true }).click();
  await expect(page.getByText("Change my default work focus")).toBeVisible();
  for (const width of info.project.name === "desktop" ? [1440, 1024, 768] : [390, 320]) {
    await page.setViewportSize({ width, height: 950 });
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Home at " + width).toBe(true);
  }

  await scope.getByRole("link", { name: "Team" }).click();
  await expect(page).toHaveURL(/\/dashboard\?scope=team$/);
  await expect(scope.getByRole("link", { name: "Team" })).toHaveAttribute("aria-current", "page");
  expect(await snapshot.innerText()).toEqual(totals);
  for (const query of ["?scope=team", ""]) {
    await page.goto("/dashboard/sales/today" + query);
    await expect(page).toHaveURL("/dashboard" + query);
    await expect(scope.getByRole("link", { name: query ? "Team" : "Mine" })).toHaveAttribute("aria-current", "page");
  }
  await page.keyboard.press("Control+k");
  const finder = page.getByRole("dialog", { name: "Find a page" });
  for (const alias of ["My day", "Overview"]) {
    await finder.getByRole("searchbox").fill(alias);
    await expect(finder.getByRole("link")).toHaveAttribute("href", "/dashboard");
  }
});

test("viewers can review team work without record creation controls", async ({ page }) => {
  await signIn(page, "viewer");
  await expect(page.getByText(/You have view-only access/)).toBeVisible();
  const home = page.getByRole("main");
  await expect(home.getByRole("link", { name: "Quick capture" })).toHaveCount(0);
  const task = home.getByRole("link", { name: "Walk through the Cedar website preview" });
  await expect(task).toHaveCount(0);
  await home.getByRole("link", { name: "Team", exact: true }).click();
  await expect(task).toBeVisible();
  await home.getByText("Work focus & shortcuts", { exact: true }).click();
  await expect(home.getByRole("link", { name: /Add a client|Start a project/ })).toHaveCount(0);
  await home.getByText("Change my default work focus").click();
  await expect(home.locator("form")).toHaveCount(1);
  await expect(home.getByRole("form", { name: "Save my work focus" })).toHaveCount(1);
});

test("prospecting and sales navigation separates cold lists from deal imports", async ({ page }, info) => {
  await signIn(page, "owner");
  const nav = page.locator("#dashboard-navigation");
  if (info.project.name === "phone") await page.locator(".dashboard-menu-toggle").click();
  await nav.getByRole("button", { name: "Prospecting", exact: true }).click();
  await expect(nav.getByRole("link", { name: "Outreach" })).toBeHidden();
  await nav.getByRole("link", { name: "Deal pipeline" }).click();
  await expect(page.getByRole("heading", { name: "Deal pipeline", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Import deals" }).click();
  await expect(nav.locator('a[aria-current="page"]')).toHaveAttribute("href", "/dashboard/sales");
  await expect(page.getByRole("link", { name: "Open Outreach for cold lists" })).toHaveAttribute("href", "/dashboard/outreach");
  for (const width of info.project.name === "desktop" ? [1440, 1024, 768] : [390, 320]) {
    await page.setViewportSize({ width, height: 950 });
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Deal imports at " + width).toBe(true);
  }
  await page.keyboard.press("Control+k");
  const finder = page.getByRole("dialog", { name: "Find a page" });
  for (const [query, path] of [["Omi", "meetings"], ["sales pipeline", "sales"], ["outreach", "outreach"]]) {
    await finder.getByRole("searchbox").fill(query);
    await expect(finder.getByRole("link")).toHaveAttribute("href", "/dashboard/" + path);
  }
});
