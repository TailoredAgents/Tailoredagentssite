// Browser side of the disposable follow-up trial. No storage state or trace is written.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from '@playwright/test';
const f=JSON.parse(readFileSync(new URL('./hosted-follow.json',import.meta.url),'utf8'));
const origin='https://ta-private-check-1215.onrender.com';
const password=process.env.TA_PRIVATE_BROWSER_PASSWORD;
const [operation,thread]=process.argv.slice(2);
assert.ok(password?.length>=32);
assert.ok(['start','waiting','result'].includes(operation));
assert.ok(operation==='start'?!thread:/^[a-f0-9-]{36}$/.test(thread));
const browser=await chromium.launch();
try{
 const context=await browser.newContext({baseURL:origin,viewport:operation==='result'?{width:390,height:844}:{width:1280,height:900}});
 const page=await context.newPage();
 async function post(path,data){
  const response=await page.request.post(path,{headers:{origin},data,maxRedirects:0});
  if(!response.ok())throw Error('Request failed '+response.status());
 }
 await post('/api/dashboard/sign-in',{email:f.email,password});
 if(operation==='start'){
  const message=process.env.TA_FOLLOW_QUESTION;
  assert.ok(message?.length);
  await post('/api/assistant/chat',{operation:'connect',mode:'direct',meetings:true,conversations:true,background:true,routines:true});
  await page.goto('/dashboard/assistant');
  await page.getByText(/Follow-up pilot/).waitFor();
  await page.getByLabel('Message your assistant').fill(message);
  const queued=page.waitForResponse(r=>r.url()===origin+'/api/assistant/chat'&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  const r=await queued;
  if(!r.ok())throw Error('Intake '+r.status());
  console.log('Queued',(await r.json()).turns.at(-1).status);
 }else{
  const path='/dashboard/assistant?thread='+thread;
  const feed=await (await page.request.get('/api/assistant/work')).json();
  const alerts=feed.notifications.filter(a=>a.url===path);
  assert.equal(alerts.length,operation==='waiting'?0:1);
  if(operation==='result')assert.ok(!alerts[0].resolved&&!alerts[0].delivery);
  await page.goto(path);
  await page.getByText(operation==='waiting'?/Follow-up · waiting/:/Follow-up · completed/).first().waitFor();
  if(operation==='waiting')await page.getByRole('button',{name:'Pause',exact:true}).waitFor();
  else{
   await page.getByText('Background check',{exact:true}).waitFor();
   const latest=(await (await page.request.get('/api/assistant/chat?thread='+thread)).json()).turns.at(-1);
   assert.ok(latest.automatic&&latest.citations?.length);
   await page.locator('.assistant-chat-reply').last().getByText(/orchestra/i).first().waitFor();
   console.log('Reminder',latest.assistant_message,latest.citations.length);
  }
  console.log(operation,'feed events',alerts.length);
 }
}finally{await browser.close();}
