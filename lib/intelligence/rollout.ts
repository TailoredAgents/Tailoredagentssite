import {z} from 'zod';
import {facebookUrl} from './contract';

const key=z.string().regex(/^[GE]\d{4}$/);
const text=z.string().trim().min(1);
const manifest=z.object({
 status:z.enum(['provisional','final']),source:text,
 pilotKeys:z.array(key).min(1).max(3),
 groups:z.array(z.object({
  rank:z.number().int().positive(),sourceRank:z.number().int().positive(),
  key,name:text,url:text,visibility:z.literal('public'),enabled:z.literal(false),
  reason:text,cases:z.number().int().nonnegative(),weeks:z.number().int().nonnegative(),rules:text,
 }).strict()).length(34),
}).strict();

// Offline evidence checks only. Never import this file as runtime settings or authorization.
export function validateRollout(input:unknown){
 const list=manifest.parse(input);
 const keys=new Set<string>(),urls=new Set<string>();
 let last=0;
 for(const group of list.groups){
  if(group.rank!==keys.size+1||group.sourceRank<=last)throw Error('Use contiguous ranks in research order, preserving original source ranks.');
  const url=facebookUrl(group.url,true);
  if(url!==group.url)throw Error('Use the canonical Facebook group URL, without tracking parameters.');
  if(keys.has(group.key)||urls.has(url.toLowerCase()))throw Error('Duplicate research key or Facebook group.');
  keys.add(group.key);urls.add(url.toLowerCase());last=group.sourceRank;
 }
 if(new Set(list.pilotKeys).size!==list.pilotKeys.length||list.pilotKeys.some(k=>!keys.has(k)))throw Error('Choose distinct pilot candidates from this list.');
 return list;
}

export function validateFinalRollout(input:unknown,baseline:unknown){
 const current=validateRollout(input),prior=validateRollout(baseline);
 if(current.status!=='final'||prior.status!=='provisional')throw Error('A final ranking and separate provisional baseline are required.');
 const identity=new Map(prior.groups.map(g=>[g.key,g.url]));
 for(const group of current.groups){
  if(identity.get(group.key)!==group.url)throw Error('Key or URL differs from the original 34. Reconcile with research before proceeding.');
 }
 return current;
}
