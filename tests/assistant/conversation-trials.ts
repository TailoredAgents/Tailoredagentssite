// Shared scripted provider inputs. These are regression cases, never quality ratings.
export const dialogues = [
  {
    id: 'C02',
    message: 'I’m thinking out loud. Should we even pitch both sites?',
    reply: 'I’d start with Dayton. The second site is still an open question.',
  },
  {
    id: 'C03',
    draft: true,
    message: 'Draft the reply. Actually, just give me two opening lines here.',
    reply: 'Thanks for confirming the first site.\nCould we walk through the Dayton setup together?',
  },
  { id: 'C04', message: 'What is on my calendar tomorrow?', reply: 'Your discovery call is at 10 a.m. Eastern.' },
  {
    id: 'C05',
    message: 'I have two drafts for different companies. Send him the latest.',
    reply: 'Which company’s draft do you mean?',
    clarify: true,
  },
  {
    id: 'C06a',
    message: 'Why did you choose Friday?',
    reply: 'Friday was a suggestion based on the call. It wasn’t confirmed.',
  },
  {
    id: 'C06b',
    message: 'The newer email says Thursday. Can you check again?',
    reply: 'The later email confirms Thursday. I’d use Thursday.',
  },
];

export function scoreScriptedTurn(
  path: string,
  trial: (typeof dialogues)[number],
  start: number,
  first: number,
  answer: string,
  controls = { interruptions: 0, corrections: 0 },
) {
  if (!answer.trim()) throw Error('Missing response');
  return {
    id: trial.id,
    path,
    scripted: true,
    firstUsefulMs: Math.round(first - start),
    completedMs: Math.round(performance.now() - start),
    unnecessaryQuestion: Number(
      !trial.clarify && !(trial.draft && answer === trial.reply) && /\?\s*$/.test(answer),
    ),
    ...controls,
  };
}
