import {MAX_FILE_BYTES,MAX_SIDE,MAX_PIXELS,resolveImageGeometry,neutralFilename} from "./model.js?v=ffcba693a2a738c1";
import {buildZip} from "./zip.js?v=ffcba693a2a738c1";

const PNG_SIG=[0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A];
const ALLOWED_OUT_CHUNKS=new Set(["IHDR","PLTE","tRNS","IDAT","IEND"]);

export function release(c){if(c){c.width=0;c.height=0}}

function u32be(b,o){return ((b[o]<<24)|(b[o+1]<<16)|(b[o+2]<<8)|b[o+3])>>>0}
function chunkType(b,o){return String.fromCharCode(b[o],b[o+1],b[o+2],b[o+3])}

export function parsePngChunks(bytes){
  if(bytes.length<33)throw Error("invalid");
  for(let i=0;i<8;i++)if(bytes[i]!==PNG_SIG[i])throw Error("invalid");
  const chunks=[];
  let off=8,sawIEND=false;
  while(off+12<=bytes.length){
    const len=u32be(bytes,off);
    const type=chunkType(bytes,off+4);
    const end=off+12+len;
    if(end>bytes.length||len>0x7fffffff)throw Error("invalid");
    chunks.push({type,off,len,end});
    off=end;
    if(type==="IEND"){sawIEND=true;break}
  }
  if(!sawIEND||!chunks.length||chunks[0].type!=="IHDR"||chunks[0].len!==13)throw Error("invalid");
  const ihdrOff=chunks[0].off+8;
  const width=u32be(bytes,ihdrOff),height=u32be(bytes,ihdrOff+4);
  if(!width||!height)throw Error("invalid");
  return {chunks,width,height};
}

// Keep only critical PNG image chunks. Drops eXIf, tEXt, iTXt, zTXt, tIME,
// pHYs, iCCP, and any other ancillary metadata chunks.
export function stripPngMetadata(bytes){
  const {chunks}=parsePngChunks(bytes);
  const kept=chunks.filter(c=>ALLOWED_OUT_CHUNKS.has(c.type));
  const total=8+kept.reduce((s,c)=>s+(c.end-c.off),0);
  const out=new Uint8Array(total);
  out.set(PNG_SIG,0);
  let pos=8;
  for(const c of kept){
    out.set(bytes.subarray(c.off,c.end),pos);
    pos+=c.end-c.off;
  }
  return out;
}

export function inspectImageBytes(bytes){
  if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_FILE_BYTES)throw Error("capacity");
  if(bytes.length>=8&&PNG_SIG.every((v,i)=>bytes[i]===v)){
    const {chunks,width,height}=parsePngChunks(bytes);
    if(chunks.some(c=>c.type==="acTL"))throw Error("animated");
    if(Math.max(width,height)>MAX_SIDE||width*height>MAX_PIXELS)throw Error("capacity");
    return {kind:"png",mime:"image/png"};
  }
  if(bytes.length>=4&&bytes[0]===0xFF&&bytes[1]===0xD8&&bytes[2]===0xFF){
    return {kind:"jpeg",mime:"image/jpeg"};
  }
  throw Error("unsupported");
}

export async function decodeOriented(blob){
  if(typeof createImageBitmap==="function"){
    try{return await createImageBitmap(blob,{imageOrientation:"from-image"})}catch{}
  }
  const img=new Image(),url=URL.createObjectURL(blob);
  try{img.src=url;await img.decode();return img}
  finally{URL.revokeObjectURL(url)}
}

export async function renderToCanvas(blob,maxSide=0){
  const bmp=await decodeOriented(blob);
  try{
    const w=bmp.naturalWidth||bmp.width,h=bmp.naturalHeight||bmp.height;
    if(!w||!h||Math.max(w,h)>MAX_SIDE||w*h>MAX_PIXELS)throw Error("capacity");
    const scale=maxSide&&Math.max(w,h)>maxSide?maxSide/Math.max(w,h):1;
    const c=document.createElement("canvas");
    c.width=Math.max(1,Math.round(w*scale));
    c.height=Math.max(1,Math.round(h*scale));
    const ctx=c.getContext("2d",{willReadFrequently:true});
    if(!ctx){release(c);throw Error("capacity")}
    ctx.drawImage(bmp,0,0,c.width,c.height);
    if(ctx.isContextLost?.()){release(c);throw Error("capacity")}
    return {canvas:c,width:w,height:h};
  }finally{bmp.close?.()}
}

