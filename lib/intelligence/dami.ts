/**
 * Offline comparison only. No credentials, HTTP, live worker registration or writes.
 * See docs/SOCIAL_PROVIDER_EVALUATION.md for the dated actor contract and pilot gates.
 */
import {z} from "zod";
import {canonicalPostId, facebookUrl, normalizePost, type Post} from "./contract";

export const DAMI_ACTOR = "dami_studio~facebook-groups-scraper";

// Ordinary API, Starter plan. Excludes optional paid filters, full comment threads
// and the distinct Server Actor interface. Count returned rows BEFORE local dedupe.
export function damiStarterMicros(starts:number, returnedPosts:number) {
  const amount = 2000 * starts + 690 * returnedPosts;
  if (![starts,returnedPosts,amount].every(x=>Number.isSafeInteger(x) && x>=0))
    throw Error("invalid_event_count");
  return amount;
}

type DamiSource = {url:string; publicVerified:boolean; collectionApproved:boolean};
export type DamiTrial = {
  sources:DamiSource[];
  since:string;
  asOf:string;
  depth:number;
  holdMicros:number;
};
const iso = z.string().datetime({offset:true});

/** Build the exact input for a fictional replay or review. It cannot start a run. */
export function damiPlan({sources,since,asOf,depth,holdMicros}:DamiTrial) {
  const startUrls = sources.map(source=>{
    if(source.publicVerified!==true || source.collectionApproved!==true)throw Error("source_not_approved");
    return {url:facebookUrl(source.url,true)};
  });
  const duration = Date.parse(iso.parse(asOf)) - Date.parse(iso.parse(since));
  const resultsLimit = sources.length * depth;
  if(!Number.isFinite(duration)||duration<=0||duration>48*3600000||
     sources.length<1 || sources.length>20 || new Set(startUrls.map(s=>s.url)).size!==sources.length ||
     !Number.isSafeInteger(depth)||depth<1||resultsLimit>500)throw Error("invalid_trial_bounds");
  const maxListedMicros = damiStarterMicros(1,resultsLimit);
  if(!Number.isSafeInteger(holdMicros)||holdMicros<maxListedMicros||holdMicros>500000)
    throw Error("insufficient_trial_hold");
  return {
    actor:DAMI_ACTOR,
    maxTotalChargeUsd:holdMicros/1e6, maxListedMicros,
    input:{
      startUrls, viewOption:"CHRONOLOGICAL", resultsLimit, maxPostsPerGroup:depth,
      onlyPostsNewerThan:since, onlyPostsOlderThan:asOf,
      includeGroupInfo:true, includeTopComments:true, maxCommentsPerPost:0,
      onlyNewPosts:false, skipDuplicatePosts:false, deepScan:true
    }
  };
}

const diagnostic = z.enum(["FREE_PLAN","BAD_INPUT","NO_PUBLIC_POSTS","NO_RESULTS",
  "FILTER_TOO_RARE","TIME_LIMIT","COST_LIMIT","COMMENTS_OFF","MEMORY_ERROR",
  "NOT_FOUND","RATE_LIMITED","NOT_SERVED","STOPPED_EARLY","SCHEMA_DRIFT",
  "TARGET_ERROR","NETWORK","CHARGE_ERROR","PRICE_UNREADABLE","UNEXPECTED_ERROR"]);
const postRow = z.object({
  ok:z.literal(true),recordType:z.literal("post"),charged:z.literal(true),
  _sample:z.literal(false).optional(),_uncharged:z.literal(false).optional(),
  facebookUrl:z.string(),inputUrl:z.string(),url:z.string(),id:z.string().min(1),
  groupId:z.string().regex(/^\d+$/),groupPrivacy:z.string().trim().regex(/^public(?: group)?$/i),
  text:z.string().trim().min(1),time:iso,timestamp:z.number().int().positive(),
  user:z.object({id:z.string().nullish(),name:z.string().nullish()}).nullish(),
  topComments:z.array(z.object({
    commentUrl:z.string(),text:z.string().trim().min(1),profileName:z.string().nullish(),
    date:z.string().nullish()
  })).max(20).nullish(),
});

