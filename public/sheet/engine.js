import {PDFDocument} from "/vendor/pdf-lib.esm.min.js";
import {openPDF,render,paint,append,verifySheets} from "/batch/pdf.js?v=16504da180347b02";
import {inspectImageBytes,decodeOriented,renderToCanvas,release,paintMasks} from "/shots/image.js?v=16504da180347b02";
import {full,maxItems,plan,project} from "./model.js?v=16504da180347b02";

function canvas(w,h){
  const c=document.createElement("canvas");
  c.width=w;c.height=h;
  const ctx=c.getContext("2d",{alpha:false,willReadFrequently:true});
  if(!ctx)throw Error("capacity");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);
  return c;
}
function healthy(c){if(c.getContext("2d").isContextLost?.())throw Error("capacity")}

// Validate the container and the actual frame before decoding static WebP.
export function webp(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const tag=i=>String.fromCharCode(...bytes.slice(i,i+4));
  const size=i=>view.getUint32(i,true);
  if(tag(0)!=="RIFF"||tag(8)!=="WEBP"||size(4)+8!==bytes.length)throw Error("unsupported");
  let frame=false;
  for(let i=12;i<bytes.length;){
    if(i+8>bytes.length)throw Error("invalid");
    const type=tag(i),n=size(i+4),start=i+8;
    i=start+n+(n%2);
    if(i>bytes.length)throw Error("invalid");
    if(["ANIM","ANMF"].includes(type))throw Error("unsupported");
    let w,h;
    if(type==="VP8X"&&n===10){
      if(bytes[start]&2)throw Error("unsupported");
      const side=k=>bytes[k]+256*bytes[k+1]+65536*bytes[k+2]+1;
      w=side(start+4);h=side(start+7);
    }else if(type==="VP8 "&&n>=10&&!frame){
      w=view.getUint16(start+6,true)&16383;h=view.getUint16(start+8,true)&16383;frame=true;
    }else if(type==="VP8L"&&n>=5&&!frame){
      const bits=size(start+1);
      w=(bits&16383)+1;h=((bits>>>14)&16383)+1;frame=true;
    }else if(["ALPH","ICCP","EXIF","XMP "].includes(type))continue;
    else throw Error("unsupported");
    if(!w||!h||Math.max(w,h)>16384||w*h>52000000)throw Error("capacity");
  }
  if(!frame)throw Error("invalid");
  return "image/webp";
}
export async function ingest(files,existing,signal){
  const items=[];
  let total=existing.reduce((n,it)=>n+it.blob.size,0);
  const room=n=>{if(n+existing.length+items.length>maxItems)throw Error("capacity")};
  async function add(blob){
    signal.throwIfAborted();
    total+=blob.size;
    if(total>96*1024*1024)throw Error("capacity");
    const {canvas:thumb,width,height}=await renderToCanvas(blob,520);
    items.push({blob,thumb,width,height,turn:0,masks:[],crop:full});
  }
  try{
    room(files.length);
    for(const file of files){
      signal.throwIfAborted();
      if(!file.size)throw Error("invalid");
      if(file.size>32*1024*1024)throw Error("capacity");
      const bytes=new Uint8Array(await file.arrayBuffer());
      if(new TextDecoder().decode(bytes.slice(0,5))==="%PDF-"){
        const {doc,sizes}=await openPDF(file);
        try{
          room(sizes.length);
          for(let n=1;n<=sizes.length;n++){
            const c=await render(doc,n,2600,signal);
            try{
              const blob=await new Promise(ok=>c.toBlob(ok,"image/png"));
              healthy(c);
              if(!blob)throw Error("capacity");
              await add(blob);
            }finally{release(c)}
          }
        }finally{await doc.destroy()}
      }else{
        const mime=bytes[0]===82?webp(bytes):inspectImageBytes(bytes).mime;
        await add(new Blob([bytes],{type:mime}));
      }
    }
    signal.throwIfAborted();
    return items;
  }catch(e){items.forEach(it=>release(it.thumb));throw e}
}

