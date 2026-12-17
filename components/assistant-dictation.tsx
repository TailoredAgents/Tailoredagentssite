'use client';
import {Mic} from 'lucide-react';
import {useEffect,useRef,useState} from 'react';
import {dictationWav,DICTATION_RATE,type DictationResult} from '@/lib/assistant/dictation-contract';
export function AssistantDictation({disabled,onUse}:{disabled:boolean;onUse:(text:string)=>boolean}){
 const [available,setAvailable]=useState(false),[recording,setRecording]=useState(false),[busy,setBusy]=useState(false),[elapsed,setElapsed]=useState(0),[clip,setClip]=useState<Blob|null>(null),[clipURL,setClipURL]=useState(''),[transcript,setTranscript]=useState(''),[receipt,setReceipt]=useState<DictationResult|null>(null),[error,setError]=useState('');
 const recorder=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),timer=useRef<ReturnType<typeof setInterval>|null>(null),requestId=useRef<string|null>(null),alive=useRef(true),generation=useRef(0);
 function stop(){if(recorder.current?.state==='recording')recorder.current.stop();stream.current?.getTracks().forEach(t=>t.stop());if(timer.current)clearInterval(timer.current);timer.current=null;setRecording(false);}
 useEffect(()=>{alive.current=true;setAvailable(!!navigator.mediaDevices?.getUserMedia&&typeof MediaRecorder!=='undefined'&&typeof AudioContext!=='undefined');const hidden=()=>{if(document.hidden)stop();};document.addEventListener('visibilitychange',hidden);return()=>{alive.current=false;generation.current++;if(recorder.current?.state==='recording')recorder.current.stop();stream.current?.getTracks().forEach(t=>t.stop());if(timer.current)clearInterval(timer.current);document.removeEventListener('visibilitychange',hidden);};},[]);
 useEffect(()=>{if(!clip){setClipURL('');return;}const url=URL.createObjectURL(clip);setClipURL(url);return()=>URL.revokeObjectURL(url);},[clip]);
 useEffect(()=>{if(disabled&&recorder.current?.state==='recording')stop();},[disabled]);
 async function discard(){generation.current++;stop();setClip(null);setTranscript('');setReceipt(null);setError('');const id=requestId.current;requestId.current=null;if(id)try{await fetch('/api/assistant/dictation?id='+id,{method:'DELETE'});}catch{/* Preview expires automatically; the recording is only held in this browser. */}}
 async function start(){
  setError('');const current=++generation.current;try{const media=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});if(!alive.current||current!==generation.current){media.getTracks().forEach(t=>t.stop());return;}stream.current=media;
   const mime=['audio/webm;codecs=opus','audio/mp4'].find(type=>MediaRecorder.isTypeSupported(type)),capture=new MediaRecorder(media,mime?{mimeType:mime}:undefined),chunks:Blob[]=[];recorder.current=capture;
   capture.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};capture.onerror=()=>{stop();if(alive.current)setError('Recording stopped. You can type your message instead.');};capture.onstop=()=>{media.getTracks().forEach(t=>t.stop());if(alive.current&&generation.current===current){setClip(new Blob(chunks,{type:capture.mimeType}));setRecording(false);}if(timer.current)clearInterval(timer.current);timer.current=null;};
   capture.start(1000);setElapsed(0);setRecording(true);const started=Date.now();timer.current=setInterval(()=>{const seconds=Math.floor((Date.now()-started)/1000);setElapsed(seconds);if(seconds>=119)stop();},250);
  }catch{if(alive.current)setError('Microphone access was unavailable. Allow it in your browser or type your message.');}
 }
 async function readResponse(response:Response){const value=await response.json();if(!response.ok)throw new Error(value.error_description??'The voice note could not be transcribed.');setReceipt(value);if(value.status==='completed')setTranscript(value.transcript??'');else setError('The transcript is not confirmed. Check its saved status; it will not be sent again automatically.');}
 async function transcribe(){
  if(!clip)return;setBusy(true);setError('');try{
   if(requestId.current){await readResponse(await fetch('/api/assistant/dictation?id='+requestId.current,{cache:'no-store'}));return;}
   const audio=new AudioContext();let decoded:AudioBuffer;try{decoded=await audio.decodeAudioData(await clip.arrayBuffer());}finally{await audio.close();}
   if(!decoded.duration||decoded.duration>120)throw Error('Keep voice notes under two minutes. Record a shorter clip.');
   const length=Math.round(decoded.duration*DICTATION_RATE),offline=new OfflineAudioContext(1,length,DICTATION_RATE),source=offline.createBufferSource();source.buffer=decoded;source.connect(offline.destination);source.start();const rendered=await offline.startRendering(),wav=dictationWav(rendered.getChannelData(0));
   requestId.current=crypto.randomUUID();await readResponse(await fetch('/api/assistant/dictation?id='+requestId.current,{method:'POST',headers:{'content-type':'audio/wav'},body:new Uint8Array(wav)}));
  }catch(e){setError(e instanceof Error?e.message:'The voice note could not finish.');}finally{setBusy(false);}
 }
 return <details className="assistant-dictation" onToggle={e=>{if(!e.currentTarget.open&&recorder.current?.state==='recording')stop();}}><summary title="Voice note"><Mic size={19} aria-hidden="true"/><span>Voice note</span></summary><p>Record up to two minutes. The clip is sent to OpenAI and is not saved in our database. Its text preview expires after 24 hours or when discarded.</p>{!available&&<p>This browser cannot record here. You can use your keyboard’s dictation or type.</p>}{error&&<p role="alert">{error}</p>}{recording&&<p role="status">Recording · {elapsed}s / 120s</p>}
  {!clip&&!recording&&<button type="button" className="dashboard-secondary-button" disabled={!available||disabled||busy} onClick={()=>void start()}>Record voice note</button>}{recording&&<button type="button" className="dashboard-secondary-button" onClick={stop}>Stop recording</button>}
  {clip&&<><audio controls src={clipURL||undefined}/><div className="assistant-controls"><button type="button" className="dashboard-secondary-button" disabled={busy||disabled||receipt?.status==='completed'} onClick={()=>void transcribe()}>{busy?'Transcribing…':requestId.current?'Check transcript status':'Transcribe voice note'}</button><button type="button" className="dashboard-secondary-button" disabled={busy} onClick={()=>void discard()}>Discard voice note</button></div></>}
  {receipt?.status==='completed'&&<><label>Review voice-note text<textarea aria-label="Review voice-note text" rows={4} maxLength={8000} value={transcript} onChange={e=>setTranscript(e.target.value)}/></label><p>Check names, numbers and wording. Using this text does not send the chat message.</p><button type="button" className="dashboard-secondary-button" disabled={disabled||!transcript.trim()} onClick={()=>{if(onUse(transcript.trim()))void discard();else setError('The combined message exceeds 8,000 characters. Shorten the text before using it.');}}>Use text in message</button></>}
 </details>;
}
