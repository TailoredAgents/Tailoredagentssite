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
  const listName="Fixture "+randomUUID();
  await page.getByLabel("List name").fill(listName);
  await page.getByLabel("CSV file").setInputFiles({name:"fixture.csv",mimeType:"text/csv",buffer:Buffer.from("business,phone\nSample A,2125550111\nSample B,2125550112\nSample C,invalid")});
  await expect(page.getByText("2 valid rows · 1 issues")).toBeVisible();
  await page.getByRole("button",{name:"Import contacts"}).click();
  await expect(page.getByRole("status").filter({hasText:"2 added"})).toBeVisible();
  await expect(page.getByLabel("Contact list").locator("option:checked")).toContainText(listName);
  await page.getByRole("link",{name:/Sample B/}).click();
  const thread=page.getByRole("region",{name:"Conversation",exact:true});
  await expect(thread).toBeVisible();
  const showDetails=async()=>page.getByRole("button",{name:info.project.name==="phone"?"Details":"Show contact details",exact:true}).click();
  await showDetails();
  const context=page.getByRole("region",{name:"Contact notes and details"});
  await expect(context).toBeVisible();
  if(info.project.name==="desktop"){
    const listBox=await page.getByRole("complementary",{name:"Contacts"}).boundingBox();
    const threadBox=await thread.boundingBox(), contextBox=await context.boundingBox();
    expect(listBox!.x + listBox!.width).toBeLessThanOrEqual(threadBox!.x + 1);
    expect(threadBox!.x + threadBox!.width).toBeLessThanOrEqual(contextBox!.x + 1);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({path:info.outputPath("outreach.png")});
  await page.getByRole("button",{name:"Edit details"}).click();
  await page.getByLabel("Owner name",{exact:true}).fill("Maria");
  await page.getByLabel("Owner direct phone").fill("2125550123");
  await page.getByRole("button",{name:"Save details"}).click();
  await expect(page.getByText("Maria",{exact:true})).toBeVisible();
  await page.reload();
  await showDetails();
  await expect(page.getByText("Maria",{exact:true})).toBeVisible();
  await page.goto("/dashboard/outreach");
  await expect(page.getByRole("link",{name:/Sample B/})).toHaveAttribute("aria-current","true");
  if(info.project.name==="phone"){
    await page.getByRole("link",{name:/Sample B/}).click();
    await page.getByRole("button",{name:"Contacts",exact:true}).click();
    await expect(page.getByRole("link",{name:/Sample B/})).toHaveAttribute("aria-current","true");
  }
  await page.getByRole("link",{name:/Sample B/}).click();
  await page.getByRole("tab",{name:"Log outcome"}).click();
  await page.getByLabel("Call outcome").selectOption("Reached owner");
  await page.getByLabel("Callback (Eastern)").fill("2031-08-15T11:00");
  await page.getByLabel("Call note").fill("Call Maria after the staff meeting.");
  await page.getByRole("button",{name:"Save & next"}).click();
  await expect(page.getByRole("region",{name:"Conversation",exact:true}).getByRole("heading",{name:"Sample A",exact:true})).toBeVisible();
  if(info.project.name==="phone")await page.getByRole("button",{name:"Contacts",exact:true}).click();
  await page.getByRole("link",{name:/Sample B/}).click();
  await page.getByRole("region",{name:"Conversation timeline"}).waitFor();
  await expect(thread.getByText("Call Maria after the staff meeting.")).toBeVisible();
  if(info.project.name==="phone")await page.getByRole("button",{name:"Contacts",exact:true}).click();
  const filters=page.getByRole("navigation",{name:"Filter contacts"});
  await filters.getByRole("link",{name:"Callbacks"}).click();
  await expect(page.getByRole("link",{name:/Sample A/})).toHaveCount(0);
  await expect(page.getByRole("link",{name:/Sample B/})).toBeVisible();
  await filters.getByRole("link",{name:"New"}).click();
  await expect(page.getByRole("link",{name:/Sample A/})).toBeVisible();
  await expect(page.getByRole("link",{name:/Sample B/})).toHaveCount(0);
});

