import { revalidatePath } from 'next/cache';
import { requireDashboardContext, type DashboardContext } from '@/lib/dashboard/data';
import { installationState, manageSalesInstallation } from '@/lib/assistant/durable-sales';
async function changeSales(form: FormData) {
  'use server';
  await manageSalesInstallation(await requireDashboardContext(), form);
  revalidatePath('/dashboard/assistant');
}
export async function SalesConnection({ context }: { context: DashboardContext }) {
  const state = await installationState(context);
  if (!state) return null;
  const { row, role, callback, configured } = state;
  const self = role === 'member',
    paused = self ? row?.writes_paused : row?.admin_paused;
  return (
    <section className="assistant-panel" aria-labelledby="sales-connection">
      <h2 id="sales-connection">Alex’s Grok booking access</h2>
      <p>
        Only agreed phone calls and private booking links for Alex’s assigned leads. Every bot on the
        connected Grok account can use this app.
      </p>
      <p style={{ overflowWrap: 'anywhere' }}>Reviewed callback · {callback}</p>
      {row ? (
        <>
          <p>
            {!configured
              ? 'Disabled on server'
              : row.admin_paused
                ? 'Administrator paused writes'
                : !row.grant_id
                  ? 'Waiting for Alex’s consent'
                  : !row.exchanged
                    ? 'Waiting for Grok to finish connecting'
                    : row.writes_paused
                      ? 'Alex paused writes'
                      : 'Connected until revoked'}
          </p>
          <p>
            A pause stops new bookings and links. Disconnect stops reads and writes and removes owner
            approval. Reconnecting requires a new approval and Alex’s sign-in.
          </p>
          <form action={changeSales}>
            <input name="installation" type="hidden" value={row.id} />
            <input name="grant" type="hidden" value={row.grant_id ?? ''} />
            {(!self || row.grant_id) && (
              <button
                name="operation"
                value={paused ? 'resume' : 'pause'}
                className="dashboard-primary-button"
              >
                {paused ? 'Resume booking writes' : 'Pause booking writes'}
              </button>
            )}{' '}
            <button name="operation" value="revoke">
              Disconnect booking access
            </button>
          </form>
        </>
      ) : (
        <form action={changeSales}>
          <input name="callback" type="hidden" value={callback ?? ''} />
          <label>
            <input type="checkbox" name="confirmed" required /> I verified this exact Grok callback and
            approve ongoing access for Alex’s individual work account. Alex must still sign in and consent.
          </label>
          <p>
            <button name="operation" value="approve" className="dashboard-primary-button">
              Approve Alex’s booking connector
            </button>
          </p>
        </form>
      )}
    </section>
  );
}
