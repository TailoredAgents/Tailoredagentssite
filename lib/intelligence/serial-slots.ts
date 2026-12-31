// Opt-in for ongoing internal monitoring only. Preserve one in-flight run.
export function twoSlots(workspace: string) {
  return workspace === '00000000-0000-4000-8000-000000000001' &&
    process.env.LEAD_INTELLIGENCE_SECOND_BATCH === 'true';
}
