import 'server-only';
import {readFile} from 'node:fs/promises';
import {PDFDocument,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {digest} from './core';
export type SignatureEvidence={role:string;name:string;signed_at:Date|string;document_digest:string;consent:string;authentication:Record<string,unknown>;signature_image?:Uint8Array|null};
export async function agreementPdf(agreement:{id:string;body:string;digest:string},signatures:SignatureEvidence[]){
 const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);
 const font=await pdf.embedFont(await readFile(process.cwd()+'/assets/assistant/NotoSans-Regular.ttf'), {subset:true});
 const glyphs=new Set(font.getCharacterSet());
 const all=[agreement.body,...signatures.map(s=>s.name+' '+s.consent+' '+JSON.stringify(s.authentication))].join('\n');
 if([...all].some(c=>!['\r','\n','\t'].includes(c)&&!glyphs.has(c.codePointAt(0)!)))throw new Error('The document contains a character the PDF font cannot display. Review the wording before signing.');
 pdf.setTitle('Signed agreement');pdf.setAuthor('Tailored Agents');pdf.setSubject(`Agreement ${agreement.id}; document SHA-256 ${agreement.digest}`);
 let page=pdf.addPage([612,792]),y=742;
 const line=(s:string,size=10)=>{if(y<55){page=pdf.addPage([612,792]);y=742;}page.drawText(s,{x:48,y,size,font,color:rgb(.12,.16,.2)});y-=size+5;};
 const paragraph=(s:string)=>{let current='';for(const word of s.split(/\s+/)){if(font.widthOfTextAtSize(word,10)>510){if(current){line(current);current='';}let chunk='';for(const letter of word){if(font.widthOfTextAtSize(chunk+letter,10)>510){line(chunk);chunk='';}chunk+=letter;}current=chunk;}else if(current&&font.widthOfTextAtSize(current+' '+word,10)>510){line(current);current=word;}else current+=(current?' ':'')+word;}line(current);};
 for(const p of agreement.body.split('\n'))paragraph(p);
 page=pdf.addPage([612,792]);y=742;line('Signature and completion record',16);paragraph(`Agreement ID: ${agreement.id}`);paragraph(`Exact document SHA-256: ${agreement.digest}`);
 for(const s of signatures){y-=12;paragraph(`${s.role}: ${s.name}`);paragraph(`Signed: ${new Date(s.signed_at).toISOString()}`);paragraph(`Document: ${s.document_digest}`);paragraph(s.consent);paragraph(`Verification: ${JSON.stringify(s.authentication)}`);if(s.signature_image){const img=await pdf.embedPng(s.signature_image);if(y<120){page=pdf.addPage([612,792]);y=742;}page.drawImage(img,{x:48,y:y-65,width:180,height:60});y-=80;}}
 for(const [i,p] of pdf.getPages().entries())p.drawText(`Agreement ${agreement.id} | Page ${i+1} of ${pdf.getPageCount()}`,{x:48,y:26,size:8,font});
 const bytes=await pdf.save();return {bytes,digest:digest(bytes)};
}