function readDamiPost(row:z.infer<typeof postRow>,since:string,asOf:string):Post {
  const group=facebookUrl(row.inputUrl,true);
  const numericGroup=`https://www.facebook.com/groups/${row.groupId}/`;
  const posted=Date.parse(row.time);
  if(![group,numericGroup].includes(facebookUrl(row.facebookUrl,true))||
     (/\/groups\/\d+\/$/.test(group) && group!==numericGroup) ||
     canonicalPostId(row.url)!==row.id || new URL(row.url).searchParams.has("comment_id") ||
     Math.floor(posted/1000)!==row.timestamp || posted<Date.parse(since) || posted>Date.parse(asOf))
    throw Error("candidate_row_mismatch");
  const topComments=(row.topComments??[]).map(child=>{
    const commentUrl=facebookUrl(child.commentUrl);
    const commentId=new URL(commentUrl).searchParams.get("comment_id");
    if(!commentId||commentUrl.split("?")[0]!==facebookUrl(row.url))throw Error("candidate_comment_mismatch");
    return {commentId,commentUrl,profileName:child.profileName,text:child.text,
      time:iso.safeParse(child.date).data,timeSource:"unknown"};
  });
  // Timestamp agreement checks internal consistency only. The candidate has
  // no verified story signal and cannot authorize urgent notifications.
  return normalizePost({
    url:row.url,inputUrl:group,facebookId:row.groupId,text:row.text,
    time:row.time,timeSource:"unverified",topComments,
    user:{id:row.user?.id??undefined,name:row.user?.name??undefined},
  },group);
}

/** The caller must supply independent completion evidence from the run and the
 * dataset page cursor. The actor can report SUCCEEDED while omitting groups. */
export function inspectDamiTrial(trial:DamiTrial,rows:unknown[],receipt:{
  status:string;usageTotalUsd:number|null;datasetComplete:boolean;
}) {
  const plan=damiPlan(trial);
  const issues=new Set<string>();
  const posts=new Map<string,Post>();
  const counts=new Map(plan.input.startUrls.map(({url})=>[url,0]));
  if(receipt.status!=="SUCCEEDED")issues.add("run_incomplete");
  if(receipt.datasetComplete!==true)issues.add("missing_pages");
  if(rows.length>500)issues.add("row_limit");
  let markedRows=0;
  for(const raw of rows.slice(0,500)){
    const marker=z.object({ok:z.literal(false),_uncharged:z.literal(true),code:diagnostic}).safeParse(raw);
    if(marker.success){issues.add(marker.data.code);continue;}
    const parsed=postRow.safeParse(raw);
    if(!parsed.success){issues.add("invalid_row");continue;}
    markedRows++;
    try{
      const source=facebookUrl(parsed.data.inputUrl,true);
      const count=counts.get(source);
      if(count===undefined){issues.add("foreign_source");continue;}
      counts.set(source,count+1);
      const post=readDamiPost(parsed.data,trial.since,trial.asOf);
      if(posts.has(parsed.data.id))issues.add("duplicate_row");
      else posts.set(parsed.data.id,post);
    }catch{issues.add("row_mismatch");}
  }
  for(const count of counts.values()){
    if(count===0)issues.add("missing_group");
    if(count>=trial.depth)issues.add("depth_reached");
  }
  const estimateMicros=damiStarterMicros(1,markedRows);
  const usd=receipt.usageTotalUsd;
  const actualMicros=typeof usd==="number"&&Number.isFinite(usd)&&usd>=0&&
    Number.isSafeInteger(Math.ceil(usd*1e6)) ? Math.ceil(usd*1e6) : null;
  if(actualMicros===null)issues.add("cost_unknown");
  else {
    if(actualMicros!==estimateMicros)issues.add("cost_mismatch");
    if(actualMicros>=trial.holdMicros)issues.add("charge_limit");
  }
  return {
    coverage:issues.size?"incomplete":"requires_independent_verification",
    checkpointEligible:false as const,
    issues:[...issues], estimateMicros,actualMicros,
    returnedBySource:Object.fromEntries(counts),
    samples:[...posts.values()],
  };
}
