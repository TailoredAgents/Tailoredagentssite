import { it, expect } from 'vitest';
import { correctionTarget, followUpTarget } from './brief-target';
import type { LeadBrief } from './chat-contract';
const first: LeadBrief = {
  id: 'one',
  leadId: 'lead',
  status: 'writing',
  sources: false,
  message: 'Prepare this',
  createdAt: '2026-12-27T14:00:00Z',
  label: 'Northline Freight · Casey',
  revised: false,
  citations: [],
};
const other = { ...first, id: 'two', label: 'Summit · Morgan' };
it('names a single active target or asks for a choice', () => {
  expect(correctionTarget('Actually, Dayton only.', [first])).toMatchObject({ replaces: 'one' });
  expect(correctionTarget('Actually, Dayton only.', [first, other])).toBe('choose');
  expect(correctionTarget('Back to Northline. Dayton only.', [first, other])).toMatchObject({ replaces: 'one' });
  expect(correctionTarget('Back to Northline. Dayton only.', [first, { ...other, label: 'Northline West' }])).toBe(
    'choose',
  );
  expect(correctionTarget('How is my calendar tomorrow?', [first])).toBeUndefined();
});
it('keeps a follow-up attached to the last accessible answer until the topic changes', () => {
  const done: LeadBrief = {
    ...first,
    status: 'completed',
    citations: [{ kind: 'Lead', quote: 'Two sites', date: '2026-12-26', url: '/dashboard/leads/lead' }],
  };
  expect(followUpTarget('Why did you pick Friday?', [done])).toMatchObject({ id: 'lead', replaces: undefined });
  expect(followUpTarget('The newer email says Thursday.', [done])).toMatchObject({ id: 'lead' });
  expect(followUpTarget('Why did you pick Friday?', [done], '2026-12-27T14:01:00Z')).toBeUndefined();
  expect(followUpTarget('Send him the latest.', [done])).toBeUndefined();
});
