import {expect,it,vi} from "vitest";
import {damiPlan,damiStarterMicros,inspectDamiTrial,type DamiTrial} from "./dami";

const group="https://www.facebook.com/groups/fictional/";
const url=group+"permalink/77/";
const time="2026-12-28T18:04:11.000Z";
const trial:DamiTrial={
  sources:[{url:group,publicVerified:true,collectionApproved:true}],
  since:"2026-12-28T18:00:00Z",asOf:"2026-12-28T18:15:00Z",depth:20,holdMicros:20000
};
const row={
  ok:true,recordType:"post",charged:true,inputUrl:group,facebookUrl:group,groupId:"123",groupPrivacy:"Public group",
  id:"77",legacyId:null,url,time,timestamp:Date.parse(time)/1000,text:"How do you track estimates?",
  user:{id:"fictional",name:null},topComments:[
    {date:time,text:"We enter every line twice.",profileName:"Example",commentUrl:url+"?comment_id=98"}
  ],
};
const receipt={status:"SUCCEEDED",datasetComplete:true,usageTotalUsd:.00269};

it("previews the exact narrow candidate contract without starting an actor",()=>{
  const fetcher=vi.fn(()=>{throw Error("no network")});
  vi.stubGlobal("fetch",fetcher);
  try {
    const plan=damiPlan({...trial,sources:[...trial.sources,{...trial.sources[0],url:"https://www.facebook.com/groups/2/"}],holdMicros:30000});
    expect(plan.input).toMatchObject({onlyPostsNewerThan:trial.since,onlyPostsOlderThan:trial.asOf,resultsLimit:40,
      maxPostsPerGroup:20,includeTopComments:true,includeGroupInfo:true,maxCommentsPerPost:0,onlyNewPosts:false});
    expect(plan.maxListedMicros).toBe(29600);
    expect(plan.maxTotalChargeUsd).toBe(.03);
    expect(damiStarterMicros(2520,1935)).toBe(6375150);
    expect(()=>damiStarterMicros(1,-1)).toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  }finally{vi.unstubAllGlobals();}
});
it("excludes private, unapproved, duplicate, unbounded and underfunded inputs",()=>{
  const source=trial.sources[0];
  for(const override of [
    {sources:[{...source,publicVerified:false}]},{sources:[{...source,collectionApproved:false}]},
    {sources:[source,source]},{sources:[]},{sources:[{...source,url}]},
    {depth:0},{depth:501},{holdMicros:10000},{holdMicros:500001},
    {asOf:trial.since},{since:"2026-12-01T18:00:00Z"}
  ])expect(()=>damiPlan({...trial,...override})).toThrow();
});
it("maps permalink IDs, dual timestamps and linked inline comments without trusting them for alerts",()=>{
  const result=inspectDamiTrial(trial,[row],receipt);
  expect(result).toMatchObject({coverage:"requires_independent_verification",checkpointEligible:false,issues:[],
    actualMicros:2690,estimateMicros:2690,returnedBySource:{[group]:1}});
  expect(result.samples[0]).toMatchObject({url:group+"posts/77/",postedAt:time,timeVerified:false,
    comments:[{id:"98",timeVerified:false,postedAt:time,text:"We enter every line twice."}]});
});
it("rejects unverifiable rows, disguised samples, comment mismatches and cross-group links",()=>{
  for(const invalid of [
    {_sample:true},{_uncharged:true},{recordType:"comment"},{groupPrivacy:"Private group"},{groupPrivacy:null},
    {inputUrl:"https://www.facebook.com/groups/22/"},{id:"88"},{timestamp:row.timestamp+60},
    {time:trial.since,timestamp:row.timestamp+60},{url:"https://www.facebook.com/groups/333/posts/77/"},
    {topComments:[{...row.topComments[0],commentUrl:group+"posts/1/?comment_id=98"}]},
    {time:"2026-12-28T17:59:00Z",timestamp:Date.parse("2026-12-28T17:59:00Z")/1000}
  ]){
    const result=inspectDamiTrial(trial,[{...row,...invalid}],receipt);
    expect(result.samples).toHaveLength(0);
    expect(result.coverage).toBe("incomplete");
  }
});
it("never infers coverage from a succeeded run, uncharged diagnostic or empty dataset",()=>{
  for(const code of ["STOPPED_EARLY","NO_RESULTS","NO_PUBLIC_POSTS","TIME_LIMIT","COST_LIMIT","RATE_LIMITED"]){
    const result=inspectDamiTrial(trial,[row,{_uncharged:true,ok:false,code}],receipt);
    expect(result.issues).toEqual([code]);
    expect(result.checkpointEligible).toBe(false);
  }
  expect(inspectDamiTrial(trial,[],{...receipt,usageTotalUsd:.002}).issues).toEqual(["missing_group"]);
  expect(inspectDamiTrial({...trial,depth:1},[row],receipt).issues).toContain("depth_reached");
  expect(inspectDamiTrial(trial,[row],{...receipt,status:"FAILED",datasetComplete:false,usageTotalUsd:null}).issues)
    .toEqual(["run_incomplete","missing_pages","cost_unknown"]);
});
it("counts duplicate rows in the price and keeps run receipts separate from charged markers",()=>{
  const result=inspectDamiTrial(trial,[row,row],{...receipt,usageTotalUsd:.020});
  expect(result.samples).toHaveLength(1);
  expect(result).toMatchObject({estimateMicros:3380,actualMicros:20000,
    issues:["duplicate_row","cost_mismatch","charge_limit"]});
});
