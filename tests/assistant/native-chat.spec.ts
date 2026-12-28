import {Pool} from 'pg';
import {test,expect} from '@playwright/test';
test.beforeEach(async()=>{
 test.setTimeout(180000);
 // The two viewport suites share this employee. Wait for three messages and one subsequent meeting question.
 const dbUrl=process.env.REPORTING_TEST_DATABASE_URL??'postgresql://ta_test@127.0.0.1:55432/ta_reporting_browser_test';
 if(!['localhost','127.0.0.1'].includes(new URL(dbUrl).hostname)||new URL(dbUrl).pathname!=='/ta_reporting_browser_test')throw Error('Use the disposable browser fixture.');
 const db=new Pool({connectionString:dbUrl});
 try{
  await expect.poll(async()=>Number((await db.query("SELECT COALESCE(max(count),0) n FROM request_rate_limits WHERE scope='assistant:chat' AND expires_at>now()")).rows[0].n),{timeout:65000,intervals:[1000]}).toBeLessThanOrEqual(2);
 }finally{await db.end();}
});
test('employee enables native chat, completes a tool action, and resumes private history',async({page,request,baseURL},testInfo)=>{
 test.setTimeout(180000);
 await page.goto('/sign-in');
 await page.getByLabel('Team email').fill('owner@example.test');
 await page.getByLabel('Password',{exact:true}).fill('Reporting-test-password-2026');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/\/dashboard$/,{timeout:45000});
 await page.goto('/dashboard/assistant');
 const chat=page.getByRole('region',{name:'Employee assistant'}),settings=page.getByRole('tabpanel',{name:'Settings',exact:true});
 await expect(chat).toBeVisible();
 await chat.getByLabel('Assistant options').click();
 await chat.getByRole('button',{name:'Settings',exact:true}).click();
 await settings.getByLabel('How should the assistant work?').selectOption('direct');
 await settings.getByLabel('Research the public web and run sandbox calculations').check();
 await settings.getByLabel('Run recurring work while I’m away').check();
 await settings.getByLabel('Prepare emails for my exact review before sending').check();
 await settings.getByLabel('Authorize these permissions for 30 days, including after I sign out').check();
 await settings.getByRole('button',{name:/Enable my assistant|Update my access/}).click();
 await expect(settings.getByText(/Direct actions enabled/).first()).toBeVisible();
 await expect(settings.getByRole('heading',{name:'Private memory',exact:true})).toBeVisible();

 await settings.getByLabel('Monthly limit in US dollars').fill('25');
 await settings.getByRole('button',{name:'Save allowance',exact:true}).click();await page.getByRole('tab',{name:'Chat',exact:true}).click();
 await chat.getByLabel('Message your assistant').fill('Save a goal to finish agent onboarding.');
 await chat.getByRole('button',{name:'Send',exact:true}).click();
 await expect(chat.getByText('Your onboarding goal is saved.',{exact:true})).toBeVisible({timeout:60000});
 await expect(chat.getByText('Plan · 1 of 1 complete',{exact:true})).toBeVisible();
 await chat.locator('summary').filter({hasText:'Activity'}).click();
 await expect(chat.getByRole('link',{name:'View action'})).toHaveAttribute('href',new RegExp('/dashboard/assistant\\?action='));
 await page.reload();
 await chat.getByLabel('Assistant options').click();
 await chat.getByRole('button',{name:'Settings',exact:true}).click();
 await expect(settings.getByLabel('Research the public web and run sandbox calculations')).toBeChecked();
 await expect(settings.getByLabel('Run recurring work while I’m away')).toBeChecked();
 await expect(settings.getByLabel('Prepare emails for my exact review before sending')).toBeChecked();
 await expect(settings.getByLabel('Authorize these permissions for 30 days, including after I sign out')).toBeChecked();
 expect((await (await page.request.get('/api/assistant/chat')).json()).connection.background).toBe(true);
 await page.getByRole('tab',{name:'Chat',exact:true}).click();
 await chat.getByRole('button',{name:'Conversations',exact:true}).click();
 await page.getByRole('button',{name:'Save a goal to finish agent onboarding.',exact:true}).first().click();
 await expect(chat.getByText('Your onboarding goal is saved.',{exact:true})).toBeVisible();
 await expect(chat.getByRole('button',{name:'Send',exact:true})).toBeDisabled();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:testInfo.outputPath('native-chat.png'),fullPage:false});
 await chat.getByLabel('Assistant options').click();
 await chat.getByRole('button',{name:/My work/}).click();
 await expect(page.getByRole('heading',{name:'Recurring work',exact:true})).toBeVisible();
 const work=page.getByRole('region',{name:'My assistant work'});
 await work.getByRole('button',{name:'Refresh work',exact:true}).click();
 await expect(work.getByRole('link',{name:'Your assistant finished working'}).first()).toBeVisible();
 await page.getByRole('tab',{name:'Settings',exact:true}).click();
 const alerts=page.getByRole('region',{name:'Assistant notifications'});
 await expect(alerts.getByLabel('Text me when my assistant needs review or attention')).toBeDisabled();
 await expect(alerts.getByRole('heading',{name:'iPhone notifications',exact:true})).toBeVisible();
 await expect(alerts.getByLabel('Use verified iPhone notifications')).toBeDisabled();
 await alerts.getByLabel('Quiet hours start').fill('22:00');
 await alerts.getByRole('button',{name:'Save notification settings',exact:true}).click();
 await expect(alerts.getByText('Saved.',{exact:true})).toBeVisible();
 await expect(alerts.getByLabel('Quiet hours start')).toHaveValue('22:00');
 expect((await (await page.request.get('/api/assistant/work')).json()).preferences.quietStart).toBe('22:00');
 await page.getByRole('tab',{name:/My work/}).click();await work.scrollIntoViewIfNeeded();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:testInfo.outputPath('assistant-work.png'),fullPage:false});
 await work.getByRole('link',{name:'Your assistant finished working'}).first().click();
 await expect(page).toHaveURL(/thread=/);
 await expect(chat.getByText('Your onboarding goal is saved.',{exact:true})).toBeVisible();
 // Reviewed work waits, then finishes the same assignment after the employee approves.
 await chat.getByLabel('Assistant options').click();
 await chat.getByRole('button',{name:'Settings',exact:true}).click();
 await settings.getByLabel('How should the assistant work?').selectOption('review');
 await settings.getByRole('button',{name:'Update my access',exact:true}).click();
 await expect(settings.getByText('Changes need your review',{exact:false})).toBeVisible();await page.getByRole('tab',{name:'Chat',exact:true}).click();
 await chat.getByRole('button',{name:'New conversation',exact:true}).click();
 await chat.getByLabel('Message your assistant').fill('Save another goal after my review.');
 await expect(chat.locator('.assistant-cost-control')).toHaveCount(0);
 await chat.getByRole('button',{name:'Send',exact:true}).click();
 await expect(chat.getByText(/Review the proposed change to continue/)).toBeVisible({timeout:60000});
 await expect(chat.getByRole('button',{name:'Send',exact:true})).toBeDisabled();
 const pending=(await (await page.request.get('/api/assistant/chat')).json()).threads.find((t:{title:string})=>t.title==='Save another goal after my review.');
 const inline=chat.getByRole('region',{name:'Action review',exact:true});
 await expect(inline.getByRole('button',{name:'Approve this change',exact:true})).toBeDisabled();
 await inline.getByLabel('I reviewed the exact change above.').check();
 // Reproduce a slow wake-up even when the local worker completes immediately.
 const stale=await (await page.request.get('/api/assistant/chat?thread='+pending.id)).json();
 expect(stale.turns[0].status).toBe('waiting');
 await page.route('**/api/assistant/chat?thread='+pending.id,route=>route.fulfill({json:stale}),{times:1});
 await inline.getByRole('button',{name:'Approve this change',exact:true}).click();
 await expect(chat.getByText('Your onboarding goal is saved.',{exact:true})).toBeVisible({timeout:60000});
 const completed=(await (await page.request.get('/api/assistant/chat?thread='+pending.id)).json()).turns[0];
 expect(completed.status).toBe('completed');expect(completed.budget_managed).toBe(true);
 expect(completed.work_plan[0].status).toBe('done');
 await chat.getByRole('button',{name:'Send',exact:true}).scrollIntoViewIfNeeded();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:testInfo.outputPath('assistant-assignment.png'),fullPage:false});
 // Both browser cookie authentication and same-origin writes are enforced.
 const denied=await page.request.post(baseURL+'/api/assistant/chat',{headers:{origin:'https://untrusted.example'},data:{operation:'budget',dollars:1000}});
 expect(denied.status()).toBe(403);
 expect((await request.get('/api/assistant/chat')).status()).toBe(401);
 expect((await request.get('/api/assistant/work')).status()).toBe(401);
 expect((await page.request.post(baseURL+'/api/assistant/work',{headers:{origin:'https://untrusted.example'},data:{operation:'preferences',preferences:{}}})).status()).toBe(403);
});