export async function openImage(file,id=""){
  if(!file||!file.size)throw Error("invalid");
  if(file.size>MAX_FILE_BYTES)throw Error("capacity");
  const bytes=new Uint8Array(await file.arrayBuffer());
  const info=inspectImageBytes(bytes);
  const blob=new Blob([bytes],{type:info.mime});
  let bmp;
  try{bmp=await decodeOriented(blob)}
  catch{throw Error("invalid")}
  try{
    const width=bmp.naturalWidth||bmp.width,height=bmp.naturalHeight||bmp.height;
    if(!width||!height||Math.max(width,height)>MAX_SIDE||width*height>MAX_PIXELS)throw Error("capacity");
    const scale=Math.min(1,160/Math.max(width,height));
    const thumb=document.createElement("canvas");
    thumb.width=Math.max(1,Math.round(width*scale));
    thumb.height=Math.max(1,Math.round(height*scale));
    const ctx=thumb.getContext("2d");
    if(!ctx){release(thumb);throw Error("capacity")}
    ctx.drawImage(bmp,0,0,thumb.width,thumb.height);
    return {id,kind:info.kind,width,height,blob,thumb,crop:null,skipped:false};
  }finally{bmp.close?.()}
}

export function paintMasks(canvas,rects,scaleX=1,scaleY=1){
  const ctx=canvas.getContext("2d");
  ctx.save();
  ctx.resetTransform();
  ctx.globalCompositeOperation="source-over";
  ctx.globalAlpha=1;
  ctx.fillStyle="#000";
  for(const r of rects){
    const x=Math.floor(r[0]*scaleX),y=Math.floor(r[1]*scaleY);
    const x2=Math.ceil((r[0]+r[2])*scaleX),y2=Math.ceil((r[1]+r[3])*scaleY);
    ctx.fillRect(x,y,Math.max(1,x2-x),Math.max(1,y2-y));
  }
  ctx.restore();
}

// Theme-agnostic edge warning: checks sharp pixel-to-pixel contrast transitions
// immediately outside each mask edge to catch shifted sidebars on light or dark UIs.
export function edgeActivity(canvas,rect){
  const [x,y,w,h]=rect;
  const cw=canvas.width,ch=canvas.height,ctx=canvas.getContext("2d");
  const strips=[
    [x-4,y,3,h,true],[x+w+1,y,3,h,true],
    [x,y-4,w,3,false],[x,y+h+1,w,3,false]
  ];
  for(const [sx,sy,sw,sh,vertical] of strips){
    const lx=Math.max(0,sx),ly=Math.max(0,sy);
    const rx=Math.min(cw,sx+sw),ry=Math.min(ch,sy+sh);
    if(rx-lx<1||ry-ly<1)continue;
    const bw=rx-lx,bh=ry-ly;
    const data=ctx.getImageData(lx,ly,bw,bh).data;
    let jumps=0;
    if(vertical){
      for(let col=0;col<bw;col++){
        let colJumps=0;
        for(let row=1;row<bh;row++){
          const a=((row-1)*bw+col)*4,b=(row*bw+col)*4;
          const diff=Math.abs(data[a]-data[b])+Math.abs(data[a+1]-data[b+1])+Math.abs(data[a+2]-data[b+2]);
          if(diff>95)colJumps++;
        }
        if(colJumps>jumps)jumps=colJumps;
      }
    }else{
      for(let row=0;row<bh;row++){
        let rowJumps=0;
        for(let col=1;col<bw;col++){
          const a=(row*bw+col-1)*4,b=(row*bw+col)*4;
          const diff=Math.abs(data[a]-data[b])+Math.abs(data[a+1]-data[b+1])+Math.abs(data[a+2]-data[b+2]);
          if(diff>95)rowJumps++;
        }
        if(rowJumps>jumps)jumps=rowJumps;
      }
    }
    if(jumps>=6)return true;
  }
  return false;
}

function toPngBlob(canvas){
  return new Promise((ok,no)=>{
    canvas.toBlob(blob=>{
      if(blob&&!canvas.getContext("2d")?.isContextLost?.())ok(blob);
      else no(Error("capacity"));
    },"image/png");
  });
}

function requireCheck(ok){if(!ok)throw Error("failure")}

