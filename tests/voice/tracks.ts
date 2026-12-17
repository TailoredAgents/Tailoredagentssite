// Deterministic PCM fixtures. Distinct frequencies make a channel swap observable.
export function tracks(seconds=4, windows:number[][]=[[0,0.2,0.7],[1,1,1.5],[0,2,2.5],[1,3,3.5]]){
  const b=Buffer.alloc(44+seconds*32000);
  b.write("RIFF");b.writeUInt32LE(b.length-8,4);b.write("WAVEfmt ",8);
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);
  b.writeUInt32LE(8000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);
  b.write("data",36);b.writeUInt32LE(b.length-44,40);
  for(const [channel,start,end,volume=2000] of windows){
    for(let i=Math.round(start*8000);i<Math.round(end*8000);i++){
      b.writeInt16LE(Math.round(volume*Math.cos((i-start*8000)*(channel?0.37:0.17))),44+4*i+channel*2);
    }
  }
  return b;
}
