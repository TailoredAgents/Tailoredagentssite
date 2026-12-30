export function syntheticPool() {
  const entries=Array.from({length:198},(_,i)=>({
    sourceKey:'G'+String(i+1).padStart(4,'0').replace(/^0100$/,'9999'),
    rank68:i+1, order:i+1, name:'Fictional group '+(i+1),
    url:'https://www.facebook.com/groups/'+(12345+i)+'/',
    list:i<42?'Primary':'Secondary',facebookVisibility:'public',collectionPermission:'unconfirmed',
    responsePermission:'unconfirmed',requiresFurtherVerification:true,enabled:false,
    proposedTier:i<6?'fast':i<30||i===42?'standard':i<102?'slow':null,
    monthlyPosts:30,rounded:false,priorCountedCases:2,observedCards:3,sampleMix:{P:1},
    visibleAdviceBy15OnNeeds:null,currentRuleSummary:'No promotion',role:'Verify role',reason:'Fictional sample',
  }));
  return {format:'TA comparison 69',enabled:false,primary:entries.slice(0,42),secondary:entries.slice(42)};
}
