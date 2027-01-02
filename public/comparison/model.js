export const routes=Object.fromEntries(["compare-pdf","compare-pdf-without-uploading","compare-contracts","compare-pdf-before-signing","pdf-diff","compare-pdf-text","compare-pdf-side-by-side","overlay-pdf","compare-pdf-numbers","compare-scanned-pdfs"]
  .map((path,i)=>[path,["title","privateTitle","contract","beforeSign","diff","textTitle","sideTitle","overlayTitle","numbersTitle","scanTitle"][i]]));
export const modes=["complete","text","visual","numbers"];
export const filters=["all","numbers","dates","text","visual","pages","uncertain","pending"];
export const maxPages=60,maxBytes=32*1024*1024;
const simple=n=>Math.max(0,Math.min(1,n));
const word=/\p{N}+(?:[.,:/\u2010\u2011-]\p{N}+)*%?|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{M}]+|[^\s]/gu;
const date=/\p{N}{1,4}[-/.]\p{N}{1,2}[-/.]\p{N}{1,4}/u;
const month=/^(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)$/i;
function datePart(tokens,start,end){
  for(let i=start;i<end;i++){
    const t=tokens[i],numeric=/^\d{1,4}$/.test(t.v);
    if(date.test(t.v))return true;
    if(!numeric&&!month.test(t.v))continue;
    for(const dir of [-1,1]){
      let n=i+dir;
      while(n>=0&&n<tokens.length&&/^[ ,]+$/.test(tokens[n].v))n+=dir;
      const neighbor=tokens[n];
      if(neighbor&&neighbor.box===t.box&&(numeric?month.test(neighbor.v):/^\d{1,4}$/.test(neighbor.v)))return true;
    }
  }
  return false;
}
// Keep the complete PDF text run for location. Individual glyph widths
// and reading order are unreliable, especially for ligatures and RTL.
export function tokenize(lines,strict=false){
  const out=[];
  let length=0,gap="";
  for(const {str,box,eol} of lines){
    length+=str.length;
    if(length>100000)throw Error("capacity");
    let offset=0;
    for(const m of str.matchAll(strict?/\s+|[^\s]+/gu:word)){
      out.push({v:m[0],box,gap:gap+str.slice(offset,m.index)});
      gap="";offset=m.index+m[0].length;
    }
    gap+=str.slice(offset)+(eol&&!strict?"\n":"");
    if(strict&&eol)out.push({v:"\n",box});
    if(out.length>16000)throw Error("capacity");
  }
  return out;
}
export function descriptor(tokens,ink){
  const freq=new Map();
  for(const {v} of tokens)freq.set(v,(freq.get(v)||0)+1);
  return {freq,n:tokens.length,ink};
}
function similarity(a,b){
  let same=0,diff=0,total=0;
  for(const [w,n] of a.freq)same+=Math.min(n,b.freq.get(w)||0);
  for(let i=0;i<a.ink.length;i++){
    diff+=Math.abs(a.ink[i]-b.ink[i]);total+=a.ink[i]+b.ink[i];
  }
  const pixels=total?1-diff/total:0;
  return a.n&&b.n ? .84*(2*same/(a.n+b.n))+.16*pixels : pixels*.8;
}
// Claim strong matches before pairing the remainder in reading order.
// A longest increasing subsequence avoids labelling every shifted page moved.
function moved(pairs){
  const live=pairs.filter(p=>p.a&&p.b);
  const lens=[],prev=[];
  let best=-1;
  live.forEach((p,i)=>{
    lens[i]=1;prev[i]=-1;
    for(let j=0;j<i;j++)if(live[j].a<p.a&&lens[j]+1>lens[i]){
      lens[i]=lens[j]+1;prev[i]=j;
    }
    if(best<0||lens[i]>lens[best])best=i;
    p.moved=true;
  });
  for(let i=best;i>=0;i=prev[i])live[i].moved=false;
  return pairs;
}
export function align(left,right){
  const options=[];
  left.forEach((p,i)=>right.forEach((q,j)=>options.push({a:i+1,b:j+1,score:similarity(p,q)})));
  options.sort((x,y)=>y.score-x.score||Math.abs(x.a-x.b)-Math.abs(y.a-y.b));
  const A=new Set(left.map((_,i)=>i+1)),B=new Set(right.map((_,i)=>i+1)),result=[];
  for(const p of options){
    if(p.score<.62)break;
    if(!A.has(p.a)||!B.has(p.b))continue;
    A.delete(p.a);B.delete(p.b);
    const tie=options.some(q=>q!==p&&(q.a===p.a||q.b===p.b)&&q.score>=p.score-.035);
    result.push({a:p.a,b:p.b,uncertain:tie||p.score<.76});
  }
  const restA=[...A].sort((a,b)=>a-b),restB=[...B];
  while(restA.length||restB.length){
    const a=restA.shift()||0,b=restB.shift()||0;
    result.push({a,b,uncertain:!!(a&&b)});
  }
  return moved(result.sort((x,y)=>(x.b||Infinity)-(y.b||Infinity)));
}
// Explicit pair edits swap displaced pages or split a pair. No lost pages.
export function reassign(pairs,a,b){
  if(!Number.isInteger(a)||!Number.isInteger(b)||(!a&&!b)||
    (a&&!pairs.some(p=>p.a===a))||(b&&!pairs.some(p=>p.b===b)))throw Error("invalid");
  const x=a&&pairs.find(p=>p.a===a),y=b&&pairs.find(p=>p.b===b);
  const out=pairs.filter(p=>p!==x&&p!==y).map(({a,b,uncertain})=>({a,b,uncertain}));
  out.push({a,b,uncertain:false});
  if(x!==y&&(x?.b||y?.a))out.push({a:y?.a||0,b:x?.b||0,uncertain:true});
  return moved(out.sort((u,v)=>(u.b||Infinity)-(v.b||Infinity)));
}
const join=t=>t.map((w,i)=>(i?w.gap||"":"")+w.v).join("");
const marked=t=>[...new Set(t.map(w=>w.box).filter(Boolean))].slice(0,50);
export function compareWords(a,b,strict=false){
  const edits=[];
  let i=0,j=0,m=a.length,n=b.length;
  while(i<m&&j<n&&a[i].v===b[j].v){i++;j++}
  while(m>i&&n>j&&a[m-1].v===b[n-1].v){m--;n--}
  const cols=n-j+1,rows=m-i+1,baseI=i,baseJ=j;
  let partial=cols*rows>4000000;
  function change(x,y,endI,endJ){
    const left=a.slice(x,endI),right=b.slice(y,endJ);
    const old=join(left),next=join(right);
    const context=(tokens,l,r)=>join(tokens.slice(Math.max(0,l-7),r+7));
    const oldContext=context(a,x,endI),newContext=context(b,y,endJ);
    const numeric=/[\p{N}%$€£¥]/u.test(old+next);
    const dates=datePart(a,x,endI)||datePart(b,y,endJ);
    if(left.length>50||right.length>50||[...left,...right].some(w=>!w.box))partial=true;
    edits.push({type:"text",old,next,oldContext,newContext,numeric,dates,boxes:[marked(left),marked(right)]});
  }
  if(partial)change(i,j,m,n);
  else{
    // Bounded LCS, with equal prefix and suffix excluded.
    const dp=new Uint16Array(rows*cols);
    const at=(x,y)=>(x-baseI)*cols+y-baseJ;
    for(let x=m-1;x>=i;x--)for(let y=n-1;y>=j;y--)
      dp[at(x,y)]=a[x].v===b[y].v?1+dp[at(x+1,y+1)]:Math.max(dp[at(x+1,y)],dp[at(x,y+1)]);
    while(i<m||j<n){
      if(i<m&&j<n&&a[i].v===b[j].v){i++;j++;continue}
      const x=i,y=j;
      if(edits.length>=160){partial=true;change(x,y,m,n);break}
      while((i<m||j<n)&&!(i<m&&j<n&&a[i].v===b[j].v)){
        if(i<m&&(j===n||dp[at(i+1,j)]>=dp[at(i,j+1)]))i++;else j++;
      }
      change(x,y,i,j);
    }
  }
  return {edits,partial};
}
// Compare every rendered pixel at the chosen resolution. Collapse nearby
// tiles into bands so a change isn't split into hundreds of stops.
export function comparePixels({left,right,width,height}){
  if(width*height*4!==left.length||left.length!==right.length)throw Error("invalid");
  const bands=[];
  for(let y=0;y<height;y+=10){
    let lo=width,hi=-1;
    for(let row=y;row<Math.min(y+10,height);row++){
      for(let x=0,k=row*width*4;x<width;x++,k+=4){
        if(left[k]!==right[k]||left[k+1]!==right[k+1]||left[k+2]!==right[k+2]){
          lo=Math.min(lo,x);hi=Math.max(hi,x);
        }
      }
    }
    if(hi<0)continue;
    const prev=bands.at(-1);
    if(prev&&prev.end===y){prev.end=y+10;prev.lo=Math.min(prev.lo,lo);prev.hi=Math.max(prev.hi,hi)}
    else bands.push({y,end:y+10,lo,hi});
  }
  return bands.map(p=>{
    const rect=[simple(p.lo/width),p.y/height,simple((p.hi+1)/width),simple(p.end/height)];
    return {type:"visual",boxes:[[rect],[rect]]};
  });
}
export function matches(item,filter){
  switch(filter){
    case "all":return true;
    case "numbers":return !!item.numeric;
    case "dates":return !!item.dates;
    case "pages":return ["added","removed","moved","size"].includes(item.type);
    case "pending":return !item.done;
    default:return item.type===filter;
  }
}
export function summary(items){
  const result={total:items.length,reviewed:items.filter(i=>i.done).length};
  for(const k of filters.slice(1))result[k]=items.filter(i=>matches(i,k)).length;
  return result;
}
