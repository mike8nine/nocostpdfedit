import * as reader from "/vendor/pdf.min.mjs";
import { PDFDocument,PDFDict,PDFName,PDFStream,decodePDFRawStream,rgb,StandardFonts } from "/vendor/pdf-lib.esm.min.js";
import { resources } from "/fit/reader-data.js?v=746007063aede1f6";
import {onPage,pixels,missing} from "./model.js?v=746007063aede1f6";

reader.GlobalWorkerOptions.workerSrc="/fit/reader.js?v=746007063aede1f6";
const worker=new reader.PDFWorker();
export const ready=worker.promise;
const key=PDFName.of;
const resource=name=>{
  if(!Object.hasOwn(resources,name))throw Error("unsupported");
  return Uint8Array.from(atob(resources[name]),s=>s.charCodeAt(0));
};
export async function read(bytes){
  const task=reader.getDocument({data:bytes,worker,isEvalSupported:false,useWorkerFetch:false,stopAtErrors:true,verbosity:0,
    CMapReaderFactory:class{async fetch({name}){return {cMapData:resource(name+".bcmap"),isCompressed:true}}},
    StandardFontDataFactory:class{async fetch({filename}){return resource(filename)}}});
  try{return await task.promise}
  catch(e){await task.destroy().catch(()=>{});throw Error(e.name==="PasswordException"?"encrypted":"invalid")}
}
export async function openPDF(file){
  if(!file.size||file.size>64*1024*1024)throw Error("capacity");
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(!new TextDecoder().decode(bytes.slice(0,1024)).includes("%PDF-"))throw Error("invalid");
  const pdf=await PDFDocument.load(bytes,{ignoreEncryption:true,updateMetadata:false});
  if(pdf.isEncrypted)throw Error("encrypted");
  if(pdf.catalog.has(key("Perms")))throw Error("signed");
  if(pdf.catalog.has(key("OCProperties")))throw Error("unsupported");
  for(const [,item] of pdf.context.enumerateIndirectObjects()){
    const d=item instanceof PDFStream?item.dict:item;
    if(!(d instanceof PDFDict))continue;
    if(d.has(key("ByteRange"))||["Type","FT"].some(k=>d.get(key(k))===key("Sig")))throw Error("signed");
    if(d.get(key("Subtype"))===key("Widget")||d.has(key("XFA")))throw Error("form");
  }
  const form=pdf.catalog.lookup(key("AcroForm"));
  if(form&&(!(form instanceof PDFDict)||form.lookup(key("Fields"))?.size()||form.has(key("XFA"))))throw Error("form");
  if(pdf.getPageCount()>100)throw Error("capacity");
  // An old "black box" might be an annotation over live text. Never
  // silently discard its appearance and expose what was underneath.
  for(const page of pdf.getPages()){
    const annots=page.node.lookup(key("Annots"));
    if(!annots)continue;
    for(let i=0;i<annots.size();i++){
      const a=annots.lookup(i);
      if(!(a instanceof PDFDict)||a.has(key("AP"))||
        !["Text","Popup","Link"].some(type=>a.lookup(key("Subtype"))===key(type)))throw Error("overlay");
    }
  }
  const doc=await read(bytes);
  const sizes=[];
  try{
    if(!doc.numPages||doc.numPages!==pdf.getPageCount())throw Error("invalid");
    for(let n=1;n<=doc.numPages;n++){
      const page=await doc.getPage(n);
      const {width,height,rotation}=page.getViewport({scale:1});
      if(!(width>=10&&height>=10&&Math.max(width,height)<=3600))throw Error("capacity");
      sizes.push({width,height,rotation,left:page.view[0],bottom:page.view[1]});
      page.cleanup();
    }
    return {doc,sizes};
  }catch(e){await doc.destroy();throw e}
}

const imageOps=new Set(Object.entries(reader.OPS).filter(([name])=>/^paint(?:Inline|Jpeg)?Image/.test(name)).map(([,id])=>id));
// Destroying a PDF.js worker can leave outstanding page requests pending.
// Let Clear and Cancel release the search immediately in that case.
function untilCancelled(promise,signal){
  if(!signal)return promise;
  return new Promise((resolve,reject)=>{
    const abort=()=>reject(signal.reason);
    if(signal.aborted)abort();
    else signal.addEventListener("abort",abort,{once:true});
    promise.then(resolve,reject).finally(()=>signal.removeEventListener("abort",abort));
  });
}
export async function extractPageText(doc,n,signal){
  const pg=await untilCancelled(doc.getPage(n),signal);
  try{
    signal?.throwIfAborted();
    const vp=pg.getViewport({scale:1});
    const content=await untilCancelled(pg.getTextContent({disableNormalization:false}),signal);
    signal?.throwIfAborted();
    const ops=await untilCancelled(pg.getOperatorList(),signal);
    const hasImages=ops.fnArray.some(op=>imageOps.has(op));
    return {
      page:n,
      viewport:{width:vp.width,height:vp.height,transform:vp.transform.slice()},
      items:content.items,
      styles:content.styles||{},
      hasImages
    };
  }finally{pg.cleanup()}
}