// Crop in oriented source pixels, then overwrite private regions BEFORE any
// resampling. Only this flattened surface is drawn on the output page.
export function cropped(item,bmp,editing=false){
  const w=bmp.naturalWidth||bmp.width,h=bmp.naturalHeight||bmp.height;
  const [a,b]=item.turn%2?[h,w]:[w,h];
  const [x,y,r,s]=editing?full:item.crop;
  const left=Math.ceil(x*a/10000),top=Math.ceil(y*b/10000);
  const width=Math.floor((x+r)*a/10000)-left,height=Math.floor((y+s)*b/10000)-top;
  if(width<1||height<1)throw Error("layoutError");
  const c=canvas(width,height),ctx=c.getContext("2d");
  ctx.save();
  ctx.translate(-left,-top);
  const matrix=[[1,0,0,1,0,0],[0,1,-1,0,h,0],[-1,0,0,-1,w,h],[0,-1,1,0,0,w]][item.turn];
  ctx.transform(...matrix);
  ctx.drawImage(bmp,0,0);
  ctx.restore();
  paintMasks(c,item.masks.map(([mx,my,mw,mh])=>[mx*a/10000-left,my*b/10000-top,mw*a/10000,mh*b/10000]));
  healthy(c);
  return c;
}
function stampText(ctx,text,x,y,w,h){
  ctx.save();
  ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
  ctx.translate(x+w/2,y+h/2);ctx.rotate(-Math.atan2(h,w)*.65);
  ctx.font="bold "+Math.min(h*.18,w*.13)+"px sans-serif";
  ctx.textAlign="center";ctx.textBaseline="middle";
  ctx.strokeStyle="#ffffffaa";ctx.lineWidth=Math.min(h,w)*.014;
  ctx.strokeText(text,0,0,w*.9);ctx.fillStyle="#263748a8";ctx.fillText(text,0,0,w*.9);
  ctx.restore();
}
export async function compose(layout,n,options,text,dpi,signal,draft=false){
  const {w,h,pages}=layout,scale=dpi/25.4;
  const c=canvas(Math.round(w*scale),Math.round(h*scale)),ctx=c.getContext("2d");
  const boxes=[];
  try{
    ctx.scale(c.width/w,c.height/h);
    ctx.imageSmoothingQuality="high";
    for(const box of pages[n]){
      const {item,x,y,width,height}=box;
      signal?.throwIfAborted();
      const bitmap=draft?item.thumb:await decodeOriented(item.blob);
      let cut;
      try{
        cut=cropped(item,bitmap);
        ctx.drawImage(cut,x,y,width,height);
        if(text)stampText(ctx,text,x,y,width,height);
        for(const rect of project(box,w,h))boxes.push({rect});
      }finally{release(cut);if(!draft)bitmap.close?.()}
    }
    if(options.ruler){
      const x=w/2-25,y=h-options.marginMm-4;
      ctx.fillStyle="#222";ctx.fillRect(x,y,50,.25);
      for(const end of [x,x+50])ctx.fillRect(end-.12,y-2,.24,4);
      ctx.font="3px sans-serif";ctx.textAlign="center";ctx.fillText("50 mm",w/2,y-1.6);
    }
    paint(c,boxes);
    healthy(c);
    return {canvas:c,boxes};
  }catch(e){release(c);throw e}
}

export async function build(items,options,text,limit,signal,progress){
  const layout=plan(items,options),count=layout.pages.length;
  if(!count)throw Error("invalid");
  const size={width:layout.w*72/25.4,height:layout.h*72/25.4};
  const ceiling=Math.min(limit||Infinity,80*1024*1024);
  for(const dpi of [200,150,110,85,72]){
    const pdf=await PDFDocument.create({updateMetadata:false}),areas=[];
    let total=0;
    for(let i=0;i<count;i++){
      signal.throwIfAborted();progress("building",i+1,dpi);
      const {canvas:c,boxes}=await compose(layout,i,options,text,dpi,signal);
      try{
        signal.throwIfAborted();
        total+=append(pdf,size,c);
        for(const {rect} of boxes)areas.push({boxes:{[i+1]:rect}});
      }finally{release(c)}
      if(total>=ceiling)break;
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    if(total>=ceiling)continue;
    const bytes=await pdf.save({useObjectStreams:false,addDefaultPage:false,updateFieldAppearances:false});
    signal.throwIfAborted();
    if(bytes.length>=ceiling)continue;
    const result=await verifySheets(bytes,Array(count).fill(size),areas,signal,(stage,n)=>progress(stage,n,dpi));
    return {...result,dpi};
  }
  throw Error(limit&&limit<=ceiling?"tooLarge":"capacity");
}
