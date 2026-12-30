import {it,expect} from 'vitest';
import {runReceipt} from './run-receipt';

const historical = {status:'failed',receipt:null,provider:null,error:'collection_start_not_created',cost:0,held:0};
it('identifies historical run absence without attributing a zero quote to Apify',()=>{
  expect(runReceipt(historical)).toEqual({start:'No start found in checked history',amount:'$0.0000 recorded cost'});
});
it('separates explicit rejection from an uncertain HTTP response',()=>{
  expect(runReceipt({...historical,error:'apify_allowance',receipt:'http_402'})).toEqual({
    start:'Start rejected (HTTP 402)',amount:'$0.0000 recorded cost'});
  expect(runReceipt({...historical,status:'unknown',error:'apify_uncertain',receipt:'http_500',cost:null,held:.047}))
    .toEqual({start:'Unconfirmed start (HTTP 500)',amount:'$0.0470 pending reservation'});
});
it('distinguishes an adjustment and a conservative settlement from a matching price',()=>{
  const receipt={...historical,status:'completed',error:null,provider:'SUCCEEDED',receipt:'accepted',cost:.0095};
  expect(runReceipt({...receipt,adjustment:.0015}).amount).toBe('$0.0095 including $0.0015 adjustment');
  expect(runReceipt({...receipt,conservative:true}).amount).toContain('provider figures differ');
});
it('still shows a real final provider price for a failed run',()=>{
  expect(runReceipt({...historical,error:'provider_run_failed',receipt:'accepted',provider:'FAILED',cost:.009}).amount)
    .toBe('$0.0090 provider-reported cost');
});
