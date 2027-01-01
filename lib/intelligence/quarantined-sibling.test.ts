import {expect,it} from 'vitest';
import {settledSibling} from './settled-sibling';

// Anonymized Jan 1 six-feed interleaving. Digits are page requests,
// p/r payload and parse, s stop, w push, f older sample, g named read.
const order='g0 0 p r 0 g1 1 g2 2 p r 0 g3 3 p r 1 p r 0 p r 2 p r 1 p r 0 p r 3 p r 0 p r 1 p r 2 p r 1 p r 3 p r s w0 p r s f1 p r 2 p r 3 g4 4 e p r 2 g5 5 p r 3 p r 5 h p r s f2 p r 5 p r s f3 p r 5 e p r 5 h e p r s f5 h z g4 T r 4 p r 4 p r 4 p r 4 p r 4 p r s w4';
const source_snapshot=Array.from({length:6},(_,i)=>({id:String(i),url:'https://www.facebook.com/groups/1000'+i+'/'}));
const counts=source_snapshot.map(({id},i)=>({source_id:id,coverage:i===4?'invalid':i?'empty':'covered',
  returned:i===4?1:i?0:2,quarantined:i===4}));
const start=new Date('2027-01-01T18:55:00Z'),since=new Date(+start-30*60000);
function fixture(){
  const pages=Array(6).fill(0);
  const lines=order.split(' ').flatMap(key=>{
    const i=Number(key.slice(-1));
    if(/^\d$/.test(key))return 'fetching page for 1000'+i+' with cursor: '+(pages[i]++?'cursor000'+pages[i]:'null');
    switch(key[0]){
      case 'g':return 'Read the group page for '+source_snapshot[i].url+'.';
      case 'p':return 'Page payload length: 587655 (Processing: 1) fetched in 500 ms';
      case 'r':return 'Page parsed into 4 lines';
      case 's':return 'Hit 5 consecutive pages outside the requested window (newer than 1 hour). Stopping pagination.';
      case 'w':return 'Waiting for final '+counts[i].returned+' items to push for group 1000'+i+'...';
      case 'f':return 'Group 1000'+i+': fetched 15 post(s) covering 2026-12-31T15:50:26.000Z → 2027-01-01T17:26:44.000Z, but none survived the active filter(s): newer-than=1 hour.';
      case 'e':return 'Feed page request failed: The internal HTTP library has thrown an error:; retrying';
      case 'h':return 'Feed page retry failed: fallback returned an HTML error page instead of the feed';
      case 'z':return ['Request failed: Both connections failed (last: fallback returned an HTML error page instead of the feed)','Retrying...','Reloading the group page on the new connection...'];
      case 'T':return ['Group page reloaded; retrying from the same position.','Page payload length: 966942 (Processing: 2) fetched in 1330 ms'];
      default:throw Error('Unknown fixture event');
    }
  });
  return ['ACTOR: Pulling container image of build build1234 from registry.',...lines.map(x=>'[GROUP_FEED] '+x),
    '[GROUP_FEED] Processed 6/6 group(s).','Crawl finished.','[MAIN] Dataset item count: 3','✓ 3 row(s) delivered.']
    .map((x,i)=>new Date(+start+i*100).toISOString()+' '+x).join('\n');
}
it('keeps only the completed older sample before the unassigned failures in the six-group sequence',()=>{
  const check=(log:string,i=1)=>settledSibling(log,{url:source_snapshot[i].url,start,since,build:'build1234',
    hours:1,total:3,groups:6,source_snapshot},counts);
  const log=fixture();
  expect(check(log)).toMatchObject({pages:32,sample:{kind:'filtered'}});
  for(const i of [0,2,3,4,5])expect(check(log,i)).toBeUndefined();
  for(const change of ['login wall','rate limit','unexpected error','privacy warning','access denied'])
    expect(check(log.replace('Retrying...',change))).toBeUndefined();
  expect(check(log.replace('Processing: 2','Processing: 1'))).toBeUndefined();
  expect(check(log.replace('Group 10001:', 'Group 10005:'))).toBeUndefined();
  expect(check(log.replace('17:26:44','18:21:00'))).toBeUndefined();
});
