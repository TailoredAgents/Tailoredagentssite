import {z} from 'zod';
import {requireDashboardContext} from '@/lib/dashboard/data';
import {readArtifact} from '@/lib/revenue-share/signing';
import {currentPortal,errorResponse} from '@/lib/revenue-share/http';
import {finance} from '@/lib/revenue-share/service';
import {digest,unseal,keyId,fail} from '@/lib/revenue-share/core';
export const runtime='nodejs';
export async function GET(_:Request,{params}:{params:Promise<{id:string}>}){try{const {id}=await params;z.uuid().parse(id);const session=await currentPortal();let bytes:Uint8Array;if(session)bytes=(await readArtifact(session,id)).bytes;else{const c=await requireDashboardContext();bytes=await finance(c,false,async db=>{const a=(await db.query('SELECT * FROM crm_agent_artifacts WHERE workspace_id=$1 AND id=$2',[c.workspace.id,id])).rows[0];if(!a||a.key_id!==keyId())fail('Document unavailable.');const result=unseal(a.ciphertext);if(digest(result)!==a.digest)fail('Document integrity check failed.');return result;});}return new Response(new Uint8Array(bytes),{headers:{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="agreement-record-${id}.pdf"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});}catch(e){return errorResponse(e);}}