export function release(c){c.width=c.height=0}
export async function render(doc,n,edge=2000,signal){
  const pg=await untilCancelled(doc.getPage(n),signal);
  signal?.throwIfAborted();
  const v=pg.getViewport({scale:1});
  const scale=Math.min(4,edge/Math.max(v.width,v.height));
  const vp=pg.getViewport({scale});
  const c=document.createElement("canvas");
  c.width=Math.ceil(vp.width);c.height=Math.ceil(vp.height);
  const ctx=c.getContext("2d",{alpha:false,willReadFrequently:true});
  if(!ctx)throw Error("capacity");
  try{
    // Round up the canvas dimensions and match them exactly. Annotations,
    // popups, links and form appearances never enter the new image.
    const task=pg.render({canvasContext:ctx,viewport:vp,background:"white",annotationMode:reader.AnnotationMode.DISABLE,
      transform:[c.width/vp.width,0,0,c.height/vp.height,0,0]});
    const cancel=()=>task.cancel();
    signal?.addEventListener("abort",cancel,{once:true});
    try{await untilCancelled(task.promise,signal)}
    finally{signal?.removeEventListener("abort",cancel)}
    if(ctx.isContextLost?.())throw Error("capacity");
    return c;
  }catch(e){release(c);throw e}
  finally{pg.cleanup()}
}
export function paint(canvas,boxes){
  const ctx=canvas.getContext("2d");
  ctx.save();ctx.resetTransform();ctx.fillStyle="#000";ctx.globalAlpha=1;
  for(const {rect} of boxes)ctx.fillRect(...pixels(rect,canvas.width,canvas.height,1));
  ctx.restore();
}
function toRGB(canvas){
  const {width,height}=canvas,ctx=canvas.getContext("2d");
  const rgb=new Uint8Array(width*height*3);
  let p=0;
  for(let y=0;y<height;y+=128){
    const row=ctx.getImageData(0,y,width,Math.min(128,height-y)).data;
    for(let i=0;i<row.length;i+=4){rgb[p++]=row[i];rgb[p++]=row[i+1];rgb[p++]=row[i+2]}
  }
  if(ctx.isContextLost?.())throw Error("capacity");
  return rgb;
}
function drawCommand(width,height){
  return "q\n"+width.toFixed(5)+" 0 0 "+height.toFixed(5)+" 0 0 cm\n/Sheet Do\nQ\n";
}
// Fresh object graph. Only dimensions and painted, lossless RGB cross from
// the source. Never embed a source image, text layer, page or PDF object.
export function append(pdf,size,canvas){
  const {width,height}=size,context=pdf.context;
  const page=pdf.addPage([width,height]);
  const img=context.flateStream(toRGB(canvas),{Type:"XObject",Subtype:"Image",ColorSpace:"DeviceRGB",
    Width:canvas.width,Height:canvas.height,BitsPerComponent:8});
  page.node.set(key("Resources"),context.obj({XObject:{Sheet:context.register(img)}}));
  page.node.set(key("Contents"),context.register(context.stream(drawCommand(width,height))));
  return img.getContents().length;
}
function requireCheck(ok){if(!ok)throw Error("failure")}
function only(dict,names){
  const allowed=names.split(" ");
  requireCheck(dict instanceof PDFDict&&dict.keys().length===allowed.length&&allowed.every(k=>dict.has(key(k))));
}
function verifyImage(page,size,boxes){
  only(page.node,"Type Parent Resources MediaBox Contents");
  const res=page.node.lookup(key("Resources"));
  only(res,"XObject");
  const images=res.lookup(key("XObject"));
  only(images,"Sheet");
  const img=images.lookup(key("Sheet"));
  only(img.dict,"Type Subtype Width Height ColorSpace BitsPerComponent Filter Length");
  const value=name=>img.dict.get(key(name));
  const w=value("Width").asNumber(),h=value("Height").asNumber();
  requireCheck(value("Subtype")===key("Image")&&value("ColorSpace")===key("DeviceRGB")&&
    value("BitsPerComponent").asNumber()===8&&value("Filter")===key("FlateDecode"));
  const commands=page.node.lookup(key("Contents"));
  only(commands.dict,"Length");
  requireCheck(new TextDecoder().decode(commands.getContents())===drawCommand(size.width,size.height));
  const data=decodePDFRawStream(img).decode();
  requireCheck(w>0&&h>0&&data.length===w*h*3);
  // Inspect the underlying image rather than accepting a black overlay.
  for(const {rect} of boxes){
    const [x,y,a,b]=pixels(rect,w,h);
    for(let row=y;row<y+b;row++)
      for(let i=(row*w+x)*3,end=i+a*3;i<end;i++)requireCheck(data[i]===0);
  }
}
export async function verify(bytes,sizes,areas,signal,progress){
  const result=await verifySheets(bytes,sizes,areas,signal,progress);
  if(!result.checked){await result.doc.destroy();throw Error("failure")}
  return result;
}
// A photo sheet can be unmarked. Redaction callers must use verify above.
export async function verifySheets(bytes,sizes,areas,signal,progress){
  requireCheck(!missing(areas).length);
  const pdf=await PDFDocument.load(bytes,{updateMetadata:false});
  const N=sizes.length;
  requireCheck(pdf.getPageCount()===N&&!pdf.context.trailerInfo.Info&&!pdf.context.trailerInfo.Encrypt&&
    pdf.context.enumerateIndirectObjects().length===3*N+2);
  only(pdf.catalog,"Type Pages");
  only(pdf.catalog.lookup(key("Pages")),"Type Kids Count");
  const doc=await read(bytes.slice());
  let checked=0;
  try{
    requireCheck(doc.numPages===N&&!(await doc.getAttachments())&&!(await doc.getMetadata()).metadata);
    for(let n=1;n<=N;n++){
      signal.throwIfAborted();progress("checking",n);
      const size=sizes[n-1],boxes=onPage(areas,n);
      verifyImage(pdf.getPage(n-1),size,boxes);
      const pg=await doc.getPage(n),v=pg.getViewport({scale:1});
      requireCheck(Math.abs(v.width-size.width)<.01&&Math.abs(v.height-size.height)<.01&&
        !(await pg.getTextContent()).items.length&&!(await pg.getAnnotations()).length);
      const c=await render(doc,n,1100);
      try{
        const ctx=c.getContext("2d");
        for(const {rect} of boxes){
          const [x,y,w,h]=pixels(rect,c.width,c.height);
          if(w>=5&&h>=5)requireCheck(ctx.getImageData(x+Math.floor(w/2),y+Math.floor(h/2),1,1).data.slice(0,3).every(k=>k<8));
          checked++;
        }
      }finally{release(c)}
    }
    signal.throwIfAborted();
    return {doc,checked,blob:new Blob([bytes],{type:"application/pdf"})};
  }catch(e){await doc.destroy();throw e}
}
export async function exportPDF(source,areas,signal,progress){
  const {doc,sizes}=source;
  requireCheck(!missing(areas).length&&areas.length);
  const pdf=await PDFDocument.create({updateMetadata:false});
  let total=0;
  for(let n=1;n<=sizes.length;n++){
    signal.throwIfAborted();progress("building",n);
    const {width,height}=sizes[n-1];
    const c=await render(doc,n,Math.min(2600,Math.ceil(Math.max(width,height)*2.5)));
    try {
      signal.throwIfAborted();
      paint(c,onPage(areas,n));
      total+=append(pdf,sizes[n-1],c);
      if(total>80*1024*1024)throw Error("capacity");
    }finally{release(c)}
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  signal.throwIfAborted();
  const bytes=await pdf.save({useObjectStreams:false,addDefaultPage:false,updateFieldAppearances:false});
  signal.throwIfAborted();
  return verify(bytes,sizes,areas,signal,progress);
}

export async function example(){
  const pdf=await PDFDocument.create(),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const ink=rgb(.11,.18,.26),teal=rgb(.01,.38,.35);
  for(let n=1;n<=4;n++){
    const pg=pdf.addPage([600,760]);
    const text=(s,x,y,size=13,color=ink,strong=false)=>pg.drawText(s,{x,y:760-y,size,color,...(strong?{font:bold}:{})});
    text("NORTH COAST   /   DEMO",36,54,15,teal,true);
    text("Statement   0"+n+"  /  04",410,54);
    text("Monthly activity",36,119,28,ink,true);
    text("Account",36,166);
    text("TEST  9876  5432  1000",n===3?210:128,166,16,ink,true);
    text("Alex Example",n===3?210:36,197);
    pg.drawRectangle({x:36,y:488,width:528,height:40,color:rgb(.9,.95,.94)});
    text("DAY",48,257,11,teal,true);text("DESCRIPTION",124,257,11,teal,true);text("AMOUNT",465,257,11,teal,true);
    const items=["Bookshop","North Pier Cafe","Rail pass","Studio deposit","Community market","Cycling club","Town library","Stationery","Coffee cart"];
    items.forEach((s,i)=>{
      const y=305+39*i;
      text(String(2+i*3).padStart(2,"0"),48,y);text(s,124,y);
      text((i===3?"+ 850":"- "+(i+2)*n)+".00",465,y);
      pg.drawLine({start:{x:36,y:743-y},end:{x:564,y:743-y},thickness:.6,color:rgb(.86,.88,.89)});
    });
    text("Fictional data for practice only",36,713,12,teal);
    if(n===2)text("Alex Example",455,713,12,ink);
  }
  return new Blob([await pdf.save()],{type:"application/pdf"});
}
