import {describe,it,expect} from 'vitest';
import {messageCostMicros} from './message-cost';
describe('Twilio USD message cost',()=>{
 it.each([['-0.0237',23700],['0.0237',23700],['0',0],['-0.0000001',1],['-1.9999999',2000000]])('parses %s without floating point loss',(price,micros)=>expect(messageCostMicros(price,'USD')).toBe(micros));
 it.each([null,undefined,'','NaN','Infinity','garbage','1e3',' 0.02',0.02])('keeps unknown/invalid prices reserved: %s',price=>expect(messageCostMicros(price,'usd')).toBeNull());
 it.each(['eur',null,undefined,''])('does not confuse %s with dollars',currency=>expect(messageCostMicros('-0.03',currency)).toBeNull());
});
