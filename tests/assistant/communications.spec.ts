import {test,expect} from '@playwright/test';
const check=expect.configure({timeout:30000});
test('email review displays exact recipients, requires fresh review after editing, and checks a receipt',async({page},testInfo)=>{
 test.setTimeout(120000);await page.goto('/sign-in');await page.getByLabel('Team email').fill('owner@example.test');await page.getByLabel('Password',{exact:true}).fill('Reporting-test-password-2026');await page.getByRole('button',{name:'Sign in',exact:true}).click();await check(page).toHaveURL(/\/dashboard$/);
 const thread='00000000-0000-4000-8000-000000000811',action='00000000-0000-4000-8000-000000000812',revised='00000000-0000-4000-8000-000000000813';
 const state={threads:[{id:thread,title:'Prepare a discovery email'}],turns:[{id:'00000000-0000-4000-8000-000000000814',waiting_action_id:action,user_message:'Prepare a discovery email',assistant_message:'Review this email.',status:'waiting',activity:[],created_at:new Date().toISOString()}],hasMore:false,historyLimited:false,configured:true,monthlyLimit:25,monthlyUsed:0,viewer:false,canManageBudget:true,numbers:[],memories:[],routines:[],notifications:[],connection:{mode:'review',paused:false,conversations:true,research:false,sms:false,email:true,calls:false,routines:false,notificationNumberId:''}};
 const input={mailboxId:'sales',replyMode:'new',threadId:null,replyToMessageId:null,threadRevision:null,requestId:'00000000-0000-4000-8000-000000000815',to:'customer@example.test',cc:['partner@example.test'],bcc:['archive@example.test'],subject:'Discovery brief',text:'Please review our proposed discovery.',attachments:[]};
 let review={id:action,tool:'send_email',status:'awaiting_approval',inputHash:'a'.repeat(64),input,review:{email:{sender:{email:'sales@example.test'},envelope:{to:[input.to],cc:input.cc,bcc:input.bcc,replyMode:'new',threadRevision:null,attachments:[]},subject:input.subject,text:input.text,notice:'Exact email preview.'}},result:null as unknown,stale:false,canApprove:true};let sent=0,checked=0;
 await page.route('**/api/assistant/chat**',route=>route.fulfill({json:state}));
 await page.route('**/api/assistant/reviews**',async route=>{if(route.request().method()==='POST'){const v=route.request().postDataJSON();if(v.operation==='edit'){review={...review,id:revised,inputHash:'b'.repeat(64),input:{...input,text:v.text},review:{email:{...review.review.email,text:v.text}}};state.turns[0].waiting_action_id=revised;}if(v.operation==='approve'){expect(v.inputHash).toBe('b'.repeat(64));sent++;review={...review,status:'succeeded',result:{message:'Mail accepted this message. Delivery is not yet confirmed.'}};}if(v.operation==='status'){checked++;review={...review,result:{state:'accepted',delivery:'delivered'}};}}await route.fulfill({json:review});});
 await page.goto('/dashboard/assistant?thread='+thread);const card=page.getByRole('region',{name:'Action review',exact:true});await check(card.getByText('archive@example.test',{exact:false})).toBeVisible();await expect(card.getByRole('button',{name:'Approve and send email'})).toBeDisabled();await card.getByRole('button',{name:'Edit email'}).click();await card.getByLabel('Email message',{exact:true}).fill('Corrected wording for employee review.');await card.getByRole('button',{name:'Save edited proposal'}).click();await check(card.getByText('Corrected wording for employee review.',{exact:true})).toBeVisible();await expect(card.getByRole('button',{name:'Approve and send email'})).toBeDisabled();await card.getByLabel('I reviewed the exact recipients, message and files above.').check();await card.getByRole('button',{name:'Approve and send email'}).click();await check(card.getByText('Mail accepted · Delivery unconfirmed',{exact:true})).toBeVisible();await card.getByRole('button',{name:'Check send status'}).click();await check(card.getByText('Delivered',{exact:true})).toBeVisible();expect(sent).toBe(1);expect(checked).toBe(1);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await card.scrollIntoViewIfNeeded();await page.screenshot({path:testInfo.outputPath('inline-email-review.png'),fullPage:false});
});
test('voice note uses an explicit recording, editable transcript and unsent composer text',async({page,request,baseURL},testInfo)=>{
 test.setTimeout(120000);await page.goto('/sign-in');await page.getByLabel('Team email').fill('owner@example.test');await page.getByLabel('Password',{exact:true}).fill('Reporting-test-password-2026');await page.getByRole('button',{name:'Sign in',exact:true}).click();await check(page).toHaveURL(/\/dashboard$/);await page.goto('/dashboard/assistant?view=settings');const settings=page.getByRole('tabpanel',{name:'Settings',exact:true});await settings.getByLabel('How should the assistant work?').selectOption('read');await settings.getByRole('button',{name:/Enable my assistant|Update my access/}).click();await check(settings.getByText('Read-only access',{exact:false}).first()).toBeVisible();await settings.getByLabel('Monthly limit in US dollars').fill('25');await settings.getByRole('button',{name:'Save allowance',exact:true}).click();await page.getByRole('tab',{name:'Chat',exact:true}).click();const chat=page.getByRole('region',{name:'Employee assistant'});await chat.locator('summary').filter({hasText:'Voice note'}).click();
 let uploads=0,posts=0;
 page.on('request',r=>{if(r.method()==='POST'&&r.url().endsWith('/api/assistant/chat'))posts++;});
 await page.route('**/api/assistant/dictation?*',async route=>{
  if(route.request().method()!=='POST')return route.continue();
  uploads++;
  // The server saves the transcript, but the client loses the acknowledgement.
  const result=await route.fetch();
  expect(result.status()).toBe(200);
  await route.abort('connectionreset');
 });
 const record=chat.getByRole('button',{name:'Record voice note',exact:true});
 await record.click();
 await check(chat.getByRole('button',{name:'Stop recording',exact:true})).toBeVisible();
 await page.evaluate(()=>navigator.mediaDevices.dispatchEvent(new Event('devicechange')));
 await check(chat.getByText(/Audio device changed/)).toBeVisible();
 await expect(chat.locator('audio')).toHaveCount(0);
 expect(uploads).toBe(0);
 await record.click();
 await check(chat.getByRole('button',{name:'Stop recording',exact:true})).toBeVisible();
 await chat.getByRole('button',{name:'Cancel recording',exact:true}).click();
 await expect(record).toBeVisible();
 await expect(chat.locator('audio')).toHaveCount(0);
 await record.click();await check(chat.getByRole('status').filter({hasText:/Recording/})).toBeVisible();await page.waitForTimeout(1300);await chat.getByRole('button',{name:'Stop recording',exact:true}).click();await check(chat.getByRole('button',{name:'Transcribe voice note',exact:true})).toBeVisible();await chat.getByRole('button',{name:'Transcribe voice note',exact:true}).click();
 await check(chat.getByRole('button',{name:'Check transcript status'})).toBeEnabled();
 await chat.getByRole('button',{name:'Check transcript status'}).click();
 await check(chat.getByLabel('Review voice-note text',{exact:true})).toHaveValue('Ask Devon about discovery.');await chat.getByLabel('Review voice-note text',{exact:true}).fill('Ask Jeffrey about discovery.');await chat.getByRole('button',{name:'Use text in message',exact:true}).click();await expect(chat.getByLabel('Message your assistant')).toHaveValue('Ask Jeffrey about discovery.');await expect(chat.getByRole('button',{name:'Send',exact:true})).toBeEnabled();await expect(chat.getByLabel('Review voice-note text')).toHaveCount(0);
 expect(uploads).toBe(1);
 expect(posts).toBe(0);expect((await(await page.request.get('/api/assistant/chat')).json()).monthlyUsed).toBeGreaterThan(0);expect((await request.get('/api/assistant/dictation?id=00000000-0000-4000-8000-000000000811')).status()).toBe(401);expect((await page.request.delete(baseURL+'/api/assistant/dictation?id=00000000-0000-4000-8000-000000000811',{headers:{origin:'https://untrusted.example'}})).status()).toBe(403);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:testInfo.outputPath('voice-note-preview.png'),fullPage:false});
});

