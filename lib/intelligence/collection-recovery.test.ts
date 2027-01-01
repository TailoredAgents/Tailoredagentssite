import {it,expect} from "vitest";
import {inspectUnknownStart} from "./collection-recovery";
import {comparisonWindow} from "./trailing-pages";

it("bounds the one-off comparison across Eastern midnight without annual repetition",()=>{
  expect(["2027-01-01T02:14:59Z","2027-01-01T02:15:00Z","2027-01-01T13:54:59Z",
    "2027-01-01T13:55:00Z","2028-01-01T03:00:00Z"].map(t=>comparisonWindow(new Date(t))))
    .toEqual([false,true,true,false,false]);
});

const created = "2026-11-30T15:31:00.000Z", now = new Date("2026-11-30T20:00:00Z");
const urls = ["https://www.facebook.com/groups/123/"];
const run = {id:"run12345",actId:"k2EGGSGLdqsrWoS6q",startedAt:created,defaultDatasetId:"data12345",defaultKeyValueStoreId:"store12345"};
const adaptive={since:created,hours:1,depth:30,holdMicros:75000};
const input={startUrls:urls.map(url=>({url})),maxItems:30,onlyPostsNewerThanHours:1,viewOption:"CHRONOLOGICAL",
  monitoringMode:false,includeComments:true,fetchAllComments:false,includeCommentReplies:false};
const detail={...run,options:{maxTotalChargeUsd:.075,restartOnError:false}};
it("matches the actor, adaptive inputs, execution identifiers and actual hard cap using read-only evidence",async()=>{
  const reconcile=(request:unknown,receipt:unknown,ten=false)=>inspectUnknownStart(created,urls,async path=>{
    if(path.startsWith("actors/memo23~facebook-public-group-posts-scraper/runs?"))return {data:{items:[run],total:1}};
    if(path==="key-value-stores/store12345/records/INPUT")return request;
    if(path==="actor-runs/run12345")return {data:receipt};
    throw Error("unexpected path");
  },now,ten?{...adaptive,trailingPages:10}:adaptive);
  expect(await reconcile({...input,dateWindowTrailingPages:10},detail,true)).toMatchObject({kind:'found'});
  expect(await reconcile(input,detail,true)).toBeNull();
  expect(await reconcile({...input,dateWindowTrailingPages:10},detail)).toBeNull();
  expect(await reconcile(input,detail)).toEqual({kind:"found",providerId:run.id,datasetId:run.defaultDatasetId});
  expect(await reconcile({...input,startUrls:[{url:"https://m.facebook.com/groups/123"}]},detail))
    .toEqual({kind:"found",providerId:run.id,datasetId:run.defaultDatasetId});
  expect(await reconcile({...input,maxItems:10},detail)).toBeNull();
  expect(await reconcile({...input,onlyPostsNewerThanHours:4},detail)).toBeNull();
  expect(await reconcile(input,{...detail,options:{...detail.options,maxTotalChargeUsd:.50}})).toBeNull();
  expect(await reconcile(input,{...detail,defaultDatasetId:"other123"})).toBeNull();
  await expect(reconcile(input,{...detail,actId:"other123"})).rejects.toThrow();
});
it("holds uncertain fees when history is pruned, incomplete or offset incorrectly",async()=>{
  const empty=async()=>({data:{total:0,items:[]}});
  expect(await inspectUnknownStart(created,urls,empty,new Date("2026-12-03T00:00:00Z"))).toBeNull();
  expect(await inspectUnknownStart(created,urls,async()=>({data:{total:5,items:[run]}}),now)).toBeNull();
  expect(await inspectUnknownStart(created,urls,async()=>({data:{total:0,items:[],offset:99}}),now)).toBeNull();
  expect(await inspectUnknownStart(created,urls,async()=>({data:{total:1,items:[run],count:0}}),now)).toBeNull();
});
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
