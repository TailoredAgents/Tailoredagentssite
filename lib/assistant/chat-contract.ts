import {teamRequest,type HandoffUpdate} from './team-contract';
import {z} from 'zod';
import {DEFAULT_PROFILE,modelCost,modelReservation} from './model-policy';
import type {RoutineSummary} from './routine-contract';
import {assignmentControlSchema,workCostSchema,type WorkStep} from './assignment-contract';

export const briefRequest=z.object({threadId:z.uuid(),requestId:z.uuid(),leadId:z.uuid(),sources:z.boolean(),message:z.string().trim().min(1).max(8000),replaces:z.uuid().optional()}).strict();
export type BriefRequest=z.infer<typeof briefRequest>;
export type LeadChoice={id:string;label:string};
export type BriefCitation={kind:'Lead'|'Call'|'Email';quote:string;url:string;date:string};
export type LeadBrief={id:string;leadId:string;label:string;message:string;sources:boolean;status:'queued'|'reading'|'writing'|'completed'|'stopped'|'failed'|'unknown';answer?:string;citations:BriefCitation[];createdAt:string;revised:boolean;original?:string};
export const briefActive=(b:LeadBrief)=>['queued','reading','writing'].includes(b.status);
export const chatRequestSchema=z.discriminatedUnion('operation',[
 z.object({operation:z.literal('connectIfMissing')}).strict(),
 teamRequest,
 briefRequest.extend({operation:z.literal('brief')}),
 z.object({operation:z.literal('stopBrief'),threadId:z.uuid(),requestId:z.uuid()}).strict(),
 z.object({operation:z.literal('connect'),mode:z.enum(['read','review','direct']),conversations:z.boolean(),background:z.boolean().default(false),meetings:z.boolean().default(false),research:z.boolean().default(false),sms:z.boolean().default(false),email:z.boolean().default(false),calls:z.boolean().default(false),routines:z.boolean().default(false),notificationNumberId:z.union([z.uuid(),z.literal('')]).default('')}).strict(),
 z.object({operation:z.literal('responsibility'),threadId:z.uuid(),revision:z.number().int().positive(),action:z.enum(['paused','cancelled','reauthorize'])}).strict(),
 z.object({operation:z.literal('forget'),id:z.uuid(),revision:z.number().int().positive()}).strict(),
 z.object({operation:z.literal('routine'),id:z.uuid(),revision:z.number().int().positive(),enabled:z.boolean()}).strict(),
 z.object({operation:z.literal('budget'),dollars:z.number().int().min(0).max(1000),uncapped:z.boolean().default(false)}).strict(),
 z.object({operation:z.literal('voice'),threadId:z.uuid(),requestId:z.uuid(),message:z.string().trim().min(1).max(2000)}).strict(),
 z.object({operation:z.literal('voiceAgent'),threadId:z.uuid(),requestId:z.uuid(),message:z.string().trim().min(1).max(2000)}).strict(),
 z.object({operation:z.literal('send'),meetingId:z.uuid().optional(),analysisParent:z.uuid().nullable().optional(),redirect:z.boolean().optional(),threadId:z.uuid(),requestId:z.uuid(),message:z.string().trim().min(1).max(8000),maxCostDollars:workCostSchema.optional(),fileIds:z.array(z.uuid()).max(5).default([])}).strict(),
 assignmentControlSchema,
 z.object({operation:z.literal('stop'),threadId:z.uuid(),requestId:z.uuid()}).strict(),
]);
export type ChatActivity={label:string;status:string;reviewUrl?:string};
export type ChatTurn={prospectStatus?:string;commitments?:{label:string;status:'open'|'done'|'cancelled'}[];automatic?:boolean;checkTime?:{asOf:string;deadline:string;timezone:string};id:string;managed?:boolean|null;analysis?:boolean|null;citations?:{id:string;quote:string;kind?:'opportunity'|'service'|'statement'|'receipt'|'availability'|'booking'|'teammate'|'handoff'|'lead'|'email'|'previous'|'calendar'}[];privateWork?:{file?:{id:string;name:string;hash:string};reply?:{id:string;updatedAt:string;subject:string;to:string;text:string;current:boolean;url:string}};meetingEvidence?:{id:string;partial:boolean;quotes:string[]};waiting_action_id?:string|null;file_ids?:string[];user_message:string;assistant_message:string;status:'queued'|'running'|'waiting'|'waiting_input'|'paused'|'blocked'|'outcome_unknown'|'completed'|'failed'|'interrupted';activity:ChatActivity[];created_at:string;work_plan?:WorkStep[];employee_replies?:{text:string;createdAt:string}[];budget_managed?:boolean;max_cost_micros?:string;used_micros?:string;blocked_reason?:string|null};
export type ChatCapabilities={background?:boolean;meetings?:boolean;research:boolean;sms:boolean;email:boolean;calls:boolean;routines:boolean;notificationNumberId:string};
export type ChatState={voiceConversation?:boolean;voiceAgent?:boolean;handoffs?:HandoffUpdate[];teamEnabled?:boolean;briefs?:LeadBrief[];briefsEnabled?:boolean;responsibility?:{canReauthorize?:boolean;revision:number;state:'checking'|'waiting'|'paused'|'cancelled'|'completed'|'blocked';timezone:string;deadline:string|null;inconclusive:boolean};analysisContext?:{reviewReplies?:boolean;prospects?:boolean;redirect?:boolean;style?:boolean;followUp?:boolean;privateWork?:boolean;meetingId:string;parent:string|null};meetingPilot?:{id:string;title:string};threads:{id:string;title:string;follow_up?:string|null}[];hasMore:boolean;turns:ChatTurn[];historyLimited:boolean;connection:({mode:string;paused:boolean;conversations:boolean;expiresAt?:string}&ChatCapabilities)|null;backgroundAvailable?:boolean;dictationAvailable?:boolean;configured:boolean;uncapped?:boolean;modelUsage?:{model:string;requests:number;completed:number;estimated:number;reserved:number}[];monthlyLimit:number;monthlyUsed:number;canManageBudget:boolean;viewer:boolean;numbers:{id:string;phone:string}[];memories:{id:string;title:string;body:string;revision:number}[];routines:RoutineSummary[];notifications:{id:string;phone:string;status:string;result:unknown}[]};
export const CHAT_MODEL='gpt-6.1-sol';
export const CHAT_MAX_OUTPUT=3000;
export const CHAT_MAX_INPUT_BYTES=100000;
// Compatibility helpers for callers that explicitly use the default profile.
export function chatReservation(bytes:number){return modelReservation(DEFAULT_PROFILE,bytes);}
export function chatUsageCost(input:number,output:number){return modelCost(DEFAULT_PROFILE,input,output);}
