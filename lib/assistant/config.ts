import {resolveDashboardConfiguration} from '@/lib/dashboard/config';

export const workScope='sales-work:write';
export const scopeLabels = {
 'sales-work:write':'Work on sales leads, pipeline, team handoffs, follow-ups, drafts and agreed meetings',
 'sales-booking:write':'Book exact agreed calls for Alex’s assigned leads and check their receipts',
 'sales-events:read':'Read only sales booking outcomes for Alex’s assigned opportunities',
 'agreements:read': 'Read private agreement text, signers and delivery status with Finance access',
 'agreements:write': 'Create unsigned agreements and link confirmed signing contacts in Finance',
 'agreements:send': 'Send only exact invitations you personally signed and released in Finance',
 'operations:read': 'Read business records, calendar, reporting and integration status',
 'operations:write': 'Change business records, tasks, calendar and supported settings',
 'conversations:read': 'Read permitted customer conversations and call history',
 'meetings:read': 'Read your private meetings and meetings explicitly shared with your team',
 'conversations:send': 'Send text messages (standard messaging charges apply)',
 'mail:send': 'Prepare email sends for your review',
 'voice:send': 'Connect calls to your saved employee phone (calling charges apply)',
 'research:use': 'Search the web and run sandboxed analysis within the assistant allowance',
 'routines:write': 'Schedule and manage recurring assistant work',
 'routines:read': 'Read your private recurring assistant work',
 'memory:read': 'Read your private saved memories and search your past assistant chats',
 'memory:write': 'Save, correct and forget your private memories',
 'personal:read': 'Read your private goals',
 'personal:write': 'Change your private goals',
} as const;
export type AssistantScope = keyof typeof scopeLabels;
export const isWriteScope=(scope:string)=>scope.endsWith(':write')||scope.endsWith(':send');
export const scopes = Object.keys(scopeLabels) as AssistantScope[];
export const isSalesScope=(s:string)=>[workScope,'sales-booking:write','sales-events:read'].includes(s);
export function supportedScopes(){
 return scopes.filter(s=>s===workScope?false:s==='sales-booking:write'?process.env.TA_SALES_BOOKING_MCP==='true'
 :s==='sales-events:read'?process.env.TA_SALES_EVENTS_MCP==='true'
 :true);
}
export class AssistantError extends Error {
 constructor(public code:string,message:string,public status=400){super(message);}
}
export class AssistantOutcomeError extends Error {
 constructor(public outcome:'failed'|'outcome_unknown',public result:unknown){super('Check the saved message status before taking further action.');}
}
export function assistantOrigin(){
 const url=new URL(resolveDashboardConfiguration().baseUrl);
 if(url.username||url.password||url.search||url.hash||url.pathname!=='/'||
  (url.protocol!=='https:' && !(process.env.NODE_ENV!=='production' && ['localhost','127.0.0.1'].includes(url.hostname))))
  throw new AssistantError('unavailable','Assistant origin is not configured.',503);
 return url.origin;
}
export const salesResource=()=>assistantOrigin()+'/api/mcp/sales';
export const resourceUri=()=>`${assistantOrigin()}/api/mcp/operations`;
export function parseScopes(value:string|undefined){
 const requested=value===undefined?['operations:read']:value.split(/\s+/).filter(Boolean);
 if(!requested.length||requested.some(s=>!supportedScopes().includes(s as AssistantScope)))throw new AssistantError('invalid_scope','Choose supported Operations permissions.');
 if(requested.some(isSalesScope)&&requested.length!==1)throw new AssistantError('invalid_scope','Request one dedicated scheduling permission per connection.');
 return [...new Set(requested)] as AssistantScope[];
}
export function validRedirect(value:string){
 // eslint-disable-next-line no-control-regex -- Reject control characters in callback URLs.
 try{const u=new URL(value);return !/[\u0000-\u0020\u007f]/.test(value)&&!u.username&&!u.password&&!value.includes('#')&&
  (u.protocol==='https:' || (u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)));}catch{return false;}
}
export const privateHeaders={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
export const json=(value:unknown,status=200)=>Response.json(value,{status,headers:privateHeaders});
export function failure(error:unknown){return error instanceof AssistantError?json({error:error.code,error_description:error.message},error.status):json({error:'temporarily_unavailable',error_description:'Operations is temporarily unavailable. Try again later.'},503);}
