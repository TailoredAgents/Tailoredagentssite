import { z } from 'zod';
import { handoffSchema } from '@/lib/relationships/contract';

export const teamRequest = handoffSchema
  .omit({ kind: true, id: true })
  .extend({
    operation: z.literal('teamHandoff'),
    threadId: z.uuid(),
    briefId: z.uuid(),
    audience: z.literal('crm_team'),
  })
  .strict();
export type Teammate = { id: string; name: string; email: string };
export type HandoffUpdate = {
  actionId: string;
  turnId: string | null;
  briefId: string | null;
  createdAt: string;
  status: 'review' | 'declined' | 'expired' | 'unavailable' | 'pending' | 'accepted' | 'completed' | 'cancelled';
  recipient: string;
  summary: string;
  dueAt: string;
  url: string;
  outcome?: string;
  eventId?: string;
};
export type WorkHandoff = {
  id: string;
  direction: 'incoming' | 'outgoing';
  status: string;
  person: string;
  summary: string;
  relationship: string;
  dueAt: string;
  url: string;
  threadId?: string;
  outcome?: string;
};
