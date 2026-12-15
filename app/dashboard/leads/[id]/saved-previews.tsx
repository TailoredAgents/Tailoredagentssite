import { OperationForm } from "@/components/dashboard/operation-form";
import type { DashboardContext } from "@/lib/dashboard/data";
import { getDatabasePool } from "@/lib/dashboard/db";
import { updatePreviewSharing } from "@/lib/factory/build-actions";
import { factoryShareUrl } from "@/lib/factory/build-data";

type Preview = {
  id: string;
  version: number;
  preview_token: string;
  preview_slug: string | null;
  sharing: boolean;
  downloadable: boolean;
};

// Keep completed work and its existing access controls on the original prospect.
export async function SavedPreviews({ context, leadId }: { context: DashboardContext; leadId: string }) {
  const { rows } = await getDatabasePool().query<Preview>(
    `SELECT v.id, v.version, v.preview_token, v.preview_slug,
       v.revoked_at IS NULL AND v.expires_at > now() AS sharing, v.source_key IS NOT NULL AS downloadable
     FROM factory_build_versions v
     JOIN factory_projects p ON p.id=v.project_id AND p.workspace_id=v.workspace_id
     JOIN leads l ON l.id=p.lead_id AND l.workspace_id=p.workspace_id
     WHERE v.workspace_id=$1 AND p.lead_id=$2 AND l.anonymized_at IS NULL AND v.status='ready'
     ORDER BY v.version DESC`,
    [context.workspace.id, leadId],
  );
  if (!rows.length) return null;

  return (
    <details className="dashboard-panel">
      <summary>Saved website previews ({rows.length})</summary>
      {rows.map((version) => {
        const url = version.sharing && factoryShareUrl(version.preview_token, version.preview_slug);
        return (
          <section key={version.id} aria-label={`Website version ${version.version}`}>
            <h3>Version {version.version}</h3>
            {url ? <a className="dashboard-secondary-button" href={url} target="_blank" rel="noreferrer">View website</a> : null}
            {version.downloadable && <a className="dashboard-secondary-button" href={`/api/dashboard/factory/builds/${version.id}/source`}>Download source ZIP</a>}
            <p>{version.sharing ? "Anyone with the link can view this preview." : "Sharing is off."}</p>
            {context.role !== "viewer" && (
              <OperationForm action={updatePreviewSharing} submitLabel={version.sharing ? "Turn off preview sharing" : "Renew preview sharing for 90 days"}>
                <input type="hidden" name="versionId" value={version.id} />
                <input type="hidden" name="sharing" value={version.sharing ? "revoke" : "renew"} />
              </OperationForm>
            )}
          </section>
        );
      })}
    </details>
  );
}
