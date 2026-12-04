import {cookies} from 'next/headers';
import {z} from 'zod';
import {boundedBody} from '@/lib/billing/stripe';
import {getDatabasePool} from '@/lib/dashboard/db';
import {requestCode,verifyCode,signAgreement,declineAgreement,signingDocument} from '@/lib/revenue-share/signing';
import {sameOrigin,requirePortal,setPortalCookie,portalCookie,errorResponse} from '@/lib/revenue-share/http';
import {portalData,switchPortalIdentity,continueToPortal} from '@/lib/revenue-share/portal';
import {digest,fail} from '@/lib/revenue-share/core';
import {startCheckout,customerBillingPortal,recipientOnboarding,refreshPayee} from '@/lib/revenue-share/onboarding';
import {deliverAgreementMail} from '@/lib/revenue-share/worker';
export const runtime='nodejs';
export async function GET(request:Request){try{const s=await requirePortal(),id=new URL(request.url).searchParams.get('agreement');return Response.json(id?await signingDocument(s,id):await portalData(s),{headers:{'Cache-Control':'private, no-store'}});}catch(e){return errorResponse(e);}}
export async function POST(request:Request){try{sameOrigin(request);const v=JSON.parse(await boundedBody(request,250000));let result:unknown={saved:true};
 switch(v.action){
  case 'request_code':{const challenge=await requestCode({invite:v.invite,email:v.email,identityId:v.identityId},request.headers.get('x-forwarded-for')?.split(',')[0]??'unknown');result=challenge;if(process.env.REVENUE_SHARE_EMAIL_ENABLED==='true')await deliverAgreementMail(fetch,`verification:${challenge.challengeId}`);break;}
  case 'verify_code':await setPortalCookie(await verifyCode(v.challengeId,v.code));break;
  case 'sign':result=await signAgreement(await requirePortal(),v.id,v.signature);break;
  case 'decline':await declineAgreement(await requirePortal(),v.id);break;
  case 'continue_portal':await setPortalCookie(await continueToPortal(await requirePortal()));break;
  case 'switch_identity':await setPortalCookie(await switchPortalIdentity(await requirePortal(),z.uuid().parse(v.id)));break;
  case 'billing_portal':result={url:await customerBillingPortal(await requirePortal(),v.id)};break;
  case 'checkout':result={url:await startCheckout(await requirePortal(),v.id)};break;
  case 'recipient_setup':result={url:await recipientOnboarding(await requirePortal(),z.enum(['test','live']).parse(v.mode),z.enum(['individual','company']).parse(v.entityType))};break;
  case 'refresh_payee':{const s=await requirePortal();if(s.agreementId)fail('Sign in to the private portal.');const payees=(await getDatabasePool().query('SELECT id FROM crm_agent_payees WHERE identity_id=$1 AND stripe_recipient IS NOT NULL',[s.identityId])).rows;for(const p of payees)await refreshPayee(p.id);break;}
  case 'logout':{const raw=(await cookies()).get(portalCookie)?.value;if(raw)await getDatabasePool().query('DELETE FROM crm_agent_sessions WHERE token_hash=$1',[digest(raw)]);(await cookies()).delete(portalCookie);break;}
  default:fail('Choose a supported portal action.');
 }
 return Response.json(result,{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){return errorResponse(e);}}
