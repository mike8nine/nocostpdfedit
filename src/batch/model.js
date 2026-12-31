// Coordinates use hundredths of one percent, relative to the displayed crop
// after rotation. All page numbers in this workspace start at 1.
export const unit=10000;
export function validRect(r){
  return Array.isArray(r)&&r.length===4&&r.every(Number.isSafeInteger)&&
    r[0]>=0&&r[1]>=0&&r[2]>=10&&r[3]>=10&&r[0]+r[2]<=unit&&r[1]+r[3]<=unit;
}
export function pixels(r,w,h,pad=0){
  if(!validRect(r))throw Error("invalid");
  const x=Math.max(0,Math.floor(w*r[0]/unit)-pad),y=Math.max(0,Math.floor(h*r[1]/unit)-pad);
  return [x,y,Math.min(w,Math.ceil(w*(r[0]+r[2])/unit)+pad)-x,
    Math.min(h,Math.ceil(h*(r[1]+r[3])/unit)+pad)-y];
}
export function parsePages(raw,total,optional=false){
  if(optional&&!raw.trim())return [];
  const selected=new Set();
  if(raw.length>1024)throw Error("rangeError");
  for(const part of raw.split(",")){
    const match=/^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(part);
    if(!match)throw Error("rangeError");
    const a=Number(match[1]),b=Number(match[2]||a);
    if(a<1||b<a||b>total)throw Error("rangeError");
    for(let i=a;i<=b;i++)selected.add(i);
  }
  return [...selected];
}
export function choices(mode,range,except,total){
  const skip=new Set(parsePages(except,total,true));
  const pages=mode==="range"?parsePages(range,total):Array.from({length:total},(_,i)=>i+1)
    .filter(n=>mode==="all"||mode==="odd"&&n%2||mode==="even"&&n%2===0);
  return pages.filter(n=>!skip.has(n));
}
export function onPage(areas,n){
  return areas.filter(a=>Object.hasOwn(a.boxes,n)).map(a=>({id:a.id,rect:a.boxes[n]}));
}
export function missing(areas){
  return [...new Set(areas.flatMap(a=>Object.keys(a.boxes).filter(k=>!a.boxes[k]).map(Number)))];
}
export function repeat(areas,sizes,id,from,pages){
  const area=areas.find(a=>a.id===id),rect=area?.boxes[from];
  if(!validRect(rect)||!Array.isArray(pages)||!pages.length||pages.length>sizes.length||
     new Set(pages).size!==pages.length||!pages.every(n=>Number.isInteger(n)&&n>=1&&n<=sizes.length))
    throw Error("rangeError");
  const boxes={...area.boxes},source=sizes[from-1];
  for(const n of pages){
    // Repetition can only add proposals. It cannot remove a human mark or
    // restore a template over an individual correction.
    if(Object.hasOwn(boxes,n))continue;
    const target=sizes[n-1];
    const compatible=source.rotation===target.rotation&&["width","height","left","bottom"]
      .every(k=>Math.abs(source[k]-target[k])<.1);
    boxes[n]=compatible?rect:null;
  }
  if(Object.keys(area.boxes).length===Object.keys(boxes).length)throw Error("noChange");
  return areas.map(a=>a===area?{id,boxes}:a);
}
