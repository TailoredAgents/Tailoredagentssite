import {spawn} from 'node:child_process';
import {readFile,readdir} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {hashPassword} from 'better-auth/crypto';
import {getDatabasePool} from '../lib/dashboard/db';
import {saveProgram,approveProgram,saveIdentity} from '../lib/revenue-share/service';
import {starterTemplates} from '../lib/revenue-share/templates';
import type {DashboardContext} from '../lib/dashboard/data';
async function main(){
 const u=new URL(process.env.DATABASE_URL??'');
 if(!['localhost','127.0.0.1'].includes(u.hostname)||u.pathname!=='/ta_agreements_browser_test')throw new Error('Use the isolated agreement browser database.');
 const db=getDatabasePool(),workspace='00000000-0000-4000-8000-000000000001';
 await db.query('CREATE TABLE IF NOT EXISTS schema_migrations(filename text PRIMARY KEY,applied_at timestamptz DEFAULT now())');
 for(const f of (await readdir('db/migrations')).filter(f=>f.endsWith('.sql')).sort())if(!(await db.query('SELECT 1 FROM schema_migrations WHERE filename=$1',[f])).rowCount){await db.query(await readFile('db/migrations/'+f,'utf8'));await db.query('INSERT INTO schema_migrations(filename) VALUES($1)',[f]);}
 await db.query('TRUNCATE "user",leads,clients,crm_businesses,crm_opportunities,audit_logs,crm_agent_rate_limits,crm_agent_provider_operations CASCADE');
 const owner:DashboardContext={user:{id:'agreement-preview-owner',name:'Preview Representative',email:'owner@example.test'},workspace:{id:workspace,name:'Synthetic preview',slug:'tailored-agents'},role:'owner'};
 await db.query('INSERT INTO "user"(id,name,email,"emailVerified") VALUES($1,$2,$3,true)',[owner.user.id,owner.user.name,owner.user.email]);
 await db.query('INSERT INTO account(id,"accountId","providerId","userId",password) VALUES($1,$2,\'credential\',$2,$3)',[randomUUID(),owner.user.id,await hashPassword('Agreement-preview-password-2026')]);
 await db.query("INSERT INTO workspace_memberships(id,workspace_id,user_id,role,status) VALUES($1,$2,$3,'owner','active')",[randomUUID(),workspace,owner.user.id]);
 const program=await saveProgram(owner,{requestId:randomUUID(),mode:'test',settings:{company:{legalName:'Synthetic Services Inc',address:'1 Example Road',jurisdiction:'Example jurisdiction',contactEmail:'contracts@example.test'},partnerRateBps:1300,recruiterRateBps:317,partnerMonths:7,departureMonths:4,payoutDay:12},templates:starterTemplates});
 await approveProgram(owner,{id:program.id,fingerprint:(await db.query('SELECT fingerprint FROM crm_agent_programs WHERE id=$1',[program.id])).rows[0].fingerprint,confirm:true});
 for(const name of ['Desktop Partner','Phone Partner']){const id=randomUUID();await db.query('INSERT INTO crm_referral_partners(id,workspace_id,name,organization) VALUES($1,$2,$3,$3)',[id,workspace,name]);await saveIdentity(owner,{requestId:randomUUID(),kind:'partner',entityId:id,name,email:name.startsWith('Desktop')?'desktop@example.test':'phone@example.test'});}
 await db.end();
 // The seed process uses react-server only for server-only modules. The child
 // receives ordinary Next.js conditions and cannot reach production providers.
 const child=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port',process.env.AGREEMENT_TEST_PORT??'3139'],{stdio:'inherit',env:{...process.env,NODE_OPTIONS:''}});
 for(const signal of ['SIGINT','SIGTERM'] as const)process.on(signal,()=>child.kill(signal));child.on('exit',code=>process.exit(code??0));
}
void main().catch(e=>{console.error(e);process.exitCode=1;});
