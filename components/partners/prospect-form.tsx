"use client";
import {useState,type ReactNode} from "react";
import {useRouter} from "next/navigation";
import {partnerStep} from "@/lib/partners/prospect-actions";

export function ProspectForm({children,id,step,label,className}:{children:ReactNode;id:string;step:string;label:string;className?:string}){
  const router=useRouter();
  const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
  return <form className={className} onSubmit={async e=>{
    e.preventDefault();
    if(busy)return;
    const data=new FormData(e.currentTarget,(e.nativeEvent as SubmitEvent).submitter);
    data.set("id",id);
    if(!data.has("step"))data.set("step",step);
    setBusy(true);setNotice("");
    try{
      const result=await partnerStep(data);
      if(result.href)router.push(result.href);
      else{
        setNotice(result.error||result.message||"Saved.");
        if(!result.error)router.refresh();
      }
    }catch{setNotice("Unable to confirm. Refresh Partners before retrying.");}
    finally{setBusy(false);}
  }}>
    {children}
    <button className="dashboard-secondary-button" type="submit" disabled={busy}>{busy?"Working…":label}</button>
    {notice&&<p role="status">{notice}</p>}
  </form>;
}
