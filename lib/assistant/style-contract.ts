export const choices = {
  length: ['Automatic', 'Short', 'Detailed'],
  tone: ['Automatic', 'Warm', 'Direct', 'Formal'],
  format: ['Automatic', 'Paragraphs', 'Bullets', 'Decision and next steps'],
} as const;
export type Style = { -readonly [K in keyof typeof choices]: (typeof choices)[K][number] };
export const defaults: Style = { length: 'Automatic', tone: 'Automatic', format: 'Automatic' };
export type StyleState = { revision: string | null; style: Style | null };
export function styleIntent(text: string) {
  const t = text
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, '');
  if (
    /^(?:please )?forget (?:that|my (?:reply |response )?style|my (?:reply |response )?preferences)$/.test(t)
  )
    return 'forget';
  if (
    /^(?:can you |please )?(?:ask the team to use this format|share this (?:style|format) with (?:the |my )?team)$/.test(
      t,
    )
  )
    return 'method';
  if (
    /^(?:what (?:is|are) my (?:saved )?(?:reply |response )?(?:style|preferences)|how do i like (?:your )?replies)$/.test(
      t,
    )
  )
    return 'recall';
  if (
    /\b(this time|just now|only for|for this|today|just this)\b/.test(t) ||
    !(/^(?:from now on|always|remember (?:that )?i prefer|i prefer)\b/.test(t) || t.endsWith('from now on'))
  )
    return;
  const changes: Partial<Style> = {};
  if (/\b(shorter|short|brief|concise)\b/.test(t)) changes.length = 'Short';
  if (/\b(longer|detailed|more detail)\b/.test(t)) changes.length = 'Detailed';
  if (/\b(warm|warmer|friendly|friendlier)\b/.test(t)) changes.tone = 'Warm';
  if (/\b(direct|straightforward)\b/.test(t)) changes.tone = 'Direct';
  if (/\bformal\b/.test(t)) changes.tone = 'Formal';
  if (/\b(bullets|bullet points)\b/.test(t)) changes.format = 'Bullets';
  if (/\bparagraphs\b/.test(t)) changes.format = 'Paragraphs';
  if (/\bdecision and next steps\b/.test(t)) changes.format = 'Decision and next steps';
  const rest = t
    .replace(
      /\b(from now on|always|remember|that|i|prefer|make|please|keep|give|use|me|it|them|your|my|be|and|in|the|a|shorter|short|brief|concise|longer|detailed|more detail|warm|warmer|friendly|friendlier|direct|straightforward|formal|bullets|bullet points|paragraphs|decision and next steps|replies|responses|answers|tone|format|style)\b/g,
      '',
    )
    .replace(/[\s,]+/g, '');
  if (
    !rest &&
    Object.keys(changes).length &&
    t.length < 110 &&
    !/\b(don't|not|never|except|unless|send|call|book|schedule|and then)\b/.test(t)
  )
    return changes;
}
export function methodText(s: Style) {
  return [
    s.length === 'Short'
      ? 'Lead with a short answer.'
      : s.length === 'Detailed'
        ? 'Give the reasoning and enough detail to act.'
        : 'Match the length to the question.',
    s.tone === 'Automatic' ? 'Use a conversational tone.' : 'Use a ' + s.tone.toLowerCase() + ' tone.',
    s.format === 'Decision and next steps'
      ? 'Start with the decision, then list open questions, owners and next steps.'
      : s.format === 'Automatic'
        ? 'Choose a clear structure.'
        : 'Use ' + s.format.toLowerCase() + '.',
    'Separate confirmed facts from open questions. Check live records before claiming an outcome.',
  ].join(' ');
}