test('employee uploads a private source and downloads a cited brief',async({page},testInfo)=>{
 test.setTimeout(180000);await page.goto('/sign-in');await page.getByLabel('Team email').fill('owner@example.test');await page.getByLabel('Password',{exact:true}).fill('Reporting-test-password-2026');await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/\/dashboard$/,{timeout:45000});await page.goto('/dashboard/assistant');
 const chat=page.getByRole('region',{name:'Employee assistant'}),settings=page.getByRole('tabpanel',{name:'Settings',exact:true});await chat.getByLabel('Assistant options').click();await chat.getByRole('button',{name:'Settings',exact:true}).click();await settings.getByLabel('How should the assistant work?').selectOption('direct');await settings.getByRole('button',{name:/Enable my assistant|Update my access/}).click();await expect(settings.getByText('Direct actions enabled',{exact:false}).first()).toBeVisible();await settings.getByLabel('Monthly limit in US dollars').fill('25');await settings.getByRole('button',{name:'Save allowance',exact:true}).click();await page.getByRole('tab',{name:'Chat',exact:true}).click();
 const files=chat.getByRole('region',{name:'Assistant documents'}),name='discovery-'+testInfo.project.name+'-'+Date.now()+'.txt';await files.getByRole('button',{name:'Attach files'}).click();await files.locator('input[type=file]').setInputFiles({name,mimeType:'text/plain',buffer:Buffer.from('Customer asked about document automation.\nBudget is not confirmed.')});
 const source=files.locator('article').filter({hasText:name});await expect(source.getByRole('checkbox')).toBeEnabled({timeout:30000});await source.getByRole('checkbox').check();await chat.getByLabel('Message your assistant').fill('Make a document brief from my attachment.');await chat.getByRole('button',{name:'Send',exact:true}).click();await expect(chat.getByRole('link',{name:'Open Discovery brief',exact:true})).toBeVisible({timeout:60000});await chat.getByRole('link',{name:'Open Discovery brief',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Discovery brief.docx',exact:true})).toBeVisible({timeout:30000});await expect(page.getByText('The customer wants document automation. Budget needs confirmation.',{exact:true})).toBeVisible();const download=page.waitForEvent('download');await page.getByRole('link',{name:'Download DOCX',exact:true}).click();const file=await download;expect(file.suggestedFilename()).toBe('Discovery brief.docx');await file.saveAs(testInfo.outputPath('Discovery brief.docx'));expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:testInfo.outputPath('document-detail.png'),fullPage:true});
 await page.getByText('Sharing & deletion',{exact:true}).click();await page.getByLabel('Delete this file and its derived results').check();await page.getByRole('button',{name:'Delete document',exact:true}).click();await expect(page.getByRole('heading',{name:'Document deleted',exact:true})).toBeVisible();
});

test('Vision lets a question interrupt a lead brief and reopens the corrected result in a second browser',async({page,browser,baseURL},testInfo)=>{
 test.setTimeout(180000);
 async function login(p:typeof page){
  await p.goto('/sign-in');await p.getByLabel('Team email').fill('owner@example.test');
  await p.getByLabel('Password',{exact:true}).fill('Reporting-test-password-2026');
  await p.getByRole('button',{name:'Sign in',exact:true}).click();await expect(p).toHaveURL(/\/dashboard$/,{timeout:45000});
 }
 await login(page);
 await page.goto('/dashboard/assistant');
 const chat=page.getByRole('region',{name:'Employee assistant'}),settings=page.getByRole('tabpanel',{name:'Settings',exact:true});
 await chat.getByLabel('Assistant options').click();
 await chat.getByRole('button',{name:'Settings',exact:true}).click();
 await settings.getByLabel('How should the assistant work?').selectOption('read');
 await settings.getByLabel('Authorize these permissions for 30 days, including after I sign out').check();
 await settings.getByRole('button',{name:/Enable my assistant|Update my access/}).click();
 await expect(settings.getByText('Read-only access',{exact:false}).first()).toBeVisible();
 await settings.getByLabel('Monthly limit in US dollars').fill('25');
 await settings.getByRole('button',{name:'Save allowance',exact:true}).click();
 await expect.poll(async()=> (await (await page.request.get('/api/assistant/chat')).json()).connection?.background).toBe(true);
 const path='/dashboard/leads/00000000-0000-4000-8000-000000000317';
 await page.goto(path);
 await page.getByRole('link',{name:'Ask Vision'}).click();
 await expect(chat.getByText(/Ask about · Summit/)).toBeVisible();
 const draft=chat.getByLabel('Message your assistant');
 const send=chat.getByRole('button',{name:'Send',exact:true});
 await draft.fill('Prepare my lead brief.');await send.click();
 await expect(chat.getByRole('button',{name:'Stop brief'})).toBeVisible();
 await expect(draft).toBeEnabled();
 await page.route('**/api/assistant/chat',async route=>{
  if(route.request().method()==='POST')return route.fulfill({status:429,json:{error_description:'Too many requests. Try again shortly.'}});
  return route.continue();
 },{times:1});
 await draft.fill('What is on my calendar tomorrow?');await send.click();
 await expect(chat.getByText(/Too many requests/)).toBeVisible();
 await expect(draft).toHaveValue('What is on my calendar tomorrow?');
 await send.click();
 await expect(chat.getByText('I checked your calendar.')).toBeVisible({timeout:14000});
 await chat.getByRole('button',{name:'Ask about a lead'}).click();
 await chat.getByLabel('Find an active lead').fill('Example business');
 await chat.getByRole('button',{name:/Example business/}).first().click();
 await draft.fill('Actually, Dayton only.');
 await expect(chat.getByText(/Updating the brief for Summit/)).toBeVisible();
 await chat.getByRole('button',{name:'Update brief'}).click();
 await expect(chat.getByText('Updated brief for Dayton.')).toBeVisible({timeout:15000});
 await expect(chat.getByRole('link',{name:'Open source record'}).first()).toHaveAttribute('href',path);
 await chat.getByText(/^Sources ·/).click();
 await expect(chat.getByRole('link',{name:/Lead ·/}).first()).toHaveAttribute('href',path);
 await page.screenshot({path:testInfo.outputPath('vision.png')});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 const url=page.url();
 const context=await browser.newContext({baseURL});
 try{
  const next=await context.newPage();await login(next);
  let posts=0;next.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/assistant/chat'))posts++});
  await next.goto(url);
  await expect(next.getByText('Updated brief for Dayton.')).toHaveCount(1);
  await expect(next.getByText('Earlier brief.')).toHaveCount(0);
  await next.getByText(/^Sources ·/).click();
  const opened=next.waitForEvent('popup');
  await next.getByRole('link',{name:/Lead ·/}).first().click();
  const source=await opened;await expect(source).toHaveURL(new RegExp(path+'$'));
  await expect(source.getByRole('link',{name:'Ask Vision'})).toBeVisible();
  expect(posts).toBe(0);
 }finally{await context.close();}
});
