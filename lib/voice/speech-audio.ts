import "server-only";

const rate=8000;
const frame=160; // 20 ms on the common recording clock
export type SpeechWindow={id:string;role:"caller"|"recipient";startMs:number;endMs:number};
export type SpeechSegment=SpeechWindow & {text:string};
export class UnusableAudio extends Error {}

function pcmData(wav:Buffer,seconds:number){
  const bad=()=>new UnusableAudio("Unsupported or incomplete dual recording");
  if(!Number.isInteger(seconds)||seconds<1||seconds>3610||wav.length<44||
     wav.length>(seconds+1)*rate*4+65536||wav.toString("ascii",0,4)!=="RIFF"||
     wav.readUInt32LE(4)+8!==wav.length||wav.toString("ascii",8,12)!=="WAVE")throw bad();
  let format=false, data:Buffer|undefined;
  for(let pos=12;pos<wav.length;){
    if(pos+8>wav.length)throw bad();
    const key=wav.toString("ascii",pos,pos+4),size=wav.readUInt32LE(pos+4);
    pos+=8;
    if(pos+size>wav.length)throw bad();
    if(key==="fmt "){
      if(format||size<16||wav.readUInt16LE(pos)!==1||wav.readUInt16LE(pos+2)!==2||
         wav.readUInt32LE(pos+4)!==rate||wav.readUInt32LE(pos+8)!==rate*4||
         wav.readUInt16LE(pos+12)!==4||wav.readUInt16LE(pos+14)!==16)throw bad();
      format=true;
    }
    if(key==="data"){
      if(!format||data||!size||size%4||Math.abs(size/(4*rate)-seconds)>1)throw bad();
      data=wav.subarray(pos,pos+size);
    }
    pos+=size+(size%2);
  }
  if(!data)throw bad();
  return data;
}

// Energy windows give approximate seek points, never word boundaries or speaker identity.
export function splitSpeech(wav:Buffer,seconds:number){
  const data=pcmData(wav,seconds), count=data.length/4;
  const power:[number[],number[]]=[[],[]];
  let shared=0,correlated=0;
  for(let i=0;i<count;i+=frame){
    let a=0,b=0,cross=0;
    const stop=Math.min(count,i+frame);
    for(let j=i;j<stop;j++){
      const x=data.readInt16LE(j*4),y=data.readInt16LE(j*4+2);
      a+=x*x;b+=y*y;cross+=x*y;
    }
    power[0].push(Math.sqrt(a/(stop-i)));
    power[1].push(Math.sqrt(b/(stop-i)));
    if(Math.min(a,b)>frame*40**2){
      shared++;
      if(Math.abs(cross)>0.88*Math.sqrt(a*b))correlated++;
    }
  }
  if(correlated>=5 && correlated>=shared*.35)throw new UnusableAudio("Possible channel bleed");
  const windows:SpeechWindow[]=[];
  for(const channel of [0,1] as const){
    const levels=power[channel];
    const sorted=levels.slice().sort((a,b)=>a-b);
    const threshold=Math.max(45,Math.min(sorted[Math.floor(sorted.length*.1)]*3,sorted[Math.floor(sorted.length*.95)]*.45));
    let first=-1,last=-1,active=0,isolated=0,previousEnd=0;
    const emit=()=>{
      if(active>=4){
        // Small gaps stay inside a phrase. Long turns split without duplicating samples.
        let begin=Math.max(previousEnd,first-7);
        const end=Math.min(levels.length,last+10);
        while(begin<end){
          let next=end;
          if(end-begin>1000){
            next=begin+1000;
            for(let i=begin+999;i>=begin+750;i--)if(levels[i]<levels[next])next=i;
          }
          windows.push({id:channel+"-"+begin,role:channel===0?"caller":"recipient",
            startMs:begin*20,endMs:Math.min(count/8,next*20)});
          begin=next;
        }
        previousEnd=end;
      }
      first=-1;active=0;
    };
    for(let i=0;i<levels.length;i++){
      if(levels[i]<threshold)continue;
      if(first>=0&&i-last>24)emit();
      if(first<0)first=i;
      if(levels[i]>power[1-channel][i]*2)isolated++;
      last=i;active++;
    }
    emit();
    if(isolated<5||!windows.some(w=>w.role===(channel===0?"caller":"recipient")))
      throw new UnusableAudio("Cannot distinguish the two tracks");
  }
  windows.sort((a,b)=>a.startMs-b.startMs);
  function audio(w:SpeechWindow){
    const start=w.startMs*8,end=w.endMs*8;
    const out=Buffer.alloc(44+(end-start)*2);
    out.write("RIFF");out.writeUInt32LE(out.length-8,4);out.write("WAVEfmt ",8);
    out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);
    out.writeUInt32LE(rate,24);out.writeUInt32LE(rate*2,28);
    out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);
    out.write("data",36);out.writeUInt32LE(out.length-44,40);
    const offset=w.role==="caller"?0:2;
    for(let i=start;i<end;i++)out.writeInt16LE(data.readInt16LE(i*4+offset),44+(i-start)*2);
    return out;
  }
  return {windows,audio};
}
