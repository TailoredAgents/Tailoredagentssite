// Run exclusively in a disposable Render checkout. Never imported by Next or the production worker.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const env=process.env;
const url=new URL(env.DATABASE_URL);
assert.equal(env.RENDER,'true');
assert.equal(url.pathname,'/ta_agent_hosted_eval');
assert.equal(url.username,'ta_pilot');
assert.equal(url.hostname,env.TA_PRIVATE_PILOT_HOST);
assert.ok(['ta-agent-rehearsal-1215','ta-private-check-1215'].includes(env.RENDER_SERVICE_NAME));
function inject(path,needle,text){
 const source=readFileSync(path,'utf8');
 assert.equal(source.split(needle).length,2);
 writeFileSync(path,source.replace(needle,text+needle));
}
if(env.TA_RECOVERY_TRIAL==='true'){
 assert.ok(env.TA_AGENT_FOLLOW_UP&&!env.TA_AGENT_PRIVATE_WORK);
 inject('lib/inbox/mail-provider.ts','  const config = inboxConfiguration();',
  "  if(process.env.RENDER==='true')return (await import('../../tests/assistant/hosted-recovery-mail')).hostedMail(context.user.id,body);\n");
}else{
 inject('lib/inbox/mail-provider.ts','  const config = inboxConfiguration();',
 "  if(process.env.RENDER==='true')return (await import('../../tests/assistant/hosted-mail')).hostedMail(context.user.id,body);\n");
}
if(env.TA_AGENT_FOLLOW_UP&&env.TA_RECOVERY_TRIAL!=='true'){
 assert.ok(!env.TA_AGENT_PRIVATE_WORK);
 const mail='tests/assistant/hosted-mail.ts';
 writeFileSync(mail,readFileSync(mail,'utf8').replace('hosted-private.json','hosted-follow.json'));
 if(env.RENDER_SERVICE_NAME==='ta-agent-rehearsal-1215'){
  // Die with the scan lease held. A replacement must pick it up after normal expiry.
  inject('lib/assistant/managed/responsibility.ts','  const p=await principal((await db.query(\'SELECT * FROM assistant_grants WHERE id=$1\',[row.grant_id]',`
   if(Number((await db.query("SELECT nextval('follow_attempts') n")).rows[0].n)===1){
    console.log("Synthetic deadline scan interrupted after claim");process.exit(71);
   }
`);
 }
}else if(!env.TA_AGENT_FOLLOW_UP&&env.RENDER_SERVICE_NAME==='ta-agent-rehearsal-1215'){
 // Sequence advancement survives a rollback. Exit during the first publication only,
 // after the encrypted file insert and before the private Inbox write.
 inject('lib/assistant/managed/private-work.ts','   if(reply&&persist){',`
   const attempt=Number((await db.query("SELECT nextval('private_publish_attempts') n")).rows[0].n);
   if(attempt===1){console.log("Synthetic publication interrupted before draft");process.exit(71);}
   if(attempt===4)await db.query("SELECT pg_advisory_xact_lock(88121597)");
`);
}
