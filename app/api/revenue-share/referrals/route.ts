import {boundedBody} from '@/lib/billing/stripe';
import {submitReferralIntake} from '@/lib/revenue-share/referrals';
import {sameOrigin,errorResponse} from '@/lib/revenue-share/http';
export async function POST(request:Request){try{sameOrigin(request);return Response.json(await submitReferralIntake(JSON.parse(await boundedBody(request,12000)),request.headers.get('x-forwarded-for')?.split(',')[0]??'unknown'));}catch(e){return errorResponse(e);}}
