// Public About headers linked these exact named groups to their numeric IDs
// on 31 Dec 2026 (R6D). These are identity checks, never authorization.
const prefix='https://www.facebook.com/groups/';
const aliases=new Map([
  ['officeforlawyers','30317457767'],
  ['ustaxpreparergroup','151961386134884'],
  ['windowcleaningbusinessowners','903502462367987'],
  ['quickbookstrainingevents','874248432610153'],
].map(([slug,id])=>[prefix+slug+'/',prefix+id+'/'] as const));

export function verifiedName(url:string){return aliases.has(url)}
export function receiptUrl(url:string){return aliases.get(url)??url}
export function approvedAddress(url:string){
  return verifiedName(url) || /^https:\/\/www\.facebook\.com\/groups\/[1-9]\d{4,24}\/$/.test(url);
}
export const reservedAddresses = new Set(aliases.values());
