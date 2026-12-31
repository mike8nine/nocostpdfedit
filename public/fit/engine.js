import * as pdfjs from "/vendor/pdf.min.mjs";
import { resources } from "./reader-data.js?v=f0c4e8c36836c2db";

pdfjs.GlobalWorkerOptions.workerSrc = "/fit/reader.js?v=f0c4e8c36836c2db";
const reader = new pdfjs.PDFWorker();
const assembly = new Worker("/fit/assemble.js?v=f0c4e8c36836c2db",{type:"module"});
let serial=0, failed=false;
const pending=new Map();
assembly.onmessage=({data})=>{
  const task=pending.get(data.id);
  if (!task) return;
  pending.delete(data.id);
  if(data.error) task.reject(Error(data.error)); else task.resolve(data);
};
assembly.onerror=()=>{
  failed=true;
  pending.forEach(task=>task.reject(Error("startup")));
  pending.clear();
};
function send(kind,args={}) {
  return new Promise((resolve,reject)=>{
    if(failed) return reject(Error("startup"));
    const id=++serial;
    pending.set(id,{resolve,reject});
    assembly.postMessage({id,kind,...args});
  });
}
export const ready=Promise.all([reader.promise,send("init")]);

// Fixed, self-hosted data loaded before file selection. No document-driven
// requests, including for CJK character maps or unembedded standard fonts.
function resource(name) {
  if(!Object.hasOwn(resources,name)) throw Error("unsupported");
  return Uint8Array.from(atob(resources[name]),ch=>ch.charCodeAt(0));
}
async function readPDF(bytes) {
  const task=pdfjs.getDocument({data:bytes,worker:reader,isEvalSupported:false,useWorkerFetch:false,
    stopAtErrors:true,verbosity:0,
    CMapReaderFactory:class{async fetch({name}){return {cMapData:resource(name+".bcmap"),isCompressed:true}}},
    StandardFontDataFactory:class{async fetch({filename}){return resource(filename)}}});
  try {return await task.promise}
  catch(e){await task.destroy().catch(()=>{});throw Error(e.name==="PasswordException"?"encrypted":"invalid")}
}
const canvas=(w,h)=>{
  const c=document.createElement("canvas");
  c.width=Math.max(1,Math.round(w)); c.height=Math.max(1,Math.round(h));
  if(!c.getContext("2d")) throw Error("large");
  return c;
};
function release(c) {c.width=c.height=0}
function encoded(c,mime,q) {
  return new Promise((ok,no)=>c.toBlob(blob=>blob && !c.getContext("2d").isContextLost?.()?ok(blob):no(Error("large")),mime,q));
}
async function photo(blob) {
  if(typeof createImageBitmap==="function") {
    try{return await createImageBitmap(blob,{imageOrientation:"from-image"})}catch{}
  }
  const img=new Image(),url=URL.createObjectURL(blob);
  try{img.src=url; await img.decode(); return img}
  finally{URL.revokeObjectURL(url)}
}
const textOf=async pg=>(await pg.getTextContent()).items.map(x=>x.str||"").join("").replace(/\s/g,"");
const imageOps=new Set(["paintImageXObject","paintInlineImageXObject","paintJpegXObject"].map(k=>pdfjs.OPS[k]).filter(Number.isInteger));
const scanOps=new Set(["save","restore","transform","dependency","setGState","beginMarkedContent","beginMarkedContentProps","endMarkedContent"].map(k=>pdfjs.OPS[k]));
async function plainScan(pg) {
  if((await pg.getAnnotations()).length) return false;
  const ops=(await pg.getOperatorList()).fnArray;
  return ops.some(op=>imageOps.has(op)) && ops.every(op=>imageOps.has(op)||scanOps.has(op));
}
const withTurn=(w,h,turn)=>turn%180?[h,w]:[w,h];
export const bounds=row=>withTurn(row.width,row.height,row.turn);
async function render(pg,turn,maxSide) {
  const rotation=(pg.rotate+turn+360)%360;
  const v=pg.getViewport({scale:1,rotation});
  const vp=pg.getViewport({scale:maxSide/Math.max(v.width,v.height),rotation});
  const c=canvas(vp.width,vp.height);
  try{
    await pg.render({canvasContext:c.getContext("2d"),viewport:vp,background:"white"}).promise;
    if(c.getContext("2d").isContextLost?.()) throw Error("large");
    return c;
  }catch(e){release(c);throw e}
  finally{pg.cleanup()}
}
export async function renderSource(row,side,turn=row.turn) {
  if(row.doc) return render(await row.doc.getPage(row.page),turn,side);
  const bitmap=await photo(row.file);
  try{
    const k=side/Math.max(bitmap.width,bitmap.height),w=bitmap.width*k,h=bitmap.height*k;
    const c=canvas(...withTurn(w,h,turn)),ctx=c.getContext("2d");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);
    ctx.translate(c.width/2,c.height/2);ctx.rotate(turn*Math.PI/180);
    ctx.drawImage(bitmap,-w/2,-h/2,w,h);
    return c;
  }finally{bitmap.close?.()}
}
export const renderOutput=async (doc,index,side)=>render(await doc.getPage(index+1),0,side);

