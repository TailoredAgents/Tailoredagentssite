import { briefActive, type LeadBrief, type LeadChoice } from './chat-contract';

export type Selection = LeadChoice & { sources: boolean; replaces?: string };

export function targetFor(b: LeadBrief): Selection {
  return { id: b.leadId, label: b.label, sources: b.sources, replaces: briefActive(b) ? b.id : undefined };
}

// A typed correction can target the one active assignment, even when the
// employee has browsed to another record. Never break a tie by recency.
export function correctionTarget(text: string, items: LeadBrief[]) {
  const active = items.filter(briefActive);
  const input = text.trim().toLowerCase();
  const back = input.match(/^back to ([^,.]+)[,.] .+/);
  if (
    !active.length ||
    (!back && !/^(?:actually[, ]+.+\bonly[.!]?|(?:change|revise|update) (?:that|the|my) brief\b.*)$/.test(input))
  )
    return;
  const matches = back
    ? active.filter((b) => {
        const company = b.label.split(' · ')[0].toLowerCase();
        const name = back[1].trim();
        return !!name && (company === name || company.startsWith(name + ' '));
      })
    : active;
  return matches.length === 1 ? targetFor(matches[0]) : ('choose' as const);
}

export function followUpTarget(text: string, items: LeadBrief[], lastTurn?: string) {
  const last = items.at(-1);
  if (
    !last ||
    last.status !== 'completed' ||
    !last.citations.length ||
    (lastTurn && Date.parse(lastTurn) >= Date.parse(last.createdAt))
  )
    return;
  if (
    /^(?:why (?:did you|that)|what (?:about|if)|are you sure|how did you|(?:the |a )?(?:newer|later|latest) (?:email|call)|actually[, ]+.+\bonly)\b/i.test(
      text.trim(),
    )
  )
    return targetFor(last);
}
