import {PDFDocument} from "/vendor/pdf-lib.esm.min.js";
import {openPDF,read,release} from "/batch/pdf.js?v=c2c8d8609adc6ee7";
import {picture} from "./engine.js?v=c2c8d8609adc6ee7";
import {summary} from "./model.js?v=c2c8d8609adc6ee7";
export const pageLabel=p=>(p.a||"—")+" → "+(p.b||"—");
export const label=(e,s)=>e.type==="text"?(e.dates?s.dates:e.numeric?s.numbers:s.text):s[e.type];
export function highlight(c,boxes,i,fill=true){
  const ctx=c.getContext("2d");
  ctx.save();
  ctx.strokeStyle=i?"#047755":"#bf4423";
  ctx.fillStyle=i?"#10bf7933":"#fd663a33";ctx.lineWidth=Math.max(2,c.width/420);
  for(const [x,y,r,b] of boxes){
    const args=[x*c.width-2,y*c.height-2,(r-x)*c.width+4,(b-y)*c.height+4];
    if(fill)ctx.fillRect(...args);
    ctx.strokeRect(...args);
  }
  ctx.restore();
}
export async function checkPDF(bytes,n,signal){
  const doc=await read(bytes.slice());
  try{
    if(doc.numPages!==n)throw Error("failure");
    for(let i=1;i<=n;i++){
      const c=await picture(doc,i,200,signal);release(c);
      (await doc.getPage(i)).cleanup();
    }
  }finally{await doc.destroy()}
  return new Blob([bytes],{type:"application/pdf"});
}
const clean=str=>str.replace(/[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,"�");
export async function report({docs,pairs,items,options,s,format,current,signal,progress}){
  const totals=summary(items);
  const title=s.title+" · "+s[options.mode]+(options.strict?" · "+s.strict:"")+(options.mode==="text"?"":" · "+(options.detail?2200:1440)+" px");
  const values=[s.before+" "+docs[0].pages.length,s.revised+" "+docs[1].pages.length,
    ...["total","numbers","dates","text","visual","pages","uncertain","reviewed"].map(k=>s[k]+" "+totals[k])];
  if(format==="counts"||format==="txt"||format==="md"){
    const rows=[title,"",...values,"",s.limits,s.caution,""];
    if(format!=="counts"){
      rows.push(s.textWarning,"");
      for(const [i,p] of pairs.entries()){
        rows.push(s.page+" "+pageLabel(p));
        for(const e of items.filter(it=>it.index===i)){
          rows.push((e.done?"[x] ":"[ ] ")+label(e,s)+(e.reason?" · "+e.reason.map(k=>s[k]).join(" · "):""));
          if(e.type==="text")rows.push("− "+clean(e.old),"+ "+clean(e.next));
        }
        rows.push("");
      }
    }
    const body=rows.join("\n");
    // Literal code block, including content resembling HTML or Markdown.
    const data=format==="md"?body.split("\n").map(line=>"    "+line).join("\n"):body;
    return new Blob([data],{type:"text/plain;charset=utf-8"});
  }
  const which=format==="current"?[current]:pairs.map((_,i)=>i);
  if(!which.length||which.length>60)throw Error("capacity");
  const pdf=await PDFDocument.create();let size=0;
  for(const [j,index] of which.entries()){
    signal.throwIfAborted();progress(j+1,which.length);
    const p=pairs[index],changes=items.filter(it=>it.index===index);
    const c=document.createElement("canvas");c.width=2400;c.height=1840;
    const g=c.getContext("2d",{alpha:false});
    g.fillStyle="#f6f5f2";g.fillRect(0,0,c.width,c.height);
    function line(text,x,y,w,font="28px system-ui",color="#1f2528"){
      g.fillStyle=color;g.font=font;g.fillText(text,x,y,w);
    }
    line(title,55,69,2190,"bold 34px system-ui");
    line((j+1)+" / "+which.length,2250,69,116);
    line(values.join("   ·   "),55,118,2290);
    for(const [i,n] of [p.a,p.b].entries()){
      const x=55+i*1175;
      line((i?s.revised:s.before)+"  ·  "+(n||"—"),x,190,1115,"bold 31px system-ui",i?"#047755":"#bf4423");
      if(!n)continue;
      const canvas=await picture(docs[i].doc,n,1680,signal);
      try{
        highlight(canvas,changes.flatMap(e=>e.boxes[i]),i,false);
        const scale=Math.min(1115/canvas.width,1390/canvas.height);
        g.drawImage(canvas,x,217,canvas.width*scale,canvas.height*scale);
      }finally{release(canvas)}
      (await docs[i].doc.getPage(n)).cleanup();
    }
    const notes=[...new Set(changes.flatMap(e=>[label(e,s),...(e.reason||[]).map(k=>s[k])]))];
    line(s.total+" "+changes.length+"   ·   "+(notes.join(" · ")||s.zero),55,1670,2280,"bold 28px system-ui");
    line(s.limits,55,1730,2280);
    line(s.caution,55,1785,2280);
    if(g.isContextLost?.())throw Error("failure");
    const blob=await new Promise(resolve=>c.toBlob(resolve,"image/jpeg",.92));
    release(c);signal.throwIfAborted();
    if(!blob||(size+=blob.size)>64*1024*1024)throw Error("capacity");
    const img=await pdf.embedJpg(await blob.arrayBuffer());
    pdf.addPage([1200,920]).drawImage(img,{x:0,y:0,width:1200,height:920});
  }
  return checkPDF(await pdf.save(),which.length,signal);
}
// Open only ordinary static, unsigned PDFs in the private drawing step.
// Reuse the site's stricter preflight and preserve the original file.
export async function signingPage(file,n,signal){
  const {doc,sizes}=await openPDF(file);
  try{
    signal.throwIfAborted();
    if(!sizes[n-1]||sizes[n-1].rotation)throw Error("unsupported");
    const pdf=await PDFDocument.load(await file.arrayBuffer(),{updateMetadata:false});
    const crop=pdf.getPage(n-1).getCropBox(),v=sizes[n-1];
    if(crop.x!==v.left||crop.y!==v.bottom||crop.width!==v.width||crop.height!==v.height)throw Error("unsupported");
    return await picture(doc,n,1700,signal);
  }finally{await doc.destroy()}
}
export async function signedCopy(file,n,ink,signal){
  const pdf=await PDFDocument.load(await file.arrayBuffer(),{updateMetadata:false});
  const page=pdf.getPage(n-1);
  const blob=await new Promise(resolve=>ink.toBlob(resolve,"image/png"));
  signal.throwIfAborted();
  const image=await pdf.embedPng(await blob.arrayBuffer());
  page.drawImage(image,page.getCropBox());
  return checkPDF(await pdf.save(),pdf.getPageCount(),signal);
}
