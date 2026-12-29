'use client';
import { AgentForm, SignatureForm, post, Textarea } from './shared';
export function AgreementReview({ data, currentUserId }: { data: any; currentUserId: string }) {
  const a = data.agreement;
  return (
    <>
      <header className="agent-heading">
        <div>
          <span className="agent-eyebrow">
            Private agreement · {a.mode} · Version {a.version}
          </span>
          <h1>{a.fields.legalName}</h1>
          <p>
            {a.status === 'sent'
              ? 'Awaiting recipient signature'
              : a.status === 'draft' && data.signatures.length
                ? 'Signed · awaiting delivery'
                : a.status}{' '}
            · Recipient: {a.email}
          </p>
        </div>
        <a href="/dashboard/finance/agreements">All agreements</a>
      </header>
      <article className="agent-card">
        <p>
          Company representative · {a.representative_name}, {a.representative_title}
        </p>
        <p>
          Authorized signer · {a.fields.signerName}, {a.fields.signerTitle}
        </p>
        <h2>Exact agreement preview</h2>
        <div className="agent-document">{a.body}</div>
      </article>
      <section className="agent-card">
        <h2>Signatures and delivery</h2>
        <InvitationDelivery delivery={data.delivery} enabled={data.emailEnabled} />
        {data.artifacts.map((x: any) => (
          <p key={x.id}>
            <a href={`/api/agreements/artifacts/${x.id}`}>
              {x.kind === 'paper_agreement' ? 'Download signed paper copy' : 'Download signed PDF and audit record'}
            </a>
          </p>
        ))}
        {data.signatures.map((s: any) => (
          <p key={s.role}>
            {s.role}: {s.name} · {new Date(s.signed_at).toLocaleString()}
          </p>
        ))}
        {data.released ? (
          <>
            <p>
              Company signed · ready for delivery by {a.representative_name} or their authorized Operations
              connection.
            </p>
            {data.manage && a.representative_id === currentUserId && (
              <AgentForm
                label="Send authorized invitation"
                submit={() =>
                  post('/api/revenue-share/admin', {
                    action: 'send_released',
                    input: { id: a.id, mode: a.mode, digest: a.digest, recipient: a.email },
                  })
                }
              />
            )}
          </>
        ) : a.status === 'draft' && data.signatures.some((s: any) => s.role === 'representative') ? (
          <p>
            {data.sender
              ? 'Company signed · check the delivery assignment in Partners with ' + data.sender + '.'
              : 'Company signed · review the recipient and delivery authorization before proceeding.'}
          </p>
        ) : a.status === 'draft' && data.manage && !a.disabled_at && a.representative_id === currentUserId ? (
          <SignatureForm
            recipient={a.email}
            sender={data.sender}
            id={a.id}
            name={a.representative_name}
            digest={a.digest}
            admin
          />
        ) : a.status === 'draft' ? (
          <p>{a.representative_name} must sign from their own authorized account.</p>
        ) : null}
        {data.manage && !a.disabled_at && ['sent', 'expired'].includes(a.status) && (
          <AgentForm
            label="Send a replacement signing link"
            submit={() => post('/api/revenue-share/admin', { action: 'resend', id: a.id })}
          />
        )}{' '}
        {data.manage && a.status !== 'void' && a.status !== 'completed' && (
          <>
            <AgentForm
              label="Void unsigned agreement"
              submit={() => post('/api/revenue-share/admin', { action: 'void', id: a.id })}
            >
              <label className="agent-check">
                <input type="checkbox" required />
                End signing for this version. Its record will remain.
              </label>
            </AgentForm>
            {data.owner && ['draft', 'sent'].includes(a.status) && (
              <details>
                <summary>Record a paper-signed copy</summary>
                <AgentForm
                  label="Verify and record paper signatures"
                  submit={async (f) => {
                    const file = f.get('paper') as File;
                    if (file.size > 8000000) throw new Error('PDF must be 8 MB or smaller.');
                    const content = await new Promise<string>((resolve, reject) => {
                      const reader = new FileReader();
                      reader.onload = () => resolve(String(reader.result).split(',')[1]);
                      reader.onerror = reject;
                      reader.readAsDataURL(file);
                    });
                    return post('/api/revenue-share/admin', {
                      action: 'paper',
                      id: a.id,
                      content,
                      evidence: f.get('evidence'),
                    });
                  }}
                >
                  <label>
                    Signed PDF
                    <input type="file" name="paper" accept="application/pdf" required />
                  </label>
                  <Textarea name="evidence" label="Evidence that both parties signed this exact document" />
                  <label className="agent-check">
                    <input type="checkbox" required />I verified both signatures and matched the signed text to this
                    agreement.
                  </label>
                </AgentForm>
              </details>
            )}
          </>
        )}
      </section>
    </>
  );
}

function InvitationDelivery({ delivery, enabled }: { delivery: any; enabled: boolean }) {
  if (!delivery) return null;
  const labels: Record<string, string> = {
    pending: 'Invitation queued',
    sending: 'Sending invitation',
    sent: 'Email provider accepted the invitation',
    failed: 'Invitation could not be sent',
    uncertain: 'Invitation delivery needs review',
  };
  return (
    <div role="status">
      <p>
        <strong>{labels[delivery.status] ?? 'Invitation delivery needs review'}</strong>
        {delivery.accepted_at ? ` · ${new Date(delivery.accepted_at).toLocaleString()}` : ''}
      </p>
      {delivery.status === 'sent' ? (
        <p>
          Provider acceptance does not confirm inbox delivery. Ask the recipient to check their inbox and spam
          folder.
        </p>
      ) : (
        <p>
          {!enabled ? 'Email delivery is disabled. ' : ''}
          {delivery.last_error ?? 'Refresh this page to check delivery progress.'}
        </p>
      )}
      {delivery.provider_id && <p>Delivery reference: {delivery.provider_id}</p>}
    </div>
  );
}
