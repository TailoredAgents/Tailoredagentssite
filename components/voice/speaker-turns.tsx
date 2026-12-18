"use client";

import {useEffect,useState,type RefObject} from "react";
import {Play} from "lucide-react";
import {speakerTurnsAction,requestCoachingReviewAction} from "@/lib/voice/actions";
import type {SpeechSegment} from "@/lib/voice/speech-audio";
import type {CallRecording} from "@/lib/voice/types";

const pivotLabels={
  natural:"Natural referral transition",missed:"Missed referral opportunity",terms:"Check the referral terms",
  timing:"Referral timing",next_step:"Agree on a referral next step",respect_stop:"Respect a firm stop"
};

function time(ms:number){
  const seconds=Math.floor(ms/1000);
  return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
}

export function SpeakerTurns({recording,audio}:{recording:CallRecording;audio:RefObject<HTMLAudioElement|null>}){
  const [open,setOpen]=useState(false);
  const [turns,setTurns]=useState<SpeechSegment[]>([]);
  const [notice,setNotice]=useState("");
  const [current,setCurrent]=useState(-1);
  const [coach,setCoach]=useState<Awaited<ReturnType<typeof speakerTurnsAction>>["coach"]>(null);
  const [sending,setSending]=useState(false);
  async function flag(reason:string){
    if(!coach||sending)return;
    setSending(true);
    try{
      if(!await requestCoachingReviewAction(recording.id,coach.id,reason))throw Error();
      setCoach({id:coach.id,feedback:null});
      setNotice("");
    }catch{setNotice("Review request failed. Reopen to retry.");}
    finally{setSending(false);}
  }
  async function play(t:SpeechSegment){
    const player=audio.current;
    if(!player)return;
    setNotice("");
    // The player uses preload="none". A seek before metadata loads can be lost.
    const seek=()=>{player.currentTime=Math.max(0,t.startMs/1000-.5);};
    try{
      if(player.readyState===0)player.addEventListener("loadedmetadata",seek,{once:true});
      else seek();
      await player.play();
    }catch{setNotice("Playback unavailable. Check the recording and try again.");}
    finally{player.removeEventListener("loadedmetadata",seek);}
  }
  const state=recording.speechState;
  useEffect(()=>{
    if(!open||state!=="ready")return;
    let stale=false;
    setNotice("Loading timed transcript…");
    speakerTurnsAction(recording.id).then(({turns:items,coach})=>{
      if(stale)return;
      setCoach(coach);
      setTurns(items);
      setNotice(items.length?"":"Timed transcript unavailable.");
    }).catch(()=>{if(!stale)setNotice("Unable to load the transcript. Reopen to retry.");});
    const player=audio.current;
    const tick=()=>setCurrent((player?.currentTime??0)*1000);
    player?.addEventListener("timeupdate",tick);
    return ()=>{stale=true;player?.removeEventListener("timeupdate",tick);};
  },[open,state,recording.id,audio]);

  if(!state)return null;
  if(state!=="ready")return <small>{state==="failed"?"Could not separate both sides of this call.":state==="paused"?"Timed transcript paused.":"Preparing timed transcript…"}</small>;
  return <details className="voice-turns" onToggle={e=>{
    setOpen(e.currentTarget.open);
    if(!e.currentTarget.open){setTurns([]);setCoach(null);}
  }}>
    <summary>Timed transcript</summary>
    {coach&&<section className="voice-coaching" aria-label="Private coaching">
      <strong>Private AI coaching</strong>
      {!coach.feedback?<p role="status">Review requested. Feedback hidden.</p>:<>
        {coach.feedback.pivot&&<p><strong>{pivotLabels[coach.feedback.pivot]}</strong>
          {coach.feedback.terms&&" · "+coach.feedback.terms}</p>}
        {([["What worked",coach.feedback.strength],["Try next time",coach.feedback.improvement]] as const).map(([label,note])=>note&&
          <article key={label}><strong>{label}</strong> {note.text}
            {note.evidence.map((q,i)=>{
              const turn=turns.find(t=>t.id===q.id&&t.role===q.role&&t.text.includes(q.quote));
              return turn&&<button type="button" key={i} onClick={()=>play(turn)}>
                <span><Play size={12} aria-hidden="true"/>{time(turn.startMs)} · {q.role==="caller"?"You":"Other side"} · “{q.quote}”</span>
              </button>;
            })}
          </article>)}
        {coach.feedback.alternative&&<p>Suggested wording · “{coach.feedback.alternative}”</p>}
        <details><summary>Request review</summary>
          <p>Choose a reason to hide this feedback and flag it for review.</p>
          <button type="button" disabled={sending} onClick={()=>flag("speaker")}>Wrong speaker</button>
          <button type="button" disabled={sending} onClick={()=>flag("interpretation")}>Misread the conversation</button>
        </details>
      </>}
    </section>}
    <p>Approximate times. Labels show the two sides of the line. Select a passage to listen.</p>
    {notice&&<p role="status">{notice}</p>}
    <div>{turns.map(t=><button type="button" key={t.id} aria-current={current>=t.startMs&&current<t.endMs?"true":undefined}
      onClick={()=>play(t)}>
      <span><Play size={13} aria-hidden="true"/>{time(t.startMs)}</span>
      <span><strong>{t.role==="caller"?"Caller":"Recipient"}</strong>{t.text}</span>
    </button>)}</div>
  </details>;
}
