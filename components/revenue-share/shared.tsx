'use client';
import {useState,useRef} from 'react';
import {useRouter} from 'next/navigation';
import {SIGNING_CONSENT} from '@/lib/revenue-share/contract';
export async function post(url:string,payload:unknown){const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}),data=await r.json();if(!r.ok)throw new Error(data.error??'The request could not be completed.');return data;}
export function AgentForm({children,label,submit,onSuccess}:{children?:React.ReactNode;label:string;submit:(data:FormData)=>Promise<unknown>;onSuccess?:(value:any)=>void}){const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),router=useRouter();return <form className="agent-form" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;setBusy(true);setMessage('');try{const result=await submit(new FormData(form));setMessage('Saved.');if(onSuccess)onSuccess(result);else router.refresh();}catch(error){setMessage(error instanceof Error?error.message:'Please try again.');}finally{setBusy(false);}}}><fieldset disabled={busy}>{children}<button type="submit">{busy?'Please wait…':label}</button></fieldset><p role="status" aria-live="polite">{message}</p></form>;}
export function Input({name,label,type='text',value,required=true,min,step}:{name:string;label:string;type?:string;value?:string|number;required?:boolean;min?:number;step?:string}){return <label>{label}<input name={name} type={type} defaultValue={value} required={required} min={min} step={step}/></label>;}
export function Textarea({name,label,value,rows=4,required=true}:{name:string;label:string;value?:string;rows?:number;required?:boolean}){return <label>{label}<textarea name={name} defaultValue={value} rows={rows} required={required}/></label>;}
export function SignatureForm({name,digest,id,admin=false,sender,recipient}:{name:string;digest:string;id:string;admin?:boolean;sender?:string;recipient?:string}){
 const [delivery,setDelivery]=useState('now'),delegate=delivery==='recruiter';
 const canvas=useRef<HTMLCanvasElement>(null),drawing=useRef(false),[drawn,setDrawn]=useState(false),[style,setStyle]=useState('typed');
 async function submit(f:FormData){
  if(style==='drawn'&&!drawn)throw new Error('Draw your signature or choose the typed signature option.');
  const signature={name:String(f.get('name')),digest,consent:f.get('consent')==='on',...(style==='drawn'?{image:canvas.current!.toDataURL('image/png')}:{})};
  return post(admin?'/api/revenue-share/admin':'/api/agreements',{action:admin?'sign_send':'sign',id,...(admin?{input:{...signature,delegate,...(delivery==='hold'?{releaseTo:recipient}:{})}}:{signature})});
 }
 return <AgentForm label={admin?(delivery==='hold'?'Sign and authorize later delivery':delegate?'Sign and release to recruiter':'Sign and send agreement'):'Sign agreement'} submit={submit}>
 <Input name="name" label="Your full name" value={name}/><label>Signature style<select value={style} onChange={e=>setStyle(e.target.value)}><option value="typed">Type my name</option><option value="drawn">Draw my signature</option></select></label>
 {style==='drawn'&&<><canvas ref={canvas} width={600} height={160} aria-label="Draw your signature" className="agent-signature" onPointerDown={e=>{const c=e.currentTarget;c.setPointerCapture(e.pointerId);drawing.current=true;setDrawn(true);const r=c.getBoundingClientRect(),ctx=c.getContext('2d')!;ctx.beginPath();ctx.moveTo((e.clientX-r.left)*600/r.width,(e.clientY-r.top)*160/r.height);}} onPointerMove={e=>{if(!drawing.current)return;const c=e.currentTarget,r=c.getBoundingClientRect(),ctx=c.getContext('2d')!;ctx.strokeStyle='#173d53';ctx.lineWidth=2.5;ctx.lineCap='round';ctx.lineTo((e.clientX-r.left)*600/r.width,(e.clientY-r.top)*160/r.height);ctx.stroke();}} onPointerUp={()=>{drawing.current=false;}} onPointerCancel={()=>{drawing.current=false;}}/><button type="button" onClick={()=>{canvas.current?.getContext('2d')?.clearRect(0,0,600,160);setDrawn(false);}}>Clear drawing</button></>}
 {admin&&<><label>Invitation delivery<select value={delivery} onChange={e=>setDelivery(e.target.value)}>
  <option value="now">Send when I sign</option>
  {recipient&&<option value="hold">Hold for my account or authorized MCP connection</option>}
  {sender&&<option value="recruiter">Let {sender} send from Partners</option>}
 </select></label>
 {delivery==='hold'&&<p>Signing authorizes your account and its permitted Operations connections to send this exact document once to {recipient}. No email goes out now. Void it to cancel.</p>}</>}
 <label className="agent-check"><input name="consent" type="checkbox" required/>{SIGNING_CONSENT}</label>
 </AgentForm>;}
export const money=(value:unknown)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(Number(value??0)/100);
