import {formatEasternTime} from "../time";
export type OutreachDraft={version:string;subject:string;text:string};
export function followUpDraft(revision:string,appointment?:{id:string;version:string;upcoming:boolean;starts:string;person:string;location:string}|null):OutreachDraft{
  if(!appointment?.upcoming)return {version:revision,subject:"Following up from Tailored Agents",text:"Thanks for speaking with me. Is there anything you’d like me to clarify about working with Tailored Agents?"};
  const when=formatEasternTime(appointment.starts);
  return {version:[revision,appointment.id,appointment.version].join(":"),subject:"Tailored Agents appointment confirmation",
    text:"Confirming your "+(appointment.location==="By phone"?"call":"visit")+" with "+appointment.person+" from Tailored Agents on "+when+" Eastern. Please let me know if you need a different time."};
}
