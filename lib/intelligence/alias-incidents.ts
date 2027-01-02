// Only independently verified group/permalink pairs rejected by the old parser.
// Digests pin the exact paid run and (run, group, alias, post ID, publication ms).
const expiry='2027-02-01T04:59:00.000Z';
export function aliasIncident(group:string){
  switch(group){
    case '653609307153887':return {expiry,alias:'warnerrobins',size:10,fix:'0f003eb',
      run:'0e1fc6f6a8eee600b18af96347942ec52b714b8291d66f11229246fcc6a18900',
      row:'b2bce2f0b0b529674d10311f5c2805a39c698aa135a1699d2e76fe1a59704c32'};
    case '377050122475767':return {expiry,alias:'AtlantaWEP',size:1,fix:'84e95e9',
      run:'6a827944ac88f96db2f8c69d84d1f9f8be85b55642e47ec8830063365c78e661',
      row:'507d3c105622b9538fff62391c3273ff776b6d3a7f5051defc4d43834b15f01a'};
  }
}
