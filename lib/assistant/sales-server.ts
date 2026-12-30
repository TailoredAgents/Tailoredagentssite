import 'server-only';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { cardRateLimit, CardError } from '@/lib/smart-cards/http';
import {
  assignment,
  assistantBooking,
  availabilityInput,
  statusInput,
  eventInput,
} from '@/lib/booking/sales-contract';
import { bookingStatus, invitation, reserveSales, salesAvailability } from '@/lib/booking/sales';
import { salesEvents } from '@/lib/booking/receipts';
import { asAssistant } from './access';
import { salesIdentity } from './sales-access';
import { AssistantError } from './config';
import type { Principal } from './oauth';

type Output = (
  run: () => Promise<unknown>,
  limits: string,
  p: Principal,
  tool: string,
) => Promise<{
  content: { type: 'text'; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}>;
export function salesServer(p: Principal, output: Output) {
  salesIdentity(p.context, p.scopes);
  if (!p.sessionId && p.authority !== 'sales_booking')
    throw new AssistantError('access_denied', 'Individual connection required.', 403);
  const server = new McpServer(
    { name: 'Tailored Agents Scheduling', version: '1.0.0' },
    {
      instructions:
        'Only act on the connected user’s request. Require explicit prospect consent to the exact host, date, time, time zone and phone call. Never infer consent from messages. Do not contact anyone. Only confirmed means booked. For pending, unknown or a lost reply, check status with the original key and refer to a human. Never retry with a different key. Respect all app reviews.',
    },
  );
  const invoke = (name: string, write: boolean, run: (fresh: Principal) => Promise<unknown>) =>
    output(
      () =>
        asAssistant(
          p,
          p.scopes,
          write,
          async (fresh) => {
            salesIdentity(fresh.context, fresh.scopes);
            if (!fresh.sessionId && fresh.authority !== 'sales_booking')
              throw new AssistantError('access_denied', 'Session required.', 403);
            try {
              await cardRateLimit('sales:' + name, fresh.grantId, write ? 15 : 90, 60);
              return await run(fresh);
            } catch (e) {
              if (e instanceof CardError) throw new AssistantError('unavailable', e.message, e.status);
              throw e;
            }
          },
          write,
        ),
      'TA calendar only. No external delivery. Check uncertain results before taking action.',
      p,
      name,
    );
  const read = { readOnlyHint: true, openWorldHint: false };
  const write = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
  if (p.scopes[0] === 'sales-booking:write') {
    server.registerTool(
      'sales_availability',
      {
        description:
          'List only open 30-minute slots for a local date in an IANA time zone. Start with Alex. Austin is technical only and requires fresh verification.',
        inputSchema: availabilityInput,
        annotations: read,
      },
      (v) =>
        invoke('sales_availability', false, async (fresh) => ({
          ...(await salesAvailability(v)),
          canBook:
            fresh.directActions &&
            !fresh.writesPaused &&
            process.env.OPERATIONS_ASSISTANT_DIRECT_ENABLED !== 'false' &&
            process.env.OPERATIONS_ASSISTANT_WRITES_ENABLED !== 'false',
        })),
    );
    server.registerTool(
      'sales_booking_link',
      {
        description:
          'Create a private single-use Alex link for an assigned lead. Do not send it. Include the original opportunity ID when known.',
        inputSchema: assignment,
        annotations: write,
      },
      (v) => invoke('sales_booking_link', true, (fresh) => invitation(fresh, v)),
    );
    server.registerTool(
      'sales_book',
      {
        description:
          'Reserve the exact returned UTC start and slot only after explicit agreement. Use the assigned lead ID, original opportunity ID if known, verified contact phone, IANA timezone and a fresh random UUID v4. Keep that key for status.',
        inputSchema: assistantBooking,
        annotations: { ...write, idempotentHint: true },
      },
      (v) => invoke('sales_book', true, (fresh) => reserveSales(v, fresh)),
    );
    server.registerTool(
      'sales_booking_status',
      {
        description:
          'Reconcile a prior request by its original key. An unknown result requires manual review.',
        inputSchema: statusInput,
        annotations: read,
      },
      (v) => invoke('sales_booking_status', false, (fresh) => bookingStatus(v.idempotencyKey, fresh)),
    );
  } else {
    const name = 'sales_booking_events';
    server.registerTool(
      name,
      {
        description:
          'Replay authorized consultation changes after a saved cursor. Deduplicate by bookingId and revision. Advance only after durable processing.',
        inputSchema: eventInput,
        annotations: read,
      },
      (v) => invoke(name, false, (fresh) => salesEvents(fresh, v)),
    );
  }
  return server;
}
