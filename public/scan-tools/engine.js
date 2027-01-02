import {PDFDocument,PDFName,PDFDict,rgb,StandardFonts,degrees} from "/vendor/pdf-lib.esm.min.js";
import {ready,loadInput,dispose,fitPDF,renderSource,renderOutput} from "/fit/engine.js?v=175e7273c3747205";
import {features,warnings,ordered,pageLimit,byteLimit} from "./model.js?v=175e7273c3747205";
export {ready,dispose,renderSource,renderOutput};
export const release=c=>{if(c)c.width=c.height=0};
const key=PDFName.of;
function fail(reason="invalid"){throw Error(reason)}
export async function inspectFiles(files,mode,signal,progress){
  const groups=[[],[]],pages=[];
  try{
    if(files.flat().reduce((sum,f)=>sum+f.size,0)>byteLimit||files.flat().length>pageLimit)fail("capacity");
    let bytes=0;
    for(const [side,list] of files.entries()){
      for(const [i,file] of list.entries()){
        signal.throwIfAborted();progress("loading",side,i+1,list.length);
        const header=new Uint8Array(await file.slice(0,1024).arrayBuffer());
        const image=header[0]===255&&header[1]===216&&header[2]===255||header[0]===137&&header[1]===80&&header[2]===78&&header[3]===71;
        if(!file.size)fail();
        if(mode==="images"){
          if(!image)fail("imagesOnly");
        }else{
          if(image||!new TextDecoder().decode(header).includes("%PDF-"))fail("unsupported");
          const pdf=await PDFDocument.load(await file.arrayBuffer(),{ignoreEncryption:true,updateMetadata:false});
          if(pdf.isEncrypted)fail("encrypted");
          // Also inspect direct dictionaries. These need not appear in the
          // indirect object list checked by the shared PDF writer.
          const catalog=pdf.catalog,names=catalog.lookup(key("Names"));
          if(catalog.has(key("AcroForm")))fail("form");
          if(catalog.lookup(key("OpenAction")) instanceof PDFDict||catalog.has(key("AA"))||
             catalog.has(key("AF"))||catalog.has(key("Collection"))||
             names instanceof PDFDict&&(names.has(key("JavaScript"))||names.has(key("EmbeddedFiles"))))fail("unsupported");
          if(!pdf.getPageCount()||pdf.getPageCount()+pages.length>pageLimit)fail("capacity");
          for(const page of pdf.getPages()){
            const ann=page.node.lookup(key("Annots"));
            // Do not copy cross-page references, popups or appearance streams.
            if(ann&&ann.size())fail("annotation");
            if(page.node.has(key("AA"))||page.node.has(key("AF")))fail("unsupported");
            if(page.getRotation().angle%90)fail("unsupported");
          }
        }
        signal.throwIfAborted();
        const rows=await loadInput(file,(side?"B":"A")+(i+1));
        pages.push(...rows);groups[side].push(...rows);
        for(const row of rows){
          signal.throwIfAborted();
          bytes+=row.image?.size||0;
          if(bytes>byteLimit||Math.max(row.width,row.height)>3600||Math.min(row.width,row.height)<1)fail("capacity");
          const page=row.doc?await row.doc.getPage(row.page):null;
          row.angle=page?.rotate||0;
          row.source=side;row.number=page?row.page:i+1;
          const c=row.thumb,ctx=c.getContext("2d",{willReadFrequently:true});
          row.signature=features(ctx.getImageData(0,0,c.width,c.height).data);
          if(ctx.isContextLost?.())fail("failure");
        }
      }
    }
    const flags=warnings(pages);
    pages.forEach((p,i)=>{p.flags=flags[i];delete p.signature});
    signal.throwIfAborted();
    return groups;
  }catch(e){dispose(pages);throw e}
}
export function blankCanvas(w,h,edge){
  const canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(edge*w/Math.max(w,h)));canvas.height=Math.max(1,Math.round(edge*h/Math.max(w,h)));
  const ctx=canvas.getContext("2d",{alpha:false});ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);
  return canvas;
}
async function blankPage(row){
  const doc=await PDFDocument.create({updateMetadata:false});
  doc.addPage([row.width,row.height]);
  const file=new File([await doc.save()],"blank.pdf",{type:"application/pdf"});
  return {...row,page:1,group:row.id,file};
}
function pixels(c){
  const ctx=c.getContext("2d",{willReadFrequently:true});
  const data=ctx.getImageData(0,0,c.width,c.height).data;
  if(ctx.isContextLost?.())fail("failure");
  return data;
}
// PDF pages are rendered by the same reader at the same rotation on both
// sides. For photographs allow small decoder and resampling differences.
export function checkAppearance(src,dst,isPhoto){
  if(src.width!==dst.width||src.height!==dst.height)fail("failure");
  const a=pixels(src),b=pixels(dst);
  let error=0,large=0;
  for(let i=0;i<a.length;i+=4){
    const d=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
    error+=d;
    if(d>45)large++;
  }
  const count=a.length/4;
  if(error/count>(isPhoto ? 10 : .25)||large/count>(isPhoto ? .05 : .001))fail("failure");
}
export async function merge(plan,source,signal,progress){
  const rows=[];
  for(const row of ordered(plan,source)){
    signal.throwIfAborted();
    rows.push(row.blank?await blankPage(row):row);
  }
  const result=await fitPDF(rows,Number.MAX_SAFE_INTEGER,false,signal,(k,n,total)=>progress(k,-1,n,total));
  const {blob,doc}=result;
  try{
    if(result.changed.length||doc.numPages!==rows.length)fail("failure");
    for(const [i,row] of rows.entries()){
      signal.throwIfAborted();
      progress("verify",-1,i+1,rows.length);
      const pg=await doc.getPage(i+1);
      if(pg.rotate!==((row.angle||0)+row.turn+360)%360)fail("failure");
      let a,b;
      try{
        a=row.blank?blankCanvas(row.width,row.height,512):await renderSource(row,512);
        b=await renderOutput(doc,i,512);
        checkAppearance(a,b,!!row.image);
      }finally{release(a);release(b)}
    }
    signal.throwIfAborted();
    return {blob,doc};
  }catch(e){await doc.destroy().catch(()=>{});throw e}
}
export async function examples(options){
  const pdf=async(seq,name)=>{
    const doc=await PDFDocument.create({updateMetadata:false});
    const font=await doc.embedFont(StandardFonts.HelveticaBold);
    for(const n of seq){
      const p=doc.addPage([420,560]),accent=n%2?rgb(.04,.40,.34):rgb(.72,.22,.07);
      const ink=rgb(.13,.15,.19);
      p.drawText("SAMPLE    /    "+(n%2?"FRONT":"BACK"),{x:36,y:496,size:16,font,color:accent});
      p.drawRectangle({x:36,y:466,width:348,height:4,color:accent});
      p.drawText(String(n),{x:36,y:234,font,size:164,color:ink});
      p.drawText("Sheet "+Math.ceil(n/2),{x:40,y:182,font,size:22,color:accent});
      for(let j=0;j<4;j++)p.drawRectangle({x:40,y:122-j*19,width:320-j*28,height:5,color:rgb(.8,.82,.83)});
      if(n%2===0&&options.rotation[1])p.setRotation(degrees(360-options.rotation[1]));
    }
    return new File([await doc.save()],name+".pdf",{type:"application/pdf"});
  };
  const front=[1,3,5],back=options.reverse[1]?[6,4,2]:[2,4,6];
  if(options.mode==="images"){
    const image=async n=>{
      const c=blankCanvas(3,4,640),g=c.getContext("2d");
      g.fillStyle=n%2?"#026252":"#b23312";g.font="bold 44px system-ui";g.fillText(n%2?"FRONT":"BACK",38,83);
      g.font="bold 255px system-ui";g.fillText(String(n),45,370);
      g.fillRect(40,460,340,9);
      const blob=await new Promise(resolve=>c.toBlob(resolve));release(c);
      return new File([blob],n+".png",{type:"image/png"});
    };
    return [await Promise.all(front.map(image)),await Promise.all(back.map(image))];
  }
  if(options.mode==="mixed")return [[await pdf(front.flatMap((f,i)=>[f,back[i]]),"AB")],[]];
  if(options.mode==="one")return [[await pdf([...front,...back],"AB")],[]];
  return [[await pdf(front,"A")],[await pdf(back,"B")]];
}
