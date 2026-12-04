import 'server-only';
import {cookies} from 'next/headers';
import {SalesAccessError} from '@/lib/sales/data';
import {origin,fail} from './core';
import {portalSession} from './signing';
export const portalCookie='ta_recipient_session';
export async function currentPortal(){return portalSession((await cookies()).get(portalCookie)?.value);}
export async function requirePortal(){const s=await currentPortal();if(!s)fail('Verify your email to continue.');return s;}
export function sameOrigin(request:Request){if(request.headers.get('origin')!==origin())fail('Open this form from the Tailored Agents website.');}
export async function setPortalCookie(value:string){(await cookies()).set(portalCookie,value,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:8*3600});}
export function errorResponse(error:unknown){return Response.json({error:error instanceof SalesAccessError?error.message:'This action could not be completed. Refresh or contact the team.'},{status:400,headers:{'Cache-Control':'private, no-store'}});}
