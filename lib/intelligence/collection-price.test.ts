import {describe,expect,it} from 'vitest';
import {collectionPrice} from './collection-price';

const run = {
  status:'SUCCEEDED',usageTotalUsd:.0095,chargedEventCounts:{start:1,row:1},
  accountedChargedEventCounts:{start:1,row:1},
  eventUsage:{start:{eventTotalUsd:.008},row:{eventTotalUsd:.0015}},
};
describe('collection price evidence',()=>{
  it('sums billed totals only once across multiple items without binary rounding drift',()=>{
    const bill={...run,usageTotalUsd:.0245,chargedEventCounts:{start:1,row:11},
      accountedChargedEventCounts:{start:1,row:11},eventUsage:{...run.eventUsage,row:{eventTotalUsd:.0165}}};
    expect(collectionPrice(bill).cost).toBe(24500);
  });
  it('uses flat unit rates from the run when no item breakdown is present',()=>{
    const pricingInfo={pricingPerEvent:{actorChargeEvents:{start:{eventPriceUsd:.008},row:{eventPriceUsd:.0015}}}};
    expect(collectionPrice({...run,eventUsage:undefined,pricingInfo}).cost).toBe(9500);
    expect(collectionPrice({...run,pricingInfo,usageTotalUsd:.008,eventUsage:{start:run.eventUsage.start}}).cost).toBeNull();
  });
  it.each([
    {usageTotalUsd:null},{usageTotalUsd:0},{usageTotalUsd:-1},{usageTotalUsd:Infinity},
    {eventUsage:{}},{eventUsage:{start:run.eventUsage.start,row:{eventTotalUsd:0}}},
    {accountedChargedEventCounts:{start:1}},{chargedEventCounts:{start:1,row:1.25}},
    {chargedEventCounts:null},{eventUsage:{...run.eventUsage,unknown:{eventTotalUsd:.001}}},
    {eventUsage:null,pricingInfo:{pricingPerEvent:{actorChargeEvents:{row:{eventTieredPricingUsd:{}}}}}},
  ])('does not turn incomplete billing into a settled price %#',patch=>{
    const bill={...run,...patch};
    expect(collectionPrice(bill).cost).toBeNull();
    expect(collectionPrice(bill,{signature:'unchanged'}).cost).toBeNull();
  });
  it('settles a stable itemized bill even when the optional accounted map is absent',()=>{
    const bill={...run,accountedChargedEventCounts:undefined,usageTotalUsd:.008};
    const first=collectionPrice(bill);
    expect(first.cost).toBeNull();
    expect(collectionPrice(bill,{signature:first.signature!}).cost).toBe(9500);
  });
  it('does not carry a previous discrepancy across changed prices',()=>{
    const old=collectionPrice({...run,usageTotalUsd:.008});
    const next={...run,usageTotalUsd:.011};
    expect(collectionPrice(next,{signature:old.signature!}).cost).toBeNull();
    expect(collectionPrice(next,{signature:collectionPrice(next).signature!}).cost).toBe(11000);
  });
});
