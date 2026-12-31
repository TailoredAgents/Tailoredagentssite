import {expect,it} from 'vitest';
import {inspectAccessLog} from './access-log';

const created_at=new Date('2026-12-31T19:00:00Z');
const src='https://www.facebook.com/groups/12345/';
const sibling=src.replace('12345','123456');
const run={created_at,build_ref:'build1234',source_snapshot:[{id:'a',url:src},{id:'b',url:sibling}]};
const lines=(...messages:string[])=>[
  'ACTOR:  Pulling container image of build build1234 from registry.',
  'ACTOR:  Running under "LIMITED_PERMISSIONS".',
  'ACTOR:  Running in restricted permission mode set by the token. Things may break!',
  '[GROUP_FEED] Page payload length: 429 (Processing: 1) fetched in 403 ms',
  ...messages,'[GROUP_FEED] Processed 2/2 group(s).','Crawl finished.',
  '[MAIN] Dataset item count: 3 | username: synthetic','✓ 3 row(s) delivered. If this saved you time, a quick review helps a lot:',
].map(line=>created_at.toISOString()+'  '+line).join('\n');

it('does not mistake server permissions, bytes or response times for access issues',()=>{
  expect(inspectAccessLog(lines(),run,3)).toEqual({complete:true,blocked:new Set()});
});
it.each(['primary login wall','fallback login wall','rate limited','HTTP 429','access denied','private group','HTTP 403','CAPTCHA'])('keeps attributable %s scoped to its exact URL',reason=>{
  const result=inspectAccessLog(lines('[GROUP_FEED] Group page request failed ('+reason+' for '+sibling+'); retrying'),run,3);
  expect(result).toEqual({complete:true,blocked:new Set(['b'])});
});
it('checks after the success marker too, even when the warning lacks a source',()=>{
  expect(inspectAccessLog(lines()+'\n'+created_at.toISOString()+'  Access denied',run,3).blocked).toEqual(new Set(['a','b']));
});
it('can identify a named numeric feed, never a similar alias or position',()=>{
  expect(inspectAccessLog(lines('[GROUP_FEED] Group 12345: rate limited'),run,3).blocked).toEqual(new Set(['a']));
  expect(inspectAccessLog(lines('login wall for '+src.replace('12345','alias')),run,3).complete).toBe(false);
});
it.each(['Processed 2/2','build1234','Crawl finished.','count: 3','3 row(s) delivered.','2026-12-31'])('requires intact %s evidence',marker=>{
  expect(inspectAccessLog(lines().replace(marker,'?'),run,3).complete).toBe(false);
});
