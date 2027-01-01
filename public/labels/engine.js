import {PDFDocument,degrees} from "/vendor/pdf-lib.esm.min.js";
import {openPDF,read,render,release,append,verifySheets} from "/batch/pdf.js?v=9a5be7d930c4072e";
import {stocks,mm,round,layout,whole,inkMap,autoTurn,suggest,maxPages} from "./model.js?v=9a5be7d930c4072e";

export function dispose(pages){
  for(const doc of new Set(pages.map(p=>p.source.doc)))doc.destroy().catch(()=>{});
  pages.forEach(p=>release(p.thumb));
}
export async function ingest(files,existing,signal,progress){
  const added=[],docs=[];
  const total=[...new Set(existing.map(p=>p.source.file)),...files].reduce((n,f)=>n+f.size,0);
  if(!files.length||total>64*1024*1024||existing.length+files.length>maxPages)throw Error("capacity");
  try{
    for(const file of files){
      signal.throwIfAborted();
      const source=await openPDF(file);
      docs.push(source.doc);
      source.file=file;
      if(existing.length+added.length+source.sizes.length>maxPages)throw Error("capacity");
      for(const [i,size] of source.sizes.entries()){
        signal.throwIfAborted();progress(added.length+1);
        const w=round(size.width/mm),h=round(size.height/mm);
        if(Math.min(w,h)<10||Math.max(w,h)>600)throw Error("capacity");
        const thumb=await render(source.doc,i+1,960,signal);
        const p={source,n:i+1,w,h,thumb,rotation:size.rotation,skip:false,manual:false};
        added.push(p);
        p.map=inkMap(thumb.getContext("2d").getImageData(0,0,thumb.width,thumb.height).data,thumb.width,thumb.height);
        p.suggestion=suggest(p);
        p.uncertain=!p.suggestion;
        p.crop=p.suggestion||whole(p);
        p.turn=autoTurn(p.crop);
      }
    }
    signal.throwIfAborted();
    return added;
  }catch(e){
    docs.forEach(doc=>doc.destroy().catch(()=>{}));added.forEach(p=>release(p.thumb));throw e;
  }
}
function blank(w,h){
  const c=document.createElement("canvas");
  c.width=w;c.height=h;
  const ctx=c.getContext("2d",{alpha:false,willReadFrequently:true});
  if(!ctx)throw Error("capacity");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,w,h);
  return c;
}
export function draft(p,o){
  const g=layout(p,o),c=blank(Math.round(g.W*5),Math.round(g.H*5));
  const ctx=c.getContext("2d"),[x,y,w,h]=p.crop,sw=p.thumb.width/p.w,sh=p.thumb.height/p.h;
  ctx.scale(c.width/g.W,c.height/g.H);ctx.translate(g.W/2,g.H/2);ctx.rotate(p.turn*Math.PI/180);
  ctx.drawImage(p.thumb,x*sw,y*sh,w*sw,h*sh,-w*g.scale/2,-h*g.scale/2,w*g.scale,h*g.scale);
  return c;
}
// Rasterize into a bounded crop surface. A fresh opaque sheet receives
// only these pixels. No input resources or PDF content streams are copied.
async function raster(p,g,signal){
  const pg=await p.source.doc.getPage(p.n);
  const [x,y,w,h]=p.crop;
  const [l,t]=({0:[x,y],90:[p.h-y-h,x],180:[p.w-x-w,p.h-y-h],270:[y,p.w-x-w]})[p.turn];
  const view=pg.getViewport({scale:1,rotation:(p.rotation+p.turn)%360});
  const k=300/25.4,W=Math.round(g.W*k),H=Math.round(g.H*k);
  const a=Math.max(1,Math.floor(g.w*k)),b=Math.max(1,Math.floor(g.h*k));
  const cut=blank(a,b);
  try{
    signal.throwIfAborted();
    const ctx=cut.getContext("2d"),scale=g.scale*300/72;
    const task=pg.render({canvasContext:ctx,viewport:view,background:"white",annotationMode:0,
      transform:[scale,0,0,scale,-l*mm*scale,-t*mm*scale]});
    const abort=()=>task.cancel();
    signal.addEventListener("abort",abort,{once:true});
    try{await task.promise}finally{signal.removeEventListener("abort",abort)}
    signal.throwIfAborted();
    if(ctx.isContextLost?.())throw Error("capacity");
    const c=blank(W,H);
    c.getContext("2d").drawImage(cut,Math.round((W-a)/2),Math.round((H-b)/2));
    return c;
  }finally{release(cut);pg.cleanup()}
}
// PDF.js accounts for inherited page rotation, UserUnit and nonzero CropBox
// origins. Translate the on-screen rectangle back to raw PDF coordinates.
async function embed(out,p,g,cache){
  const pg=await p.source.doc.getPage(p.n),view=pg.getViewport({scale:1});
  const [x,y,w,h]=p.crop;
  const [ax,ay]=view.convertToPdfPoint(x*mm,y*mm),[bx,by]=view.convertToPdfPoint((x+w)*mm,(y+h)*mm);
  const box={left:Math.min(ax,bx),bottom:Math.min(ay,by),right:Math.max(ax,bx),top:Math.max(ay,by)};
  pg.cleanup();
  if(!cache.has(p.source))cache.set(p.source,await PDFDocument.load(await p.source.file.arrayBuffer(),{updateMetadata:false}));
  const image=await out.embedPage(cache.get(p.source).getPage(p.n-1),box);
  const page=out.addPage([g.W*mm,g.H*mm]);
  const turn=(p.rotation+p.turn)%360;
  page.drawPage(image,{
    x:(g.x+([180,270].includes(turn)?g.w:0))*mm,
    y:(g.y+([90,180].includes(turn)?g.h:0))*mm,
    width:(turn%180?g.h:g.w)*mm,height:(turn%180?g.w:g.h)*mm,rotate:degrees(-turn)
  });
}
function density(c){
  const {width:w,height:h}=c,data=c.getContext("2d").getImageData(0,0,w,h).data;
  const grid=new Float32Array(16*24);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=4*(y*w+x);
    grid[Math.floor(y*24/h)*16+Math.floor(x*16/w)]+=(765-data[i]-data[i+1]-data[i+2])/(765*w*h);
  }
  return grid;
}
async function inspect(result,pages,o,signal,progress){
  const [W,H]=stocks[o.stock];
  try{
    if(result.doc.numPages!==pages.length||await result.doc.getAttachments())throw Error("failure");
    for(const [i,p] of pages.entries()){
      signal.throwIfAborted();progress("checking",i+1);
      const pg=await result.doc.getPage(i+1),vp=pg.getViewport({scale:1});
      if(Math.abs(vp.width-W*mm)>.01||Math.abs(vp.height-H*mm)>.01||(await pg.getAnnotations()).length)throw Error("failure");
      const c=await render(result.doc,i+1,920,signal),expected=draft(p,o);
      try{
        const a=density(expected),b=density(c);
        const sum=v=>v.reduce((n,x)=>n+x,0);
        const diff=sum(a.map((x,j)=>Math.abs(x-b[j])));
        if(sum(b)<.00001||diff>Math.max(.003,.40*(sum(a)+sum(b))))throw Error("failure");
      }finally{release(c);release(expected)}
    }
    signal.throwIfAborted();
    return result;
  }catch(e){await result.doc.destroy();throw e}
}
export async function build(pages,o,mode,signal,progress){
  if(!pages.length||pages.length>maxPages||!["clean","vector"].includes(mode))throw Error("invalid");
  const [W,H]=stocks[o.stock],size={width:W*mm,height:H*mm},cache=new Map();
  const pdf=await PDFDocument.create({updateMetadata:false});
  let total=0;
  for(const [i,p] of pages.entries()){
    signal.throwIfAborted();progress("building",i+1);
    const g=layout(p,o);
    if(g.clipped)throw Error("clipped");
    if(mode==="clean"){
      const c=await raster(p,g,signal);
      try{total+=append(pdf,size,c)}finally{release(c)}
      if(total>80*1024*1024)throw Error("capacity");
    }else await embed(pdf,p,g,cache);
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  signal.throwIfAborted();cache.clear();
  const bytes=await pdf.save({useObjectStreams:false,addDefaultPage:false,updateFieldAppearances:false});
  signal.throwIfAborted();
  if(bytes.length>80*1024*1024)throw Error("capacity");
  const result=mode==="clean"?
    await verifySheets(bytes,Array(pages.length).fill(size),[],signal,progress):
    {doc:await read(bytes.slice()),blob:new Blob([bytes],{type:"application/pdf"})};
  return inspect(result,pages,o,signal,progress);
}
