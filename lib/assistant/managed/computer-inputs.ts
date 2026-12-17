import 'server-only';
import {createHash} from 'node:crypto';
import {getDatabasePool} from '@/lib/dashboard/db';
import {asAssistant} from '../access';
import {chatLease} from '../chat-lease';
import {assertTurnActive} from '../chat-store';
import {documentDownload} from '../documents';
import type {Principal} from '../oauth';

const denied=()=>new Error('Computer inputs changed or access expired.');
const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');

// Only a worker with a current lease may retrieve the turn's selected private
// inputs. The operator provides approved hashes for this fictional pilot.
// The guest receives no names, database identifiers, credentials or paths from the user.
export async function recoverComputerInputs(p:Principal,turn:string,approvedHashes:readonly string[]){
 const lease=chatLease.getStore();
 if(!lease?.token||lease.turnId!==turn||!approvedHashes.length||approvedHashes.length>5)throw denied();
 return asAssistant(p,['operations:read'],false,async fresh=>{
  if(!fresh.context.user.email.endsWith('@example.test')||process.env.TA_AGENT_MEETING_STOP==='true')throw denied();
  const current=async()=>{
   await assertTurnActive(fresh,turn);
   const row=(await getDatabasePool().query(`SELECT t.file_ids FROM assistant_chat_turns t
    JOIN assistant_chat_threads h ON h.id=t.thread_id WHERE t.id=$1 AND t.grant_id=$2
    AND h.workspace_id=$3 AND h.user_id=$4 AND t.lease_token=$5 AND t.lease_until>clock_timestamp()
    AND t.status='running'`,[turn,fresh.grantId,fresh.context.workspace.id,fresh.context.user.id,lease.token])).rows[0];
   if(!row||row.file_ids.length!==approvedHashes.length)throw denied();
   return row.file_ids as string[];
  };
  const ids=await current();
  const inputs=[];
  for(const [index,id] of ids.entries()){
   const {document,bytes}=await documentDownload(fresh.context,id);
   if(!document.owned||document.audience!=='private'||document.hash!==approvedHashes[index]||
      bytes.length!==document.bytes||digest(bytes)!==document.hash||!/^[a-z0-9]{1,8}$/.test(document.extension))throw denied();
   inputs.push({name:'input-'+(index+1)+'.'+document.extension,hash:document.hash,bytes});
  }
  if((await current()).some((id,i)=>ids[i]!==id))throw denied();
  return inputs;
 });
}