test("book an on-site handoff and open the conversation from the calendar",async({page})=>{
  const business="Shop "+randomUUID().slice(0,8);
  await page.goto("/sign-in");
  await page.getByLabel("Team email").fill("owner@example.test");
  await page.getByLabel("Password",{exact:true}).fill("Reporting-test-password-2026");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto("/dashboard/outreach");
  await page.getByRole("button",{name:"Import CSV"}).click();
  await page.getByLabel("List name").fill(business);
  await page.getByLabel("CSV file").setInputFiles({name:"shop.csv",mimeType:"text/csv",buffer:Buffer.from("business,name,phone,address\n"+business+",Maria,2125550155,12 Fixture Street")});
  await page.getByRole("button",{name:"Import contacts"}).click();
  await expect(page.getByRole("status").filter({hasText:"1 added"})).toBeVisible();
  await page.getByRole("link",{name:new RegExp(business)}).click();
  await page.getByRole("button",{name:"Book appointment"}).click();
  await page.getByLabel("Salesperson").selectOption("jeffrey");
  await expect(page.getByLabel("Meeting contact")).toHaveValue("Maria");
  await expect(page.getByLabel("Meeting address")).toHaveValue("12 Fixture Street");
  await page.getByLabel("Handoff note").fill("Discuss scheduling with Maria.");
  await page.getByRole("button",{name:"Confirm appointment"}).click();
  await expect(page.getByRole("link",{name:"View team calendar"})).toBeVisible();
  await expect(page.getByLabel("List activity")).toContainText("1 meeting booked");
  await page.getByRole("link",{name:"View team calendar"}).click();
  await page.locator(".tc-event").filter({hasText:business}).first().click();
  await expect(page.getByText("Discuss scheduling with Maria.",{exact:true})).toBeVisible();
  await page.getByRole("link",{name:"Open outreach conversation"}).click();
  await expect(page.getByRole("region",{name:"Conversation timeline"})).toBeVisible();
  await expect(page.getByRole("region",{name:"Conversation",exact:true}).getByRole("heading",{name:business,exact:true})).toBeVisible();
});

test("books from wrap-up, keeps the note and advances once",async({page},info)=>{
  await page.goto("/sign-in");
  await page.getByLabel("Team email").fill("owner@example.test");
  await page.getByLabel("Password",{exact:true}).fill("Reporting-test-password-2026");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const imported=await page.request.post("/api/dashboard/outreach/import",{
    headers:{origin:"http://127.0.0.1:3170"},
    data:{listName:"Wrap "+randomUUID(),csv:"business,name,phone,address\nOak Ridge,Maria,2125550114,12 Fixture Street\nCedar,Ari,2125550115,42 Fixture Street"}
  });
  expect(imported.ok()).toBeTruthy();
  await page.goto("/dashboard/outreach?list="+(await imported.json()).listId);
  await page.getByRole("link",{name:/Oak Ridge/}).click();
  await page.getByRole("tab",{name:"Log outcome"}).click();
  await page.getByLabel("Call outcome").selectOption("Reached owner");
  await page.getByLabel("Call note").fill("Owner requested a scheduling demo.");
  await page.getByRole("button",{name:"Book meeting"}).click();
  await page.getByLabel("Handoff note").fill("Bring the sample calendar.");
  await page.getByRole("button",{name:"Book & next"}).click();
  const thread=page.getByRole("region",{name:"Conversation",exact:true});
  await expect(thread.getByRole("heading",{name:"Cedar",exact:true})).toBeVisible();
  if(info.project.name==="phone")await page.getByRole("button",{name:"Contacts",exact:true}).click();
  await expect(page.getByLabel("List activity")).toContainText("1 owner reached");
  await expect(page.getByLabel("List activity")).toContainText("1 meeting booked");
  await page.getByRole("link",{name:/Oak Ridge/}).click();
  await expect(thread.getByText("Owner requested a scheduling demo.")).toBeVisible();
  await expect(thread.getByText("Bring the sample calendar.")).toBeVisible();
});
