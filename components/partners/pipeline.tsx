import Link from "next/link";
import {businessDateKey} from "@/lib/time";
import type {prospects,Prospect} from "@/lib/partners/prospects";
import {ProspectForm} from "./prospect-form";
import css from "./pipeline.module.css";

function status(p:Prospect){
  if(p.linked)return "Recruiter confirmed";
  if(p.destination&&p.status==="draft")return "Ready to send";
  if(p.status==="completed")return "Signed";
  if(p.status==="sent")return p.delivery==="sent"?"Awaiting signature":
    ["failed","uncertain"].includes(p.delivery||"")?"Check delivery":"Invitation queued";
  if(p.status==="draft")return "Company review";
  if(p.status)return p.status;
  return p.submitted?"Details submitted":p.next_step?"Next step agreed":"Interested";
}
export function PartnerPipeline({queue,partners,representative,focus}:{focus?:string;queue:Awaited<ReturnType<typeof prospects>>;partners:{id:string;name:string;organization:string}[];representative:string}){
  const {rows,manage,program}=queue;
  return <section className={"dashboard-panel "+css.queue}>
    <header><h2>Partner prospects</h2><span>{rows.length}</span></header>
    {!rows.length&&<p>Save a partner interest or next step in Outreach, or choose Add to Partners from Inbox details.</p>}
    {rows.map(p=><details key={p.id} open={focus===p.id||undefined} id={"prospect-"+p.id}>
      <summary><span><strong>{p.organization||p.name||p.phone||p.email}</strong>
        <small>{p.organization&&p.name?p.name+" · ":""}{p.source} · {p.recruiter||"Unassigned"}</small></span>
        <b>{status(p)}</b></summary>
      {(!p.agreement_id||p.status==="void")?<ProspectForm id={p.id} step="save" label={manage?"Save contact":"Submit to Finance"} className={css.form}>
        <input type="hidden" name="revision" value={p.revision}/>
        <div className={css.grid}>
          <label>Signer’s full name<input name="name" defaultValue={p.name} required/></label>
          <label>Signer email<input type="email" name="email" defaultValue={p.email} required/></label>
          <label>Legal organization, if any<input name="organization" defaultValue={p.organization}/></label>
          <label>Phone<input name="phone" defaultValue={p.phone}/></label>
          <label>Signer’s title or capacity<input name="title" defaultValue={p.title}/></label>
          <label>Legal address<input name="address" defaultValue={p.address}/></label>
        </div>
        {!manage&&<p>Finance will review these details before signing. No invitation goes out yet.</p>}
        {manage&&!program&&<p>Contact details can be saved now. <Link href="/dashboard/finance/agreements#setup">Review the live program</Link> before generating an agreement.</p>}
        {manage&&program&&<details>
          <summary>Prepare agreement · Live version {program.version}</summary>
          <input type="hidden" name="programId" value={program.id}/>
          <p>Confirm the signer and legal address above. Preparing a preview creates the signing contact and opens the agreement for your review.</p>
          <div className={css.grid}>
            <label>Partner record<select name="partnerId"><option value="">Create from these details</option>{partners.map(r=><option key={r.id} value={r.id}>{r.name} · {r.organization}</option>)}</select></label>
            <label>Effective date<input type="date" name="effectiveOn" defaultValue={businessDateKey()}/></label>
            <label>Your full legal name<input name="representativeLegalName" defaultValue={representative}/></label>
            <label>Your signing title<input name="representativeTitle"/></label>
            <label>Referral scope<textarea name="scope"/></label>
            <label>Term, cancellation and surviving rights<textarea name="cancellation"/></label>
            <label>Tax review reference<input name="taxEvidence"/></label>
          </div>
          <button className="dashboard-primary-button" type="submit" name="step" value="prepare">Preview agreement</button>
        </details>}
      </ProspectForm>:<div className={css.form}>
        <p>{p.email} {p.phone&&" · "+p.phone}</p>
        {p.ready&&p.destination&&<ProspectForm step="send" id={p.agreement_id} label="Send agreement">
          <input type="hidden" name="email" value={p.destination}/>
          <p>The company has signed. Send the signing invitation to <strong>{p.destination}</strong>.</p>
        </ProspectForm>}
        {manage&&<Link href={"/dashboard/finance/agreements/"+p.agreement_id}>Review agreement and delivery →</Link>}
        {manage&&p.status==="completed"&&!p.linked&&(p.recruiterAgreement?<ProspectForm id={p.id} step="link" label={"Confirm "+p.recruiter+" as recruiter"}>
          <input type="hidden" name="agreement" value={p.agreement_id}/>
          <input type="hidden" name="recruiter" value={p.recruiterAgreement}/>
          <p>Matched a <Link href={"/dashboard/finance/agreements/"+p.recruiterAgreement}>signed recruiter agreement</Link> under the same program.</p>
        </ProspectForm>:<p>Check <Link href="/dashboard/finance/agreements#referrals">Finance</Link> for a matching signed recruiter agreement.</p>)}
      </div>}
    </details>)}
  </section>;
}
