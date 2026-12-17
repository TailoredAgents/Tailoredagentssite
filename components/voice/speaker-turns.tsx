"use client";

import {useEffect,useState,type RefObject} from "react";
import {Play} from "lucide-react";
import {speakerTurnsAction} from "@/lib/voice/actions";
import type {SpeechSegment} from "@/lib/voice/speech-audio";
import type {CallRecording} from "@/lib/voice/types";

function time(ms:number){
  const seconds=Math.floor(ms/1000);
  return Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");
}

export function SpeakerTurns({recording,audio}:{recording:CallRecording;audio:RefObject<HTMLAudioElement|null>}){
  const [open,setOpen]=useState(false);
  const [turns,setTurns]=useState<SpeechSegment[]>([]);
  const [notice,setNotice]=useState("");
  const [current,setCurrent]=useState(-1);
  const state=recording.speechState;
  useEffect(()=>{
    if(!open||state!=="ready")return;
    let stale=false;
    setNotice("Loading timed transcript…");
    speakerTurnsAction(recording.id).then(items=>{
      if(stale)return;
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
    if(!e.currentTarget.open)setTurns([]);
  }}>
    <summary>Timed transcript</summary>
    <p>Approximate times. Labels show the two sides of the line. Select a passage to listen.</p>
    {notice&&<p role="status">{notice}</p>}
    <div>{turns.map(t=><button type="button" key={t.id} aria-current={current>=t.startMs&&current<t.endMs?"true":undefined}
      onClick={async()=>{
        const player=audio.current;
        if(!player)return;
        setNotice("");
        try{
          player.currentTime=Math.max(0,t.startMs/1000-.5);
          await player.play();
        }catch{setNotice("Playback unavailable. Check the recording and try again.");}
      }}>
      <span><Play size={13} aria-hidden="true"/>{time(t.startMs)}</span>
      <span><strong>{t.role==="caller"?"Caller":"Recipient"}</strong>{t.text}</span>
    </button>)}</div>
  </details>;
}
