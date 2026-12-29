import {test,expect} from '@playwright/test';
import {createDecipheriv} from 'node:crypto';
import pg from 'pg';
function decode(value:Buffer){const d=createDecipheriv('aes-256-gcm',Buffer.alloc(32,7),value.subarray(0,12));d.setAuthTag(value.subarray(-16));return JSON.parse(Buffer.concat([d.update(value.subarray(12,-16)),d.final()]).toString());}
test('generate, sign, verify, download and isolate a partner agreement',async({page,browser},info)=>{
 const database=process.env.AGREEMENT_BROWSER_DATABASE_URL??'postgresql://ta_test@127.0.0.1:55432/ta_agreements_browser_test';
 const u=new URL(database);if(!['127.0.0.1','localhost'].includes(u.hostname)||u.pathname!=='/ta_agreements_browser_test')throw new Error('Isolated database required.');
 const db=new pg.Pool({connectionString:database}),phone=info.project.name==='phone',name=phone?'Phone Partner':'Desktop Partner',email=phone?'phone@example.test':'desktop@example.test',errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 try{
  await page.goto('/sign-in');await page.getByLabel('Team email').fill('owner@example.test');await page.getByLabel('Password',{exact:true}).fill('Agreement-preview-password-2026');await page.getByRole('button',{name:'Sign in',exact:true}).click();await expect(page).toHaveURL(/\/dashboard$/);
  await page.goto('/dashboard/finance/agreements');await expect(page.getByRole('heading',{name:'Agreements & revenue sharing'})).toBeVisible();
  await expect(page.getByText(/No approved live program/)).toBeVisible();
  await page.getByText('Company representatives (1)',{exact:true}).click();
  await expect(page.getByRole('link',{name:'Preview Representative'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await page.screenshot({path:info.outputPath('register.png'),caret:'initial',scale:'css'});
  await page.getByText('Generate an agreement',{exact:true}).click();await page.getByLabel('Approved template version').selectOption({label:'test · Version 1'});await page.getByRole('combobox',{name:'Counterparty',exact:true}).selectOption({label:name+' · '+email});await page.getByLabel('Authorized company representative').selectOption({label:'Preview Representative'});
  for(const [label,value] of [['Company representative’s full legal name','Preview Legal Representative'],['Company representative title','Director'],['Counterparty legal name',name],['Counterparty legal address','2 Synthetic Road, Example, USA'],['Authorized signer’s full name','Synthetic Signer'],['Signer’s title or capacity','Owner'],['Effective date','2026-12-01'],['Referral or recruitment responsibilities','Make authorized introductions of businesses seeking agent services.'],['Term, cancellation and surviving rights','Either party can end future referrals; approved customer rights survive.'],['Tax classification / billing-tax review reference','Synthetic contractor review for acceptance testing.']])await page.getByLabel(label,{exact:true}).fill(value);
  await page.getByRole('button',{name:'Generate agreement preview'}).click();await expect(page).toHaveURL(/\/agreements\/[a-f0-9-]+$/);const id=page.url().split('/').at(-1)!;
  await expect(page.locator('.agent-document')).toContainText('13%');await expect(page.locator('.agent-document')).not.toContainText('3.17%');await page.locator('input[name=consent]').check();if(phone){
   await page.getByLabel('Invitation delivery').selectOption('hold');
   await page.getByRole('button',{name:'Sign and authorize later delivery'}).click();
   await expect(page.getByRole('button',{name:'Send authorized invitation'})).toBeVisible();
   expect((await db.query("SELECT id FROM crm_agent_outbox WHERE dedupe_key LIKE $1",[`agreement-invite:${id}:%`])).rowCount).toBe(0);
   await page.getByRole('button',{name:'Send authorized invitation'}).click();
  }else await page.getByRole('button',{name:'Sign and send agreement',exact:true}).click();
  await expect(page.getByText('Send a replacement signing link',{exact:true})).toBeVisible();await expect(page.getByText('Invitation queued',{exact:true})).toBeVisible();await expect(page.getByText('Email delivery is disabled.',{exact:false})).toBeVisible();
  const mail=decode((await db.query('SELECT ciphertext FROM crm_agent_outbox WHERE dedupe_key LIKE $1',[`agreement-invite:${id}:%`])).rows[0].ciphertext),token=mail.text.match(/\/sign\/([a-f0-9]+)/)[1];
  const context=await browser.newContext({viewport:phone?{width:390,height:844}:{width:1440,height:1000}}),partner=await context.newPage();partner.on('pageerror',e=>errors.push(e.message));
  await partner.goto(new URL('/sign/'+token,page.url()).href);await expect(partner.locator('.agent-document')).toHaveCount(0);await partner.getByRole('button',{name:'Send verification code'}).click();await expect(partner.getByLabel('Six-digit code')).toBeVisible();
  const challenge=(await db.query('SELECT o.ciphertext FROM crm_agent_outbox o JOIN crm_agent_identities i ON i.id=o.identity_id WHERE i.email=$1 AND o.dedupe_key LIKE \'verification:%\' ORDER BY o.created_at DESC LIMIT 1',[email])).rows[0];const code=decode(challenge.ciphertext).text.match(/\b\d{6}\b/)[0];
  await partner.getByLabel('Six-digit code').fill(code);await partner.getByRole('button',{name:'Verify and continue'}).click();await expect(partner.locator('.agent-document')).toContainText('13%');
  if(phone){await partner.getByLabel('Signature style').selectOption('drawn');await partner.getByLabel('Draw your signature').scrollIntoViewIfNeeded();const box=await partner.getByLabel('Draw your signature').boundingBox();await partner.mouse.move(box!.x+20,box!.y+50);await partner.mouse.down();await partner.mouse.move(box!.x+100,box!.y+80,{steps:10});await partner.mouse.up();}
  await partner.locator('input[name=consent]').check();await partner.getByRole('button',{name:'Sign agreement',exact:true}).click();await expect(partner.getByRole('heading',{name:'Agreement completed'})).toBeVisible();
  expect(await partner.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  await partner.screenshot({path:info.outputPath('signed-agreement.png'),fullPage:true});
  const artifact=(await db.query("SELECT id FROM crm_agent_artifacts WHERE agreement_id=$1 AND kind='executed_pdf'",[id])).rows[0],download=await context.request.get(new URL('/api/agreements/artifacts/'+artifact.id,page.url()).href);expect(download.status()).toBe(200);expect((await download.body()).subarray(0,5).toString()).toBe('%PDF-');
  expect((await context.request.get(new URL('/api/revenue-share/admin',page.url()).href)).ok()).toBe(false);
  await partner.getByRole('button',{name:'Continue to your private portal'}).click();await expect(partner).toHaveURL(/\/partner-portal$/);
  const ownPortal=await context.request.get(new URL('/api/agreements',page.url()).href);expect(ownPortal.ok()).toBe(true);const data=await ownPortal.json();expect(data.identity.email).toBe(email);expect(data.agreements.every((a:{kind:string})=>a.kind==='external_referral')).toBe(true);expect(JSON.stringify(data)).not.toContain('3.17');
  await page.goto('/dashboard/finance/agreements');
  const summaryLink=page.getByRole('link',{name:'Download private paperwork summary'});
  await expect(summaryLink).toBeVisible();
  const summaryUrl=new URL((await summaryLink.getAttribute('href'))!,page.url()).href;
  const privateReport=await page.request.get(summaryUrl);
  expect(privateReport.status()).toBe(200);
  expect(privateReport.headers()['cache-control']).toContain('no-store');
  expect(privateReport.headers()['content-disposition']).toContain('paperwork-summary.txt');
  const report=await privateReport.text();
  expect(report).toContain('TEST   /   external_referral   /   completed');
  expect(report).not.toMatch(/@|Synthetic|Preview Representative|13%/);
  expect((await context.request.get(summaryUrl,{maxRedirects:0})).status()).not.toBe(200);
  await page.getByLabel('Search agreements').fill(email);
  await page.getByLabel('Signing status').selectOption('completed');
  await page.getByRole('button',{name:'Apply filters'}).click();
  await expect(page.getByText(/1 matching record/)).toBeVisible();
  await expect(page.getByRole('link',{name:'Review agreement'})).toHaveCount(1);
  await page.screenshot({path:info.outputPath('filtered.png'),caret:'initial',scale:'css'});
  await page.getByRole('link',{name:'Review agreement'}).click();
  await expect(page.getByRole('link',{name:'Download signed PDF and audit record'})).toBeVisible();
  await page.goto('/dashboard/finance/'+id);
  await expect(page).toHaveURL(new RegExp('/finance/agreements/'+id+'$'));
  expect(errors).toEqual([]);await context.close();
 }finally{await db.end();}
});
