import {it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
import {splitSpeech} from "./speech-audio";
import {tracks} from "../../tests/voice/tracks";

it("retains low and short speech, shared timing and interruptions",()=>{
  const {windows,audio}=splitSpeech(tracks(8,[[0,.5,1.8,120],[1,1.5,2],[0,6,6.14]]),8);
  expect(windows.map(w=>[w.role,w.startMs,w.endMs])).toEqual([
    ["caller",360,1980],["recipient",1360,2180],["caller",5860,6320]]);
  const a=audio(windows[0]),b=audio(windows[1]);
  expect(a.readUInt16LE(22)).toBe(1);
  expect(a.readInt16LE(44+140*16)).toBe(120);
  expect(b.readInt16LE(44+140*16)).toBe(2000);
});
it("splits continuous turns at bounded nonduplicated offsets",()=>{
  const {windows,audio}=splitSpeech(tracks(70,[[0,0,62],[1,63,66]]),70);
  expect(windows.length).toBeGreaterThan(3);
  for(const [i,w] of windows.entries()){
    expect(audio(w).length).toBeLessThanOrEqual(320044);
    if(i&&w.role==="caller")expect(w.startMs).toBe(windows[i-1].endMs);
  }
});
it("rejects malformed WAVs, silence, missing tracks, duplicates and duration drift",()=>{
  const mono=tracks();mono.writeUInt16LE(1,22);
  const duplicate=tracks();
  for(let i=44;i<duplicate.length;i+=4)duplicate.writeInt16LE(duplicate.readInt16LE(i),i+2);
  for(const b of [mono,duplicate,tracks(4,[]),tracks(4,[[1,0,2]]),tracks().subarray(0,80),tracks(7)]){
    expect(()=>splitSpeech(b,4)).toThrow();
  }
});
