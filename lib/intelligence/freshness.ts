import {alertText} from './contract';

type Assessment = {
  postPurpose?: string;
  sourceCommentId?: string | null;
  buyingIntent?: number;
  confidence?: string;
  problem?: string;
};
type Summary = {category?: string; title?: string; assessment?: Assessment; suggestedComment?: string};
type Signal = {
  event_at?: string | Date | null;
  qualification?: Summary | null;
  draft: string;
  comments?: {id:string;url:string}[];
};
export const urgentMinutes = 30;
export const privateSummaryMinutes = 120;
export const actionablePurposes = ['owner_need','referral_need','partnership_request'];

export function conversationType(q?: Summary | null) {
  const a = q?.assessment;
  if (a?.postPurpose==='vendor_promotion') return 'Promotion';
  if (!a || q?.category==='irrelevant' || !actionablePurposes.includes(a.postPurpose??'')) return 'Research';
  return (a.buyingIntent??0)>=80 && a.confidence!=='low' ? 'Immediate request' : 'Discovery';
}

function ageMinutes(o:Signal, now:number) {
  return o.event_at ? (now-new Date(o.event_at).getTime())/60000 : NaN;
}

export function freshnessBlock(o:Signal, now=Date.now()) {
  const age=ageMinutes(o,now);
  if (!Number.isFinite(age) || age<0) return 'Unverified source time. Saved for review without a late alert';
  if (age>urgentMinutes) return 'Source older than '+urgentMinutes+' minutes. Saved for review without a late alert';
  if (!actionablePurposes.includes(o.qualification?.assessment?.postPurpose??'')) return 'No confirmed need for an urgent alert';
  if (!o.draft.trim()) return 'No suggested reply available';
  const id=o.qualification?.assessment?.sourceCommentId;
  if (id && !o.comments?.some(c=>c.id===id)) return 'Source comment unavailable';
  if (id && !o.qualification?.suggestedComment?.trim()) return 'No suggested reply for the selected comment';
  return null;
}

export function opportunityAlertText(o:Signal & {id:string;post_url:string},baseUrl:string,now=Date.now()) {
  const q=o.qualification;
  const id=q?.assessment?.sourceCommentId;
  const comment=id?o.comments?.find(c=>c.id===id):null;
  const age=ageMinutes(o,now);
  const stamp=Number.isFinite(age)&&age>=0 ? (id?'Comment ':'Post ')+Math.floor(age)+'m old' : 'Age unknown';
  // A late comment must never borrow the parent author's (or a previous speaker's) draft.
  const suggestion=q?.suggestedComment?.trim() || (id?'':o.draft);
  return alertText(q?.assessment?.problem||q?.title||'',suggestion,comment?.url||o.post_url,
    baseUrl+'/dashboard/intelligence?opportunity='+o.id,stamp,conversationType(q));
}
