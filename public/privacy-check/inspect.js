import {PDFDocument,PDFName,PDFDict,PDFStream,PDFArray} from "/vendor/pdf-lib.esm.min.js";
import {AnnotationMode,Util,OPS} from "/vendor/pdf.min.mjs";
import {read,release} from "/batch/pdf.js?v=f05664b4fb28e251";
import {darkBand,max,summary} from "./model.js?v=f05664b4fb28e251";

const key=PDFName.of;
const get=(d,k)=>d?.lookup?.(key(k));
const has=(d,k)=>d instanceof PDFDict&&d.has(key(k));
const type=(d,k)=>get(d,k)?.decodeText?.()||"";
const list=a=>a instanceof PDFArray?Array.from({length:a.size()},(_,i)=>a.lookup(i)):[];
const clean=s=>String(s).replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,"�").slice(0,2000);
function structure(pdf){
  const cat=pdf.catalog,global={},details=[];
  const bump=k=>global[k]=(global[k]||0)+1;
  const note=(k,v)=>{if(details.length<250)details.push([k,clean(v)]);else global.partial=1};
  const info=pdf.context.lookup(pdf.context.trailerInfo.Info);
  if(info instanceof PDFDict){
    for(const [name,v] of info.entries()){
      bump("metadata");
      note("metadata",name.decodeText()+" · "+(pdf.context.lookup(v)?.decodeText?.()??"…"));
    }
  }
  if(has(cat,"Metadata"))bump("metadata");
  const names=get(cat,"Names");
  if(has(cat,"Perms"))global.signed=1;
  if(has(cat,"OCProperties"))global.layers=1;
  if(has(cat,"AcroForm"))global.forms=1;
  if(has(cat,"OpenAction")||has(names,"JavaScript")||has(cat,"AA"))global.actions=1;
  const files=new Set(),seen=new Set();
  function file(d){
    if(!d||files.has(d))return;
    files.add(d);bump("attachments");
    note("attachments",type(d,"UF")||type(d,"F")||"…");
  }
  function visit(d,depth=0){
    if(!d)return;
    if(!(d instanceof PDFDict)||depth>16||seen.has(d)){global.partial=1;return}
    seen.add(d);
    const pairs=list(get(d,"Names"));
    if(pairs.length%2)global.partial=1;
    for(let i=1;i<pairs.length;i+=2)file(pairs[i]);
    for(const child of list(get(d,"Kids")))visit(child,depth+1);
    if(!pairs.length&&!has(d,"Kids"))global.partial=1;
  }
  visit(get(names,"EmbeddedFiles"));
  for(const [,o] of pdf.context.enumerateIndirectObjects()){
    const d=o instanceof PDFStream?o.dict:o;
    if(!(d instanceof PDFDict))continue;
    if(has(d,"ByteRange")||type(d,"FT")==="Sig"||type(d,"Type")==="Sig")global.signed=1;
    if(has(d,"XFA")||type(d,"Subtype")==="Widget")global.forms=1;
    if(type(d,"Type")==="OCG"||has(d,"OC"))global.layers=1;
    if(has(d,"EF"))file(d);
    if(has(d,"AA")||has(d,"JS")||["Launch","JavaScript","SubmitForm"].includes(type(d,"S")))global.actions=1;
    if(d!==cat&&has(d,"Metadata")){bump("metadata");global.partial=1}
  }
  return {global,details};
}
function annotations(node,p){
  const ann=get(node,"Annots");
  if(!ann)return;
  if(!(ann instanceof PDFArray)){p.partial=1;return}
  for(const d of list(ann)){
    if(!(d instanceof PDFDict)){p.partial=1;continue}
    const t=type(d,"Subtype"),action=get(d,"A");
    if(t==="Link"){
      p.links++;
      p.details.push(["links",clean(type(action,"URI")||type(action,"S")||"↗")]);
    }
    const body=type(d,"Contents"),author=type(d,"T");
    if(body||author||has(d,"RC")||!["Link","Popup","Widget"].includes(t)){
      p.comments++;
      p.details.push(["comments",clean([author,body].filter(Boolean).join(" · ")||t||"…")]);
    }
    if(t==="Widget")p.forms=1;
    if(has(d,"AP")||!["Link","Text","Popup"].includes(t))p.overlay++;
    if(t==="FileAttachment"&&!get(d,"FS"))p.partial=1;
  }
}
// Render display annotations for inspection. Export uses a separate renderer
// with annotations disabled, and only accepts a conservative source subset.
export async function picture(doc,n,edge,signal){
  const page=await doc.getPage(n);
  signal?.throwIfAborted();
  const base=page.getViewport({scale:1});
  const viewport=page.getViewport({scale:Math.min(4,edge/Math.max(base.width,base.height))});
  const c=document.createElement("canvas");
  c.width=Math.ceil(viewport.width);c.height=Math.ceil(viewport.height);
  const ctx=c.getContext("2d",{alpha:false,willReadFrequently:true});
  if(!ctx)throw Error("failure");
  const task=page.render({canvasContext:ctx,viewport,background:"white",annotationMode:AnnotationMode.ENABLE});
  const stop=()=>task.cancel();
  signal?.addEventListener("abort",stop,{once:true});
  try{
    await task.promise;signal?.throwIfAborted();
    if(ctx.isContextLost?.())throw Error("failure");
    return {c,viewport};
  }catch(e){release(c);throw e}
  finally{signal?.removeEventListener("abort",stop)}
}
function covers(p,c,v,items,styles){
  const ctx=c.getContext("2d");
  const pixels=ctx.getImageData(0,0,c.width,c.height);
  if(ctx.isContextLost?.())throw Error("failure");
  let work=0;
  for(const a of items){
    if(!a.str?.trim())continue;
    const [ux,uy,vx,vy,x,y]=Util.transform(v.transform,a.transform);
    const w=a.width*Math.hypot(v.transform[0],v.transform[1]);
    const h=Math.hypot(vx,vy),l=Math.hypot(ux,uy);
    if(!l||!h||styles[a.fontName]?.vertical||!Number.isFinite(x+y+w+l+h)){p.partial=1;continue}
    const dir=[ux/l,uy/l],up=[vx/h,vy/h];
    const corners=[[0,0],[w,0],[0,h],[w,h]].map(([i,j])=>[x+i*dir[0]+j*up[0],y+i*dir[1]+j*up[1]]);
    const xs=corners.map(z=>z[0]),ys=corners.map(z=>z[1]);
    const x0=Math.min(...xs),y0=Math.min(...ys),x1=Math.max(...xs),y1=Math.max(...ys);
    if(x0< -1||y0< -1||x1>c.width+1||y1>c.height+1)p.outside=1;
    work+=Math.min(w,500);
    if(work>350000){p.partial=1;break}
    if(darkBand(pixels,[x,y],dir,up,w,h)){
      p.covers++;
      p.hits.push([x0/c.width,y0/c.height,(x1-x0)/c.width,(y1-y0)/c.height]);
    }
  }
}
export async function inspect(file,signal,progress){
  if(!file?.size||file.size>64*1024*1024)throw Error("capacity");
  const bytes=new Uint8Array(await file.arrayBuffer());
  signal.throwIfAborted();
  if(!new TextDecoder().decode(bytes.slice(0,1024)).includes("%PDF-"))throw Error("invalid");
  const pdf=await PDFDocument.load(bytes,{ignoreEncryption:true,updateMetadata:false,throwOnInvalidObject:true});
  if(pdf.isEncrypted)throw Error("encrypted");
  if(pdf.getPageCount()>max)throw Error("capacity");
  const data=structure(pdf);
  const doc=await read(bytes);
  try{
    if(!doc.numPages||doc.numPages!==pdf.getPageCount())throw Error("invalid");
    data.pages=[];
    try{
      const meta=(await doc.getMetadata()).metadata;
      if(meta){
        data.global.metadata||=1;
        const raw=meta.getRaw();
        data.details.push(["metadata",clean(raw)]);
        if(raw.length>2000)data.global.partial=1;
      }else if(has(pdf.catalog,"Metadata"))data.global.partial=1;
    }catch{data.global.partial=1}
    let length=0;
    for(let n=1;n<=doc.numPages;n++){
      signal.throwIfAborted();progress("checking",n,doc.numPages);
      const pg=await doc.getPage(n);
      const {width,height}=pg.getViewport({scale:1});
      if(!(width>=10&&height>=10&&width<=3600&&height<=3600))throw Error("capacity");
      const p={n,width,height,hits:[],details:[],comments:0,links:0,overlay:0,covers:0,text:"",marks:[],crop:null};
      const src=pdf.getPage(n-1);
      const crop=src.getCropBox(),media=src.getMediaBox();
      if(["x","y","width","height"].some(k=>Math.abs(crop[k]-media[k])>.1))p.outside=1;
      annotations(src.node,p);
      const {items,styles}=await pg.getTextContent();
      const text=items.map(a=>a.str+(a.hasEOL?"\n":" ")).join("").trim();
      length+=text.length;
      if(length>5000000||items.length>150000||p.details.length>10000)throw Error("capacity");
      p.text=text;
      if(!text)p.emptyText=1;
      const {fnArray}=await pg.getOperatorList();
      if(fnArray.some(op=>imageOps.has(op)))p.images=1;
      const {c,viewport}=await picture(doc,n,1300,signal);
      try{covers(p,c,viewport,items,styles)}finally{release(c);pg.cleanup()}
      data.pages.push(p);
    }
    signal.throwIfAborted();
    data.report=summary(data);
    data.blocked=["forms","layers","signed","overlay","partial"].some(k=>data.report[k].count);
    return {...data,doc};
  }catch(e){await doc.destroy();throw e}
}
const imageOps=new Set(Object.entries(OPS).filter(([k])=>/^paint(?:Inline|Jpeg)?Image/.test(k)).map(([,v])=>v));
