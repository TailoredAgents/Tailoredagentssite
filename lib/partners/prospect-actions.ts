"use server";
import {randomUUID} from "node:crypto";
import {z} from "zod";
import {revalidatePath} from "next/cache";
import {requireDashboardContext} from "@/lib/dashboard/data";
import {SalesAccessError} from "@/lib/sales/data";
import {linkRecruitment} from "@/lib/revenue-share/service";
import {sendAsRecruiter} from "@/lib/revenue-share/signing";
import {deliverAgreementInvitation} from "@/lib/revenue-share/worker";
import {directoryProspect,inboxProspect,prospects} from "./prospects";
import {saveProspect} from "./onboarding";

export async function partnerStep(form:FormData){
  const c=await requireDashboardContext(),data=Object.fromEntries(form);
  let message="Details saved for review.",href="";
  try{
    const id=z.uuid().parse(data.id);
    switch(data.step){
      case "contact":case "lead":case "inbox":{
        const prospect=data.step!=="inbox"?await directoryProspect(c,data.step,id):await inboxProspect(c,id,{
          ...z.object({name:z.string().max(300),organization:z.string().max(300),email:z.string().max(300),phone:z.string().max(100)}).parse(data),
          title:"",address:""
        });
        message=prospect?"Saved to Partners.":"Already assigned. Ask Finance to review.";
        if(prospect)href="/dashboard/partners?focus="+prospect+"#prospect-"+prospect;
        break;
      }
      case "save":case "prepare":{
        const agreement=await saveProspect(c,data,data.step==="prepare");
        if(agreement)href="/dashboard/finance/agreements/"+agreement;
        break;
      }
      case "send":{
        await sendAsRecruiter(c,id,z.email().parse(data.email));
        await deliverAgreementInvitation(c.workspace.id,id).catch(()=>false);
        message="Invitation queued. Check delivery in Finance.";
        break;
      }
      case "link":{
        const queue=await prospects(c);
        const p=queue.rows.find(row=>row.id===id);
        if(!queue.manage||!p?.recruiterAgreement||p.linked||p.agreement_id!==data.agreement||p.recruiterAgreement!==data.recruiter)
          return {error:"Refresh and review the signed agreements."};
        await linkRecruitment(c,{requestId:randomUUID(),partnerAgreementId:p.agreement_id,recruiterAgreementId:p.recruiterAgreement});
        message="Recruiter confirmed.";
        break;
      }
      default:return {error:"Unknown action."};
    }
    revalidatePath("/dashboard/partners");
    return {message,href};
  }catch(error){
    return {error:error instanceof SalesAccessError?error.message:error instanceof z.ZodError?"Check the required names, email and agreement details.":"Could not confirm this change. Refresh Partners to check its status."};
  }
}
