export const routes={
  "shipping-label-cropper":["title","lead"],
  "convert-shipping-label-to-4x6":["convert","convertTip"],
  "a4-to-4x6-label":["a4","a4Tip"],
  "thermal-printer-label-resizer":["resize","resizeTip"],
  "batch-shipping-label-cropper":["batch","batchTip"],
  "shipping-label-print-test":["test","testTip"]
};
export const mm=72/25.4;
export const stocks={inch:[101.6,152.4],metric:[100,150]};
export const defaults={stock:"inch",marginMm:0,fit:true};
export const maxPages=40;
export const round=n=>Math.round(n*100)/100;
export function validate(o){
  if(!Object.hasOwn(stocks,o.stock)||typeof o.stock!=="string"||typeof o.fit!=="boolean"||
      !Number.isFinite(o.marginMm)||o.marginMm<0||o.marginMm>15||round(o.marginMm)!==o.marginMm)throw Error("bounds");
}
export function validCrop(r,p){
  return Array.isArray(r)&&r.length===4&&r.every(Number.isFinite)&&r[0]>=0&&r[1]>=0&&r[2]>=5&&r[3]>=5&&
    r[0]+r[2]<=p.w+.001&&r[1]+r[3]<=p.h+.001;
}
export function layout(p,o){
  validate(o);
  if(!validCrop(p.crop,p)||![0,90,180,270].includes(p.turn))throw Error("bounds");
  const [W,H]=stocks[o.stock];
  const [a,b]=p.turn%180?[p.crop[3],p.crop[2]]:p.crop.slice(2);
  const max=Math.min((W-2*o.marginMm)/a,(H-2*o.marginMm)/b);
  const scale=o.fit?Math.min(max,1):1;
  const w=a*scale,h=b*scale;
  return {W,H,w,h,scale,x:(W-w)/2,y:(H-h)/2,clipped:scale-max>1e-8};
}
export function compatible(p,q){
  return p.rotation===q.rotation&&Math.abs(p.w-q.w)<.01&&Math.abs(p.h-q.h)<.01&&validCrop(p.crop,q);
}
export const whole=p=>[0,0,p.w,p.h];
export const autoTurn=r=>r[2]>r[3]?90:0;
export function template(p,o){
  return {v:1,w:p.w,h:p.h,rotation:p.rotation,crop:p.crop,turn:p.turn,stock:o.stock,marginMm:o.marginMm,fit:o.fit};
}
export function restore(p,t){
  if(!t||t.v!==1||!Number.isFinite(t.w)||!Number.isFinite(t.h)||!compatible(t,p))throw Error("mismatch");
  const o={stock:t.stock,marginMm:t.marginMm,fit:t.fit};
  layout({...p,crop:t.crop,turn:t.turn},o);
  return o;
}

// Ink projection on a single low-resolution page. No text extraction or
// barcode decoding. Examine both axes so left/right and top/bottom work.
export function inkMap(rgba,width,height){
  const bits=new Uint8Array(width*height);
  for(let i=0;i<bits.length;i++){
    const j=i*4;
    bits[i]=rgba[j]+rgba[j+1]+rgba[j+2]<630?1:0;
  }
  return {bits,width,height};
}
export function suggest(p){
  const {bits,width:w,height:h}=p.map;
  const rows=new Uint16Array(h),cols=new Uint16Array(w);
  for(let i=0;i<bits.length;i++)if(bits[i]){rows[Math.floor(i/w)]++;cols[i%w]++}
  function bands(counts,length){
    const gap=Math.ceil(counts.length*8/length),ranges=[];
    let first=-1,last=-1;
    for(let i=0;i<counts.length;i++)if(counts[i]>=2){
      if(first<0||i-last>gap){
        if(first>=0)ranges.push([first,last+1]);
        first=i;
      }
      last=i;
    }
    if(first>=0)ranges.push([first,last+1]);
    return ranges.concat([[0,counts.length]]);
  }
  let best=null,score=0;
  const candidates=[...bands(rows,p.h).map(([a,b])=>[0,a,w,b]),...bands(cols,p.w).map(([a,b])=>[a,0,b,h])];
  for(const [x0,y0,x1,y1] of candidates){
    let l=w,r=0,t=h,b=0,ink=0,changes=0;
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const i=y*w+x;
      if(!bits[i])continue;
      ink++;l=Math.min(l,x);r=Math.max(r,x+1);t=Math.min(t,y);b=Math.max(b,y+1);
      if(!bits[i-1]||!bits[i-w])changes++;
    }
    const a=(r-l)*p.w/w,d=(b-t)*p.h/h;
    if(Math.min(a,d)<32||ink<100)continue;
    const A=a>d?152.4:101.6,B=a>d?101.6:152.4;
    if(a>A+2||d>B+2||a<A*.54||d<B*.54)continue;
    const rank=(changes+Math.sqrt(ink))/(1+Math.abs(a/A-d/B));
    if(rank<=score)continue;
    const cw=Math.min(p.w,Math.max(A,round(a+2))),ch=Math.min(p.h,Math.max(B,round(d+2)));
    const center=(mid,cap,n)=>round(Math.max(0,Math.min(cap-n,mid-n/2)));
    best=[center((l+r)*p.w/(2*w),p.w,cw),center((t+b)*p.h/(2*h),p.h,ch),cw,ch];
    score=rank;
  }
  return best;
}
export function warnings(p,o){
  const g=layout(p,o),out=[];
  if(g.clipped)out.push("clipped");
  if(g.scale<.99999)out.push("reduced");
  if(p.uncertain)out.push("uncertain");
  const {bits,width,height}=p.map;
  const [x,y,w,h]=p.crop,dx=width/p.w,dy=height/p.h;
  let ink=0,edge=0;
  const left=Math.floor(x*dx),top=Math.floor(y*dy),right=Math.min(width,Math.ceil((x+w)*dx)),bottom=Math.min(height,Math.ceil((y+h)*dy));
  for(let j=top;j<bottom;j++)for(let i=left;i<right;i++){
    if(!bits[j*width+i])continue;
    ink++;
    if(Math.min(i-left,right-i-1)<dx*2||Math.min(j-top,bottom-j-1)<dy*2)edge++;
  }
  if(ink<10)out.push("blank");
  else if(edge>=3)out.push("edge");
  return out;
}
