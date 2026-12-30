// The paid action accepts exactly this reviewed manifest. No implicit expansion.
export const observationPlan = [
  ['G0787',24,'4880379585346633','fast'],
  ['G0152',15,'1043562064382224','fast'],
  ['E0002',13,'1753756208440623','standard'],
  ['G0127',14,'2344722262507201','standard'],
  ['G0087',7,'807764778070594','standard'],
  ['G0097',31,'bookkeepingforentrepreneursandsmallbizowners','standard'],
  ['G0196',36,'468836959551586','standard'],
  ['E0010',9,'landscapebusiness','standard'],
  ['E0004',41,'2815042615255352','standard'],
  ['G0736',11,'buzzitmedia','standard'],
] as const;

export function observationGroups<T extends {research_key?:string|null;research_rank?:number|null;url:string}>(rows:T[]) {
  return observationPlan.map(([key,rank,slug])=>rows.find(g=>g.research_key===key && g.research_rank===rank &&
    g.url==='https://www.facebook.com/groups/'+slug+'/'));
}
