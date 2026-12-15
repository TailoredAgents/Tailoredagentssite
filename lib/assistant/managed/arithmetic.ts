// Small arithmetic grammar only. No code execution, variables or implicit operators.
export function calculate(input:string){
 if(!input.trim()||input.length>240)throw Error('Invalid expression');
 const text=input.replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-');
 const tokens=text.match(/\d+(?:\.\d+)?|[^\s]/gu)??[];
 let i=0;
 function atom():number{
  const next=tokens[i++];
  if(next==='-'||next==='+')return (next==='-'?-1:1)*atom();
  if(next==='('){
   const value=sum();
   if(tokens[i++]!==')')throw Error('Missing parenthesis');
   return value;
  }
  if(!/^\d+(\.\d+)?$/.test(next??''))throw Error('Expected number');
  return bounded(Number(next));
 }
 function bounded(n:number){
  if(!Number.isFinite(n)||Math.abs(n)>Number.MAX_SAFE_INTEGER)throw Error('Out of range');
  return n;
 }
 function product(){
  let result=atom();
  while(tokens[i]==='*'||tokens[i]==='/')result=bounded(tokens[i++]==='*'?result*atom():result/atom());
  return result;
 }
 function sum(){
  let result=product();
  while(tokens[i]==='+'||tokens[i]==='-')result=bounded(tokens[i++]==='+'?result+product():result-product());
  return result;
 }
 const result=sum();
 if(i!==tokens.length)throw Error('Unsupported expression');
 return result;
}

// Check explicit numeric equalities only. Prose, rounded values and units need separate review.
export function verifyEquations(answer:string){
 const plain=answer.replace(/\*\*|__|\x60/g,'');
 const expressions=plain.matchAll(/(?:^|[^\d.,+*/×÷−-])([(\d−-][\d.()+*/×÷− \t-]{1,239})=[ \t]*([−+-]?\d+(?:\.\d+)?)(?![\d%]|[,.]\d|[ \t]*[+*/×÷−-]\s*\d)/gu);
 for(const [,left,right] of expressions){
  if(!/[+*/×÷−-]/.test(left))continue;
  let actual;
  try{actual=calculate(left);}catch{continue;}
  if(Math.abs(actual-calculate(right))>1e-9)throw Error('Incorrect numeric equality');
 }
}
