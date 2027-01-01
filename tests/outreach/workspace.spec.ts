import { signInForOutreach } from "./sign-in";
import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("import, select, edit and resume the same list entry",async({page},info)=>{
  await signInForOutreach(page,"Reporting");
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
  await expect(thread.getByRole("heading",{name:"Sample B",exact:true})).toBeVisible();
  const showDetails=async()=>{
    if(info.project.name==="phone")await page.getByRole("button",{name:"Details",exact:true}).click();
    else await expect(page.getByRole("button",{name:"Hide contact details",exact:true})).toBeVisible();
  };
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
    await expect(thread).toBeVisible();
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

test("book an on-site handoff and open the conversation from the calendar",async({page},info)=>{
  const business="Shop "+info.project.name,phone=info.project.name==="phone"?"2125550156":"2125550155";
  await signInForOutreach(page,"Reporting");
  await page.goto("/dashboard/outreach");
  await page.getByRole("button",{name:"Import CSV"}).click();
  await page.getByLabel("List name").fill(business);
  await page.getByLabel("CSV file").setInputFiles({name:"shop.csv",mimeType:"text/csv",buffer:Buffer.from("business,name,phone,address\n"+business+",Maria,"+phone+",12 Fixture Street")});
  await page.getByRole("button",{name:"Import contacts"}).click();
  await expect(page.getByRole("status").filter({hasText:"1 added"})).toBeVisible();
  await page.getByRole("link",{name:new RegExp(business)}).click();
  await page.getByRole("button",{name:"Book appointment"}).click();
  await page.getByLabel("Salesperson").selectOption("jeffrey");
  await expect(page.getByLabel("Meeting contact")).toHaveValue("Maria");
  await expect(page.getByLabel("Meeting address")).toHaveValue("12 Fixture Street");
  await page.getByLabel("Handoff note").fill("Discuss scheduling with Maria.");
  const times=page.getByLabel("Available time (Eastern)");
  await expect(page.getByRole("button",{name:"Confirm appointment"})).toBeDisabled();
  await expect(times).toBeEnabled();
  await times.selectOption({index:1});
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
  await signInForOutreach(page,"Reporting");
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
  await expect(page.getByLabel("Available time (Eastern)")).toBeEnabled();
  await page.getByLabel("Available time (Eastern)").selectOption({index:1});
  await page.getByRole("button",{name:"Book & next"}).click();
  const thread=page.getByRole("region",{name:"Conversation",exact:true});
  await expect(thread.getByRole("heading",{name:"Cedar",exact:true})).toBeVisible();
  if(info.project.name==="phone")await page.getByRole("button",{name:"Contacts",exact:true}).click();
  await expect(page.getByLabel("List activity")).toContainText("1 owner reached");
  await expect(page.getByLabel("List activity")).toContainText("1 meeting booked");
  await page.getByRole("link",{name:/Oak Ridge/}).click();
  await expect(thread.getByText("Owner requested a scheduling demo.")).toBeVisible();
  await expect(thread.getByText("Bring the sample calendar.")).toBeVisible();
  await page.getByRole("button",{name:"Reschedule"}).click();
  await expect(page.getByLabel("Handoff note")).toHaveValue("Bring the sample calendar.");
  await expect(page.getByLabel("Available time (Eastern)")).toBeEnabled();
  await page.getByLabel("Available time (Eastern)").selectOption({index:1});
  await page.getByRole("button",{name:"Confirm new time"}).click();
  await expect(page.getByRole("heading",{name:"Reschedule appointment"})).toHaveCount(0);
  await expect(page.getByRole("button",{name:"Reschedule"})).toBeVisible();
});

test("offers manual and Vision next steps and retains direct links to Sales and Partners",async({page},info)=>{
  await signInForOutreach(page,"Reporting");
  if(process.env.OUTREACH_TEST_VISION==="true")await page.request.get("/dashboard/assistant");
  const phone=info.project.name==="phone";
  const imported=await page.request.post("/api/dashboard/outreach/import",{
    headers:{origin:"http://127.0.0.1:3170"},
    data:{listName:"Handoff "+randomUUID(),csv:"business,name,phone,email\nRiver Garage,Pat,"+(phone?"2125550161":"2125550162")+",pat-"+info.project.name+"@example.test\nHarbor Studio,Jo,"+(phone?"2125550163":"2125550164")+",jo-"+info.project.name+"@example.test"}
  });
  expect(imported.ok()).toBeTruthy();
  await page.goto("/dashboard/outreach?list="+(await imported.json()).listId);
  await page.getByRole("link",{name:/River Garage/}).click();
  await page.getByRole("tab",{name:"Log outcome"}).click();
  const next=page.getByRole("region",{name:"Next step"});
  const vision=next.getByRole("link",{name:"Ask Vision"});
  await expect(vision).toHaveAttribute("href",/^\/dashboard\/assistant\?outreach=[\da-f-]{36}$/);
  // Vision requires HTTPS in production. Only open the local HTTP page in Next dev.
  if(process.env.OUTREACH_TEST_VISION==="true"){
    await page.getByLabel("Call note").fill("Unfinished note");
    const [chat]=await Promise.all([page.context().waitForEvent("page"),vision.click()]);
    await expect(chat.getByText(/Selected Outreach contact/)).toBeVisible({timeout:25000});
    await expect(chat.locator("#assistant-message")).toHaveValue("");
    await chat.close();
    await expect(page.getByLabel("Call note")).toHaveValue("Unfinished note");
  }
  await next.getByRole("button",{name:"Client interested"}).click();
  await page.getByLabel("Call note").fill("Requested a demo.");
  await next.scrollIntoViewIfNeeded();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({path:info.outputPath("handoff.png")});
  await page.getByRole("button",{name:"Save & next"}).click();
  await expect(page.getByRole("link",{name:"Open deal"}).first()).toHaveAttribute("href",/^\/dashboard\/sales\/[\da-f-]{36}$/);
  await expect(page.getByRole("region",{name:"Conversation",exact:true}).getByRole("heading",{name:"Harbor Studio",exact:true})).toBeVisible();
  await page.getByRole("tab",{name:"Log outcome"}).click();
  await next.getByRole("button",{name:"Partner interested"}).click();
  await page.getByRole("button",{name:"Save & next"}).click();
  const link=page.getByRole("link",{name:"Review agreement"}).first();
  await expect(link).toHaveAttribute("href",/^\/dashboard\/partners\?focus=/);
  await link.click();
  await expect(page.locator('[id^="prospect-"]').filter({has:page.locator('input[value="Jo"]')}).first()).toBeVisible();
});
