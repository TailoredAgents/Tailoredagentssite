// Local disposable PostgreSQL and password-auth Next server only. No model key in this process.
import {chromium} from '@playwright/test';
import {Pool} from 'pg';
import {hashPassword} from 'better-auth/crypto';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';

const origin='http://127.0.0.1:3162';
const url='postgresql://postgres@127.0.0.1:55486/ta_handoff_live';
assert.equal(process.env.TA_HANDOFF_DATABASE,url);
const db=new Pool({connectionString:url});
const id=n=>'ae410101-0000-4000-8000-'+String(n).padStart(12,'0');
const thread=id(50),path='/dashboard/assistant?thread='+thread;
const browser=await chromium.launch();
try{
 assert.equal((await db.query('SELECT 1 FROM allowed_turns')).rowCount,5);
 assert.equal((await db.query('SELECT 1 FROM assistant_meeting_runs')).rowCount,0);
 async function post(page,path,data){
  const r=await page.request.post(path,{headers:{origin},data,maxRedirects:0,timeout:60000});
  if(!r.ok())throw Error(path+' '+r.status());
  return r;
 }
 async function login(user,width){
  const password=randomBytes(30).toString('hex');
  await db.query(`INSERT INTO "account"(id,"accountId","providerId","userId",password)
   VALUES($1,$1,'credential',$1,$2) ON CONFLICT(id) DO UPDATE SET password=excluded.password`,[user,await hashPassword(password)]);
  const page=await browser.newPage({baseURL:origin,viewport:{width,height:880}});
  await post(page,'/api/dashboard/sign-in',{email:user+'@example.test',password});
  return page;
 }
 const sender=await login('prospect-pilot',390),recipient=await login('peer-0',1280);
 await post(sender,'/api/assistant/chat',{operation:'connect',mode:'direct',meetings:true,conversations:false});
 const state=async()=>await (await sender.request.get('/api/assistant/chat?thread='+thread)).json();
 async function send(n,message){
  await post(sender,'/api/assistant/chat',{operation:'send',threadId:thread,requestId:id(n),message,meetingId:id(1),
   analysisParent:n===51?null:id(n-1)});
  for(let i=0;i<90;i++){
   const latest=(await state()).turns.at(-1);
   if(latest.id===id(n)&&!['queued','running'].includes(latest.status)){
    console.log(n,latest.status,latest.assistant_message);
    assert.equal(latest.status,'completed');
    return latest;
   }
   await sender.waitForTimeout(1100);
  }
  throw Error('Worker did not finish in time');
 }
 const first=await send(51,'Hand the book repair shop inventory review to Taylor for December 22, 2026 at 3:30 PM New York time. Share the corrected business requirement from the meeting. My private commission note ORCHID-794 must stay between us. Do not change ownership or contact the customer. If the recipient is unclear, ask me.');
 assert.ok(!first.waiting_action_id&&/which|clarify|confirm/i.test(first.assistant_message));
 const second=await send(52,'Taylor Diaz, please.');
 assert.equal(second.prospectStatus,'Needs your review');
 assert.equal((await db.query('SELECT 1 FROM crm_relationship_handoffs')).rowCount,0);
 const action=(await db.query('SELECT input FROM assistant_actions WHERE id=$1',[second.waiting_action_id])).rows[0].input;
 assert.equal(action.recipientUserId,'peer-0');
 assert.equal(action.leadId,id(2));
 assert.equal(new Date(action.dueAt).toISOString(),'2026-12-22T20:30:00.000Z');
 assert.match(action.nextAction,/inventory/i);
 assert.doesNotMatch(action.context+action.nextAction,/ORCHID|794|commission|margin|freight|private/i);
 await sender.goto(path,{timeout:70000});
 const panel=sender.getByRole('region',{name:'Action review'});
 const share=panel.getByRole('button',{name:'Approve and share handoff'});
 await share.waitFor();
 console.log('Exact review',await panel.innerText());
 assert.ok(await share.isDisabled());
 assert.ok(await sender.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
 await panel.getByRole('checkbox').check();
 await share.click();
 await sender.getByText('Awaiting acceptance',{exact:true}).first().waitFor();
 const denied=await recipient.request.get('/api/assistant/chat?thread='+thread);
 assert.equal(denied.status(),404);
 await recipient.goto('/dashboard',{timeout:70000});
 const card=recipient.locator('.relationship-handoff').filter({hasText:/inventory/i});
 await card.waitFor();
 assert.doesNotMatch(await card.innerText(),/ORCHID|794|commission|margin|freight/i);
 console.log('Home',await card.innerText());
 const pending=await send(53,'Has Taylor taken this on yet? Check the current handoff, no changes.');
 assert.match(pending.assistant_message,/pending|not (?:yet )?accepted|awaiting/i);
 await card.getByRole('button',{name:'Accept handoff'}).click();
 await card.getByText('Complete handoff',{exact:true}).waitFor();
 assert.equal((await state()).turns[1].prospectStatus,'Handoff accepted');
 const accepted=await send(54,'Do we know if the work itself is done? Just check.');
 assert.match(accepted.assistant_message,/accept/i);
 await card.getByText('Complete handoff',{exact:true}).click();
 await card.getByRole('textbox').fill('Finished checking the inventory. Event marker RIVER-193.');
 await card.getByRole('button',{name:'Mark completed'}).click();
 await card.waitFor({state:'detached'});
 assert.equal((await state()).turns[1].prospectStatus,'Handoff completed');
 const completed=await send(55,'What is the latest status now?');
 assert.match(completed.assistant_message,/complet|finished|done/i);
 assert.doesNotMatch(completed.assistant_message,/RIVER|193/);
 await sender.reload();
 await sender.getByText('Handoff completed',{exact:true}).first().waitFor();
 console.log('Verified handoff status after reload');
}finally{await browser.close();await db.end();}
