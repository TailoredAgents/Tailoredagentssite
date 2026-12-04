import 'server-only';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {STRIPE_VERSION} from '@/lib/billing/config';
import {boundedBody} from '@/lib/billing/stripe';
import {getDatabasePool} from '@/lib/dashboard/db';
import type {Mode} from './contract';
import {canonical,digest,fail,providerConfig,transaction,lock} from './core';

export class ProviderError extends Error{constructor(readonly code:string,readonly uncertain=false){super(code);}}
export type StripeObject=Record<string,any>;
export class AgentStripe {
 constructor(readonly mode:Mode,readonly rail:'billing'|'payout',private transport:typeof fetch=fetch){}
 async request(method:'GET'|'POST',path:string,input:Record<string,unknown>={},idempotencyKey?:string,context?:string):Promise<StripeObject>{
  if(!/^\/v[12]\/[a-z0-9_/?=&.[\]-]+$/i.test(path))throw new ProviderError('INVALID_PROVIDER_PATH');
  const cfg=providerConfig(this.mode),key=this.rail==='billing'?cfg.billingKey:cfg.payoutKey;
  if(!new RegExp(`^${this.mode==='live'?'rk':'(?:sk|rk)'}_${this.mode}_[A-Za-z0-9]+$`).test(key))throw new ProviderError('PROVIDER_KEY_NOT_CONFIGURED');
  const headers:Record<string,string>={Authorization:`Bearer ${key}`,'Stripe-Version':path.startsWith('/v2/')?cfg.version:STRIPE_VERSION};
  if(context){if(!/^acct_[A-Za-z0-9]+$/.test(context))throw new ProviderError('INVALID_RECIPIENT_CONTEXT');headers['Stripe-Context']=context;}
  const url=new URL(path,'https://api.stripe.com');let body:string|undefined;
  if(method==='GET'){for(const [k,v] of Object.entries(input)){if(Array.isArray(v))v.forEach((x,index)=>url.searchParams.append(`${k}[${index}]`,String(x)));else url.searchParams.set(k,String(v));}}
  else {if(!idempotencyKey)throw new ProviderError('IDEMPOTENCY_REQUIRED');headers['Idempotency-Key']=idempotencyKey;if(path.startsWith('/v2/')){headers['Content-Type']='application/json';body=JSON.stringify(input);}else{headers['Content-Type']='application/x-www-form-urlencoded';body=new URLSearchParams(input as Record<string,string>).toString();}}
  let response:Response;try{response=await this.transport(url,{method,headers,body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(20000)});}catch{throw new ProviderError('NETWORK_OUTCOME_UNKNOWN',method==='POST');}
  const raw=await boundedBody(response,2_000_000);let value:StripeObject;try{value=JSON.parse(raw);}catch{throw new ProviderError('INVALID_PROVIDER_RESPONSE',method==='POST');}
  if(!response.ok)throw new ProviderError(response.status===401||response.status===403?'PROVIDER_ACCESS_OR_APPROVAL_REQUIRED':response.status===429?'PROVIDER_RATE_LIMIT':response.status>=500?'PROVIDER_OUTCOME_UNKNOWN':'PROVIDER_REJECTED'+(typeof value.error?.code==='string'&&/^[a-z_]{1,100}$/.test(value.error.code)?':'+value.error.code:typeof value.error?.param==='string'&&/^[a-z_[\]]{1,100}$/.test(value.error.param)?':'+value.error.param:''),method==='POST'&&(response.status>=500||response.status===409));
  if(value.livemode!==undefined&&value.livemode!==(this.mode==='live'))throw new ProviderError('PROVIDER_MODE_MISMATCH',method==='POST');return value;
 }
 async verify(){const cfg=providerConfig(this.mode),a=await this.request('GET','/v1/account');if(a.id!==cfg.accountId)throw new ProviderError('PROVIDER_ACCOUNT_MISMATCH');}
 async all(path:string,params:Record<string,unknown>={}){const rows:StripeObject[]=[];let cursor:string|undefined;for(let page=0;page<10;page++){const v=await this.request('GET',path,{...params,limit:100,...(cursor?{starting_after:cursor}:{})});if(!Array.isArray(v.data))throw new ProviderError('INVALID_PROVIDER_LIST');rows.push(...v.data);if(v.has_more===false)return rows;if(v.has_more!==true||!v.data.length)throw new ProviderError('PROVIDER_LIST_INCOMPLETE');cursor=v.data.at(-1).id;}throw new ProviderError('PROVIDER_LIST_LIMIT');}
}
export async function providerOperation(v:{workspaceId:string;mode:Mode;kind:string;key:string;input:Record<string,unknown>},run:(key:string)=>Promise<StripeObject>){
 const op=await transaction(async db=>{await lock(db,`operation:${v.key}`);const old=(await db.query('SELECT * FROM crm_agent_provider_operations WHERE dedupe_key=$1 FOR UPDATE',[v.key])).rows[0];
  if(old){if(old.workspace_id!==v.workspaceId||old.mode!==v.mode||digest(canonical(old.input))!==digest(canonical(v.input)))fail('This operation was already prepared with different details.');
   if(old.status==='succeeded')return {cached:old.result,id:old.id};if(old.status==='failed')throw new ProviderError(old.last_error??'PROVIDER_REJECTED');
   if(old.lease_until&&old.lease_until>new Date())throw new ProviderError('OPERATION_IN_PROGRESS');
   // Stripe can prune old idempotency keys. An unknown old request requires reconciliation.
   if(Date.now()-old.created_at.getTime()>23*3600000)throw new ProviderError('OLD_UNKNOWN_OPERATION_REQUIRES_RECONCILIATION',true);
   await db.query("UPDATE crm_agent_provider_operations SET status='running',lease_until=now()+interval '90 seconds',attempts=attempts+1,updated_at=now() WHERE id=$1",[old.id]);return {id:old.id};
  }
  const id=randomUUID();await db.query("INSERT INTO crm_agent_provider_operations(id,workspace_id,mode,kind,dedupe_key,input,status,lease_until,attempts) VALUES($1,$2,$3,$4,$5,$6,'running',now()+interval '90 seconds',1)",[id,v.workspaceId,v.mode,v.kind,v.key,v.input]);return {id};
 });if('cached'in op)return {id:op.id,result:op.cached as StripeObject};
 try{const result=await run(`ta-agent:${op.id}`);await getDatabasePool().query("UPDATE crm_agent_provider_operations SET status='succeeded',provider_id=$2,result=$3,lease_until=NULL,last_error=NULL,updated_at=now() WHERE id=$1",[op.id,result.id??null,result]);return {id:op.id,result};}
 catch(e){const error=e instanceof ProviderError?e:new ProviderError('OUTCOME_REQUIRES_REVIEW',true);await getDatabasePool().query('UPDATE crm_agent_provider_operations SET status=$2,last_error=$3,lease_until=NULL,updated_at=now() WHERE id=$1',[op.id,error.uncertain?'uncertain':error.code==='PROVIDER_RATE_LIMIT'?'pending':'failed',error.code]);throw error;}
}
export function safeStripeUrl(value:unknown){const url=new URL(z.string().parse(value));if(url.protocol!=='https:'||url.username||url.password||url.port&&url.port!=='443'||!['checkout.stripe.com','connect.stripe.com','accounts.stripe.com','billing.stripe.com'].includes(url.hostname))throw new ProviderError('INVALID_PROVIDER_REDIRECT');return url.href;}
