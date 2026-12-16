// One disposable Render database with the TA migrations and no production records.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {randomUUID} from 'node:crypto';
import {hashPassword} from 'better-auth/crypto';
import {Client} from 'pg';
import assert from 'node:assert/strict';
const fx=JSON.parse(readFileSync(new URL('./hosted-private.json',import.meta.url),'utf8'));
const cmd=process.argv[2],env=process.env;
assert.ok(URL.canParse(env.TA_PRIVATE_CONTROLLER_URL),'Expected the isolated controller URL');
const target=new URL(env.TA_PRIVATE_CONTROLLER_URL);
assert.equal(target.protocol,'postgresql:');
assert.equal(target.username,'ta_pilot');
assert.equal(target.pathname,'/ta_agent_hosted_eval');
assert.equal(target.search,'?sslmode=verify-full');
assert.match(target.hostname,/^dpg-[a-z0-9]+-a\.ohio-postgres\.render\.com$/);
assert.equal(target.hostname.split('.')[0],env.TA_PRIVATE_PILOT_HOST);
const db=new Client({connectionString:target.href,connectionTimeoutMillis:6000});
const q=async(text,params)=>(await db.query(text,params)).rows;
await db.connect();
try{
 if(cmd==='setup'){
  assert.equal(env.TA_PRIVATE_MAX_USD,'3');
  assert.ok(env.TA_PRIVATE_BROWSER_PASSWORD?.length>=32);
  const pass=await hashPassword(env.TA_PRIVATE_BROWSER_PASSWORD);
  const s=fx,ws=s.workspace;
  await q('BEGIN');
  assert.equal((await q("SELECT 1 FROM assistant_meeting_runs WHERE stage<>'deleted'")).length,0);
 await q(`CREATE TABLE private_hosted_cases(name text PRIMARY KEY,question text NOT NULL UNIQUE,turn_id uuid UNIQUE,created_at timestamptz);
 CREATE SEQUENCE private_publish_attempts;
 CREATE FUNCTION private_limit() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN
  UPDATE private_hosted_cases p SET turn_id=NEW.turn_id,created_at=now()
  FROM assistant_chat_turns t JOIN assistant_chat_threads h ON h.id=t.thread_id
  WHERE t.id=NEW.turn_id AND t.user_message=p.question AND h.user_id='h2-owner' AND p.turn_id IS NULL
  AND t.engine_state->'brief'->'work' IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Trial capacity exhausted'; END IF;
  RETURN NEW;
 END $$;
 CREATE TRIGGER private_controller BEFORE INSERT ON assistant_meeting_runs FOR EACH ROW EXECUTE FUNCTION private_limit();`);
 for(const [i,name] of ['restart','revision','race'].entries())await q('insert into private_hosted_cases(name,question) values ($1,$2)',[name,s.prompts[i]]);
 await q('INSERT INTO "user"(id,name,email) VALUES ($1,$1,$2)',[s.employee,s.email]);
 await q("INSERT INTO workspace_memberships(id,workspace_id,user_id,role) VALUES($1,$2,$3,'owner')",[randomUUID(),ws,s.employee]);
 await q(`INSERT INTO meetings(id,workspace_id,owner_user_id,source,title,status,transcript,part_transcript)
 VALUES($1,$2,$3,'upload',$4,'review',$5,$5)`,[s.meeting,ws,s.employee,s.organization+' decisions',s.transcript]);
 await q(`INSERT INTO leads(id,workspace_id,name,organization,email,source,description,next_action)
 VALUES($1,$2,$3,$4,$5,'manual',$6,$7)`,[s.lead,ws,s.name,s.organization,s.message.from,s.description,s.nextAction]);

  await q(`INSERT INTO "account"(id,"accountId","providerId","userId",password) VALUES($1,$1,'credential',$1,$2)`,[s.employee,pass]);
  const budget=await q(`UPDATE assistant_chat_settings SET monthly_limit_micros=3000000+
   COALESCE((SELECT amount_micros FROM assistant_chat_usage WHERE workspace_id=$1 AND month=date_trunc('month',now() AT TIME ZONE 'America/New_York')::date),0),
   uncapped=false WHERE workspace_id=$1 RETURNING workspace_id`,[ws]);
  assert.equal(budget.length,1);
  await q('COMMIT');
 }else if(cmd==='inspect'){
  const rows=await q(`SELECT x.name,t.status,r.stage,r.events,r.evidence,q.status receipt,q.amount_micros
   FROM private_hosted_cases x JOIN assistant_chat_turns t ON t.id=x.turn_id
   JOIN assistant_meeting_runs r ON r.turn_id=x.turn_id JOIN assistant_chat_requests q ON q.turn_id=x.turn_id`);
  for(const row of rows){
   assert.equal(row.events.filter(e=>e.event==='create_intent').length,1);
   console.log(row.name,row.status,row.stage,row.receipt,row.amount_micros,row.events.map(e=>e.event));
  }
 }else if(cmd==='race'){
  const [previous]=await q(`SELECT t.thread_id FROM private_hosted_cases x JOIN assistant_chat_turns t ON t.id=x.turn_id
   JOIN assistant_meeting_runs r ON r.turn_id=t.id JOIN assistant_chat_threads h ON h.id=t.thread_id
   WHERE x.name='revision' AND t.status='completed' AND r.stage='deleted' AND h.user_id=$1 AND h.workspace_id=$2`,
   [fx.employee,fx.workspace]);
  assert.ok(previous);
  assert.equal((await q('SELECT last_value FROM private_publish_attempts'))[0].last_value,'3');
  const ui=action=>execFileSync(process.execPath,[fileURLToPath(new URL('./hosted-session.mjs',import.meta.url)),action,previous.thread_id],
   {stdio:'inherit',timeout:90000,env:{...env,TA_PRIVATE_CONTROLLER_URL:undefined}});
  await q('SELECT pg_advisory_lock(88121597)');
  try{
   ui('race');
   let edited=false;
   for(let i=0;i<75;i++){
    const [state]=await q(`SELECT EXISTS(SELECT FROM pg_stat_activity WHERE pg_backend_pid()=ANY(pg_blocking_pids(pid))) blocked,
     (SELECT last_value FROM private_publish_attempts) n`);
    if(state.blocked&&state.n==='4'){
     ui('edit');
     const [draft]=await q("SELECT body LIKE 'Employee edit.%' ok FROM inbox_drafts WHERE author_user_id=$1 AND mailbox_id=$2 AND thread_key=$3",
      [fx.employee,fx.mailboxId,fx.threadId]);
     assert.ok(draft?.ok);
     edited=true;
     break;
    }
    await sleep(1200);
   }
   assert.ok(edited,'No blocked publication observed');
  }finally{await q('SELECT pg_advisory_unlock(88121597)');}
 }else if(cmd==='withdraw'){
  await q('BEGIN');
  const rows=await q(`SELECT t.grant_id,r.stage FROM private_hosted_cases x JOIN assistant_chat_turns t ON t.id=x.turn_id
   JOIN assistant_meeting_runs r ON r.turn_id=t.id JOIN assistant_chat_threads h ON h.id=t.thread_id
   WHERE h.user_id=$1 AND h.workspace_id=$2`,[fx.employee,fx.workspace]);
  assert.equal(rows.length,3);
  assert.ok(rows.every(r=>r.stage==='deleted'));
  await q("UPDATE assistant_grants SET revoked_at=now() WHERE user_id=$1 AND id=ANY($2::uuid[])",[fx.employee,rows.map(r=>r.grant_id)]);
  await q('COMMIT');
 }else if(cmd==='retire'){
  const owner=[fx.employee,fx.workspace];
  await q('BEGIN');
  const receipts=await q(`SELECT t.id,a.amount_micros FROM private_hosted_cases x
   JOIN assistant_chat_turns t ON t.id=x.turn_id JOIN assistant_chat_threads h ON h.id=t.thread_id
   JOIN assistant_meeting_runs r ON r.turn_id=t.id JOIN assistant_chat_requests a ON a.turn_id=t.id
   WHERE h.user_id=$1 AND h.workspace_id=$2 AND r.stage='deleted' AND a.status='completed' FOR UPDATE`,owner);
  assert.equal(new Set(receipts.map(r=>r.id)).size,3);
  assert.equal(receipts.length,3);
  const turns=[receipts.map(r=>r.id)];
  await q('UPDATE assistant_grants SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',[fx.employee]);
  await q('DELETE FROM "session" WHERE "userId"=$1',[fx.employee]);
  await q(`UPDATE "account" SET password=NULL WHERE "userId"=$1 AND "providerId"='credential'`,[fx.employee]);
  await q('UPDATE assistant_meeting_runs SET evidence=NULL WHERE turn_id=ANY($1::uuid[])',turns);
  await q(`UPDATE assistant_chat_turns SET user_message='Retired',assistant_message='Retired',engine_state=NULL WHERE id=ANY($1::uuid[])`,turns);
  await q("UPDATE assistant_chat_threads SET title='Retired' WHERE user_id=$1 AND workspace_id=$2",owner);
  await q("UPDATE meetings SET title='Retired',transcript=NULL,part_transcript=NULL WHERE id=$1 AND owner_user_id=$2",[fx.meeting,fx.employee]);
  await q("UPDATE leads SET name='Retired',organization='Retired',email=NULL,description=NULL,next_action=NULL WHERE id=$1 AND workspace_id=$2",[fx.lead,fx.workspace]);
  await q('DELETE FROM inbox_drafts WHERE author_user_id=$1 AND workspace_id=$2 AND mailbox_id=$3 AND thread_key=$4',[...owner,fx.mailboxId,fx.threadId]);
  const files=await q(`UPDATE assistant_documents SET status='deleted',deleted_at=now(),bytes_encrypted=NULL,warnings='[]',error=NULL,
   shared_with='{}',audience='private',name='Deleted document',revision=revision+1,lease_token=NULL,lease_until=NULL
   WHERE user_id=$1 AND workspace_id=$2 AND request_key LIKE 'managed:%' AND deleted_at IS NULL RETURNING id`,owner);
  await q('DELETE FROM assistant_document_chunks WHERE document_id=ANY($1::uuid[])',[files.map(r=>r.id)]);
  await q("UPDATE private_hosted_cases SET question='retired-'||name");
  await q('UPDATE assistant_chat_settings SET monthly_limit_micros=0,uncapped=false WHERE workspace_id=$1',[fx.workspace]);
  await q('COMMIT');
  console.log('Retired',files.length,'files. Retained usage in micros',receipts.reduce((sum,r)=>sum+Number(r.amount_micros),0));
 }else throw Error('Unknown operation');
}finally{await db.end();}
