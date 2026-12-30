// Fixed reviewed identities from Pass 69. No grants or monitoring state here.
export const cohort = [
  ['E0002',13,'Bookkeepers Helping Bookkeepers','1753756208440623'],
  ['G0087',7,'Tax Preparer Networking and Support','807764778070594'],
  ['G0127',14,'Tax Pro Support','2344722262507201'],
  ['G0097',31,'Bookkeeping for Entrepreneurs and Small Business Owners','bookkeepingforentrepreneursandsmallbizowners'],
  ['G0196',36,'TAX PREPARER SUPPORT GROUP','468836959551586'],
  ['G0152',15,'CPAs & Accountants Helping Small Business Owners','1043562064382224'],
] as const;

export const needsControl=(key:string)=>key==='E0002'||key==='G0127';

export function cohortMembers<T extends {research_key?:string|null;research_rank?:number|null;url:string}>(rows:T[]) {
  return cohort.map(([key,rank,,slug])=>rows.find(g=>g.research_key===key && g.research_rank===rank &&
    g.url==='https://www.facebook.com/groups/'+slug+'/'));
}
