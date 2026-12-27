import { z } from 'zod';

const version = { briefId: z.uuid(), id: z.uuid() };
export const workCommand = z.discriminatedUnion('operation', [
  z
    .object({
      ...version,
      operation: z.literal('prepare'),
      sourceId: z.uuid(),
      previous: z.uuid().nullable(),
      instruction: z.string().trim().min(2).max(2000),
    })
    .strict(),
  z.object({ ...version, operation: z.literal('save'), hash: z.string().length(64) }).strict(),
  z.object({ ...version, operation: z.literal('stop') }).strict(),
  z.object({ ...version, operation: z.literal('review') }).strict(),
]);
export type WorkCommand = z.infer<typeof workCommand>;
export const contentSchema = z
  .object({
    title: z.string().trim().min(1).max(90),
    brief: z.string().trim().min(8).max(1650),
    reply: z.string().trim().min(4).max(4000),
    references: z
      .array(
        z.object({ index: z.number().int().nonnegative(), quote: z.string().trim().min(4).max(130) }).strict(),
      )
      .min(1)
      .max(3),
  })
  .strict();
export type WorkProposal = z.infer<typeof contentSchema> & {
  to: string;
  subject: string;
  mailboxId: string;
  threadId: string;
  replyToMessageId: string;
  links: string[];
};
export type WorkVersion = {
  id: string;
  version: number;
  sourceId: string;
  state: 'writing' | 'prepared' | 'partial' | 'saved' | 'stopped' | 'failed';
  instruction: string;
  proposal?: WorkProposal;
  hash?: string;
  fileId?: string;
  current: boolean;
  review?: string;
  issues?: string[];
  reviewCost?: number;
  reserved?: boolean;
  fileOK?: boolean;
  draftOK?: boolean;
};
export type WorkView = {
  sources: { id: string; label: string }[];
  versions: WorkVersion[];
  reviewEnabled: boolean;
  enabled: boolean;
};
export const questionCommand = z.discriminatedUnion('operation', [
  z
    .object({
      operation: z.literal('ask'),
      id: z.uuid(),
      recipient: z.string().min(1).max(200),
      question: z.string().trim().min(1).max(2000),
      file: z
        .object({ id: z.uuid(), revision: z.number().int().positive(), hash: z.string().length(64) })
        .strict()
        .optional(),
    })
    .strict(),
  z
    .object({
      operation: z.literal('reply'),
      id: z.uuid(),
      questionId: z.uuid(),
      answer: z.string().trim().min(1).max(2000),
    })
    .strict(),
  z.object({ operation: z.literal('revoke'), id: z.uuid() }).strict(),
]);
export type QuestionCommand = z.infer<typeof questionCommand>;
export type PrivateQuestion = {
  id: string;
  author: boolean;
  person: string;
  question: string;
  incoming: boolean;
  file?: { name: string; revision: number; preview: boolean };
  answers: { id: string; mine: boolean; text: string }[];
};
export type QuestionList = { enabled: boolean; items: PrivateQuestion[] };
