import 'server-only';
import { AssistantError, assistantOrigin } from '@/lib/assistant/config';
import { resolveDashboardConfiguration } from '@/lib/dashboard/config';
import { encryptCredential, decryptCredential } from '@/lib/search-console/crypto';
import { canonicalPostId, facebookUrl, type Qualification } from './contract';
import { conversationType } from './freshness';

// This integration belongs to the existing internal CRM only.
export const grokWorkspace = '00000000-0000-4000-8000-000000000001';
type Credentials = { url: string; key: string };

// Grok Bot also issues Cursor automation endpoints. Match the original URL,
// before URL parsing could normalize a different path into the webhook route.
const cursorRoutine =
  /^https:\/\/api2\.cursor\.sh\/automations\/webhook\/[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/;

export function routineCredentials(input: Credentials): Credentials {
  const url = input.url.trim();
  const key = input.key.trim().replace(/^(?:authorization: *)?bearer +/i, '');
  let target: URL;
  try {
    target = new URL(url);
  } catch {
    throw new AssistantError('grok_url', 'Enter the HTTPS URL from the routine’s Webhook section.');
  }
  const host = target.hostname;
  const allowed = /^(?:[a-z0-9-]+\.)*(?:grok\.com|x\.ai)$/.test(host) || cursorRoutine.test(url);
  if (
    !allowed ||
    target.protocol !== 'https:' ||
    target.port ||
    target.username ||
    target.password ||
    target.pathname === '/' ||
    /[\s\\#]/.test(url) ||
    url.length > 2048
  ) {
    throw new AssistantError(
      'grok_url',
      'Check the Grok Bot routine URL. Other destinations and redirects are blocked.',
    );
  }
  if (!/^[A-Za-z0-9._~+/-]{8,2048}=*$/.test(key) || key.startsWith('whsec_') || /^xai-/i.test(key)) {
    throw new AssistantError(
      'grok_key',
      'Use the routine’s bearer key. Model keys and signed Automations secrets are unsupported.',
    );
  }
  return { url: target.href, key };
}

function material(ws: string, id: string) {
  const { authSecret } = resolveDashboardConfiguration();
  if (authSecret.length < 32)
    throw new AssistantError('grok_setup', 'Credential storage is unavailable.', 503);
  return 'grok-bot:' + ws + ':' + id + ':' + authSecret;
}

export function sealRoutine(ws: string, id: string, input: Credentials) {
  return encryptCredential(JSON.stringify(routineCredentials(input)), material(ws, id));
}

export function openRoutine(ws: string, id: string, value: string) {
  try {
    return routineCredentials(JSON.parse(decryptCredential(value, material(ws, id))));
  } catch {
    throw new AssistantError(
      'grok_setup',
      'Unable to open this connection. Save the routine URL and key again.',
      409,
    );
  }
}

export type SignalRow = {
  id: string;
  opportunity_id: string;
  event_at: Date;
  evidence_version: number;
  post_url: string;
  signal_key: string;
  comments: { id: string; url: string }[];
  qualification: Qualification;
  score: number;
};

export function opportunityPayload(row: SignalRow, summary: boolean) {
  const q = row.qualification;
  const comment = q.assessment?.sourceCommentId;
  const parent = facebookUrl(row.post_url);
  const link = comment ? row.comments.find((c) => c.id === comment)?.url : parent;
  if (
    !link ||
    canonicalPostId(link) !== canonicalPostId(parent) ||
    (comment && new URL(link).searchParams.get('comment_id') !== comment)
  )
    throw Error('grok_invalid_signal');
  return {
    event: 'opportunity.qualified',
    test_only: false,
    handoff_id: row.id,
    evidence_version: row.evidence_version,
    signal: comment ? 'comment' : 'post',
    published_at: row.event_at.toISOString(),
    review_url: assistantOrigin() + '/dashboard/intelligence?opportunity=' + row.opportunity_id,
    ...(summary
      ? {
          source_url: facebookUrl(link),
          score: row.score,
          opportunity_type: conversationType(q),
          pain: q.assessment?.problem,
          suggested_reply: q.suggestedComment,
        }
      : {}),
  };
}

// This route is independent of the opportunity queue and cannot take user content.
export function testPayload(id: string) {
  return {
    event: 'connection.test',
    test_only: true,
    test_id: id,
    message: 'Tailored Agents connection test',
  };
}

export type WebhookResult = { status: 'accepted' | 'unknown' | 'rejected'; http: number | null };

export async function postRoutine(
  input: Credentials,
  payload: ReturnType<typeof testPayload> | ReturnType<typeof opportunityPayload>,
): Promise<WebhookResult> {
  const { url, key } = routineCredentials(input);
  try {
    const response = await fetch(url, {
      method: 'POST',
      redirect: 'manual',
      cache: 'no-store',
      signal: AbortSignal.timeout(6000),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify(payload),
    });
    // Routine triggers only document HTTP 200 as acceptance. Do not retain
    // untrusted response content, redirects, request URLs or raw network errors.
    void response.body?.cancel().catch(() => {});
    const http = response.status;
    if (http === 200) return { status: 'accepted', http };
    const rejected = http >= 300 && http < 500 && http !== 408;
    return { status: rejected ? 'rejected' : 'unknown', http: http || null };
  } catch {
    return { status: 'unknown', http: null };
  }
}