test('managed reply requires exact approval and checks the same uncertain send',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/sign-in');
 await page.getByLabel('Team email').fill('owner@example.test');
 await page.getByLabel('Password',{exact:true}).fill('Reporting-test-password-2026');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await check(page).toHaveURL(/\/dashboard$/);
 const thread='00000000-0000-4000-8000-000000000821',action='00000000-0000-4000-8000-000000000822';
 const turn={id:'00000000-0000-4000-8000-000000000823',waiting_action_id:action,user_message:'Prepare the reply for approval.',
  assistant_message:'The proposed reply is ready.',status:'completed',managed:true,prospectStatus:'Needs your review',activity:[],created_at:new Date().toISOString()};
 const state={threads:[{id:thread,title:'Inventory'}],turns:[turn],hasMore:false,historyLimited:false,configured:true,monthlyLimit:4,monthlyUsed:0,
  viewer:false,canManageBudget:true,numbers:[],memories:[],routines:[],notifications:[],
  connection:{mode:'direct',paused:false,conversations:true,meetings:true,email:true,research:false,sms:false,calls:false,routines:false,notificationNumberId:''}};
 const email={sender:{email:'desk@example.test'},subject:'Re: Next shipment',text:'Please include the shelf location.',
  envelope:{to:['robin@example.test'],cc:[],bcc:[],attachments:[{id:thread,name:'Checklist.pdf',hash:'d'.repeat(64),bytes:2100}]},notice:'Review recipients and files.'};
 const review={id:action,managedReply:true,tool:'send_email',status:'awaiting_approval',inputHash:'a'.repeat(64),
  input:{replyMode:'reply'},review:{email},result:null as unknown,stale:false,canApprove:true};
 let sends=0,checks=0;
 await page.route('**/api/assistant/chat**',route=>route.fulfill({json:state}));
 await page.route('**/api/assistant/reviews**',async route=>{
  if(route.request().method()==='POST'){
   const payload=route.request().postDataJSON();
   expect(payload.id).toBe(action);
   if(payload.operation==='approve'){
    expect(payload.inputHash).toBe(review.inputHash);
    sends++;
    review.status='outcome_unknown';turn.prospectStatus='Send unconfirmed · Do not resend';
   }else{
    expect(payload.operation).toBe('status');
    checks++;
    review.status='succeeded';review.result={state:'accepted',delivery:'delivered'};turn.prospectStatus='Delivered';
   }
  }
  await route.fulfill({json:review});
 });
 await page.goto('/dashboard/assistant?thread='+thread);
 const card=page.getByRole('region',{name:'Action review',exact:true});
 await check(card.getByText(/robin@example.test/)).toBeVisible();
 await expect(card.getByRole('link',{name:'Checklist.pdf'})).toBeVisible();
 await expect(card.getByRole('button',{name:'Edit email'})).toHaveCount(0);
 const approve=card.getByRole('button',{name:'Approve and send email'});
 await expect(approve).toBeDisabled();
 await card.getByRole('checkbox').check();
 await approve.click();
 await check(card.getByText('Send unconfirmed · Do not resend')).toBeVisible();
 await expect(approve).toHaveCount(0);
 await card.getByRole('button',{name:'Check send status'}).click();
 await check(card.getByText('Delivered',{exact:true})).toBeVisible();
 expect([sends,checks]).toEqual([1,1]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
