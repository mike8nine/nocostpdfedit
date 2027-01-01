// Suggestions, never a certification. Bounded patterns also run offline.
export const detectors=["email","phone","iban","card","ip","date","amount"];
export const defaults=detectors.slice(0,5);
export const categories=["person","company","address","term",...detectors];
export const limit=60000,maxMatches=500;
export function luhn(value){
  const digits=value.replace(/[ -]/g,"");
  if(!/^\d{13,19}$/.test(digits)||/^(\d)\1+$/.test(digits))return false;
  let sum=0;
  for(let i=digits.length-1;i>=0;i--){
    const d=Number(digits[i])*((digits.length-i)%2?1:2);
    sum+=d>9?d-9:d;
  }
  return sum%10===0;
}
export function iban(value){
  const code=value.toUpperCase().replace(/ /g,"");
  if(!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(code))return false;
  let n=0;
  for(const ch of code.slice(4)+code.slice(0,4))
    n=ch<="9"?(n*10+Number(ch))%97:(n*100+ch.charCodeAt(0)-55)%97;
  return n===1;
}
function ip6(value){
  if((value.match(/:/g)||[]).length<2||value.includes(":::")||value.split("::").length>2)return false;
  const fields=value.split(":").filter(Boolean);
  return fields.every(s=>/^[a-f\d]{1,4}$/i.test(s))&&
    (value.includes("::")?fields.length<8:fields.length===8);
}
const rules=[
  ["email",/(?<![\p{L}\p{N}._%+'-])[\p{L}\p{M}\d_%+'-][\p{L}\p{M}\d._%+'-]{0,127}@(?:[\p{L}\p{M}\d-]{1,63}\.){1,12}[\p{L}]{2,63}(?![\p{L}\p{N}-])/gu],
  ["iban",/(?<![A-Z0-9])[A-Z]{2}\d{2}(?: ?[A-Z0-9]){11,30}/gi,iban],
  ["card",/(?<!\d)(?:\d{13,19}|\d{4}[ -]\d{6}[ -]\d{4,5}|\d{4}(?:[ -]\d{4}){2}[ -]\d{1,4}(?:[ -]\d{1,3})?)(?!\d)/g,luhn],
  ["ip",/(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?!\d|\.\d)/g,v=>v.split(".").every(n=>+n<256)],
  ["ip",/(?<![a-f\d:])[a-f\d:]{2,39}(?![a-f\d:])/gi,ip6],
  ["date",/(?<!\d)(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4})(?!\d)/g],
  ["date",/\b(?:\d{1,2}\s+)?(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(?:\d{1,2}(?:,?\s+\d{4})?|\d{4})\b|\b\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\b/gi],
  ["amount",/(?:[$€£¥₹₽]|\b(?:USD|EUR|GBP|CAD|AUD|PLN|CZK|BRL|CNY|INR)\b)[ \u00a0]?-?\d(?:[.,' \u00a0]?\d){0,17}|(?<!\d)\d(?:[.,' \u00a0]?\d){0,17}[ \u00a0]?(?:[$€£¥₹₽]|(?:USD|EUR|GBP|CAD|AUD|PLN|CZK|BRL|CNY|INR)\b)/gi],
  ["phone",/(?<![\p{L}\d])(?:\+?1[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]\d{3}[ .-]\d{4}(?!\d)/gu],
  ["phone",/(?<![\p{L}\d])(?:\+\d{1,3}[ .-]?)?(?:\(\d{1,5}\)[ .-]?)?\d(?:[ .()-]{0,3}\d){6,14}(?!\d)/gu,
    v=>v.replace(/\D/g,"").length<=15&&!/^\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(v)]
];
export const overlaps=(a,b)=>a.start<b.end&&a.end>b.start;
export function detect(text,enabled=defaults){
  if(!text||text.length>limit||!enabled.every(k=>detectors.includes(k)))throw Error("capacity");
  const hits=[];
  for(const [kind,re,check] of rules){
    if(!enabled.includes(kind))continue;
    const pattern=new RegExp(re);
    let match;
    while((match=pattern.exec(text))){
      let value=match[0];
      // Revisit adjacent account numbers even if the first candidate is invalid.
      if(kind==="iban"){
        pattern.lastIndex=match.index+4;
        while(value.includes(" ")&&!iban(value))value=value.slice(0,value.lastIndexOf(" "));
      }
      if(kind==="phone"){
        const date=value.match(/^(?:\d{4}[-.]\d{1,2}[-.]\d{1,2}|\d{1,2}[-.]\d{1,2}[-.]\d{4})(?!\d)/);
        if(date){pattern.lastIndex=match.index+date[0].length;continue}
      }
      if(check&&!check(value)){
        if(kind==="phone")pattern.lastIndex=match.index+1;
        continue;
      }
      const hit={kind,start:match.index,end:match.index+value.length};
      const conflict=hits.find(h=>overlaps(h,hit));
      if(conflict){
        if(kind==="phone"||kind==="card")pattern.lastIndex=conflict.end;
        continue;
      }
      pattern.lastIndex=hit.end;
      hits.push(hit);
      if(hits.length>maxMatches)throw Error("capacity");
    }
  }
  return hits.sort((a,b)=>a.start-b.start);
}
