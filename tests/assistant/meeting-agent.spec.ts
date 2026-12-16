import {test,expect} from '@playwright/test';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {Pool} from 'pg';
import {commitment,meeting,permit,transcript} from './meeting-fixture';

test('meeting pilot survives closing chat and restarting the worker between every step',async({page,context,baseURL})=>{
 test.setTimeout(150000);
 const url=process.env.REPORTING_TEST_DATABASE_URL??'postgresql://ta_test@127.0.0.1:55432/ta_reporting_browser_test';
 if(!url||!['localhost','127.0.0.1'].includes(new URL(url).hostname)||new URL(url).pathname!=='/ta_reporting_browser_test')
  throw Error('Use the disposable local browser database.');
 const db=new Pool({connectionString:url});
 const entry=permit('preview-owner');
 try{
  await db.query(`INSERT INTO meetings(id,workspace_id,owner_user_id,source,title,status,transcript,part_transcript)
   VALUES($1,$2,$3,'upload','Fictional kickoff','review',$4,$4) ON CONFLICT(id) DO NOTHING`,
   [meeting,entry.workspace,entry.employee,transcript]);
  await db.query("INSERT INTO assistant_meeting_worker(runtime) VALUES('managed-meeting-v1') ON CONFLICT(runtime) DO UPDATE SET seen_at=now()");
  await page.goto('/sign-in');
  await page.getByLabel('Team email').fill('owner@example.test');
  await page.getByLabel('Password',{exact:true}).fill('Reporting-test-password-2026');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(/\/dashboard$/,{timeout:45000});
  await page.goto('/dashboard/assistant');
  const post=async(data:object)=>{
   const response=await page.request.post('/api/assistant/chat',{data,headers:{origin:baseURL!}});
   expect(response.ok(),await response.text()).toBe(true);
  };
  await post({operation:'connect',mode:'read',conversations:false,meetings:true});
  await post({operation:'budget',dollars:25});
  await page.reload();
  const analysis=process.env.TA_AGENT_ANALYSIS_BROWSER==='true';
  if(analysis)await expect(page.getByText(/Read-only pilot · Use fictional/)).toBeVisible();
  else await page.getByLabel(/Ask about this meeting/).check();
  await page.getByLabel('Message your assistant').fill('What did Lena promise?');
  await page.getByRole('button',{name:'Send',exact:true}).click();
  await expect(page.getByText('Queued',{exact:true}).first()).toBeVisible();
  const location=page.url(),thread=new URL(location).searchParams.get('thread');
  await page.close();
  const id=(await db.query('SELECT id FROM assistant_chat_turns WHERE thread_id=$1',[thread])).rows[0].id;
  for(const [step,expected] of [['start','created'],['read','submitted'],['answer','verified'],['delete','session_deleted']]){
   await db.query('UPDATE assistant_meeting_runs SET next_check=now() WHERE turn_id=$1',[id]);
   await promisify(execFile)(process.execPath,['--conditions=react-server','--require','./tests/assistant/meeting-provider.cjs',
    '--import','tsx','scripts/run-meeting-agent.ts','--once'],{env:{...process.env,
     DATABASE_URL:url,DASHBOARD_AUTH_MODE:'password',BETTER_AUTH_URL:baseURL,
     BETTER_AUTH_SECRET:'local-preview-secret-not-for-production-123456',DASHBOARD_ALLOWED_EMAILS:'owner@example.test',
     TA_AGENT_OPENAI_KEY:'fake-meeting',TA_AGENT_MEETINGS:JSON.stringify([entry]),MEETING_STEP:step,MEETING_REQUEST:id}});
   const run=(await db.query('SELECT * FROM assistant_meeting_runs WHERE turn_id=$1',[id])).rows[0];
   expect(run.events.at(-1)?.event,JSON.stringify(run.events)).toBe(expected);
  }
  const reopened=await context.newPage();
  await reopened.goto(location);
  if(analysis)await reopened.getByText('Sources · 1',{exact:true}).click();
  await expect(reopened.getByText(commitment,{exact:!analysis})).toBeVisible();
  await expect(reopened.getByRole('link',{name:'Open meeting'})).toHaveAttribute('href','/dashboard/meetings/'+meeting);
  if(analysis){
   await reopened.getByLabel('Message your assistant').fill('And what was just a suggestion?');
   await reopened.getByRole('button',{name:'Send',exact:true}).click();
   await expect(reopened.getByText('Queued',{exact:true}).first()).toBeVisible();
   const second=(await db.query('SELECT engine_state FROM assistant_chat_turns WHERE thread_id=$1 AND id<>$2',[thread,id])).rows[0];
   expect(second.engine_state.parent).toBe(id);
   expect(second.engine_state.brief.prior).toEqual(['What did Lena promise?']);
   await reopened.getByLabel('Message your assistant').fill('Actually, limit this to the training suggestion.');
   await reopened.getByRole('button',{name:'Update instructions',exact:true}).click();
   await expect(reopened.getByText('Superseded by your new instructions.',{exact:true})).toBeVisible();
   const changed=await db.query("SELECT user_message,engine_state FROM assistant_chat_turns WHERE thread_id=$1 AND status='queued'",[thread]);
   expect(changed.rowCount).toBe(1);
   expect(changed.rows[0].user_message).toBe('Actually, limit this to the training suggestion.');
   expect(changed.rows[0].engine_state.brief.prior).toEqual(['What did Lena promise?','And what was just a suggestion?']);
   await reopened.getByRole('button',{name:'Stop',exact:true}).click();
   await expect(reopened.getByText('Interrupted',{exact:true})).toHaveCount(2);
   // Reconcile both the superseded and stopped requests before the next browser project.
   await db.query("UPDATE assistant_meeting_runs SET next_check=now() WHERE stage='queued'");
   for(let i=0;i<2;i++)await promisify(execFile)(process.execPath,['--conditions=react-server','--require','./tests/assistant/meeting-provider.cjs',
    '--import','tsx','scripts/run-meeting-agent.ts','--once'],{env:{...process.env,DATABASE_URL:url,
     TA_AGENT_OPENAI_KEY:'fake-meeting',TA_AGENT_MEETINGS:JSON.stringify([entry])}});
  }
  await reopened.getByRole('button',{name:'Start a new chat'}).click();
  await expect(reopened.getByLabel('Message your assistant')).toBeEnabled();
 }finally{await db.end();}
});
