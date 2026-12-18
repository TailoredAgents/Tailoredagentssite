import {tracks} from "./tracks";
import { signInForOutreach } from "../outreach/sign-in";
import { dashboardPreviewPath } from "../dashboard-theme-state";
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
async function control(request: APIRequestContext, action: string, fields: Record<string, unknown> = {}) {
  const response = await request.post("http://127.0.0.1:3161/control", { headers: { authorization: "Bearer voice-synthetic-control" }, data: { action, ...fields } });
  expect(response.ok()).toBeTruthy(); return response.json();
}
async function signIn(page: Page, user = "owner") {
  page.setDefaultTimeout(20000); await page.goto("/sign-in");
  await page.getByLabel("Team email").fill(`${user}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("Voice-test-password-2026");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard(?:\/analytics)?$/,{timeout:20000});
  await page.goto("/dashboard/inbox");
  // The development-only Next diagnostics widget overlaps mobile call buttons.
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
}
async function phone(page: Page) {
  const panel = page.getByRole("region", { name: "Browser phone", exact: true });
  if (!(await panel.isVisible())) {
    const launcher = page.locator(".voice-launcher:visible");
    if (await launcher.isVisible()) await launcher.click();
    else await page.getByRole("button", { name: "Open browser phone", exact: true }).click();
  }
  return panel;
}
async function connect(page: Page, request: APIRequestContext) {
  const panel = await phone(page); await panel.getByRole("button", { name: "Connect phone", exact: true }).click();
  await expect(panel.getByText("Phone connected", { exact: true })).toBeVisible();
  await expect.poll(async () => (await control(request, "inspect")).presence.length).toBe(1);
  return panel;
}
async function openCustomer(page: Page) {
  const link = page.getByRole("link").filter({ has: page.getByRole("heading", { name: "Jordan Example", exact: true }) });
  await link.click();
  const nav = page.getByRole("navigation", { name: "Conversation panes", exact: true });
  if (await nav.isVisible()) await nav.getByRole("button", { name: "Thread", exact: true }).click();
}
test.beforeEach(async ({ request }) => { await control(request, "reset"); });
test("schedules a reviewed call follow-up on Home and completes it with an outcome",async({page,request},info)=>{
  await control(request,"voicemail");await signIn(page);await openCustomer(page);await page.getByRole("tab",{name:"Call",exact:true}).click();
  const composer=page.locator(".voice-call-composer");await composer.getByRole("button",{name:"Connect phone",exact:true}).click();await expect(composer.getByRole("button",{name:"Call now",exact:true})).toBeEnabled();await composer.getByRole("button",{name:"Call now",exact:true}).click();
  await expect.poll(async()=>(await control(request,"inspect")).connects.length).toBe(1);await control(request,"connected-recording");await page.reload();
  await page.getByText("Recording & analysis",{exact:true}).click();
  const recording=page.getByRole("region",{name:"Call recording",exact:true});await recording.getByText("Transcript, summary & follow-ups",{exact:true}).click();
  await recording.getByLabel("Suggested follow-up 1",{exact:true}).fill("Send Jordan the website proposal");await recording.getByRole("button",{name:"Create task",exact:true}).click();
  const scheduler=page.getByRole("dialog",{name:"Schedule a follow-up",exact:true});
  await expect(scheduler).toBeVisible();await page.keyboard.press("Escape");await expect(scheduler).toHaveCount(0);await expect(recording.getByRole("button",{name:"Create task",exact:true})).toBeFocused();await recording.getByRole("button",{name:"Create task",exact:true}).click();
  const form=scheduler.getByRole("form",{name:"Schedule follow-up 1",exact:true});await expect(form.getByRole("textbox",{name:"Task title *",exact:true})).toHaveValue("Send Jordan the website proposal");
  await form.getByRole("combobox",{name:"Assign to *",exact:true}).selectOption("voice-austin");
  await form.locator('input[name="dueAtLocal"]').fill(new Date(Date.now()+86400000).toISOString().slice(0,16));await form.getByRole("textbox",{name:"Task notes (optional)",exact:true}).fill("Include the AI receptionist scope.");
  expect((await control(request,"inspect")).tasks).toHaveLength(0);
  expect((await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21aa"]).analyze()).violations).toEqual([]);
  await scheduler.screenshot({path:dashboardPreviewPath(`call-follow-up-schedule-${info.project.name}.png`)});
  await form.getByRole("button",{name:"Save follow-up task",exact:true}).click();await expect(recording.getByRole("link",{name:"View scheduled task",exact:true})).toBeVisible();
  const saved=(await control(request,"inspect")).tasks;expect(saved).toHaveLength(1);expect(saved[0].owner_user_id).toBe("voice-austin");
  await page.reload();await page.getByText("Recording & analysis",{exact:true}).click();await recording.getByText("Transcript, summary & follow-ups",{exact:true}).click();await expect(recording.getByRole("button",{name:"Create task",exact:true})).toHaveCount(0);
  await page.goto("/dashboard");await expect(page.getByRole("link",{name:"Send Jordan the website proposal",exact:true})).toHaveCount(0);
  await page.getByRole("link",{name:"Team",exact:true}).click();await expect(page.getByRole("link",{name:"Send Jordan the website proposal",exact:true})).toBeVisible();await page.getByRole("link",{name:"Send Jordan the website proposal",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Send Jordan the website proposal",exact:true})).toBeVisible();await expect(page.locator(".voice-task-facts").getByText("Fixture austin",{exact:true})).toBeVisible();
  const edit=page.getByRole("form",{name:"Save task changes",exact:true});await edit.getByRole("combobox",{name:"Assign to *",exact:true}).selectOption("voice-owner");await edit.getByRole("textbox",{name:"Task title *",exact:true}).fill("Review the final website proposal");await edit.getByRole("button",{name:"Save task changes",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Review the final website proposal",exact:true})).toBeVisible();
  expect((await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21aa"]).analyze()).violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
  await page.evaluate(()=>{(document.activeElement as HTMLElement)?.blur();window.scrollTo({top:0,behavior:"instant"});});
  await page.screenshot({path:dashboardPreviewPath(`call-follow-up-task-${info.project.name}.png`),fullPage:true,style:"nextjs-portal{display:none!important;}"});
  await page.getByRole("link",{name:"Home",exact:true}).last().click();await expect(page.getByRole("link",{name:"Review the final website proposal",exact:true})).toBeVisible();
  await page.screenshot({path:dashboardPreviewPath(`call-follow-up-my-day-${info.project.name}.png`),fullPage:true,style:"nextjs-portal{display:none!important;}"});
  await page.getByRole("link",{name:"Review the final website proposal",exact:true}).click();const outcome=page.getByRole("form",{name:"Save task outcome",exact:true});await outcome.getByRole("textbox",{name:"Outcome *",exact:true}).fill("Reviewed the proposal and agreed the next step.");await outcome.getByRole("button",{name:"Save task outcome",exact:true}).click();
  await expect(page.getByText("Reviewed the proposal and agreed the next step.",{exact:false})).toBeVisible();await expect(page.getByRole("form",{name:"Save task changes",exact:true})).toHaveCount(0);
  await page.getByRole("link",{name:"Home",exact:true}).last().click();await expect(page.getByRole("link",{name:"Review the final website proposal",exact:true})).toHaveCount(0);expect((await control(request,"inspect")).tasks).toHaveLength(1);
});
test("keeps protected call recordings, transcripts and editable follow-ups in the conversation",async({page,request},info)=>{
  await control(request,"voicemail");await signIn(page);await openCustomer(page);
  await page.getByRole("tab",{name:"Call",exact:true}).click();
  const composer=page.locator(".voice-call-composer");
  await composer.getByRole("button",{name:"Connect phone",exact:true}).click();
  await expect(composer.getByRole("button",{name:"Call now",exact:true})).toBeEnabled();
  await composer.getByRole("button",{name:"Call now",exact:true}).click();
  await expect.poll(async()=>(await control(request,"inspect")).connects.length).toBe(1);
  await control(request,"connected-recording");
  await page.reload();
  await page.getByText("Recording & analysis",{exact:true}).click();
  const recording=page.getByRole("region",{name:"Call recording",exact:true});
  await recording.getByText("Transcript, summary & follow-ups",{exact:true}).click();
  await expect(recording.getByText("Jordan requested a website proposal for next week.",{exact:true})).toBeVisible();
  const audio=recording.getByLabel("Play call recording",{exact:true});
  const src=await audio.getAttribute("src");expect(src).toMatch(/^\/api\/dashboard\/voice\/recordings\//);
  const media=await page.request.get(src!);expect(media.status()).toBe(200);expect(media.headers()["cache-control"]).toContain("no-store");
  await recording.getByText("Full transcript",{exact:true}).click();
  await expect(recording.locator(".voice-transcript > div")).toContainText("Please send a website proposal next week.");
  await recording.getByText("Full transcript",{exact:true}).click();
  const followUp=recording.getByLabel("Suggested follow-up 1",{exact:true});await followUp.fill("Prepare a website and AI receptionist proposal.");await expect(followUp).toHaveValue("Prepare a website and AI receptionist proposal.");
  expect((await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21aa"]).analyze()).violations).toEqual([]);
  await recording.getByText("Transcript, summary & follow-ups",{exact:true}).click();
  await page.locator(".conversation-timeline").evaluate(node=>{const recording=node.querySelector(".voice-recording");if(recording)node.scrollTop+=recording.getBoundingClientRect().top-node.getBoundingClientRect().top-10;});
  await page.locator(".conversation-details-pane").evaluate(node=>{node.scrollTop=0;});
  await page.screenshot({path:dashboardPreviewPath(`call-recording-${info.project.name}.png`),fullPage:true,style:"nextjs-portal{display:none!important;}"});
  await recording.getByRole("button",{name:"Delete recording & analysis",exact:true}).click();
  await recording.getByRole("button",{name:"Confirm recording deletion",exact:true}).click();
  await expect(audio).toHaveCount(0);await expect(recording.getByText("Jordan requested a website proposal for next week.",{exact:true})).toHaveCount(0);expect((await page.request.get(src!)).status()).not.toBe(200);
});

test("makes one durable outbound call, mutes and retains it through client navigation", async ({ page, request }, info) => {
  await control(request, "voicemail"); await signIn(page); await openCustomer(page);
  await page.getByRole("tab", { name: "Call", exact: true }).click();
  const composer = page.locator(".voice-call-composer");
  await expect(composer.getByRole("combobox", { name: "Calling line", exact: true })).toHaveCount(0);
  await expect(composer.getByText("(678) 555-0100", { exact: true })).toBeVisible();
  await expect(composer.getByRole("combobox", { name: "Customer phone *", exact: true })).toHaveValue("(678) 555-0101");
  await page.locator(".conversation-composer-shell").evaluate((element) => { element.scrollTop = 0; });
  await expect(composer.getByRole("button", { name: "Connect phone", exact: true })).toBeInViewport({ ratio: .99 });
  await expect(composer.getByRole("combobox", { name: "Customer phone *", exact: true })).toBeInViewport({ ratio: .99 });
  await composer.screenshot({ path: dashboardPreviewPath(`voice-composer-disconnected-${info.project.name}.png`) });
  await composer.getByRole("button", { name: "Connect phone", exact: true }).click();
  await expect(composer.getByRole("button", { name: "Call now", exact: true })).toBeEnabled();
  const panel = page.getByRole("region", { name: "Browser phone", exact: true });
  await expect(panel).not.toBeVisible();
  await expect(composer.getByRole("button", { name: "Call now", exact: true })).toBeInViewport({ ratio: .99 });
  await composer.screenshot({ path: dashboardPreviewPath(`voice-composer-ready-${info.project.name}.png`) });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
  await expect(page.getByRole("combobox", { name: "Customer phone *", exact: true })).toBeInViewport();
  await page.getByRole("combobox", { name: "Customer phone *", exact: true }).fill("(678) 555-0101");
  await page.getByRole("form", { name: "Start browser call", exact: true }).getByRole("button", { name: "Call now", exact: true }).click();
  await expect(panel.locator(".voice-connection-state")).toContainText("Call in progress");
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  await page.screenshot({ path: dashboardPreviewPath(`voice-active-${info.project.name}.png`), fullPage: true });
  await panel.getByRole("button", { name: "Mute microphone", exact: true }).click();
  await expect(panel.getByRole("button", { name: "Unmute microphone", exact: true })).toHaveAttribute("aria-pressed", "true");
  // Changing appearance must not replace the persistent phone or its live call.
  await panel.getByRole("button", { name: "Minimize browser phone", exact: true }).click();
  if (info.project.name === "phone") await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByLabel("Appearance", { exact: true }).selectOption("light");
  await page.getByLabel("Appearance", { exact: true }).selectOption("dark");
  if (info.project.name === "phone") await page.getByRole("button", { name: "Close menu", exact: true }).click();
  await phone(page);
  await expect(panel.locator(".voice-connection-state")).toContainText("Call in progress");
  await expect(panel.getByRole("button", { name: "Unmute microphone", exact: true })).toHaveAttribute("aria-pressed", "true");
  const state = await control(request, "inspect"); expect(state.connects).toHaveLength(1); expect(state.connects[0].keys).toEqual(["IntentToken"]); expect(state.connects[0].to).toBe("+16785550101");
  // The client Link must retain the layout's live phone rather than remount it.
  await panel.getByRole("link", { name: "Open customer conversation", exact: true }).click();
  await expect(panel.locator(".voice-connection-state")).toContainText("Call in progress");
  await panel.getByRole("button", { name: "End call", exact: true }).click();
  await expect(panel.getByText("Phone connected", { exact: true })).toBeVisible();
  expect((await control(request, "inspect")).connects).toHaveLength(1);
});

test("rings only registered approved staff and accepts an incoming call", async ({ page, request }) => {
  await signIn(page); const panel = await connect(page, request);
  await expect.poll(async () => (await control(request, "inspect")).devices.length).toBe(1);
  await control(request, "incoming");
  await expect(panel.getByText("Incoming call", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Accept call", exact: true })).toBeEnabled();
  await panel.getByRole("button", { name: "Accept call", exact: true }).click();
  await expect(panel.locator(".voice-connection-state")).toContainText("Call in progress");
  await panel.getByRole("button", { name: "End call", exact: true }).click();
  await expect(panel.getByText("Phone connected", { exact: true })).toBeVisible();
});

test("canceling a delayed incoming answer never accepts or opens audio afterward", async ({ page, request }) => {
  await signIn(page); const panel = await connect(page, request); await control(request, "incoming");
  await expect(panel.getByRole("button", { name: "Accept call", exact: true })).toBeEnabled();
  let intercepted = false, release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/dashboard/inbox**", async (route) => {
    if (!intercepted && route.request().method() === "POST" && route.request().postData()?.includes('"callId"')) {
      intercepted = true; const response = await route.fetch(); await gate; await route.fulfill({ response });
    } else await route.continue();
  });
  try {
    await panel.getByRole("button", { name: "Accept call", exact: true }).click();
    await expect.poll(() => intercepted).toBeTruthy();
    await panel.getByRole("button", { name: "End call", exact: true }).click();
  } finally { release(); }
  await expect(panel.getByText("Phone connected", { exact: true })).toBeVisible();
  await expect.poll(async () => (await control(request, "inspect")).accepts).toBe(0);
  expect((await control(request, "inspect")).stored.every((call: { answered_at: string | null }) => call.answered_at === null)).toBeTruthy();
});

test("declines without answering and refuses acceptance after access is revoked", async ({ page, request }) => {
  await signIn(page); const panel = await connect(page, request);
  await control(request, "incoming");
  await expect(panel.getByRole("button", { name: "Accept call", exact: true })).toBeEnabled();
  await panel.getByRole("button", { name: "Decline call", exact: true }).click();
  await expect(panel.getByText("Phone connected", { exact: true })).toBeVisible();
  await control(request, "incoming");
  await expect(panel.getByRole("button", { name: "Accept call", exact: true })).toBeEnabled();
  await control(request, "revoke");
  await panel.getByRole("button", { name: "Accept call", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("could not be accepted");
  expect((await control(request, "inspect")).stored.every((call: { answered_at: string | null }) => call.answered_at === null)).toBeTruthy();
});

test("plays scoped voicemail, deletes provider audio, and keeps a readable history", async ({ page, request }, info) => {
  await control(request, "close-hours"); await control(request, "voicemail"); await signIn(page); await openCustomer(page);
  const audio = page.getByLabel("Play voicemail recording", { exact: true }); await expect(audio).toBeVisible();
  const src = await audio.getAttribute("src"); expect(src).toMatch(/^\/api\/dashboard\/voice\/voicemails\//);
  const media = await page.request.get(src!); expect(media.status()).toBe(200); expect(media.headers()["content-type"]).toContain("audio/mpeg"); expect(media.headers()["cache-control"]).toContain("no-store");
  expect((await control(request, "inspect")).mediaReads).toBeGreaterThan(0);
  await expect(page.getByRole("button", { name: "Delete voicemail", exact: true })).toBeVisible();
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations).toEqual([]);
  await page.addStyleTag({ content: "nextjs-portal{display:none!important}" });
  await page.locator(".conversation-timeline").evaluate((element) => { element.scrollTop = 0; });
  await page.screenshot({ path: dashboardPreviewPath(`voice-${info.project.name}.png`), fullPage: true });
  await page.getByRole("button", { name: "Delete voicemail", exact: true }).click();
  await page.getByRole("button", { name: "Confirm voicemail deletion", exact: true }).click();
  await expect(page.getByText("This voicemail recording has been deleted.", { exact: true })).toBeVisible();
  await expect(audio).toHaveCount(0); expect((await control(request, "inspect")).deletes).toBe(1);
  expect((await page.request.get(src!)).status()).not.toBe(200);
});

test("shows an unsupported browser without registering it or placing a call", async ({ page, request }) => {
  await signIn(page); await page.evaluate(() => sessionStorage.setItem("voice-fixture-unsupported", "true"));
  const panel = await phone(page); await panel.getByRole("button", { name: "Connect phone", exact: true }).click();
  await expect(panel.getByText(/This browser cannot provide supported calling/)).toBeVisible();
  expect((await control(request, "inspect")).devices).toEqual([]); expect((await control(request, "inspect")).connects).toEqual([]);
});

test("saves routing and grants in Settings and refreshes phone permissions", async ({ page, request }) => {
  await signIn(page); await page.goto("/dashboard/settings#calling");
  const calling = page.locator("#calling");
  await calling.getByRole("combobox", { name: "Calling teammate *", exact: true }).selectOption("voice-unapproved");
  await calling.getByRole("checkbox", { name: "Start outbound calls", exact: true }).check();
  await calling.getByRole("button", { name: "Save calling access", exact: true }).click();
  await expect(calling.getByText("Voice permissions updated.", { exact: true })).toBeVisible();
  await calling.getByRole("textbox", { name: /^Voicemail greeting/ }).fill("Thank you for calling our synthetic test business. Please leave a message.");
  await calling.getByRole("button", { name: "Save call routing", exact: true }).click();
  await expect(calling.getByText("Call routing updated.", { exact: true })).toBeVisible();
  expect((await control(request, "inspect")).connects).toEqual([]);
});

test("read-only grants can review voicemail but cannot call, delete, or read after revocation", async ({ page, request }) => {
  await control(request, "voicemail"); await signIn(page, "readonly"); await openCustomer(page);
  const src = await page.getByLabel("Play voicemail recording", { exact: true }).getAttribute("src");
  expect((await page.request.get(src!)).status()).toBe(200);
  await expect(page.getByRole("button", { name: "Delete voicemail", exact: true })).toHaveCount(0);
  const panel = await phone(page); await expect(panel.getByRole("button", { name: "Connect phone", exact: true })).toHaveCount(0);
  await control(request, "revoke", { actor: "readonly" }); expect((await page.request.get(src!)).status()).not.toBe(200);
});

test("handles denied microphones and keeps the public microphone policy restrictive", async ({ page, request }) => {
  await control(request, "voicemail"); await signIn(page); await openCustomer(page);
  const dashboard = await page.request.get("/dashboard/inbox"); expect(dashboard.headers()["permissions-policy"]).toContain("microphone=(self)");
  const publicPage = await page.request.get("/"); expect(publicPage.headers()["permissions-policy"]).toContain("microphone=()");
  await page.evaluate(() => sessionStorage.setItem("voice-fixture-deny-microphone", "true"));
  await page.getByRole("tab", { name: "Call", exact: true }).click(); const panel = await connect(page, request);
  await panel.getByRole("button", { name: "Minimize browser phone", exact: true }).click();
  await page.getByRole("form", { name: "Start browser call", exact: true }).getByRole("button", { name: "Call now", exact: true }).click();
  await expect(panel.getByRole("alert")).toContainText("Microphone access was denied"); expect((await control(request, "inspect")).connects).toHaveLength(0);
});

 test("saves personal-phone-only routing without changing recording preferences",async({page},info)=>{
  await signIn(page);await page.goto("/dashboard/settings#calling");
  const form=page.getByRole("form",{name:"Save incoming call destination",exact:true});
  await form.getByRole("combobox",{name:"Ring incoming calls on",exact:true}).selectOption("forward");
  await form.getByRole("combobox",{name:"Receiving teammate",exact:true}).selectOption("voice-owner");
  await form.getByLabel("Forwarding mobile number",{exact:true}).fill("4045550199");
  await form.getByRole("button",{name:"Save incoming call destination",exact:true}).click();
  await expect(form.getByRole("status")).toContainText("Incoming call destination saved");
  await page.reload();await expect(form.getByLabel("Forwarding mobile number",{exact:true})).toHaveValue("+14045550199");
  await expect(form.getByRole("combobox",{name:"Ring incoming calls on",exact:true})).toHaveValue("forward");
  await expect(page.getByLabel("Automatically record answered calls",{exact:true})).toBeChecked();
  expect((await new AxeBuilder({page}).include('#calling').withTags(["wcag2a","wcag2aa"]).analyze()).violations).toEqual([]);
  await form.scrollIntoViewIfNeeded();await page.screenshot({path:`test-results/mobile-forwarding-${info.project.name}.png`,style:"nextjs-portal{display:none!important;}"});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 });


test("Inbox opens a prefilled partner prospect from Details",async({page,request})=>{
  await control(request,"voicemail");await signIn(page);await openCustomer(page);
  const nav=page.getByRole("navigation",{name:"Conversation panes",exact:true});
  if(await nav.isVisible())await nav.getByRole("button",{name:"Details",exact:true}).click();
  else await page.getByRole("button",{name:"Show customer details"}).click();
  await page.getByRole("button",{name:"Add to Partners",exact:true}).click();
  await expect(page).toHaveURL(/partners\?focus=/,{timeout:25000});
  const prospect=page.locator('details[id^="prospect-"][open]');
  await expect(prospect).toContainText("Inbox");
  await expect(prospect.getByLabel("Phone",{exact:true})).not.toHaveValue("");
  await prospect.getByLabel("Signer’s full name").fill("Example Signer");
  await prospect.getByLabel("Signer email").fill("signer@example.test");
  await prospect.getByRole("button",{name:"Save contact"}).click();
  await expect(prospect).toContainText("Details submitted");
  await page.reload();
  await expect(prospect.getByLabel("Signer email")).toHaveValue("signer@example.test");
});

test("chooses a labeled alternate phone and calls it inside the same customer conversation",async({page,request},info)=>{
  await control(request,"voicemail");await signIn(page);await openCustomer(page);
  await expect(page).toHaveURL(/conversation=/);
  const originalConversation=new URL(page.url()).searchParams.get("conversation");
  const nav=page.getByRole("navigation",{name:"Conversation panes",exact:true});
  if(await nav.isVisible()) await nav.getByRole("button",{name:"Details",exact:true}).click();
  const numbers=page.getByRole("region",{name:"Phone numbers",exact:true});
  await numbers.getByText("Add another number",{exact:true}).click();
  await numbers.getByLabel("Phone number",{exact:true}).fill("4045550199");
  await numbers.getByLabel("Label",{exact:true}).fill("Website");
  await numbers.getByRole("button",{name:"Add number",exact:true}).click();
  await expect(numbers.getByText("(404) 555-0199",{exact:true})).toBeVisible();
  if(await nav.isVisible()) await nav.getByRole("button",{name:"Thread",exact:true}).click();
  await page.getByRole("tab",{name:"Call",exact:true}).click();
  const composer=page.locator(".voice-call-composer");
  await composer.getByRole("combobox",{name:"Customer phone",exact:true}).selectOption({label:"Website · (404) 555-0199"});
  await composer.getByRole("button",{name:"Connect phone",exact:true}).click();
  await expect(composer.getByRole("button",{name:"Call now",exact:true})).toBeEnabled();
  await composer.screenshot({path:`test-results/alternate-call-${info.project.name}.png`});
  await composer.getByRole("button",{name:"Call now",exact:true}).click();
  await expect.poll(async()=>(await control(request,"inspect")).connects.length).toBe(1);
  expect((await control(request,"inspect")).connects[0].to).toBe("+14045550199");
  expect(new URL(page.url()).searchParams.get("conversation")).toBe(originalConversation);
});


test("calls through my phone without browser audio and resumes after reload",async({page,request},info)=>{
  await control(request,"voicemail");await control(request,"enable-phone-calling");await signIn(page);await openCustomer(page);
  await page.getByRole("tab",{name:"Call",exact:true}).click();
  const composer=page.locator(".voice-call-composer");
  await expect(composer.getByRole("button",{name:"My phone",exact:true})).toHaveAttribute("aria-pressed","true");
  await expect(composer.getByRole("button",{name:"Call using my phone",exact:true})).toBeEnabled();
  await expect(composer.getByRole("button",{name:"Connect phone",exact:true})).toHaveCount(0);
  await composer.getByRole("button",{name:"Browser audio",exact:true}).click();
  await expect(composer.getByRole("button",{name:"Connect phone",exact:true})).toBeVisible();
  await composer.getByRole("button",{name:"My phone",exact:true}).click();
  await page.screenshot({path:dashboardPreviewPath(`phone-callback-composer-${info.project.name}.png`),fullPage:true,style:"nextjs-portal{display:none!important;}"});
  const existing=(await control(request,"inspect")).calls.length;
  await composer.getByRole("button",{name:"Call using my phone",exact:true}).click();
  await expect.poll(async()=>(await control(request,"inspect")).calls.length).toBe(existing+1);
  let state=await control(request,"inspect");expect(state.calls.at(-1)).toMatchObject({from:"+16785550100",to:"+16785550199"});expect(state.connects).toHaveLength(0);expect(state.devices).toHaveLength(0);
  const answer=await control(request,"phone-answer");expect(answer.body).toContain("Press 1");expect(answer.body).not.toContain("<Dial");
  await control(request,"phone-accept");
  await expect.poll(async()=>(await control(request,"inspect")).connects.length).toBe(1);
  const panel=page.locator(".voice-phone-panel");
  await expect(panel.locator(".voice-connection-state")).toContainText("Call in progress");
  await expect(panel.getByRole("button",{name:"Mute microphone",exact:true})).toHaveCount(0);
  expect((await new AxeBuilder({page}).include(".voice-call-composer").withTags(["wcag2a","wcag2aa"]).analyze()).violations).toEqual([]);
  await page.reload();await expect(page.locator(".voice-launcher:visible")).toHaveAccessibleName(/Call in progress/);
  await page.locator(".voice-launcher:visible").click();await expect(panel.getByRole("heading",{name:"Call using my phone"})).toBeVisible();
  await page.screenshot({path:dashboardPreviewPath(`phone-callback-active-${info.project.name}.png`),fullPage:true,style:"nextjs-portal{display:none!important;}"});
  await panel.getByRole("button",{name:"End call",exact:true}).click();
  await expect(panel.getByRole("button",{name:"End call",exact:true})).toHaveCount(0);
  state=await control(request,"inspect");expect(state.calls.filter((c:{to:string})=>c.to==="+16785550199")).toHaveLength(1);expect(state.devices).toHaveLength(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});


test("saves separate personal calling phones for owners and members",async({page,request},info)=>{
  await control(request,"voicemail");await signIn(page);await page.goto("/dashboard/settings#calling");
  const own=page.getByRole("form",{name:"Save my calling phone",exact:true});
  await own.getByLabel("My mobile number",{exact:true}).fill("4045550199");await own.getByRole("button",{name:"Save my calling phone",exact:true}).click();
  await expect(own.getByRole("status")).toContainText("Personal calling phone saved");
  const team=page.getByRole("form",{name:"Save teammate calling phone",exact:true});
  await team.getByLabel("Teammate login email",{exact:true}).fill("austin@example.test");await team.getByLabel("Teammate mobile number",{exact:true}).fill("4045550198");
  await team.getByRole("button",{name:"Save teammate calling phone",exact:true}).click();await expect(team.getByRole("status")).toContainText("Personal calling phone saved");
  await page.reload();await expect(own.getByLabel("My mobile number",{exact:true})).toHaveValue("+14045550199");
  const menu=page.getByRole("button",{name:"Menu",exact:true});if(await menu.isVisible()) await menu.click();
  await page.getByRole("button",{name:"Sign out",exact:true}).click();await signIn(page,"austin");await page.goto("/dashboard/settings#calling");
  await expect(own.getByLabel("My mobile number",{exact:true})).toHaveValue("+14045550198");await expect(team).toHaveCount(0);
  expect((await new AxeBuilder({page}).include('#calling').withTags(["wcag2a","wcag2aa"]).analyze()).violations).toEqual([]);
  await page.screenshot({path:dashboardPreviewPath(`personal-calling-phone-${info.project.name}.png`),fullPage:true,style:"nextjs-portal{display:none!important;}"});
  await page.goto("/dashboard/inbox");await openCustomer(page);await page.getByRole("tab",{name:"Call",exact:true}).click();
  await expect(page.locator(".voice-call-composer")).toContainText("(404) 555-0198");await expect(page.getByRole("button",{name:"Call using my phone",exact:true})).toBeEnabled();
});

test("opens Outreach wrap-up for the called entry only and keeps its note separate from a callback",async({page,request},info)=>{
  await signInForOutreach(page,"Voice");
  const listName="Calling "+Date.now();
  const importResult=await page.request.post("/api/dashboard/outreach/import",{
    headers:{origin:"http://127.0.0.1:3160"},
    data:{listName,csv:"business,phone,alternatePhone\nExample Garage,6785550113,6785550101\nSecond Shop,6785550122,"}
  });
  expect(importResult.ok()).toBeTruthy();
  const {listId}=await importResult.json();
  await page.goto("/dashboard/outreach?list="+listId);
  await page.addStyleTag({content:"nextjs-portal{display:none!important}"});
  await page.getByRole("link",{name:/Example Garage/}).click();
  const timeline=page.getByRole("region",{name:"Conversation timeline"});
  await page.getByRole("tab",{name:"Note",exact:true}).click();
  await page.getByLabel("Internal note · Team only").fill("Before the call");
  await page.getByRole("button",{name:"Save note",exact:true}).click();
  await page.getByRole("button",{name:"Hide reply"}).click();
  await expect(timeline.getByText("Before the call")).toBeVisible();
  if(info.project.name==="desktop")await page.setViewportSize({width:1366,height:768});
  await page.getByRole("tab",{name:"Call",exact:true}).click();
  const composer=page.getByRole("tabpanel",{name:"Call",exact:true});
  await composer.getByRole("combobox",{name:"Contact number"}).selectOption("+16785550101");
  await composer.getByRole("button",{name:"Connect phone"}).click();
  const call=composer.getByRole("button",{name:"Call now"});
  await expect(call).toBeInViewport({ratio:.99});
  await call.click();
  const panel=page.getByRole("region",{name:"Browser phone",exact:true});
  await expect(panel.locator(".voice-connection-state")).toContainText("Call in progress",{timeout:35000});
  await control(request,"connected-recording",{pivot:true});
  await panel.getByRole("button",{name:"End call",exact:true}).click();
  await expect(page.getByLabel("Outcome number")).toHaveValue("+16785550101",{timeout:20000});
  await expect(page.getByLabel("Link to call")).not.toHaveValue("");
  await expect(page.getByLabel("Call outcome")).toHaveValue("Partner interested",{timeout:30000});
  await expect(page.getByText(/AI suggests/)).toBeVisible();
  await page.getByLabel("Call outcome").selectOption("Partner offer declined");
  await expect(page.getByLabel("Callback (Eastern)")).toHaveCount(0);
  await page.getByLabel("Call outcome").selectOption("Partner next step agreed");
  await page.getByLabel("Spoke with").selectOption("Owner");
  await page.getByLabel("Callback (Eastern)").fill("2031-08-15T11:00");
  await page.getByLabel("Call note").fill("Try again on the direct line.");
  await page.getByRole("button",{name:"Save & next"}).click();
  await expect(page.getByRole("region",{name:"Conversation",exact:true}).getByRole("heading",{name:"Second Shop"})).toBeVisible();
  expect((await control(request,"inspect")).connects).toHaveLength(1);
  if(info.project.name==="phone")await page.getByRole("button",{name:"Contacts",exact:true}).click();
  await page.getByRole("button",{name:"Performance",exact:true}).click();
  const perf=page.getByRole("dialog",{name:"My performance"});
  await perf.getByLabel("Performance list").selectOption(listId);
  await expect(perf.getByRole("button",{name:/Prospect dials/})).toContainText("1",{timeout:30000});
  await expect(perf.getByRole("button",{name:/Decision-makers/})).toContainText("1");
  await expect(perf.getByRole("button",{name:/Partner conversion/}).locator("strong")).toHaveText("100%");
  await expect(perf.getByRole("button",{name:/Sales conversion/}).locator("strong")).toHaveText("0%");
  await expect(perf.getByText("Example Garage",{exact:true})).toBeVisible();
  await page.screenshot({path:info.outputPath("performance.png")});
  await perf.getByLabel("Spoke with at Example Garage").selectOption("Staff");
  await expect(perf.getByRole("button",{name:/Decision-makers/}).locator("strong")).toHaveText("0");
  await expect(perf.getByLabel("Spoke with at Example Garage")).toHaveValue("Staff");
  await perf.getByLabel("Period").selectOption("week");
  await expect(perf.getByText("Example Garage",{exact:true})).toBeVisible();
  await perf.getByRole("button",{name:"Close performance"}).click();
  if(info.project.name==="phone")await page.getByRole("button",{name:"Thread",exact:true}).click();
  await expect(page.getByRole("region",{name:"Conversation",exact:true}).getByRole("heading",{name:"Second Shop"})).toBeVisible();
  await page.goto("/dashboard/partners");
  const prospect=page.locator('details[id^="prospect-"]').filter({hasText:"Example Garage"});
  await expect(prospect).toHaveCount(1);
  await expect(prospect).toContainText("Next step agreed");
  await prospect.locator("summary").click();
  await expect(prospect.getByLabel("Legal organization")).toHaveValue("Example Garage");
  await page.screenshot({path:info.outputPath("partners.png")});
});

test("Outreach keeps one inline dialer and remembers the device across contacts",async({page,request},info)=>{
  await control(request,"enable-phone-calling");
  await signInForOutreach(page,"Voice");
  const result=await page.request.post("/api/dashboard/outreach/import",{
    headers:{origin:"http://127.0.0.1:3160"},
    data:{listName:"Thursday prospects "+Date.now(),csv:"business,name,phone,alternatePhone,email,address,notes\nHillside Auto,Sam Miller,6785550140,6785550142,sam@example.test,40 Main Street,Ask about missed calls.\nWestside Repair,Avery Bell,6785550143,,avery@example.test,12 Market Street,\nClover Supply,Jane Ellis,6785550144,,,,"}
  });
  expect(result.ok()).toBeTruthy();
  await page.goto("/dashboard/outreach?list="+(await result.json()).listId);
  await page.addStyleTag({content:"nextjs-portal{display:none!important}"});
  await page.getByRole("link",{name:/Hillside Auto/}).click();
  const thread=page.getByRole("region",{name:"Conversation",exact:true});
  const timeline=thread.getByRole("region",{name:"Conversation timeline"});
  const device=thread.getByLabel("Call using");
  await expect(timeline).toBeEmpty();
  await expect(device).toHaveValue("phone");
  await expect(thread.getByRole("button",{name:"Call now"})).toBeInViewport({ratio:.99});
  await page.screenshot({path:info.outputPath("dialer.png")});
  if(info.project.name==="desktop"){
    await page.setViewportSize({width:1366,height:768});
    await expect(page.getByRole("region",{name:"Contact notes and details"})).toBeVisible();
    await page.screenshot({path:info.outputPath("laptop.png")});
  }
  await device.selectOption("browser");
  await thread.getByRole("button",{name:"Connect phone"}).click();
  await expect(thread.getByRole("button",{name:"Call now"})).toBeEnabled();
  await thread.getByRole("tab",{name:"SMS",exact:true}).click();
  await expect(timeline).toBeVisible();
  await thread.getByRole("tab",{name:"Call",exact:true}).click();
  await expect(device).toHaveValue("browser");
  await thread.getByRole("link",{name:"Next contact"}).click();
  await expect(thread.getByRole("heading",{name:"Westside Repair"})).toBeVisible();
  await expect(device).toHaveValue("browser");
  await expect(thread.getByRole("combobox",{name:"Contact number"})).toHaveValue("+16785550143");
  await expect(thread.getByRole("button",{name:"Call now"})).toBeInViewport({ratio:.99});
  await thread.getByRole("tab",{name:"Log outcome"}).click();
  await expect(timeline).toBeVisible();
  await page.screenshot({path:info.outputPath("wrap.png")});
  await expect(thread.getByRole("button",{name:"Save & next"})).toBeInViewport({ratio:.99});
  await thread.getByRole("link",{name:"Previous contact"}).click();
  await expect(thread.getByRole("heading",{name:"Hillside Auto"})).toBeVisible();
  expect((await control(request,"inspect")).connects).toHaveLength(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test("Outreach timed transcript seeks the existing player without replacing notes",async({page,request},info)=>{
  await signInForOutreach(page,"Voice");
  const response=await page.request.post("/api/dashboard/outreach/import",{
    headers:{origin:"http://127.0.0.1:3160"},
    data:{listName:"Recording "+Date.now(),csv:"business,phone,alternatePhone\nExample Garage,6785550113,6785550101"}
  });
  await page.goto("/dashboard/outreach?list="+(await response.json()).listId);
  await page.addStyleTag({content:"nextjs-portal{display:none!important}"});
  await page.getByRole("link",{name:/Example Garage/}).click();
  const call=page.getByRole("tabpanel",{name:"Call",exact:true});
  await call.getByRole("combobox",{name:"Contact number"}).selectOption("+16785550101");
  await call.getByRole("button",{name:"Connect phone"}).click();
  await call.getByRole("button",{name:"Call now"}).click();
  const panel=page.getByRole("region",{name:"Browser phone",exact:true});
  await expect(panel.locator(".voice-connection-state")).toContainText("Call in progress",{timeout:35000});
  await control(request,"connected-recording",{timed:true});
  await panel.getByRole("button",{name:"End call",exact:true}).click();
  await expect(page.getByLabel("Call outcome")).toBeVisible({timeout:20000});
  await page.reload();
  await page.getByText("Recording & analysis",{exact:true}).click();
  const recording=page.getByRole("region",{name:"Call recording",exact:true});
  await recording.getByText("Transcript, summary & follow-ups",{exact:true}).click();
  await recording.getByText("Timed transcript",{exact:true}).click();
  const recipient=recording.getByRole("button",{name:/0:04.*Recipient/});
  await expect(recipient).toBeVisible({timeout:25000});
  await expect(recording.getByText("Full transcript",{exact:true})).toBeVisible();
  const audio=recording.locator("audio");
  const wav=tracks(8,[[0,.2,1.3],[1,4.1,5.7]]);
  await page.route("**/api/dashboard/voice/recordings/*",route=>{
    const range=route.request().headers().range;
    if(!range)return route.fulfill({contentType:"audio/wav",body:wav});
    const [start,end]=range.slice(6).split("-");
    const last=Math.min(Number(end||wav.length-1),wav.length-1);
    return route.fulfill({status:206,contentType:"audio/wav",body:wav.subarray(Number(start),last+1),
      headers:{"Accept-Ranges":"bytes","Content-Range":"bytes "+start+"-"+last+"/"+wav.length}});
  });
  await audio.evaluate((a:HTMLAudioElement)=>{a.muted=true;a.playbackRate=0.5;});
  await recipient.click();
  await expect.poll(()=>audio.evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeGreaterThan(3.5);
  await expect(recipient).toHaveAttribute("aria-current","true");
  const coach=recording.getByRole("region",{name:"Private coaching"});
  await expect(coach).toContainText("Would Tuesday work?");
  await expect(coach).not.toContainText("88");
  await coach.scrollIntoViewIfNeeded();
  await page.screenshot({path:info.outputPath("turns.png")});
  await coach.getByRole("button",{name:/0:04.*Other side/}).click();
  await expect.poll(()=>audio.evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeGreaterThan(3.5);
  await coach.getByText("Request review",{exact:true}).click();
  await coach.getByRole("button",{name:"Wrong speaker"}).click();
  await expect(coach).toContainText("Feedback hidden");
  await expect(coach).not.toContainText("Would Tuesday work?");
  await recording.getByRole("button",{name:/0:00.*Caller/}).click();
  await expect.poll(()=>audio.evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeLessThan(1.5);
});
