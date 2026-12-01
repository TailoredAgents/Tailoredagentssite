import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("import, select, edit and resume the same list entry",async({page},info)=>{
  await page.goto("/sign-in");
  await page.getByLabel("Team email").fill("owner@example.test");
  await page.getByLabel("Password",{exact:true}).fill("Reporting-test-password-2026");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/dashboard/outreach");
  await page.getByRole("button",{name:"Import CSV"}).click();
  await page.getByLabel("List name").fill("Fixture "+randomUUID());
  await page.getByLabel("CSV file").setInputFiles({name:"fixture.csv",mimeType:"text/csv",buffer:Buffer.from("business,phone\nSample A,2125550111\nSample B,2125550112\nSample C,invalid")});
  await expect(page.getByText("2 valid rows · 1 issues")).toBeVisible();
  await page.getByRole("button",{name:"Import contacts"}).click();
  await expect(page.getByRole("status").filter({hasText:"2 added"})).toBeVisible();
  await page.getByRole("link",{name:/Sample B/}).click();
  await page.getByRole("button",{name:"Edit details"}).click();
  await page.getByLabel("Owner name",{exact:true}).fill("Maria");
  await page.getByLabel("Owner direct phone").fill("2125550123");
  await page.getByRole("button",{name:"Save details"}).click();
  await expect(page.getByText("Maria",{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByText("Maria",{exact:true})).toBeVisible();
  await page.goto("/dashboard/outreach");
  await expect(page.getByRole("link",{name:/Sample B/})).toHaveAttribute("aria-current","true");
  if(info.project.name==="phone"){
    await page.getByRole("link",{name:/Sample B/}).click();
    await page.getByRole("link",{name:"Back to list"}).click();
    await expect(page.getByRole("link",{name:/Sample B/})).toHaveAttribute("aria-current","true");
  }
});
