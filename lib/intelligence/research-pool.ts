import { z } from 'zod';
import { adaptiveDecision, batch, collectionHold, type Tier } from './adaptive';
import { facebookUrl } from './contract';
import type { GroupSource } from './service';

// Local planning only. No action, membership, approval or scheduling payload.
const count = z.number().int().nonnegative().max(1_000_000);
const rank = count.min(1).max(198);
const note = z.string().trim().min(1).max(600);
const candidate = z.object({
  sourceKey: z.string().regex(/^[EG]\d{4}$/),
  rank68: rank,
  order: rank,
  name: note,
  url: z.string().max(300),
  list: z.enum(['Primary', 'Secondary']),
  facebookVisibility: z.literal('public'),
  collectionPermission: z.literal('unconfirmed'),
  responsePermission: z.literal('unconfirmed'),
  requiresFurtherVerification: z.literal(true),
  enabled: z.literal(false),
  proposedTier: z.enum(['fast', 'standard', 'slow']).nullable(),
  monthlyPosts: count,
  rounded: z.boolean(),
  priorCountedCases: count,
  observedCards: count,
  sampleMix: z.object({ P: count }).nullable(),
  visibleAdviceBy15OnNeeds: count.nullable(),
  currentRuleSummary: note,
  role: note,
  reason: note,
});
const reference = z.object({
  source: z.literal('Pass 68'), research: z.literal('Pass 69'), asOf: z.literal('2026-12-30'),
  state: z.literal('research_only'), scheduled: z.literal(false), importable: z.literal(false),
  activationAuthorized: z.literal(false), collectionAuthorized: z.literal(false), contactAuthorized: z.literal(false),
  recommendations: z.array(candidate).length(198),
});

export type Candidate = z.infer<typeof candidate>;
type Directory = Pick<GroupSource,'url'|'research_key'|'research_rank'|'research_pass'>;
const slug = 'https://www.facebook.com/groups/6figurevirtualbookkeeper/';
export const numericAlias = 'https://www.facebook.com/groups/1833291973473594/';

function compareResearch(rows:Candidate[], directory:Directory[]) {
  const saved = directory.filter(g=>g.research_rank!=null);
  const byKey = new Map(saved.map(g=>[g.research_key,g]));
  const keys = new Set<string>(), urls = new Set([numericAlias]), ranks = new Set<number>();
  const primary:Candidate[] = [], secondary:Candidate[] = [];
  if (saved.length!==42 || directory.some(g=>g.url===numericAlias)) throw Error('Core identity mismatch');
  for(const [index,g] of rows.entries()){
    const url = g.url.toLowerCase();
    if (keys.has(g.sourceKey) || urls.has(url) || facebookUrl(g.url,true)!==g.url ||
      ranks.has(g.rank68) || g.order!==index+1 || (g.sourceKey==='G0100')!==(url===slug) ||
      (g.list==='Primary')!==(g.rank68<=42) || (g.list==='Secondary' && g.proposedTier==='fast') || (g.sampleMix?.P??0)>g.observedCards ||
      (g.visibleAdviceBy15OnNeeds??0)>(g.sampleMix?.P??0)) throw Error('Ambiguous research identity or evidence');
    keys.add(g.sourceKey);
    urls.add(url);
    ranks.add(g.rank68);
    if(g.list==='Primary'){
      const source=byKey.get(g.sourceKey);
      if (!source || source.research_pass!==68 || source.research_rank!==g.rank68 || source.url!==g.url)
        throw Error('Core identity mismatch');
      primary.push(g);
    } else {
      // An overlapping saved URL or key needs an independent identity review.
      if(directory.some(s=>s.url.toLowerCase()===url || s.research_key===g.sourceKey))
        throw Error('Research conflicts with saved directory');
      secondary.push(g);
    }
  }
  return {primary:primary.sort((a,b)=>a.rank68-b.rank68),secondary,rows};
}

// The reference is only read by an offline preparer. Only the separate,
// disabled comparison artifact can enter the local browser preview.
export function preparePool(value:unknown, directory:Directory[]) {
  const {primary,secondary}=compareResearch(reference.parse(value).recommendations,directory);
  return {format:'TA comparison 69',enabled:false,primary,secondary};
}
export function readPool(value:unknown,directory:Directory[]) {
  const pool=z.object({
    format:z.literal('TA comparison 69'),enabled:z.literal(false),
    primary:z.array(candidate.strict()).length(42),secondary:z.array(candidate.strict()).length(156),
  }).strict().parse(value);
  if(pool.primary.some((g,i)=>g.rank68!==i+1)||pool.secondary.some(g=>g.list!=='Secondary'))
    throw Error('Check pool partition');
  return compareResearch([...pool.primary,...pool.secondary].sort((a,b)=>a.order-b.order),directory);
}

// Model compatible packs at the proposed intervals. Reuse the scheduler's
// overlap, depth floors, dispatch limits and holds. Model no bursts or backoff.
// These two instants are inside and outside the staffed Eastern window.
function windowFor(tier:Tier,staffed:boolean,cold:boolean) {
  const now=new Date(staffed?'2026-12-30T16:00:00Z':'2026-12-30T03:00:00Z');
  const baseline={tier,core:true,verified:cold?0:3,newPosts:0,peak:0,clipped:false,
    useful:0,conversations:0,estimatedMicros:0,empty:0,checkpoint:null,first:null};
  const {cadence}=adaptiveDecision(baseline,now);
  const checkpoint=cold?null:new Date(+now-cadence*60000);
  // Use the research fast depth in staffed hours, including the three-read floor.
  return adaptiveDecision({...baseline,checkpoint,verified:!cold && staffed && tier==='fast'?2:baseline.verified},now);
}
export function researchPlan(rows: Candidate[]) {
  const automatic = rows.filter(r=>r.proposedTier);
  const shifts = [true,false].map(staffed=>{
    let starts=0, results=0, checks=0, largestHold=0;
    const packs=[];
    for(const tier of ['fast','standard','slow'] as const){
      const members=automatic.filter(g=>g.proposedTier===tier);
      if(!members.length) continue;
      const {hours,depth,cadence}=windowFor(tier,staffed,false);
      const cycles=(staffed?540:900)/cadence;
      const slots=batch(members.map(()=>({hours,depth}))).length;
      const batches=Math.ceil(members.length/slots);
      const hold=collectionHold(slots,depth);
      largestHold=Math.max(largestHold,hold);
      packs.push({tier,hours,depth,cadence,batches,hold,groups:members.length});
      starts+=batches*cycles;
      checks+=members.length*cycles;
      results+=members.reduce((sum,g)=>sum+g.monthlyPosts,0)/720*cycles*hours;
    }
    return {staffed,starts,checks,results,largestHold,packs,ticks:staffed?108:180};
  });
  let cold=automatic.map(g=>({...windowFor(g.proposedTier!,true,true),key:g.sourceKey}));
  const initial=[];
  while(cold.length){
    const selected=batch(cold.slice(0,100));
    initial.push({hold:collectionHold(selected.length,selected[0].depth),keys:selected.map(g=>g.key)});
    cold=cold.filter(g=>!selected.includes(g));
  }
  const [day,night]=shifts;
  const daily=(day.starts+night.starts)*0.008+(day.results+night.results)*0.0015;
  return {shifts,initial,daily,groups:automatic.length,manual:rows.length-automatic.length};
}
