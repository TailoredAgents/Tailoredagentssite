"use server";

import { z } from "zod";
import { requireDashboardContext } from "@/lib/dashboard/data";
import { getDatabasePool } from "@/lib/dashboard/db";
import { authorizeSales } from "@/lib/sales/data";
import { authorizeInbox } from "@/lib/inbox/data";
import { listMailboxes } from "@/lib/inbox/mail-provider";
import { privateDraft } from "@/lib/inbox/private-draft";

// Load Mail only when the employee opens Email. A slow mailbox should never delay dialing.
export async function outreachMail(memberId: string) {
  const context = await requireDashboardContext();
  await authorizeSales(context, true);
  await authorizeInbox(context, true);
  const row = (await getDatabasePool().query<{ email: string }>(
    "SELECT details->>'email' AS email FROM outreach_members WHERE workspace_id=$1 AND id=$2",
    [context.workspace.id, z.uuid().parse(memberId)],
  )).rows[0];
  if (!row?.email) throw new Error("Contact unavailable");
  const mailboxes = (await listMailboxes(context)).filter(m => m.canSend);
  const accounts = await Promise.all(mailboxes.map(async mailbox => {
    const draft = await privateDraft(context, mailbox.id, "outreach:" + memberId);
    return { mailbox, draft: draft?.to.toLowerCase() === row.email.toLowerCase() ? draft : null };
  }));
  return { accounts, email: row.email };
}
