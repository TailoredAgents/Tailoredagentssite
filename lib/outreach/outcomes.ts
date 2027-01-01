export const partnerOutcomes = ["Partner offer declined","Partner interested","Partner next step agreed"] as const;
export function isPartnerOutcome(value?:string|null){
  return partnerOutcomes.some(o=>o===value);
}
export function canBookOutcome(value:string){
  return ["Client interested","Reached owner","Reached staff","Partner interested","Partner next step agreed"].includes(value);
}
export function canScheduleCallback(value:string){
  return !["Wrong number","Do not contact","Not interested","Partner offer declined","Partner interested"].includes(value);
}
export const outcomes = ["No answer","Voicemail","Reached staff","Reached owner","Client interested","Callback requested","Not interested","Wrong number","Do not contact",...partnerOutcomes] as const;
