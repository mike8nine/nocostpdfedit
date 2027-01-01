import {categories,limit,maxMatches,overlaps} from "./detect.js?v=835fd133fdf58348";
export const modes=["tokens","erase","custom"];
export const routes=Object.fromEntries(["anonymize-text","remove-personal-information-from-text","anonymize-text-for-ai","anonymize-text-for-chatgpt","replace-names-in-text","redact-text-online","remove-emails-and-phone-numbers","anonymize-pdf-text","restore-anonymized-text"].map((path,i)=>
  [path,["title","personal","ai","chat","names","redact","contacts","pdf","restore"][i]]));
const check=(condition,error="invalid")=>{if(!condition)throw Error(error)};
const order=(a,b)=>a.start-b.start;
const word=/[\p{L}\p{N}\p{M}_]/u;
function boundaries(text,start,end){
  return !(word.test(String.fromCodePoint(text.codePointAt(start)))&&/[\p{L}\p{N}\p{M}_]$/u.test(text.slice(Math.max(start-2,0),start)))&&
    !(/[\p{L}\p{N}\p{M}_]$/u.test(text.slice(start,end))&&/^[\p{L}\p{N}\p{M}_]/u.test(text.slice(end,end+2)));
}
function valid(text,h){
  check(Number.isInteger(h.start)&&Number.isInteger(h.end)&&h.start>=0&&h.end<=text.length&&
    h.end>h.start&&categories.includes(h.kind)&&text.slice(h.start,h.end).trim());
  for(const n of [h.start,h.end])check(!/[\uD800-\uDBFF]/.test(text[n-1]||"")||!/[\uDC00-\uDFFF]/.test(text[n]||""));
}
export function add(text,entries,start,end,kind,all=true,whole=true,group=0){
  valid(text,{start,end,kind});
  const value=text.slice(start,end);
  const hits=[{start,end,kind}];
  if(all){
    for(let i=text.indexOf(value);i!==-1;i=text.indexOf(value,i+value.length)){
      const hit={start:i,end:i+value.length,kind};
      if(i!==start&&!overlaps(hit,hits[0])&&(!whole||boundaries(text,i,hit.end)))hits.push(hit);
      check(hits.length<=maxMatches,"capacity");
    }
  }
  // Reject partial overlaps instead of silently shortening an earlier mask.
  const remaining=entries.filter(prev=>!hits.some(h=>{
    if(!overlaps(h,prev))return false;
    check(h.start<=prev.start&&h.end>=prev.end,"overlap");
    return true;
  }));
  // Selecting a single occurrence and "New group" disambiguates namesakes.
  const chosen=group||(!all?1+remaining.reduce((m,h)=>h.kind===kind?Math.max(m,h.group):m,0):0);
  return assign(text,remaining,hits,chosen);
}
export function assign(text,existing,hits,group=0){
  check(text.length<=limit&&existing.length+hits.length<=maxMatches,"capacity");
  const entries=existing.slice();
  for(const hit of hits){
    valid(text,hit);
    check(!entries.some(h=>overlaps(h,hit)),"overlap");
    const {start,end,kind}=hit,value=text.slice(start,end);
    const same=entries.find(x=>x.kind===kind&&text.slice(x.start,x.end)===value&&(!group||x.group===group));
    const id=group||same?.group||1+entries.reduce((a,x)=>x.kind===kind?Math.max(a,x.group):a,0);
    // Each spelling gets an independent random suffix. Changing the index
    // of a valid token cannot accidentally point to a different person.
    let token=same?.token;
    while(!token){
      const nonce=crypto.getRandomValues(new Uint32Array(1))[0].toString(16).padStart(8,"0").toUpperCase();
      const candidate="["+kind.toUpperCase()+"_"+id+"_"+nonce+"]";
      if(!text.includes(candidate)&&!entries.some(h=>h.token.endsWith("_"+nonce+"]")))token=candidate;
    }
    entries.push({start,end,kind,group:id,token,active:true,custom:same?.custom||""});
  }
  return entries.sort(order);
}
export function protect(text,entries,mode){
  check(text.length<=limit&&entries.length<=maxMatches&&modes.includes(mode));
  const map=new Map(),parts=[];
  let end=0,unfilled=0;
  for(const h of entries){
    valid(text,h);check(h.start>=end,"overlap");
    const original=text.slice(h.start,h.end);
    if(!h.active)continue;
    const value=mode==="tokens"?h.token:mode==="erase"?"[REDACTED]":h.custom.trim();
    if(mode==="custom"&&(!value||value===original))unfilled++;
    if(mode==="tokens"){
      const prev=map.get(h.token);
      check(!text.includes(h.token)&&(!prev||prev.original===original),"overlap");
      map.set(h.token,{original,count:(prev?.count||0)+1});
    }
    parts.push({text:text.slice(end,h.start)},{text:value||"…",mark:true});
    end=h.end;
  }
  parts.push({text:text.slice(end)});
  return {parts,text:parts.map(p=>p.text).join(""),map,unfilled};
}
const tokenPattern=/\[[A-Z]+_\d{1,4}_[A-F0-9]{8}\]/g;
const suspicious=/[\[【{<［]\s*(?:PERSON|COMPANY|ADDRESS|TERM|EMAIL|PHONE|IBAN|CARD|IP|DATE|AMOUNT)(?:[ _:#.-]|[0-9])|(?:PERSON|COMPANY|ADDRESS|TERM|EMAIL|PHONE|IBAN|CARD|IP|DATE|AMOUNT)[ _-]\d{1,4}[ _-][0-9A-F]{5,10}|\[[A-Z]+_\d+(?:_[A-Z0-9]+)?\]/gi;
// Restore by exact token in a single pass. Never reinterpret inserted text.
// Unknown spellings remain literal. Missing references are advisory because
// a summary may intentionally omit details.
export function audit(reply,map){
  check(reply.length<=limit*2,"capacity");
  const counts=new Map(),parts=[];
  let matched=0,unknown=0,missing=0,extra=0,end=0,budget=limit*4;
  function literal(text){
    unknown+=(text.match(suspicious)||[]).length;
    parts.push({text});
  }
  for(const m of reply.matchAll(tokenPattern)){
    const value=map.get(m[0]);
    if(!value)continue;
    budget-=value.original.length;
    check(budget>=0,"capacity");
    literal(reply.slice(end,m.index));
    const n=(counts.get(m[0])||0)+1;
    counts.set(m[0],n);matched++;
    if(n>value.count)extra++;
    parts.push({text:value.original,mark:true});
    end=m.index+m[0].length;
  }
  literal(reply.slice(end));
  for(const [token,{count}] of map)missing+=Math.max(0,count-(counts.get(token)||0));
  return {matched,missing,extra,unknown,parts,text:parts.map(p=>p.text).join("")};
}
