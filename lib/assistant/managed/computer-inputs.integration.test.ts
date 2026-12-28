import {it,vi,expect} from 'vitest';
import {randomUUID,createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {configure,seed,owner,employee,ws} from '@/tests/assistant/prospect-fixture';
import {chatLease} from '../chat-lease';
import {beginChatTurn,connectNative,nativePrincipal} from '../chat-store';
import {processDocuments,storeDocument,controlDocument,documentDownload,readDocument} from '../documents';
import {recoverComputerInputs} from './computer-inputs';

vi.mock('server-only',()=>({}));
const url='postgresql://postgres@127.0.0.1:55486/ta_computer_test';
const hash=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');

// Fixed test probe, never execute user or model code on the controller.
function probe(file:Awaited<ReturnType<typeof recoverComputerInputs>>[number],crash:boolean){
 const name='ta-recovery-'+randomUUID();
 const script=`
  const fs=require('node:fs'),crypto=require('node:crypto');
  if(fs.readdirSync('/work').length||process.env.DATABASE_URL||process.env.OPENAI_API_KEY)process.exit(2);
  const file='/work/'+process.argv[1];
  fs.writeFileSync(file,fs.readFileSync(0),{flag:'wx'});
  const bytes=fs.readFileSync(file);
  const assert=require('node:assert/strict');
  function calculate(input){
    const [header,...rows]=input.trim().split('\\n');
    assert.equal(header,'batch,units');
    assert(rows.length>0);
    return rows.reduce((n,line)=>{
      assert(/^[A-Z],[0-9]{1,5}$/.test(line));
      return n+Number(line.split(',')[1]);
    },0);
  }
  assert.equal(calculate('batch,units\\nA,9\\nB,4'),13);
  assert.throws(()=>calculate('batch,units\\nA,unverified'));
  const total=calculate(bytes.toString());
  fs.writeSync(1,JSON.stringify({hash:crypto.createHash('sha256').update(bytes).digest('hex'),total}));
  if(process.argv[2]==='crash')process.kill(process.pid,'SIGKILL');
 `;
 const r=spawnSync('docker',['run','--rm','--init','--pull=never','--name',name,'-i','--network=none','--read-only','--cap-drop=ALL',
  '--security-opt=no-new-privileges','--user=1000:1000','--memory=128m','--pids-limit=32',
  '--tmpfs','/work:rw,noexec,nosuid,nodev,size=4m,uid=1000,gid=1000','node:22-alpine','node','-e',script,file.name,crash?'crash':'finish'],
  {input:file.bytes,encoding:'utf8',timeout:30000});
 if(r.error)spawnSync('docker',['rm','-f',name]);
 expect(r.status,r.stderr).toBe(crash?137:0);
 const left=spawnSync('docker',['ps','-aq','--filter','name='+name],{encoding:'utf8'});
 expect(left.status).toBe(0);
 expect(left.stdout.trim()).toBe('');
 return JSON.parse(r.stdout);
}

it.skipIf(process.env.TA_COMPUTER_TEST!==url)('recovers approved bytes after guest loss and rejects changed access or versions',async()=>{
 const db=configure('test','computer');
 vi.stubEnv('TA_AGENT_OPENAI_KEY','disabled');
 vi.stubGlobal('fetch',vi.fn().mockRejectedValue(Error('No live model')));
 try{
  await db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await seed(db);
  const p=await employee(),turn=randomUUID(),token=randomUUID();
  const other={...owner,user:{id:'other',email:'other@example.test',name:'Other'},role:'member' as const};
  vi.stubEnv('DASHBOARD_ALLOWED_EMAILS',[owner.user.email,other.user.email].join(','));
  await db.query(`INSERT INTO "user"(id,name,email) VALUES ('other','Other','other@example.test');
   INSERT INTO "session"(id,"userId",token,"expiresAt") VALUES('other','other','fictional',now()+interval '1 day')`);
  await db.query("INSERT INTO workspace_memberships(id,workspace_id,user_id,role) VALUES($1,$2,'other','member')",[randomUUID(),ws]);
  await connectNative(other,'other','read',false);
  const second=await nativePrincipal(other,'other');
  const upload=async(n:number)=>{
   const bytes=Buffer.from('batch,units\nA,14\nB,'+n+'\n');
   const file=await storeDocument(owner,{idempotency:randomUUID(),name:'Private source.csv',bytes});
   await processDocuments(1,file.id);
   return {id:file.id,hash:hash(bytes)};
  };
  const v1=await upload(7);
  await beginChatTurn(p,randomUUID(),turn,'Check the totals',1,[v1.id]);
  async function claim(id:string,key:string){
   await db.query("UPDATE assistant_chat_turns SET status='running',lease_token=$1,lease_until=now()+interval '2 minutes' WHERE id=$2",[key,id]);
  }
  await claim(turn,token);
  const recover=(key:string,source=v1,who=p,id=turn)=>chatLease.run({turnId:id,token:key},()=>recoverComputerInputs(who,id,[source.hash]));
  await expect(recoverComputerInputs(p,turn,[v1.hash])).rejects.toThrow();
  await expect(recover(token,v1,second)).rejects.toThrow();
  const [first]=await recover(token);
  expect(first.name).toBe('input-1.csv');
  expect(probe(first,true)).toEqual({hash:v1.hash,total:21});
  const replacement=randomUUID();
  await claim(turn,replacement);
  const v2=await upload(12);
  await expect(recover(token)).rejects.toThrow();
  await expect(recover(replacement,v2)).rejects.toThrow();
  const restored=probe((await recover(replacement))[0],false);
  expect(restored).toEqual({hash:v1.hash,total:21});
  // Recompute from the fixture on the controller. Treat every guest byte as untrusted.
  function reviewedBytes(result:unknown) {
    if(JSON.stringify(result)!==JSON.stringify({hash:v1.hash,total:14+7}))throw Error('Unverified output');
    return Buffer.from('source_sha256,units\n'+v1.hash+',21\n');
  }
  expect(()=>reviewedBytes({hash:v2.hash,total:21})).toThrow();
  expect(()=>reviewedBytes({hash:v1.hash,total:26})).toThrow();
  const chunk=(await readDocument(owner,v1.id)).chunks[0].key;
  const output={idempotency:randomUUID(),name:'Verified totals.csv',bytes:reviewedBytes(restored),
    sources:[{id:v1.id,chunk}],generated:true,turnId:turn};
  const saved=await storeDocument(owner,output);
  // Lose the save acknowledgement. Resolve the same publication, never rerun the guest.
  expect((await storeDocument(owner,output)).id).toBe(saved.id);
  await expect(storeDocument(owner,{...output,bytes:Buffer.from('different')})).rejects.toThrow();
  await processDocuments(1,saved.id);
  expect(hash((await documentDownload(owner,saved.id)).bytes)).toBe(hash(output.bytes));
  expect((await readDocument(owner,saved.id)).sources[0].hash).toBe(v1.hash);
  await expect(documentDownload(other,saved.id)).rejects.toThrow();
  expect((await db.query('SELECT 1 FROM assistant_documents WHERE generated')).rowCount).toBe(1);
  expect((await db.query('SELECT 1 FROM assistant_actions')).rowCount).toBe(0);
  const next=randomUUID();
  await beginChatTurn(p,randomUUID(),next,'Recalculate',1,[v2.id]);
  const newKey=randomUUID();
  await claim(next,newKey);
  expect(probe((await recover(newKey,v2,p,next))[0],false)).toEqual({hash:v2.hash,total:26});
  await db.query("UPDATE assistant_chat_turns SET status='interrupted' WHERE id=$1",[next]);
  await expect(recover(newKey,v2,p,next)).rejects.toThrow();
  const row=(await db.query('SELECT revision FROM assistant_documents WHERE id=$1',[v1.id])).rows[0];
  await controlDocument(owner,v1.id,{operation:'delete',revision:row.revision});
  await expect(recover(replacement)).rejects.toThrow();
  await expect(documentDownload(owner,saved.id)).rejects.toThrow();
 }finally{await db.end();vi.unstubAllEnvs();vi.unstubAllGlobals();}
},90000);
