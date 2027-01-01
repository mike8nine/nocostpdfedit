export const routes={
  "pdf-privacy-checker":"title","check-pdf-redaction":"leaks","remove-pdf-metadata":"strip",
  "prepare-pdf-for-ai":"prepareAI","what-can-ai-read-in-my-pdf":"readAI",
  "extract-pdf-section":"section","sanitize-pdf":"sanitize"
};
export const max=100;
export const flags=["metadata","comments","links","attachments","covers","images","emptyText","outside","forms","layers","signed","overlay","actions","partial"];
export function summary(data){
  const report={};
  for(const key of flags){
    const hits=data.pages.filter(p=>p[key]);
    report[key]={count:(data.global[key]||0)+hits.reduce((s,p)=>s+p[key],0),pages:hits.map(p=>p.n)};
  }
  return report;
}
export function selection(ids,total){
  if(!Array.isArray(ids)||!ids.length||ids.length>total||new Set(ids).size!==ids.length||
      !ids.every(n=>Number.isInteger(n)&&n>=1&&n<=total))throw Error("rangeError");
  return ids.slice().sort((a,b)=>a-b);
}
export function region(a,b){
  const x=Math.min(a[0],b[0]),y=Math.min(a[1],b[1]);
  const r=[x,y,Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1])];
  if(!r.every(Number.isSafeInteger)||x<0||y<0||x+r[2]>10000||y+r[3]>10000||r[2]<30||r[3]<30)throw Error("bounds");
  return r;
}
// Crops round inwards to avoid including pixels beyond the requested area.
// Redactions use the opposite convention in batch/pdf.js.
export function cropPixels(r,w,h){
  if(!r)return [0,0,w,h];
  const [x,y,a,b]=r,l=Math.ceil(x*w/10000),t=Math.ceil(y*h/10000);
  const width=Math.floor((x+a)*w/10000)-l,height=Math.floor((y+b)*h/10000)-t;
  if(width<4||height<4)throw Error("bounds");
  return [l,t,width,height];
}
// Sample several rails through the body of each PDF text run. A sustained
// dark band across all rails may be a cover. This is a visual heuristic,
// including on text with a rotated baseline. No OCR or character inference.
export function darkBand(image,start,along,up,len,height){
  if(!Number.isFinite(len+height)||len<4||height<3)return false;
  const step=Math.max(1,len/500),min=Math.max(5,Math.min(height*.9,len*.72));
  let run=0;
  for(let d=0;d<len;d+=step){
    const dark=[.12,.4,.66].every(f=>{
      const x=Math.floor(start[0]+d*along[0]+height*f*up[0]);
      const y=Math.floor(start[1]+d*along[1]+height*f*up[1]);
      if(x<0||y<0||x>=image.width||y>=image.height)return false;
      const i=4*(y*image.width+x);
      return Math.max(image.data[i],image.data[i+1],image.data[i+2])<62;
    });
    run=dark?run+step:0;
    if(run>=min)return true;
  }
  return false;
}
