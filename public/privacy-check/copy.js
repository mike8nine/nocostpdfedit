import {PDFDocument} from "/vendor/pdf-lib.esm.min.js";
import {append,paint,render,release,verifySheets} from "/batch/pdf.js?v=4229628f56cb987d";
import {pixels} from "/batch/model.js?v=4229628f56cb987d";
import {selection,cropPixels} from "./model.js?v=4229628f56cb987d";

// Never import PDF objects from the source. Blacken in original display
// coordinates before cropping. Translate the solid interior for verification.
async function sheet(data,p,edge,signal){
  const c=await render(data.doc,p.n,edge,signal);
  let out;
  try{
    const [x,y,w,h]=cropPixels(p.crop,c.width,c.height);
    const boxes=[];
    for(const rect of p.marks){
      const [a,b,u,v]=pixels(rect,c.width,c.height);
      const left=Math.max(x,a)-x,top=Math.max(y,b)-y;
      const right=Math.min(x+w,a+u)-x,bottom=Math.min(y+h,b+v)-y;
      if(right<=left||bottom<=top)continue;
      const l=Math.round(left*10000/w),t=Math.round(top*10000/h);
      const r=[l,t,Math.round(right*10000/w)-l,Math.round(bottom*10000/h)-t];
      if(r[2]<10||r[3]<10)throw Error("bounds");
      boxes.push(r);
    }
    paint(c,p.marks.map(rect=>({rect})));
    out=document.createElement("canvas");
    out.width=w;out.height=h;
    const ctx=out.getContext("2d",{alpha:false,willReadFrequently:true});
    ctx.drawImage(c,x,y,w,h,0,0,w,h);
    if(ctx.isContextLost?.()||c.getContext("2d").isContextLost?.())throw Error("failure");
    const size={width:p.width*w/c.width,height:p.height*h/c.height};
    if(Math.min(size.width,size.height)<2)throw Error("bounds");
    return {out,boxes,size};
  }catch(e){if(out)release(out);throw e}
  finally{release(c)}
}
async function png(out,signal){
  const blob=await new Promise(resolve=>out.toBlob(resolve,"image/png"));
  if(!blob)throw Error("failure");
  const img=await createImageBitmap(blob);
  try{
    signal.throwIfAborted();
    if(img.width!==out.width||img.height!==out.height)throw Error("failure");
    const ctx=out.getContext("2d"),a=ctx.getImageData(0,0,img.width,img.height).data;
    ctx.fillStyle="white";ctx.fillRect(0,0,out.width,out.height);ctx.drawImage(img,0,0);
    const b=ctx.getImageData(0,0,img.width,img.height).data;
    if(ctx.isContextLost?.()||!a.every((v,i)=>v===b[i]))throw Error("failure");
    return {blob,out,checked:true,image:true};
  }finally{img.close()}
}
export async function build(data,ids,detail,image,signal,progress){
  if(data.blocked||image&&ids.length!==1)throw Error("unsupported");
  const pdf=await PDFDocument.create({updateMetadata:false}),sizes=[],areas=[];
  let total=0;
  for(const n of selection(ids,data.pages.length)){
    signal.throwIfAborted();
    progress("building",sizes.length+1,ids.length);
    const p=data.pages[n-1];
    const {out,size,boxes}=await sheet(data,p,detail?2600:1800,signal);
    if(image){
      try{return await png(out,signal)}catch(e){release(out);throw e}
    }
    try{
      sizes.push(size);
      for(const rect of boxes)areas.push({id:areas.length+1,boxes:{[sizes.length]:rect}});
      total+=append(pdf,size,out);
      if(total>80*1024*1024)throw Error("capacity");
    }finally{release(out)}
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  signal.throwIfAborted();
  const bytes=await pdf.save({useObjectStreams:false,addDefaultPage:false,updateFieldAppearances:false});
  return verifyCopy(new Blob([bytes],{type:"application/pdf"}),sizes,areas,signal,progress);
}
export async function verifyCopy(blob,sizes,areas,signal,progress){
  const bytes=new Uint8Array(await blob.arrayBuffer());
  signal.throwIfAborted();
  const copy=await verifySheets(bytes,sizes,areas,signal,(s,n)=>progress(s,n,sizes.length));
  return {...copy,sizes,areas,image:false};
}
