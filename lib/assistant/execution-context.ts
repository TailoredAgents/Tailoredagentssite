import 'server-only';
import {AsyncLocalStorage} from 'node:async_hooks';
// Only the authenticated MCP/action executor establishes this server-side context.
export const assistantExecution = new AsyncLocalStorage<{userId:string;sessionId:string|null;grantId:string;authority?:'session'|'background'|'sales_booking';direct?:boolean;reviewedEmailActionId?:string}>();
