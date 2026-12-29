import {z} from 'zod';

export const text=(max=2000)=>z.string().trim().min(2).max(max);
export const modeSchema=z.enum(['test','live']);
export type Mode=z.infer<typeof modeSchema>;
export const kinds=['external_referral','internal_commission','customer_service'] as const;
export const kindSchema=z.enum(kinds);
export type AgreementKind=z.infer<typeof kindSchema>;
export const cents=z.number().int().min(0).max(1_000_000_000);
export const programSettingsSchema=z.object({
 company:z.object({legalName:text(160),address:text(1000),jurisdiction:text(160),contactEmail:z.email()}),
 partnerRateBps:z.number().int().min(1).max(9999), recruiterRateBps:z.number().int().min(1).max(9999),
 partnerMonths:z.number().int().min(1).max(120), departureMonths:z.number().int().min(1).max(24),
 payoutDay:z.number().int().min(1).max(28),
}).strict().refine(v=>v.partnerRateBps+v.recruiterRateBps<=10000,'Combined shares cannot exceed revenue.');
export type ProgramSettings=z.infer<typeof programSettingsSchema>;
export const templateSchema=z.object({external_referral:text(30000),internal_commission:text(30000),customer_service:text(30000)}).strict();
export const programInput=z.object({requestId:z.uuid(),mode:modeSchema,settings:programSettingsSchema,templates:templateSchema});
export const identityInput=z.object({requestId:z.uuid(),kind:z.enum(['partner','recruiter','customer']),entityId:text(200),name:text(160),email:z.email().transform(s=>s.toLowerCase())});
export const agreementFieldsSchema=z.object({
 legalName:text(160),address:text(1000),signerName:text(160),signerTitle:text(160),effectiveOn:z.iso.date(),
 scope:text(12000),cancellation:text(4000),
 recurringCents:cents.default(0),setupCents:cents.default(0),interval:z.enum(['month','year']).default('month'),
 taxTreatment:z.enum(['not_taxable','automatic_tax']).default('not_taxable'),taxEvidence:text(2000),
}).strict();
export type AgreementFields=z.infer<typeof agreementFieldsSchema>;
export const agreementInput=z.object({requestId:z.uuid(),programId:z.uuid(),identityId:z.uuid(),representativeId:text(200),representativeLegalName:text(160).optional(),representativeTitle:text(160),kind:kindSchema,fields:agreementFieldsSchema});
export const typedSignatureSchema=z.object({name:text(160),digest:z.string().regex(/^[a-f0-9]{64}$/),consent:z.literal(true),image:z.string().max(180000).optional()});
export const recruitmentInput=z.object({requestId:z.uuid(),partnerAgreementId:z.uuid(),recruiterAgreementId:z.uuid()});
export const enrollmentInput=z.object({requestId:z.uuid(),recruitmentId:z.uuid(),customerAgreementId:z.uuid(),evidence:text(4000)});
export const departureInput=z.object({requestId:z.uuid(),identityId:z.uuid(),departedOn:z.iso.date(),reason:text(4000)});
export const controlInput=z.object({requestId:z.uuid(),mode:modeSchema,billingEnabled:z.boolean(),postingEnabled:z.boolean(),payoutsEnabled:z.boolean(),fundingEnabled:z.boolean(),financialAccount:z.string().regex(/^fa_[A-Za-z0-9_]+$/).or(z.literal('')),companyPayoutMethod:z.string().regex(/^[a-z]+_[A-Za-z0-9_]+$/).or(z.literal('')),feeReserveCents:cents,evidence:text(4000)});
export const SIGNING_CONSENT='I have reviewed this exact agreement, am authorized to sign for the named party, consent to electronic records and signatures, and intend this signature to bind that party. I can download and retain the completed agreement. I may decline electronic signing and request a paper copy.';
export const releasedInvitation=z.object({
 id:z.uuid(),mode:modeSchema,digest:typedSignatureSchema.shape.digest,recipient:z.email()
}).strict();
