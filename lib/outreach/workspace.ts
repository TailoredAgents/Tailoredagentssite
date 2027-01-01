import "server-only";
import type { DashboardContext } from "@/lib/dashboard/data";
import { getDatabasePool } from "@/lib/dashboard/db";
import { authorizeSales } from "@/lib/sales/data";
import type { ImportRow } from "@/lib/sales/import";

import { getTwilioConfiguration } from "@/lib/twilio/config";
import { outreachReport } from "./bookings";
import { channelHistory } from "./channels";

export type Details = ImportRow & { ownerName?: string; ownerPhone?: string };
type Member = {
  position: number;
  deal: string|null;
  referral: string|null;
  available: boolean;
  reply: boolean;
  wrong: string[];
  owner: string | null;
  id: string;
  details: Details;
  outcome: string | null;
  callback: string | null;
  revision: string;
};
const outreachFilters = ["all", "new", "callbacks", "replies", "completed"] as const;
export const pageSize = 40;

export async function outreachWorkspace(
  context: DashboardContext,
  list: string,
  requestedPage: number,
  selected: string,
  next = false,
  search = "",
  requestedFilter = "all",
  lastOnPage = false,
) {
  const role = await authorizeSales(context);
  const db = getDatabasePool();
  const ws = context.workspace.id;
  const lists = (
    await db.query<{ id: string; name: string; count: number }>(
      `
    SELECT l.id,l.name,count(m.id)::int AS count FROM outreach_lists l
    LEFT JOIN outreach_members m ON m.list_id=l.id WHERE l.workspace_id=$1
    GROUP BY l.id ORDER BY l.created_at DESC,l.id`,
      [ws],
    )
  ).rows;
  const active = lists.find((l) => l.id === list) || lists.at(0);
  const q = typeof search === "string" ? search.trim().slice(0, 120) : "";
  const matches =
    "strpos(lower(concat_ws(' ',m.details->>'businessName',m.details->>'contactName',m.details->>'ownerName',m.details->>'phone',m.details->>'ownerPhone',m.details->>'alternatePhone',m.outcome)),lower($PARAM))>0";
  const filter = outreachFilters.find((value) => value === requestedFilter) || "all";
  const requested = Number.isSafeInteger(requestedPage) ? Math.min(1000000, Math.max(1, requestedPage)) : 1;
  const sms = getTwilioConfiguration();
  const members = active
    ? (
        await db.query<Member & { total: number }>(
          `
    WITH candidates AS (SELECT m.id,(SELECT id FROM crm_opportunities o WHERE o.workspace_id=m.workspace_id AND o.id=m.opportunity_id AND o.owner_user_id=$5) deal,(SELECT id FROM crm_partner_prospects p WHERE p.workspace_id=m.workspace_id AND p.id=m.partner_prospect_id AND p.recruiter_id=$5) referral,m.details,m.worked_at,m.created_at,m.callback_at,m.outcome,m.callback_at::text AS callback,m.xmin::text AS revision,
      EXISTS(SELECT 1 FROM unnest(ARRAY[m.details->>'phone',m.details->>'ownerPhone',m.details->>'alternatePhone']) p
        WHERE p IS NOT NULL AND p<>'' AND NOT(p=ANY(m.wrong_phones)) AND NOT EXISTS(SELECT 1 FROM crm_channel_preferences b
          WHERE b.workspace_id=m.workspace_id AND b.channel='call' AND b.normalized_address=p AND b.status='blocked')) AS available,
      m.wrong_phones AS wrong,u.name AS owner,coalesce(last.direction='inbound' AND last.created_at>coalesce(m.worked_at,m.created_at),false) AS reply
    FROM outreach_members m LEFT JOIN "user" u ON u.id=m.assigned_user_id
    LEFT JOIN LATERAL (
      SELECT msg.direction,msg.created_at FROM sms_conversations c JOIN sms_numbers n ON n.id=c.number_id
      JOIN sms_number_grants g ON g.number_id=n.id AND g.workspace_id=c.workspace_id AND g.user_id=$5
      JOIN sms_messages msg ON msg.conversation_id=c.id AND msg.workspace_id=c.workspace_id
      WHERE c.workspace_id=m.workspace_id AND c.deleted_at IS NULL AND $8 AND n.account_sid=$6 AND n.phone=$7
      AND c.remote_phone IN (m.details->>'phone',m.details->>'alternatePhone',m.details->>'ownerPhone')
      ORDER BY msg.created_at DESC,msg.id DESC LIMIT 1) last ON true
    WHERE m.workspace_id=$1 AND m.list_id=$2 AND ($10='' OR ${matches.replace("$PARAM", "$10")})
    ), filtered AS (
      SELECT * FROM candidates WHERE CASE $11::text
        WHEN 'new' THEN worked_at IS NULL AND NOT reply
        WHEN 'callbacks' THEN callback_at IS NOT NULL
        WHEN 'replies' THEN reply
        WHEN 'completed' THEN worked_at IS NOT NULL AND callback_at IS NULL AND NOT reply
        ELSE true END
    ), ranked AS (SELECT filtered.*,count(*) OVER()::int AS total, (row_number() OVER(ORDER BY available DESC,reply DESC,coalesce(callback_at<=now(),false) DESC,
      (worked_at IS NULL) DESC,worked_at ASC,created_at,(details->>'rowNumber')::int,id)-1)::int AS position FROM filtered),
    bounds AS (SELECT coalesce((SELECT (position / $3::int)*$3 FROM ranked WHERE id::text=$9),
      least($4::int, (SELECT (max(position) / $3::int)*$3 FROM ranked))) AS start)
    SELECT id,deal,referral,details,outcome,callback,revision,available,wrong,owner,reply,position,total FROM ranked,bounds
    WHERE position>=start AND position<start+$3 ORDER BY position`,
          [
            ws,
            active.id,
            pageSize,
            (requested - 1) * pageSize,
            context.user.id,
            sms.accountSid,
            sms.phoneNumber,
            sms.ready,
            selected || "",
            q,
            filter,
          ],
        )
      ).rows
    : [];
  const total = members[0]?.total || 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = 1 + Math.floor((members[0]?.position || 0) / pageSize);
  const current = next
    ? members.find(
        (m) => m.available && (m.reply || !m.outcome || (m.callback && Date.parse(m.callback) <= Date.now())),
      )
    : members.find((m) => m.id === selected) || (lastOnPage ? members.at(-1) : members[0]);
  const channels = current
    ? await channelHistory(
        context,
        current.id,
        [current.details.phone, current.details.alternatePhone, current.details.ownerPhone].filter(
          (v): v is string => !!v,
        ),
      )
    : null;
  const report = active ? await outreachReport(ws, active.id, current?.id) : null;
  return {
    report,
    q,
    filter,
    total,
    lists,
    active,
    page,
    pages,
    members,
    selected: current,
    channels,
    editable: role !== "viewer",
  };
}
export type Workspace = Awaited<ReturnType<typeof outreachWorkspace>>;
