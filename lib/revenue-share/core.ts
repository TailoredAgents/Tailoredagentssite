import 'server-only';
import {createHash,createHmac,createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto';
import type {PoolClient} from 'pg';
import {getDatabasePool} from '@/lib/dashboard/db';
import {SalesAccessError} from '@/lib/sales/data';
import {businessDateKey} from '@/lib/time';
import type {Mode} from './contract';

export function fail(s:string):never{throw new SalesAccessError(s);}
export const digest=(value:string|Uint8Array)=>createHash('sha256').update(value).digest('hex');
export function canonical(value:unknown):string{if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';if(value&&typeof value==='object')return '{'+Object.entries(value).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+canonical(v)).join(',')+'}';return JSON.stringify(value);}
export const token=()=>randomBytes(32).toString('hex');
export const day=(value:Date|string)=>value instanceof Date?value.toISOString().slice(0,10):String(value).slice(0,10);
export function addMonths(date:string,months:number){const d=new Date(`${date}T12:00:00Z`),target=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+months+1,0));target.setUTCDate(Math.min(d.getUTCDate(),target.getUTCDate()));return target.toISOString().slice(0,10);}
export function completedMonth(now=new Date()){const d=businessDateKey(now);return new Date(Date.UTC(Number(d.slice(0,4)),Number(d.slice(5,7))-1,0)).toISOString().slice(0,10);}
export function origin(){const url=new URL(process.env.REVENUE_SHARE_ORIGIN??process.env.BETTER_AUTH_URL??'https://www.tailoredagents.com');if(url.protocol!=='https:'&&!(process.env.NODE_ENV!=='production'&&['localhost','127.0.0.1'].includes(url.hostname)))fail('A secure agreement origin is required.');return url.origin;}
function encryptionKey(){const key=Buffer.from(process.env.REVENUE_SHARE_ARTIFACT_KEY??'','base64');if(key.length!==32)fail('Private agreement storage is not configured.');return key;}
export const codeHash=(id:string,code:string)=>createHmac('sha256',encryptionKey()).update('portal-code:'+id+':'+code).digest('hex');
export function seal(bytes:Uint8Array){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',encryptionKey(),iv);return Buffer.concat([iv,cipher.update(bytes),cipher.final(),cipher.getAuthTag()]);}
export function unseal(bytes:Uint8Array){const b=Buffer.from(bytes);if(b.length<28)fail('Private artifact is unavailable.');const decipher=createDecipheriv('aes-256-gcm',encryptionKey(),b.subarray(0,12));decipher.setAuthTag(b.subarray(-16));return Buffer.concat([decipher.update(b.subarray(12,-16)),decipher.final()]);}
export const keyId=()=>process.env.REVENUE_SHARE_ARTIFACT_KEY_ID??'v1';
export async function transaction<T>(fn:(db:PoolClient)=>Promise<T>){const db=await getDatabasePool().connect();try{await db.query('BEGIN');const result=await fn(db);await db.query('COMMIT');return result;}catch(e){await db.query('ROLLBACK');throw e;}finally{db.release();}}
export async function lock(db:PoolClient,key:string){await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',['agent:'+key]);}
export async function event(db:PoolClient,workspaceId:string,kind:string,targetId:string|null,actorId:string|null,details:unknown={}){await db.query('INSERT INTO crm_agent_events(id,workspace_id,kind,target_id,actor_id,details) VALUES($1,$2,$3,$4,$5,$6)',[randomUUID(),workspaceId,kind,targetId,actorId,JSON.stringify(details)]);}
export async function artifact(db:PoolClient,v:{workspaceId:string;agreementId?:string;identityId:string;kind:string;bytes:Uint8Array}){if(v.bytes.length>8_000_000)fail('Document exceeds the private storage limit.');const id=randomUUID();await db.query('INSERT INTO crm_agent_artifacts(id,workspace_id,agreement_id,identity_id,kind,ciphertext,digest,key_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[id,v.workspaceId,v.agreementId??null,v.identityId,v.kind,seal(v.bytes),digest(v.bytes),keyId()]);return id;}
export async function enqueueMail(db:PoolClient,workspaceId:string,identityId:string|null,dedupeKey:string,mail:{to:string;subject:string;text:string}){await db.query('INSERT INTO crm_agent_outbox(id,workspace_id,identity_id,dedupe_key,ciphertext,key_id) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(dedupe_key) DO NOTHING',[randomUUID(),workspaceId,identityId,dedupeKey,seal(Buffer.from(JSON.stringify(mail))),keyId()]);}
export function providerConfig(mode:Mode){
 const workspaceId=process.env.REVENUE_SHARE_WORKSPACE_ID??process.env.BILLING_STRIPE_WORKSPACE_ID;
 const accountId=process.env[`REVENUE_SHARE_${mode.toUpperCase()}_ACCOUNT_ID`]??(process.env.BILLING_STRIPE_MODE===mode?process.env.BILLING_STRIPE_ACCOUNT_ID:undefined);
 const billingKey=process.env[`REVENUE_SHARE_${mode.toUpperCase()}_BILLING_KEY`]??'';
 const payoutKey=process.env[`REVENUE_SHARE_${mode.toUpperCase()}_PAYOUT_KEY`]??'';
 return {workspaceId,accountId,billingKey,payoutKey,version:process.env.REVENUE_SHARE_MONEY_API_VERSION??'2026-11-18.endive'};
}
export function enabled(capability:'billing'|'posting'|'payouts'|'funding',mode:Mode){return process.env[`REVENUE_SHARE_${mode.toUpperCase()}_${capability.toUpperCase()}_ENABLED`]==='true';}
