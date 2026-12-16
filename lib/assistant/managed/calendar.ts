import 'server-only';
import {createHash} from 'node:crypto';
import {z} from 'zod';
import {getCalendarEntry} from '@/lib/booking/staff';
import {asAssistant} from '../access';
import type {Principal} from '../oauth';
import type {RecordView} from './analysis';

const entries=z.array(z.object({workspace:z.uuid(),employee:z.string(),id:z.uuid(),sha256:z.string().regex(/^[a-f0-9]{64}$/)}).strict()).max(40);
export type CalendarSource={id:string;sha256:string};
const denied=()=>new Error('Calendar entry changed or unavailable');
export function calendarScope(p:Principal){
 const allowed=entries.parse(JSON.parse(process.env.TA_AGENT_CALENDAR??'[]')).filter(e=>
  e.workspace===p.context.workspace.id&&e.employee===p.context.user.id);
 if(!allowed.length)return;
 if(!p.context.user.email.endsWith('@example.test'))throw denied();
 return allowed.map(({id,sha256})=>({id,sha256}));
}
export function calendarDigest(lines:string[]){
 return createHash('sha256').update(JSON.stringify(lines)).digest('hex');
}
export async function readCalendar(p:Principal,sources:CalendarSource[]):Promise<RecordView[]>{
 return asAssistant(p,['operations:read'],false,async fresh=>{
  const allowed=calendarScope(fresh);
  const records:RecordView[]=[];
  for(const source of sources){
   if(!allowed?.some(e=>e.id===source.id&&e.sha256===source.sha256))throw denied();
   const slot=await getCalendarEntry(fresh.context,source.id);
   if(!slot||!slot.title||slot.status!=='blocked'||slot.allDay)throw denied();
   const lines=[slot.title,slot.startsAt+' to '+slot.endsAt,slot.location].filter(Boolean);
   if(calendarDigest(lines)!==source.sha256)throw denied();
   records.push({id:slot.id,kind:'calendar',title:'Calendar entry',revision:1,hash:source.sha256,partial:false,lines});
  }
  return records;
 });
}
