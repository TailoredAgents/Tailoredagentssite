// Operator-only browser checks for the isolated synthetic deployment. Never store auth state on disk.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
const fx=JSON.parse(readFileSync(new URL('./hosted-private.json',import.meta.url),'utf8'));
const base='https://ta-private-check-1215.onrender.com';
const [action,thread]=process.argv.slice(2);
const password=process.env.TA_PRIVATE_BROWSER_PASSWORD;
assert.ok(password&&password.length>=32);
assert.ok(['start','revise','inspect','inbox','race','edit','withdraw'].includes(action));
assert.ok(action==='start'?!thread:/^[0-9a-f-]{36}$/.test(thread));
if(action==='withdraw')assert.equal(process.argv.slice(4).length,2);
const browser=await chromium.launch({headless:true});
try{
 const context=await browser.newContext({baseURL:base,viewport:action==='revise'?{width:390,height:844}:{width:1390,height:930}});
 const page=await context.newPage();
 const headers={origin:base};
 const signed=await page.request.post('/api/dashboard/sign-in',{headers,data:{email:fx.email,password},maxRedirects:0});
 if(!signed.ok())throw Error('Sign-in '+signed.status());
 async function state(){
  const res=await page.request.get('/api/assistant/chat'+(thread?'?thread='+thread:''));
  if(!res.ok())throw Error('State '+res.status());
  return res.json();
 }
 const connect=await page.request.post('/api/assistant/chat',{headers,data:{operation:'connect',mode:'direct',meetings:true,conversations:true}});
 if(!connect.ok())throw Error('Connect '+connect.status());
 const location='/dashboard/assistant'+(thread?'?thread='+thread:'');
 const data=await state();
 console.log('authorized',data.connection?.mode,!!data.analysisContext?.privateWork,'turns',data.turns.length);
 if(action==='inbox'||action==='edit'||action==='withdraw'){
  const response=await page.goto('/dashboard/inbox?channel=email&mailbox='+fx.mailboxId+'&thread='+fx.threadId);
  if(!response?.ok())throw Error('Inbox '+response?.status());
  const draft=page.getByRole('button',{name:'Save private draft',exact:true});
  await draft.waitFor({timeout:20000});
  const editor=page.locator('form:has([data-intent="draft"]) textarea,form:has([data-intent="draft"]) [contenteditable=true]').first();
  await editor.waitFor();
  const body=await editor.evaluate(el=>el.value??el.innerText);
  if(action==='withdraw'){
   assert.ok(!body.trim());
   console.log('No draft visible');
  }else if(action==='edit'){
   const text='Employee edit. Keep the badge return at the front desk and confirm the start time with me.';
   await editor.fill(text);
   await draft.click();
   await page.waitForTimeout(2000);
   console.log('Private save requested');
  }else{
   const latest=data.turns.filter(t=>t.privateWork?.reply?.current).at(-1)?.privateWork.reply;
   assert.ok(latest&&body.trim().replace(/\s+/g,' ')===latest.text.trim().replace(/\s+/g,' '));
   console.log('Inbox matches current receipt');
  }
 }
 if(['start','revise','race','inspect','withdraw'].includes(action)){
  await page.goto(location);
  if(action==='withdraw'){
   await page.getByText('The original meeting is unavailable or has changed.',{exact:true}).first().waitFor({timeout:20000});
   assert.equal(await page.getByLabel('Private results').count(),0);
  }else await page.getByLabel('Message your assistant').waitFor({timeout:25000});
  if(thread&&action!=='withdraw'){
   await page.reload();
   const files=data.turns.filter(t=>t.privateWork?.file);
   assert.ok(files.length);
   for(const turn of files){
    const {file,reply}=turn.privateWork;
    const link=page.locator('a[href="/dashboard/assistant/documents/'+file.id+'"]').first();
    await link.waitFor({timeout:20000});
    const saved=await page.request.get('/api/assistant/documents/'+file.id+'?download=1');
    assert.ok(saved.ok()&&createHash('sha256').update(await saved.body()).digest('hex')===file.hash);
    assert.equal(reply.to,fx.message.from);
    console.log('Verified',file.name,reply.current?'current':'earlier',turn.citations.length);
   }
  }
  if(action==='withdraw'){
   assert.ok(data.turns.length&&data.turns.every(t=>!t.privateWork&&!t.citations));
   for(const file of process.argv.slice(4)){
    assert.match(file,/^[0-9a-f-]{36}$/);
    for(const suffix of ['','?download=1']){
     const res=await page.request.get('/api/assistant/documents/'+file+suffix);
     assert.equal(res.status(),404);
    }
   }
   assert.equal((await (await page.request.get('/api/assistant/documents')).json()).items.length,0);
   console.log('Withdrawn results unavailable');
  }
  if(['start','revise','race'].includes(action)){
   assert.ok(data.analysisContext?.privateWork);
   const index=['start','revise','race'].indexOf(action);
   assert.equal(data.turns.length,index);
   await page.getByLabel('Message your assistant').fill(fx.prompts[index]);
   const queued=page.waitForResponse(r=>r.url()===base+'/api/assistant/chat'&&r.request().method()==='POST');
   await page.getByRole('button',{name:'Send',exact:true}).click();
   const result=await queued;
   if(!result.ok())throw Error('Intake '+result.status()+' '+(await result.json()).error);
   console.log('Queued',index,(await result.json()).turns.at(-1).status);
  }
 }
}finally{await browser.close();}
