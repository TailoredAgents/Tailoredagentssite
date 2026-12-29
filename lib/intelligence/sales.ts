export const milestones = ['acknowledged', 'contacted', 'replied', 'booked', 'met', 'converted'] as const;
export type Milestone = typeof milestones[number];
export type Receipt = {kind: Milestone; actor: string | null; recorded: string; scheduled: string | null};
export const milestoneLabel: Record<Milestone, string> = {
  acknowledged: 'Acknowledged', contacted: 'Contacted', replied: 'Reply received',
  booked: 'Call booked', met: 'Meeting held', converted: 'CRM prospect linked',
};

/** A user-supplied reference only. No redirects, profile matching or remote reads. */
export function linkedInActivity(link: string) {
  let url: URL;
  try { url = new URL(link); } catch { return null; }
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
      !['linkedin.com', 'www.linkedin.com'].includes(url.hostname)) return null;
  const feed = /^\/feed\/update\/urn:li:activity:([0-9]{6,25})\/?$/;
  const share = /^\/posts\/[A-Za-z0-9_-]+-activity-([0-9]{6,25})(?:-[A-Za-z0-9_-]+)?\/?$/;
  return feed.exec(url.pathname)?.[1] ?? share.exec(url.pathname)?.[1] ?? null;
}

export function linkedInUrl(id: string) {
  return 'https://www.linkedin.com/feed/update/urn:li:activity:' + id + '/';
}

export function eventAge(when: string | null, asOf: string) {
  const minutes = when ? Math.floor((Date.parse(asOf) - Date.parse(when)) / 60000) : NaN;
  if (!Number.isFinite(minutes) || minutes < 0) return 'Age unverified';
  if (minutes < 60) return minutes + ' min old';
  return minutes < 1440 ? Math.floor(minutes / 60) + ' h old' : Math.floor(minutes / 1440) + ' d old';
}
