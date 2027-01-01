import {it,expect} from 'vitest';
import {settledSibling} from './settled-sibling';
import {filteredWindow} from './filtered-window';

const start=new Date('2027-01-01T18:10:00Z');
const ids=['11111','22222','33333','44444'];
const source_snapshot=ids.map(id=>({id,url:'https://www.facebook.com/groups/'+id+'/'}));
const r={source_snapshot,start,since:new Date(+start-1800000),url:source_snapshot[0].url,build:'fixture',total:4,groups:4,hours:1};
const counts=ids.map((source_id,i)=>({source_id,coverage:i?'covered':'empty',returned:[0,2,1,1][i]}));
const stop='Hit 5 consecutive pages outside the requested window (newer than 1 hour). Stopping pagination.';
const error='Feed page request failed: Impit Body read failed: error decoding response body for url (https://www.facebook.com/api/graphql/); retrying';
const result=['Page payload length: 402991 (Processing: 1) fetched in 429 ms','Page parsed into 4 lines'];
const page=(id:string,n:number)=>'fetching page for '+id+' with cursor: '+(n?'fictional'+n:'null');
const pages=(id:string,n:number)=>Array.from({length:n},(_,i)=>[page(id,i),...result]).flat();
const push=(i:number)=>'Waiting for final '+counts[i].returned+' items to push for group '+ids[i]+'...';
const events=[
  ...pages(ids[1],6),stop,push(1),...pages(ids[3],5),page(ids[3],5),
  'Group page request failed (Failed to connect to the server.); retrying '+r.url,
  'Group page retry also failed (Failed to connect to the server.) for '+r.url,
  'Initial fetch failed (Failed to connect to the server.); retrying, attempt 2/5',
  ...pages(ids[2],6),stop,push(2),...pages(ids[0],5),stop,
  'Group 11111: fetched 15 post(s) covering 2026-12-26T22:29:06.000Z → 2027-01-01T15:31:51.000Z, but none survived the active filter(s): newer-than=1 hour.',
  error,...result,stop,push(3),'Processed 4/4 group(s).',
];
const log=['ACTOR: Pulling container image of build fixture from registry.',
  ...events.map(e=>'[GROUP_FEED] '+e),'Crawl finished.','[MAIN] Dataset item count: 4','✓ 4 row(s) delivered.']
  .map((e,n)=>new Date(+start+n*500).toISOString()+' '+e).join('\n');

it('reconciles 23 pages and four returned rows without relaxing the historical parser',()=>{
  expect(filteredWindow(log,r).kind).toBe('unproven');
  expect(settledSibling(log,r,counts)).toMatchObject({pages:23,sample:{kind:'filtered'}});
});
it.each([
  [r.url,'https://www.facebook.com/groups/99999/'],
  ['Processed 4/4','Processed 3/4'],[stop,'pagination stopped'],
  [error,error+' login wall'],[error,error+'; blocked'],
  ['Page parsed into 4 lines','Page skipped'],['Group 11111:','Group 99999:'],
  ['1 items to push for group 33333','1 items to push for group 11111'],
  ['retrying, attempt 2/5','retrying, attempt 3/5'],
  ['2027-01-01T15:31:51','2027-01-01T18:04:00']
])('blocks inconsistent telemetry %s → %s',(a,b)=>{
  expect(settledSibling(log.replace(a,b),r,counts)).toBeUndefined();
});
