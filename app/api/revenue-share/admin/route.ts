import {z} from 'zod';
import {requireDashboardContext} from '@/lib/dashboard/data';
import {boundedBody} from '@/lib/billing/stripe';
import {commercialWorkspace} from '@/lib/commercial/service';
import {agentWorkspace,saveProgram,approveProgram,saveIdentity,createAgreement,linkRecruitment,enrollCustomer,recordDeparture,saveControls,taxReview,finance} from '@/lib/revenue-share/service';
import {releasedAgreement,signAndSend,resendAgreement,voidAgreement,recordPaperAgreement} from '@/lib/revenue-share/signing';
import {requestAgentRefresh,deliverAgreementInvitation} from '@/lib/revenue-share/worker';
import {sameOrigin,errorResponse} from '@/lib/revenue-share/http';
import {fail} from '@/lib/revenue-share/core';
import {retryPayout} from '@/lib/revenue-share/payouts';
import {reviewReferralIntake} from '@/lib/revenue-share/referrals';
export const runtime='nodejs';
export async function GET(){try{const c=await requireDashboardContext();return Response.json({...(await agentWorkspace(c)),choices:await commercialWorkspace(c),currentUserId:c.user.id},{headers:{'Cache-Control':'private, no-store'}});}catch(e){return errorResponse(e);}}
export async function POST(request:Request){try{sameOrigin(request);const c=await requireDashboardContext(),v=JSON.parse(await boundedBody(request,11000000));let result:unknown={saved:true};
 switch(v.action){case 'retry_payout':result=await retryPayout(c,v.input);break;case 'review_referral':await reviewReferralIntake(c,v.input);break;case 'program':result=await saveProgram(c,v.input);break;case 'approve_program':await approveProgram(c,v.input);break;case 'identity':result=await saveIdentity(c,v.input);break;case 'agreement':result=await createAgreement(c,v.input);break;case 'sign_send':result=await signAndSend(c,v.id,v.input);if(!(result as {held?:boolean}).held)await deliverAgreementInvitation(c.workspace.id,v.id);break;case 'send_released':{const issued=await releasedAgreement(c,v.input,true);await deliverAgreementInvitation(c.workspace.id,issued.id);break;}case 'resend':await resendAgreement(c,v.id);await deliverAgreementInvitation(c.workspace.id,v.id);break;case 'void':await voidAgreement(c,v.id);break;case 'paper':await recordPaperAgreement(c,v.id,Buffer.from(z.string().max(10800000).parse(v.content),'base64'),v.evidence);break;case 'recruitment':result=await linkRecruitment(c,v.input);break;case 'enrollment':result=await enrollCustomer(c,v.input);break;case 'departure':result=await recordDeparture(c,v.input);break;case 'controls':await saveControls(c,v.input);break;case 'tax_review':await taxReview(c,v.input);break;case 'refresh':await finance(c,true,async()=>requestAgentRefresh(c.workspace.id,z.enum(['test','live']).parse(v.mode)));break;default:fail('Choose a supported agreement action.');}
 return Response.json(result,{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){if(e instanceof z.ZodError)return Response.json({error:e.issues.slice(0,3).map(i=>i.path.join('.')+': '+i.message).join(' ')},{status:400});return errorResponse(e);}}
