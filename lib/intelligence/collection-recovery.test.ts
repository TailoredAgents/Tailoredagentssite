import {it,expect} from "vitest";
import {inspectUnknownStart} from "./collection-recovery";

const created = "2026-11-30T15:31:00.000Z", now = new Date("2026-11-30T20:00:00Z");
const urls = ["https://www.facebook.com/groups/123/"];
const run = {id:"run12345",actId:"k2EGGSGLdqsrWoS6q",startedAt:created,defaultDatasetId:"data12345",defaultKeyValueStoreId:"store12345"};
it("reconciles absence only after complete actor history and a one-hour settling period",async()=>{
 let calls=0;
 const read=async()=>{calls++;return {data:{total:0,items:[]}};};
 expect(await inspectUnknownStart(created,urls,read,new Date("2026-11-30T15:40:00Z"))).toBeNull();
 expect(calls).toBe(0);
 expect(await inspectUnknownStart(created,urls,read,now)).toEqual({kind:"absent"});
});
it("reattaches only a matching group set and preserves ambiguous starts",async()=>{
 const read=async(path:string)=>path.includes("/runs?")?{data:{total:1,items:[run]}}:{startUrls:urls.map(url=>({url}))};
 expect(await inspectUnknownStart(created,urls,read,now)).toEqual({kind:"found",providerId:run.id,datasetId:run.defaultDatasetId});
 const ambiguous=async(path:string)=>path.includes("/runs?")?{data:{total:2,items:[run,{...run,id:"run67890"}]}}:{startUrls:urls.map(url=>({url}))};
 expect(await inspectUnknownStart(created,urls,ambiguous,now)).toBeNull();
});
it("does not adopt another project's run and fails closed on malformed provider history",async()=>{
 const other=async(path:string)=>path.includes("/runs?")?{data:{total:1,items:[run]}}:{startUrls:[{url:"https://www.facebook.com/groups/999/"}]};
 expect(await inspectUnknownStart(created,urls,other,now)).toEqual({kind:"absent"});
 await expect(inspectUnknownStart(created,urls,async()=>({data:{items:[]}}),now)).rejects.toThrow();
 expect(await inspectUnknownStart(created,urls,async()=>({data:{total:1500,items:Array.from({length:100},()=>({...run,startedAt:"2026-11-30T20:00:00.000Z"}))}}),now)).toBeNull();
});
