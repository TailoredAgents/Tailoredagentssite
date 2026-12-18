import {it,expect} from "vitest";
import {performanceMetrics} from "./metrics";
import type {Entry} from "./performance";

const base:Entry={member:"1",business:null,list:"Test",name:"Example",at:"2026-12-17T10:30:00Z",kind:"call",
  status:"no-answer",answered:false,role:null,outcome:"No answer",seconds:null,booked:false,cancelled:false,internal:false,result:null};
const connected={...base,answered:true,status:"completed",seconds:20};
const owner={...connected,role:"Owner",outcome:"Reached owner",booked:true};
const values=(items:Entry[])=>Object.fromEntries(performanceMetrics(items,Date.parse("2026-12-17T11:30:00Z")).map(c=>[c.name,c.value]));

it("separates personal callback failures, voicemail, staff, manual outcomes and internal tests",()=>{
  const rows:Entry[]=[{...base,status:null},base,base,{...connected,outcome:"Voicemail"},
    {...connected,outcome:"Reached staff",role:"Staff"},owner,{...owner,kind:"booking"},
    {...owner,internal:true},{...owner,kind:"manual"}];
  expect(values(rows)).toMatchObject({"Prospect dials":5,Connected:3,Conversations:2,"Decision-makers":1,
    Staff:1,Voicemail:1,"Unverified attempts":1,"Meetings booked":1,"Sales conversion":"50%","Internal tests":1,"Manual outcomes":1});
  expect(performanceMetrics(rows)[0].detail).toContain("1 unique");
});
it("credits agreed referral actions separately from sales, interest and standalone bookings",()=>{
  const agreed={...owner,outcome:"Partner next step agreed"};
  const rows:Entry[]=[owner,agreed,{...agreed,internal:true},{...agreed,kind:"manual"},
    {...agreed,answered:false},{...agreed,kind:"booking",outcome:"Partner meeting booked"},
    {...agreed,booked:false,outcome:"Partner interested"},{...agreed,booked:false,outcome:"Partner offer declined"}];
  expect(values(rows)).toMatchObject({"Partner offers":3,"Partner conversion":"33%","Partner meetings":1,
    "Sales conversion":"25%","Meetings booked":0});
});
it("uses only due commitments and never counts replacements as missed calls",()=>{
  expect(values(["Overdue","On time","Replaced","Late","Upcoming","On time"].map((result,i)=>({...base,result,
    kind:"callback",at:i===5?"2026-12-18T10:30:00Z":base.at})))).toMatchObject({"Callbacks on time":"33%"});
  expect(values([])).toMatchObject({"Callbacks on time":"—","Sales conversion":"—","Partner conversion":"—"});
});
