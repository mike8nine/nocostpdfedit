import {PDFDocument,StandardFonts,rgb} from "/vendor/pdf-lib.esm.min.js";
import {Util,AnnotationMode} from "/vendor/pdf.min.mjs";
import {ready,read,release} from "/batch/pdf.js?v=c2c8d8609adc6ee7";
import {tokenize,descriptor,maxPages,maxBytes,align,compareWords,comparePixels} from "./model.js?v=c2c8d8609adc6ee7";
export {ready,release};
let worker=null,seq=0;
const pending=new Map();
try{
  worker=new Worker(new URL("./worker.js?v=c2c8d8609adc6ee7",import.meta.url),{type:"module"});
  worker.onmessage=({data:{id,error,result}})=>{
    const task=pending.get(id);
    if(task){pending.delete(id);task(error,result)}
  };
  worker.onerror=()=>{worker?.terminate();worker=null;for(const fn of pending.values())fn(true);pending.clear()};
}catch{}
function run(signal,op,args,transfer=[]){
  signal.throwIfAborted();
  if(!worker)return ({align,compareWords,comparePixels})[op](...args);
  return new Promise((resolve,reject)=>{
    const id=++seq;
    const abort=()=>{pending.delete(id);reject(signal.reason)};
    signal.addEventListener("abort",abort,{once:true});
    const done=(error,result)=>{
      signal.removeEventListener("abort",abort);
      if(error)reject(Error("failure"));else resolve(result);
    };
    pending.set(id,done);
    try{worker.postMessage({id,op,args},transfer)}
    catch{pending.delete(id);done(true)}
  });
}
export async function picture(doc,n,edge,signal){
  const page=await doc.getPage(n);signal.throwIfAborted();
  const base=page.getViewport({scale:1});
  const viewport=page.getViewport({scale:edge/Math.max(base.width,base.height)});
  const c=document.createElement("canvas");
  c.width=Math.max(1,Math.round(viewport.width));c.height=Math.max(1,Math.round(viewport.height));
  const ctx=c.getContext("2d",{alpha:false,willReadFrequently:true});
  if(!ctx)throw Error("capacity");
  const task=page.render({canvasContext:ctx,viewport,background:"white",annotationMode:AnnotationMode.ENABLE,
    transform:[c.width/viewport.width,0,0,c.height/viewport.height,0,0]});
  const cancel=()=>task.cancel();
  signal.addEventListener("abort",cancel,{once:true});
  try{
    await task.promise;signal.throwIfAborted();
    if(ctx.isContextLost?.())throw Error("failure");
    return c;
  }catch(e){release(c);throw e}
  finally{signal.removeEventListener("abort",cancel)}
}
function bounds(v,it){
  const [a,b,c,d,x,y]=Util.transform(v.transform,it.transform);
  const h=Math.hypot(c,d),w=it.width*(v.scale||1)*(v.userUnit||1);
  if(!h||!w||Math.abs(b)>.001||Math.abs(c)>.001||a<=0)return null;
  const r=[x/v.width,(y-h)/v.height,(x+w)/v.width,(y+.28*h)/v.height];
  return r.every(Number.isFinite)&&r.every(v=>v>=-.02&&v<=1.02)?r:null;
}
async function open(file,signal){
  if(!file?.size||file.size>maxBytes)throw Error("capacity");
  const bytes=new Uint8Array(await file.arrayBuffer());signal.throwIfAborted();
  if(!new TextDecoder().decode(bytes.slice(0,1024)).includes("%PDF-"))throw Error("invalid");
  return read(bytes);
}
export async function thumbnail(file,signal){
  const doc=await open(file,signal);
  try{
    signal.throwIfAborted();
    if(!doc.numPages||doc.numPages>maxPages)throw Error("capacity");
    const v=(await doc.getPage(1)).getViewport({scale:1});
    if(!(Math.min(v.width,v.height)>=10&&Math.max(v.width,v.height)<=3600))throw Error("capacity");
    return {image:await picture(doc,1,240,signal),count:doc.numPages};
  }finally{await doc.destroy()}
}
export async function load(file,options,signal,progress){
  const doc=await open(file,signal),pages=[];
  try{
    signal.throwIfAborted();
    if(!doc.numPages||doc.numPages>maxPages)throw Error("capacity");
    const layers=(await doc.getOptionalContentConfig()).getOrder()?.length;
    let tokens=0;
    for(let n=1;n<=doc.numPages;n++){
      signal.throwIfAborted();progress(n,doc.numPages);
      const pg=await doc.getPage(n),v=pg.getViewport({scale:1});
      if(!(Math.min(v.width,v.height)>=10&&Math.max(v.width,v.height)<=3600))throw Error("capacity");
      const content=await pg.getTextContent({disableNormalization:true});
      const annotations=await pg.getAnnotations({intent:"display"});
      const lines=content.items.filter(i=>typeof i.str==="string").map(it=>({str:it.str,box:bounds(v,it),eol:it.hasEOL}));
      const words=tokenize(lines,options.strict);
      tokens+=words.length;
      if(tokens>180000)throw Error("capacity");
      const c=await picture(doc,n,96,signal);
      const rgba=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
      const ink=new Float32Array(24*24);
      for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
        const i=(y*c.width+x)*4;
        ink[Math.floor(24*y/c.height)*24+Math.floor(24*x/c.width)]+=765-rgba[i]-rgba[i+1]-rgba[i+2];
      }
      release(c);
      const reason=[];
      if(!words.some(t=>t.v.trim()))reason.push("scan");
      if(layers||annotations.length||doc.isPureXfa)reason.push("overlay");
      if(v.rotation||lines.some(r=>r.str.trim()&&(!r.box||r.str.includes("�"))))reason.push("position");
      pages.push({words,desc:descriptor(words,ink),reason,width:v.width,height:v.height});
      pg.cleanup();
    }
    return {doc,pages};
  }catch(e){await doc.destroy().catch(()=>{});throw e}
}
export const pair=(docs,signal)=>run(signal,"align",docs.map(d=>d.pages.map(p=>p.desc)));
const flag=type=>({type,boxes:[[],[]]});
export async function changes(docs,pairs,options,signal,progress){
  const items=[];
  for(const [index,p] of pairs.entries()){
    signal.throwIfAborted();progress(index+1,pairs.length);
    const a=docs[0].pages[p.a-1],b=docs[1].pages[p.b-1];
    const reason=new Set([...(a?.reason||[]),...(b?.reason||[])]);
    const edits=[];
    if(p.uncertain)reason.add("pairing");
    if(!a||!b)edits.push(flag(!a?"added":"removed"));
    else{
      if(p.moved)edits.push(flag("moved"));
      if(a.width!==b.width||a.height!==b.height)edits.push(flag("size"));
      if(options.mode!=="visual"){
        const diff=await run(signal,"compareWords",[a.words,b.words,options.strict]);
        edits.push(...diff.edits);
        if(diff.partial)reason.add("partial");
      }
      if(options.mode!=="text"){
        const canvases=[];
        try{
          for(const [i,n] of [p.a,p.b].entries())canvases.push(await picture(docs[i].doc,n,options.detail?2200:1440,signal));
          const width=Math.max(...canvases.map(c=>c.width)),height=Math.max(...canvases.map(c=>c.height));
          const [left,right]=canvases.map(c=>c.getContext("2d").getImageData(0,0,width,height).data);
          const visual=await run(signal,"comparePixels",[{left,right,width,height}],[left.buffer,right.buffer]);
          for(const v of visual)for(const [i,c] of canvases.entries()){
            const r=v.boxes[i][0];
            v.boxes[i]=[[r[0]*width/c.width,r[1]*height/c.height,r[2]*width/c.width,r[3]*height/c.height]];
          }
          edits.push(...visual);
        }finally{canvases.forEach(release)}
      }
    }
    if(reason.size)edits.push({...flag("uncertain"),reason:[...reason]});
    for(const edit of edits)items.push({...edit,index,done:false});
    if(items.length>4000)throw Error("capacity");
    if(a)(await docs[0].doc.getPage(p.a)).cleanup();
    if(b)(await docs[1].doc.getPage(p.b)).cleanup();
  }
  if(options.mode==="numbers")items.sort((a,b)=>Number(!!b.numeric||!!b.dates)-Number(!!a.numeric||!!a.dates));
  return items;
}
export async function example(revised){
  const pdf=await PDFDocument.create();
  const font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const navy=rgb(.08,.18,.28),green=rgb(.02,.42,.35),gray=rgb(.34,.4,.45);
  function page(title,lines){
    const p=pdf.addPage([545,635]);
    const label=(t,x,y,size,color=navy,face=font)=>p.drawText(t,{x,y,size,color,font:face});
    label("WILLOW   /   PROJECT STUDIO",43,580,11,green,bold);
    label("SAMPLE",450,580,10,gray,bold);
    p.drawLine({start:{x:43,y:558},end:{x:502,y:558},color:green,thickness:2});
    label(title,43,502,26,navy,bold);
    let y=455;
    for(const [head,body] of lines){
      label(head,43,y,11,gray,bold);label(body,43,y-26,15);y-=80;
    }
    label("Example only    /    Fictional agreement",43,40,10,gray);
    return p;
  }
  page("Project agreement",[
    ["CLIENT","Mira Lane, Example Design"],
    ["MONTHLY FEE",revised?"USD 4,250.00":"USD 4,500.00"],
    ["START DATE",revised?"2027-03-15":"2027-03-01"],
    ["NOTICE",revised?"Either party must give 60 days of notice.":"Either party may give 30 days of notice."],
    ["CONTACT","mira@example.org"]
  ]);
  if(revised)page("Additional services",[["OPTION","Weekend support requires written approval."]]);
  const last=page("Delivery and approval",[["REVIEW","Both parties will review the work together."],["APPROVAL","Written approval is required before delivery."],["SIGNED","Mira Lane"]]);
  if(!revised)last.drawSvgPath("M0,0 C20,-40 20,30 47,-15 L23,4 L85,-9",{x:45,y:200,borderWidth:2,borderColor:navy});
  return new File([await pdf.save()],revised?"B.pdf":"A.pdf",{type:"application/pdf"});
}
