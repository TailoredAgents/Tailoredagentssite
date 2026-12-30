import { salesResource } from '@/lib/assistant/config';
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
  const managed = state.managed;
  const self = role === 'member',
    paused = self ? row?.writes_paused : row?.admin_paused;
  return (
    <section className="assistant-panel" aria-labelledby="sales-connection">
      <h2 id="sales-connection">{managed ? 'Alex’s Grok sales workspace' : 'Alex’s Grok booking access'}</h2>
      <p>
        {managed
          ? 'Find team leads, manage your pipeline, save notes and drafts, request handoffs and schedule agreed calls. Finance and outbound delivery are excluded.'
          : 'Only agreed phone calls and private booking links for Alex’s assigned leads.'}{' '}
        Every bot on the connected Grok account can use this app.
      </p>
      {managed && (
        <p>
          Grok remote HTTPS server <code style={{ overflowWrap: 'anywhere' }}>{salesResource()}</code>
        </p>
      )}
      {callback && <p style={{ overflowWrap: 'anywhere' }}>Reviewed callback · {callback}</p>}
      {row ? (
        <>
          <p>
            {!configured
              ? managed
                ? 'Role assigned. Waiting for server verification.'
                : 'Disabled on server'
              : row.admin_paused
                ? 'Administrator paused writes'
                : !row.grant_id
                  ? managed
                    ? 'Ready for Alex to link Grok'
                    : 'Waiting for Alex’s consent'
                  : !row.exchanged
                    ? 'Waiting for Grok to finish connecting'
                    : row.writes_paused
                      ? 'Alex paused writes'
                      : 'Connected until revoked'}
          </p>
          <p>
            A pause stops new changes. Disconnect stops reads and writes and removes owner approval.
            Reconnecting requires a new approval and Alex’s sign-in.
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
                {managed
                  ? paused
                    ? 'Resume sales changes'
                    : 'Pause sales changes'
                  : paused
                    ? 'Resume booking writes'
                    : 'Pause booking writes'}
              </button>
            )}{' '}
            <button name="operation" value="revoke">
              {managed ? 'Disconnect sales access' : 'Disconnect booking access'}
            </button>
          </form>
        </>
      ) : (
        <form action={changeSales}>
          {managed && <input type="hidden" name="managed" value="yes" />}
          <input name="callback" type="hidden" value={callback ?? ''} />
          <label>
            <input type="checkbox" name="confirmed" required /> I verified this exact Grok callback and
            approve ongoing access for Alex’s individual work account. Alex must still link his own account.
          </label>
          <p>
            <button name="operation" value="approve" className="dashboard-primary-button">
              {managed ? 'Assign Alex’s sales role' : 'Approve Alex’s booking connector'}
            </button>
          </p>
        </form>
      )}
    </section>
  );
}
