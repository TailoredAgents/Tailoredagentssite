import {isSalesCallback,installationForConsent,bookingScope} from '@/lib/assistant/durable-sales';
import styles from './consent.module.css';
import {BrandLogo} from '@/components/brand-logo';
import {headers} from 'next/headers';
import {ConsentForm} from './consent-form';
import {redirect} from 'next/navigation';
import {getDashboardAuth} from '@/lib/dashboard/auth';
import {getOptionalDashboardContext} from '@/lib/dashboard/data';
import {validateAuthorization,createConsent} from '@/lib/assistant/oauth';
import {cardRateLimit} from '@/lib/smart-cards/http';
import {hash} from '@/lib/assistant/oauth';
import {scopeLabels,isWriteScope} from '@/lib/assistant/config';
import type {Metadata} from 'next';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Connect your assistant',robots:{index:false,follow:false},referrer:'same-origin'};
export default async function Authorize({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 const raw=await searchParams;let v:Awaited<ReturnType<typeof validateAuthorization>>;
 try{if(Object.values(raw).some(x=>Array.isArray(x)))throw new Error();v=await validateAuthorization(raw as Record<string,string|undefined>);}catch{return <section className={styles.page}><div className={styles.card}><BrandLogo compact/><h1>Connection link unavailable</h1><p>Start a new connection from your assistant. The application or requested permissions could not be verified.</p></div></section>;}
 const context=await getOptionalDashboardContext();
 if(!context){const q=new URLSearchParams(Object.entries(raw).filter((e):e is [string,string]=>typeof e[1]==='string'));redirect('/sign-in?next='+encodeURIComponent('/oauth/operations/authorize?'+q));}
 const session=await getDashboardAuth()?.api.getSession({headers:await headers()});if(!session)redirect('/sign-in');
 await cardRateLimit('assistant:authorize',hash(context.user.id),30,60);
 const eligible=await installationForConsent(context,v.redirect_uri,[bookingScope]);
 if(isSalesCallback(context,v.redirect_uri)||(process.env.TA_SALES_BOOKING_DURABLE==='true'&&v.scopes.includes(bookingScope))){
  // A provider that omits scope must never fall back to general Operations access on this connection.
  if(!eligible||(v.scope!==undefined&&(v.scopes.length!==1||v.scopes[0]!==bookingScope)))
   return <section className={styles.page}><div className={styles.card}><BrandLogo compact/><h1>Booking connection unavailable</h1><p>Ask the owner to check booking access. This connection can only request Alex’s scheduling permission.</p></div></section>;
  v={...v,scopes:[bookingScope]};
 }
 const nonce=await createConsent(v,context,session.session.id);
 const booking=v.scopes.length===1&&v.scopes[0]===bookingScope;
 return <section className={styles.page}><div className={styles.card}><BrandLogo compact/><p className={styles.eyebrow}>PRIVATE WORKSPACE ACCESS</p><h1>Connect your assistant</h1><p><strong>{v.clientName}</strong> is requesting access to Tailored Agents Operations.</p><p>Account: <strong>{context.user.email}</strong><br/>Workspace: {context.workspace.name}</p><p>This application name is supplied by the connecting client. Only continue if you started this connection.</p><ConsentForm><input type="hidden" name="nonce" value={nonce}/>{v.scopes.map(scope=><label key={scope} className={styles.permission}><input type="checkbox" name={'scope:'+scope} required={!!eligible} defaultChecked={scope==='operations:read'} disabled={context.role==='viewer'&&isWriteScope(scope)}/> {scopeLabels[scope]}</label>)}{booking?
 <>
  <label className={styles.direct}><input name="directActions" type="checkbox" required={!!eligible}/> Allow booking agreed calls and making private links for my assigned leads. Every reservation requires prospect consent.</label>
  {eligible?<label className={styles.direct}><input type="checkbox" name="durableBooking" required/> <strong>Stay connected after I sign out</strong><br/>Also select direct booking above. This replaces my previous lasting booking connection. Grok can renew this access until revoked. Every bot on my account can use the connector. Pause writes or disconnect in Dashboard → Assistant → Settings. Only continue if you started this connection at {new URL(v.redirect_uri).origin}.</label>:null}
  <p>{eligible?'Select all three permissions to connect, or cancel.':'This connection ends with your sign-in.'} No inbox, outbound communications or general CRM permissions.</p>
 </>:<>{context.role!=='viewer'&&v.scopes.some(isWriteScope)&&<label className={styles.direct}><input type="checkbox" name="directActions"/> <strong>Allow direct actions without asking me each time</strong><br/>The bot may perform supported actions using the permissions selected above, including sending texts if selected. Activity is recorded; pause or disconnect it anytime in Assistant.</label>}<p>Leave direct actions off to review each proposed change in your dashboard. Your selected permissions and existing spending limits apply in either mode. Agreement delivery requires separate permission and your personal signature and release in Finance. Other email sending stays in your Mail connection. This connection expires with the sign-in used here (up to 14 days); signing out or losing account access stops it.</p></>}<div className={styles.actions}><button name="decision" value="allow" className={styles.primary}>Allow selected access</button>{' '}<button name="decision" formNoValidate value="deny">Cancel</button></div></ConsentForm></div></section>;
}