// JPEG input without EXIF and ordinary PNG can be embedded as-is. Reorient
// camera pictures before embedding and preserve all decoded pixels in PNG.
async function imageInfo(file,kind,header) {
  const img=await photo(file);
  let normalized;
  try {
    const {width:w,height:h}=img;
    if(!w||!h||w*h>52e6||Math.max(w,h)>16384) throw Error("large");
    if((kind==="jpeg"&&!header.includes("Exif")) || (kind==="png"&&!header.includes("eXIf"))) {
      normalized=file.slice(0,file.size,"image/"+kind);
    }else{
      const c=canvas(w,h);
      try {c.getContext("2d").drawImage(img,0,0);normalized=await encoded(c,"image/png")}
      finally{release(c)}
    }
    const scale=Math.min(0.75,842/Math.max(w,h));
    return {image:normalized,width:w*scale,height:h*scale,pixels:Math.max(w,h)};
  }finally{img.close?.()}
}
export async function loadInput(file,group) {
  const header=new TextDecoder("latin1").decode(await file.slice(0,65536).arrayBuffer());
  const pdf=header.slice(0,1024).includes("%PDF-");
  const kind=header.startsWith("\xff\xd8\xff")?"jpeg":header.startsWith("\x89PNG")||header.slice(1,4)==="PNG"?"png":
    header.startsWith("RIFF")&&header.slice(8,12)==="WEBP"?"webp":"";
  const common={file,group,turn:0,locked:false,scan:false,text:""};
  let doc;
  try {
    const entries=[];
    if(pdf&&!kind){
      const {count}=await send("inspect",{file});
      doc=await readPDF(await file.arrayBuffer());
      if(count!==doc.numPages||!count) throw Error("invalid");
      for(let page=1;page<=count;page++){
        const pg=await doc.getPage(page),v=pg.getViewport({scale:1});
        const text=await textOf(pg);
        const scan=!text&&await plainScan(pg);
        entries.push({...common,id:count===1?group:group+"."+page,page,doc,scan,text,width:v.width,height:v.height});
        pg.cleanup();
      }
    }else if(kind){
      if(kind==="png"&&header.includes("acTL")||kind==="webp"&&header.includes("ANIM")) throw Error("unsupported");
      entries.push({...common,id:group,page:1,...await imageInfo(file,kind,header)});
    }else throw Error("unsupported");
    for(const row of entries){
      if(![row.width,row.height].every(v=>Number.isFinite(v)&&v>0))throw Error("invalid");
      row.thumb=await renderSource(row,128);
    }
    return entries;
  }catch(e){
    await doc?.destroy().catch(()=>{});
    throw e;
  }
}
export function dispose(rows){
  const keep=new Set(rows.map(r=>r.doc).filter(Boolean));
  for(const doc of keep)doc.destroy().catch(()=>{});
  for(const row of rows)release(row.thumb);
}

const steps=[[.93,3200],[.87,2600],[.81,2200],[.75,1900],[.68,1650],[.61,1400],[.55,1200]];
async function shrink(row,[q,edge]) {
  const side=Math.min(edge,row.pixels||Math.ceil(Math.max(row.width,row.height)*3));
  const c=await renderSource(row,side,0);
  try{return await encoded(c,"image/jpeg",q)}finally{release(c)}
}
async function build(rows,images) {
  const records=rows.map(({id,group,page,width,height,file,turn,image})=>({
    id,group,page,width,height,turn,file, image:images.get(id)||image
  }));
  return (await send("build",{rows:records})).bytes;
}
async function verify(rows,bytes,check,report) {
  const doc=await readPDF(bytes.slice());
  try {
    if(doc.numPages!==rows.length)throw Error("verification_failed");
    for(const [i,row] of rows.entries()){
      check();report("checking",i+1,rows.length);
      const pg=await doc.getPage(i+1),vp=pg.getViewport({scale:1}),[w,h]=bounds(row);
      if(Math.abs(vp.width-w)>.1||Math.abs(vp.height-h)>.1)throw Error("verification_failed");
      if(row.text && await textOf(pg)!==row.text)throw Error("verification_failed");
      const c=await render(pg,0,300);release(c);
    }
    check();
    return doc;
  } catch(e){await doc.destroy().catch(()=>{});throw e}
}

// Limit trials rather than burning through memory on mobile. Try the largest
// eligible photographs first at each level, then image-only scans with consent.
// Each trial measures the complete PDF, including fonts, shared objects and xref.
export async function fitPDF(rows,cap,allowScans,signal,report) {
  const check=()=>signal.throwIfAborted();
  const candidates=rows.filter(r=>!r.locked&&(r.image||allowScans&&r.scan))
    .sort((a,b)=>Number(a.scan)-Number(b.scan)||(b.image?.size||b.file.size)-(a.image?.size||a.file.size));
  report("building",0,0);
  let best=await build(rows,new Map()),bestChanges=[];
  const baseBytes=best.length;
  check();
  const images=new Map();
  // At most two whole-document builds per quality setting.
  for(const step of steps){
    if(best.length<cap||!candidates.length)break;
    let saving=0,remaining=best.length-cap+1,tried=false,dirty=false;
    for(const [index,row] of candidates.entries()){
      check();report("shrinking",index+1,candidates.length);
      const image=await shrink(row,step);
      check();
      const last=images.get(row.id)||row.image;
      if(last&&image.size>=last.size)continue;
      saving+=last?last.size-image.size:0;
      images.set(row.id,image);dirty=true;
      if(!tried && saving>=remaining && index+1<candidates.length){
        const bytes=await build(rows,images);check();
        if(bytes.length<best.length){best=bytes;bestChanges=[...images.keys()]}
        if(best.length<cap)break;
        tried=true;dirty=false;
      }
    }
    if(dirty&&best.length>=cap){
      const bytes=await build(rows,images);check();
      if(bytes.length<best.length){best=bytes;bestChanges=[...images.keys()]}
    }
  }
  const doc=await verify(rows,best,check,report);
  const blob=new Blob([best],{type:"application/pdf"});
  return {blob,doc,baseBytes,changed:bestChanges,under:blob.size<cap};
}
