import {isPartnerOutcome} from "./outcomes";
import type {Entry} from "./performance";

export function performanceMetrics(rows:Entry[],asOf=Date.now()){
  const live=rows.filter(r=>!r.internal);
  const calls=live.filter(r=>r.kind==="call");
  const dials=calls.filter(r=>r.status);
  const connected=dials.filter(r=>r.answered);
  const seconds=connected.reduce((s,r)=>s+(r.seconds??0),0);
  const pending=connected.filter(r=>r.seconds==null).length;
  const duration=connected.length===0?"Includes voicemail":(pending===connected.length?"Duration pending":Math.floor(seconds/60)+"m "+seconds%60+"s"+(pending?" · "+pending+" pending":""))+" · includes voicemail";
  const conversations=connected.filter(r=>!!r.role);
  const decision=conversations.filter(r=>r.role==="Owner"||r.role==="Decision-maker");
  const converted=conversations.filter(r=>r.booked&&!isPartnerOutcome(r.outcome));
  const offers=conversations.filter(r=>isPartnerOutcome(r.outcome));
  const agreed=offers.filter(r=>r.outcome==="Partner next step agreed");
  const meetings=live.filter(r=>r.kind==="booking"&&r.booked&&r.outcome!=="Partner meeting booked");
  const partnerMeetings=live.filter(r=>r.kind==="booking"&&r.booked&&r.outcome==="Partner meeting booked");
  const callbacks=live.filter(r=>r.kind==="callback");
  const due=callbacks.filter(r=>r.result!=="Replaced" && r.result!=="Upcoming" && Date.parse(r.at)<=asOf);
  const onTime=due.filter(r=>r.result==="On time");
  const unique=new Set(dials.map(r=>r.business||r.member));
  const rate=(n:number,total:number)=>total?Math.round(100*n/total)+"%":"—";
  return [
    {name:"Prospect dials",value:dials.length,detail:unique.size+" unique businesses or entries",rows:dials},
    {name:"Connected",value:connected.length,detail:duration,rows:connected},
    {name:"Conversations",value:conversations.length,detail:rate(conversations.length,dials.length)+" of dials",rows:conversations},
    {name:"Decision-makers",value:decision.length,detail:rate(decision.length,conversations.length)+" of conversations",rows:decision},
    {name:"Meetings booked",value:meetings.length,detail:"Active non-partner bookings",rows:meetings},
    {name:"Partner offers",value:offers.length,detail:offers.filter(r=>r.outcome==="Partner interested").length+" interested without a next step",rows:offers},
    {name:"Partner conversion",value:rate(agreed.length,offers.length),detail:agreed.length+" of "+offers.length+" offers led to an agreed next step",rows:agreed},
    {name:"Partner meetings",value:partnerMeetings.length,detail:"Active partner bookings",rows:partnerMeetings},
    {name:"Sales conversion",value:rate(converted.length,conversations.length),detail:converted.length+" of "+conversations.length+" conversations booked",rows:converted},
    {name:"Callbacks on time",value:rate(onTime.length,due.length),detail:onTime.length+" of "+due.length+" due · "+callbacks.filter(r=>r.result==="Overdue").length+" overdue",rows:callbacks},
    {name:"Staff",value:conversations.filter(r=>r.role==="Staff").length,detail:"Conversations with staff",rows:conversations.filter(r=>r.role==="Staff")},
    ...([
      ["Voicemail",dials.filter(r=>r.outcome==="Voicemail")],
      ["Needs outcome",dials.filter(r=>!r.outcome)],
      ["Unverified attempts",calls.filter(r=>!r.status)],
      ["Manual outcomes",live.filter(r=>r.kind==="manual")],
      ["Cancelled meetings",live.filter(r=>r.kind==="booking"&&r.cancelled)],
      ["Internal tests",rows.filter(r=>r.kind==="call"&&r.internal)],
    ] as [string,Entry[]][]).map(([name,items])=>({name,value:items.length,detail:"",rows:items}))
  ];
}
