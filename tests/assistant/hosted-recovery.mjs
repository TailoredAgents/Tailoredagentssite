// Disposable hosted pilot only. Use fresh authenticated contexts with no saved state.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chromium} from '@playwright/test';
const f=JSON.parse(readFileSync(new URL('./hosted-recovery.json',import.meta.url),'utf8'));
const origin='https://ta-private-check-1215.onrender.com';
const password=process.env.TA_PRIVATE_BROWSER_PASSWORD;
const action=process.argv[2];
assert.ok(password?.length>=32);
assert.ok(['owner','peer','reduce','resume','result'].includes(action));
const browser=await chromium.launch();
try{
 const peer=action==='peer';
 const actor=peer?f.peer:f;
 const context=await browser.newContext({baseURL:origin,viewport:action==='result'?{width:390,height:844}:{width:1280,height:900}});
 const page=await context.newPage();
 const chat='/api/assistant/chat';
 async function post(path,data){
  const response=await page.request.post(path,{headers:{origin},data,maxRedirects:0});
  if(!response.ok())throw Error('Request failed '+response.status());
  return response;
 }
 const state=async()=>await (await page.request.get(chat+'?thread='+f.thread)).json();
 await post('/api/dashboard/sign-in',{email:actor.email,password});
 const limited=peer||action==='reduce';
 if(action!=='result')await post(chat,{operation:'connect',mode:limited?'read':'direct',meetings:true,
  conversations:!limited,background:!limited,routines:!limited});
 if(peer||action==='owner'){
  if(peer)assert.ok([403,404,409].includes((await page.request.get(chat+'?thread='+f.thread)).status()));
  const queued=await (await post(chat,{operation:'send',message:actor.question,requestId:actor.request,
   threadId:actor.thread,meetingId:actor.meeting,analysisParent:null})).json();
  assert.equal(queued.turns[0].id,actor.request);
  console.log(action,queued.turns[0].status);
 }else{
  const before=await state();
  assert.ok(!before.turns[0].citations&&!before.turns[0].commitments);
  if(action==='reduce'){
   assert.equal(before.responsibility.canReauthorize,false);
   console.log('Limited connection, earlier evidence withheld');
  }else{
   await page.goto('/dashboard/assistant?thread='+f.thread);
   if(action==='resume'){
    assert.ok(before.responsibility.canReauthorize);
    const response=page.waitForResponse(r=>r.url()===origin+chat&&r.request().method()==='POST');
    await page.getByRole('button',{name:'Resume with current access'}).click();
    assert.ok((await response).ok());
    assert.equal((await state()).responsibility.state,'waiting');
    console.log('Resumed by owner');
   }else{
    await page.locator('.assistant-chat-alert').filter({hasText:'Follow-up · completed'}).waitFor();
    await page.locator('.assistant-chat-reply').last().getByText(/Q-714/).first().waitFor();
    const feed=await (await page.request.get('/api/assistant/work')).json();
    const alerts=feed.notifications.filter(a=>a.url==='/dashboard/assistant?thread='+f.thread);
    assert.equal(alerts.length,1);
    assert.ok(!alerts[0].delivery);
    const latest=before.turns.at(-1);
    assert.ok(latest.automatic&&latest.citations.some(c=>c.quote.includes('Q-714')));
    assert.ok(latest.commitments.every(c=>c.status==='done'));
    for(const gallery of ['Harbor','Quarry']){
     assert.ok(latest.commitments.some(c=>c.label.includes(gallery)));
    }
    assert.equal(before.turns.length,2);
    console.log('Automatic result',latest.assistant_message);
   }
  }
 }
}finally{await browser.close();}
