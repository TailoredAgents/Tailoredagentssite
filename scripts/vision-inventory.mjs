import { readFile } from 'node:fs/promises';

// No access changes, new routes, record identifiers, transcripts or individual counts.
// A failed or slow check is unknown. It never authorizes a cutover or blocks a rollback.
export async function reportVisionInventory(client) {
  try {
    const sql = await readFile(new URL('./vision-inventory.sql', import.meta.url), 'utf8');
    await client.query('BEGIN READ ONLY');
    await client.query("SET LOCAL statement_timeout = '2s'");
    await client.query("SET LOCAL lock_timeout = '250ms'");
    const {
      rows: [counts],
    } = await client.query(sql);
    const present = (...keys) =>
      keys.some((key) => {
        if (!Number.isSafeInteger(Number(counts[key]))) throw Error('Missing inventory check');
        return Number(counts[key]) > 0;
      });
    const signals = {
      preserveHistory: present('responses_threads', 'meeting_threads', 'retained_files'),
      inspectRoutes: present('quarantined_threads'),
      activeWork: present(
        'active_turns',
        'paused_turns',
        'open_briefs',
        'open_versions',
        'pending_reviews',
        'open_watches',
        'enabled_routines',
        'open_responsibilities',
      ),
      reconcile: present(
        'uncertain_turns',
        'unresolved_actions',
        'provider_holds',
        'transcription_holds',
        'unconfirmed_alerts',
      ),
      gatewayPresent: present('gateway_threads', 'enrolled_workers', 'open_gateway_jobs'),
      gatewayUnsettled: present(
        'gateway_holds',
        'missing_gateway_receipts',
        'outstanding_gateway_deliveries',
      ),
    };
    console.log('Vision inventory', JSON.stringify(signals));
    return signals;
  } catch {
    console.warn('Vision inventory unavailable. Keep current routes and holds.');
    return null;
  } finally {
    await client.query('ROLLBACK');
  }
}
