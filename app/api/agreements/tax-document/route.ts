import {uploadTaxDocument} from '@/lib/revenue-share/signing';
import {requirePortal,sameOrigin,errorResponse} from '@/lib/revenue-share/http';
import {boundedBody} from '@/lib/billing/stripe';
export const runtime='nodejs';
export async function POST(request:Request){try{sameOrigin(request);const session=await requirePortal();const encoded=await boundedBody(request,11000000);const bytes=Buffer.from(encoded,'base64');return Response.json(await uploadTaxDocument(session,bytes));}catch(e){return errorResponse(e);}}