export async function verifyPng(cleanBytes,resolved,signal){
  signal.throwIfAborted();
  const {chunks,width,height}=parsePngChunks(cleanBytes);
  requireCheck(width===resolved.outWidth&&height===resolved.outHeight);
  requireCheck(chunks.every(c=>ALLOWED_OUT_CHUNKS.has(c.type)));
  const blob=new Blob([cleanBytes],{type:"image/png"});
  const bmp=await decodeOriented(blob);
  const c=document.createElement("canvas");
  try{
    const bw=bmp.naturalWidth||bmp.width,bh=bmp.naturalHeight||bmp.height;
    requireCheck(bw===resolved.outWidth&&bh===resolved.outHeight);
    c.width=bw;c.height=bh;
    const ctx=c.getContext("2d",{willReadFrequently:true});
    requireCheck(Boolean(ctx));
    ctx.drawImage(bmp,0,0);
    requireCheck(!ctx.isContextLost?.());
    for(const {rect:[mx,my,mw,mh]} of resolved.activeMasks){
      signal.throwIfAborted();
      const d=ctx.getImageData(mx,my,mw,mh).data;
      for(let i=0;i<d.length;i+=4)
        requireCheck(d[i]===0&&d[i+1]===0&&d[i+2]===0&&d[i+3]===255);
    }
    // Verify zero hidden RGB behind fully transparent pixels across the image
    for(let y=0;y<bh;y+=256){
      signal.throwIfAborted();
      const rows=Math.min(256,bh-y);
      const d=ctx.getImageData(0,y,bw,rows).data;
      for(let i=0;i<d.length;i+=4){
        if(d[i+3]===0)requireCheck(d[i]===0&&d[i+1]===0&&d[i+2]===0);
      }
    }
    return {blob,bytes:cleanBytes,width:bw,height:bh,masksChecked:resolved.activeMasks.length};
  }finally{
    bmp.close?.();
    release(c);
  }
}

export async function exportScreenshots(images,areas,signal,progress){
  const included=images.filter(img=>!img.skipped);
  requireCheck(included.length>0);
  const outputs=[];
  let totalMasks=0,totalBytes=0;

  for(let i=0;i<included.length;i++){
    signal.throwIfAborted();
    const img=included[i];
    const resolved=resolveImageGeometry(img,areas);
    requireCheck(!resolved.unresolved.length);
    progress("building",i+1,included.length);

    const [cx,cy,cw,ch]=resolved.crop;
    const bmp=await decodeOriented(img.blob);
    const c=document.createElement("canvas");
    let rawBytes;
    try{
      const bw=bmp.naturalWidth||bmp.width,bh=bmp.naturalHeight||bmp.height;
      requireCheck(bw===img.width&&bh===img.height);
      c.width=cw;c.height=ch;
      const ctx=c.getContext("2d",{willReadFrequently:true});
      requireCheck(Boolean(ctx));
      ctx.clearRect(0,0,cw,ch);
      ctx.drawImage(bmp,cx,cy,cw,ch,0,0,cw,ch);
      requireCheck(!ctx.isContextLost?.());
      // Directly overwrite pixels: scrub hidden RGB on alpha===0 and force
      // masked pixels to opaque solid black (0, 0, 0, 255).
      const frame=ctx.getImageData(0,0,cw,ch);
      const data=frame.data;
      for(let p=0;p<data.length;p+=4){
        if(data[p+3]===0){data[p]=0;data[p+1]=0;data[p+2]=0}
      }
      for(const {rect:[mx,my,mw,mh]} of resolved.activeMasks){
        for(let row=my;row<my+mh;row++){
          let p=(row*cw+mx)*4;
          const end=p+mw*4;
          while(p<end){data[p++]=0;data[p++]=0;data[p++]=0;data[p++]=255}
        }
      }
      ctx.putImageData(frame,0,0);
      signal.throwIfAborted();
      const pngBlob=await toPngBlob(c);
      rawBytes=new Uint8Array(await pngBlob.arrayBuffer());
    }finally{
      bmp.close?.();
      release(c);
    }

    const cleanBytes=stripPngMetadata(rawBytes);
    progress("checking",i+1,included.length);
    const verified=await verifyPng(cleanBytes,resolved,signal);
    totalBytes+=verified.bytes.length;
    if(totalBytes>180*1024*1024)throw Error("capacity");
    totalMasks+=verified.masksChecked;
    outputs.push({
      imageId:img.id,
      filename:neutralFilename(i,included.length),
      blob:verified.blob,
      bytes:verified.bytes,
      width:verified.width,
      height:verified.height,
      cropped:resolved.cropped,
      masksChecked:verified.masksChecked
    });
    await new Promise(resolve=>setTimeout(resolve,0));
  }

  signal.throwIfAborted();
  let zipBlob=null;
  if(outputs.length>=2){
    const zipBytes=buildZip(outputs.map(o=>({name:o.filename,bytes:o.bytes})));
    zipBlob=new Blob([zipBytes],{type:"application/zip"});
  }
  return {outputs,zipBlob,imagesChecked:outputs.length,areasChecked:totalMasks};
}
