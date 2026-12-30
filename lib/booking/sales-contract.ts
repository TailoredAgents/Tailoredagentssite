import { z } from 'zod';
import { normalizePhone } from '@/lib/sales/import';

const timezone = z
  .string()
  .max(64)
  .refine((value) => {
    if (!/^(UTC|[A-Za-z_]+\/[A-Za-z_0-9+\-/]+)$/.test(value)) return false;
    try {
      new Intl.DateTimeFormat('en', { timeZone: value });
      return true;
    } catch {
      return false;
    }
  }, 'Use an IANA time zone such as America/New_York.');
const host = z.enum(['alex', 'austin']);
export const requestKey = z.uuidv4();
export const availabilityInput = z.strictObject({ host, day: z.iso.date(), timezone });
export const assignment = z.strictObject({ leadId: z.uuid(), opportunityId: z.uuid().optional() });
const fields = {
  discoveryHost: z
    .enum(['austin', 'jeffrey'])
    .optional()
    .describe(
      'When the returned slot names a discoveryHost, agree to that exact host with Alex shadowing and copy it here. Keep host as alex.',
    ),
  slotId: z.uuid(),
  startsAt: z.iso.datetime(),
  timezone,
  name: z.string().trim().min(2).max(100),
  phone: z
    .string()
    .trim()
    .max(40)
    .refine((v) => !!normalizePhone(v)),
  consent: z.literal(true),
  idempotencyKey: requestKey,
};
export const assistantBooking = z.strictObject({ ...fields, host, ...assignment.shape });
export const publicBooking = z.strictObject({
  ...fields,
  host: z.literal('alex'),
  invite: z
    .string()
    .regex(/^[A-Za-z0-9_-]{43}$/)
    .optional(),
});
export const statusInput = z.strictObject({ idempotencyKey: requestKey });
export const eventInput = z.strictObject({
  after: z
    .string()
    .regex(/^(0|[1-9]\d{0,17})$/)
    .default('0'),
});
export const publicRequest = z.discriminatedUnion('operation', [
  publicBooking.extend({ operation: z.literal('book') }),
  availabilityInput.extend({
    host: z.literal('alex'),
    operation: z.literal('slots'),
    day: z.iso.date().optional(),
  }),
  statusInput.extend({ operation: z.literal('status') }),
]);
