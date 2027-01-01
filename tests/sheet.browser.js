// Injected only by the loopback test server. No production hooks.
import {PDFDocument,rgb} from "/vendor/pdf-lib.esm.min.js";
import {command,definitions} from "./assistant.js?v=BUILD_ID";
import {verify} from "/batch/pdf.js?v=BUILD_ID";
const reportNode=document.createElement("pre");
document.body.prepend(reportNode);
const log=s=>reportNode.textContent+=s+"\n";
const assert=(ok,why)=>{if(!ok)throw Error(why)};
const fromB64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const b64File=(b64,name,type)=>new File([fromB64(b64)],name,{type});

async function sendResult(name,body=""){
  const res=await fetch("/test/"+name,{method:"POST",headers:{"X-Test":"TOKEN_HERE"},body});
  if(!res.ok)throw Error(await res.text());
}
const waitFor=async fn=>{
  for(let i=0;i<1000;i++){
    if(fn())return;
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  throw Error("timeout "+job.status().state+" "+$("status").textContent);
};
const call=(name,input={})=>command(name,input,job);


const act=(name,input={})=>call(name,{revision,...input});
const layout=o=>act("set_sheet_layout",{...defaults,...o});
const cap=bytes=>act("set_output_limit",{bytes});
const waitPreview=()=>waitFor(()=>displayed&&!task);
const png=()=>b64File("TRANSPARENT_PNG_HERE","private.png","image/png");
const jpg=()=>b64File("EXIF_JPEG_HERE","private.jpg","image/jpeg");
function input(id,value){
  $(id).value=value;$(id).dispatchEvent(new Event("input",{bubbles:true}));
}
function box(values){
  coord.forEach((v,i)=>v.value=values[i]);
  $("apply").click();
}
async function collect(name){
  await waitPreview();
  assert(act("preview_sheet_pdf").error==="human_consent_required","Consent bypass");
  $("agree").click();
  assert(act("preview_sheet_pdf").state==="running","Build not started");
  await waitFor(()=>!task);
  assert(output,name+" "+$("status").textContent);
  assert(!downloadURL&&$("download").hidden,"early link");
  assert(act("rotate_sheet_items",{ids:[items[0].id]}).error==="not_editing","Review mutated");
  for(let n=0;n<pageCount();n++){
    if(n)$("next").click();
    assert(!downloadURL,"Skipped page");
    await waitPreview();
    $("reviewed").click();
  }
  assert(downloadURL&&$("download").href===downloadURL,"Missing download");
  const stats=call("get_sheet_report").report;
  assert(stats.verified&&stats.bytes===output.blob.size&&stats.reviewed===pageCount(),"Report");
  await sendResult(name,output.blob);
  $("reviewed").click();
  assert(!downloadURL&&!$("download").hasAttribute("href"),"Review not revoked");
  log("PASS "+name);
}
async function raster(type,noisy=false){
  const c=document.createElement("canvas");
  c.width=c.height=noisy?1450:200;
  const g=c.getContext("2d");
  g.fillStyle=type==="image/webp"?"#09b762":"white";g.fillRect(0,0,c.width,c.height);
  if(noisy){
    const pixels=g.getImageData(0,0,c.width,c.height);
    let z=7123;
    for(let i=0;i<pixels.data.length;i++)if(i%4!==3){
      z=Math.imul(z,1664525)+1013904223|0;pixels.data[i]=z>>>24;
    }
    g.putImageData(pixels,0,0);
  }
  const blob=await new Promise(ok=>c.toBlob(ok,type));
  assert(blob.type===type,"Encoding "+type);
  return new File([blob],"private",{type});
}
async function pdfFile(form=false){
  const pdf=await PDFDocument.create();
  pdf.setTitle("SECRET-PDF-TITLE");
  for(const color of [rgb(1,0,0),rgb(0,0,1)]){
    const p=pdf.addPage([200,200]);
    p.drawRectangle({x:0,y:0,width:200,height:200,color});
    p.drawText("SECRET",{x:5,y:5,size:12});
    if(form)pdf.getForm().createTextField("input"+pdf.getPageCount()).addToPage(p);
  }
  return new File([await pdf.save()],"private.pdf",{type:"application/pdf"});
}
async function tests(){
  await waitFor(()=>loaded);
  await document.fonts.ready;
  await nextFrame();
  await sendResult("offline");
  assert(!session&&!$("enable").checked,"AI enabled by default");
  function transfer(...files){
    const data=new DataTransfer();
    files.forEach(f=>data.items.add(f));
    return data;
  }
  $("picker").files=transfer(await pdfFile(),jpg()).files;
  $("picker").dispatchEvent(new Event("change"));
  await waitFor(()=>!task);
  assert(items.length===3&&!$("picker").files.length,"Picker input and reset");
  $("drop").dispatchEvent(new DragEvent("drop",{dataTransfer:transfer(png()),bubbles:true}));
  await waitFor(()=>!task);
  assert(items.length===4,"Drop");
  document.body.dispatchEvent(new ClipboardEvent("paste",{clipboardData:transfer(png()),bubbles:true}));
  await waitFor(()=>!task);
  assert(items.length===5,"Paste");
  $("capture").files=transfer(jpg()).files;
  $("capture").dispatchEvent(new Event("change"));
  await waitFor(()=>!task);
  assert(items.length===6&&!$("capture").files.length,"Camera input and reset");
  reset();
  const registry=new Map();
  const fake=enable({registerTool:d=>registry.set(d.name,d),unregisterTool:k=>registry.delete(k)},job);
  await fake.ready;
  const old=registry.get("get_sheet_job");
  assert(registry.size===definitions.length&&old.execute({}).state==="editing","Registry");
  fake.stop();assert(!registry.size&&old.execute({}).error==="disabled","Revocation");
  assert(call("get_sheet_report",{text:"private"}).error==="invalid_request","Extra arguments");
  assert(layout({rows:0}).error==="invalid_plan"&&cap(-1).error==="invalid_plan","Bad layout");
  const rev=revision;
  $("demo").click();await waitPreview();
  assert(items.length===4&&sample,"Sample import");
  await loadFiles([png()]);
  assert(items.length===4,"Mixed personal sample");
  assert(call("set_output_limit",{revision:rev,bytes:1000}).error==="stale_revision","Stale");
  const ids=items.map(it=>it.id);
  assert(act("reorder_sheet_items",{ids:[ids[0],ids[0]]}).error==="invalid_plan","Duplicates");
  assert(act("rotate_sheet_items",{ids:["I500"]}).error==="invalid_plan","Unknown ID");
  assert(act("reorder_sheet_items",{ids:ids.reverse()}).items[0].id===ids[0],"Order");
  await waitPreview();
  $("agree").click();
  assert(act("preview_sheet_pdf").state==="running","Cancel test");
  act("cancel_sheet_job");await waitFor(()=>!task);
  assert(!output&&report.error==="cancelled","Cancel failed");
  await collect("demo");
  let refused=false;
  try{
    await verify(new Uint8Array(await output.blob.arrayBuffer()),[{width:210*72/25.4,height:297*72/25.4}],[],new AbortController().signal,()=>{});
  }catch{refused=true}
  assert(refused,"Redaction accepted no masks");
  $("edit").click();assert(!output&&!$("agree").checked,"Stale consent");
  reset();
  for(const file of [b64File("APNG_HERE","a.png","image/png"),new File(["bad"],"bad.png"),await pdfFile(true)]){
    await loadFiles([png(),file]);assert(!items.length,"Partial import");
  }
  await loadFiles(Array(41).fill(png()));assert(!items.length,"Item bound");
  await loadFiles([png()]);await waitPreview();
  $("pages").querySelector("button").click();
  await waitFor(()=>$("editor").open);
  assert(act("set_output_limit",{bytes:42}).error==="not_editing","Private edit lock");
  const bounds=board.getBoundingClientRect();
  const pointer=(type,x,y)=>board.dispatchEvent(new PointerEvent(type,{isPrimary:true,button:0,pointerId:1,
    clientX:bounds.left+x*bounds.width,clientY:bounds.top+y*bounds.height}));
  // Synthetic pointer events do not own a native capture token.
  board.setPointerCapture=()=>{};
  pointer("pointerdown",.1,.2);pointer("pointerup",.1,.2);
  pointer("pointerdown",.6,.6);pointer("pointerup",.6,.6);
  assert(active.masks.length===1,"Two taps");
  $("undo").click();
  pointer("pointerdown",.1,.2);pointer("pointermove",.4,.5);pointer("pointerup",.6,.6);
  assert(active.masks.length===1,"Drag");
  $("undo").click();
  box([5,10,62,50]);assert(active.masks.length===1,"Mask");
  $("mode").value="crop";box([0,0,75,100]);
  $("done").click();await waitFor(()=>!active);
  assert(act("rotate_sheet_items",{ids:[items[0].id]}).items[0].rotation===90,"Rotation");
  layout({rows:1,columns:1,widthMm:80});
  await collect("crop");
  reset();
  await loadFiles([await raster("image/webp"),await pdfFile()]);
  assert(items.length===3,"Mixed import "+$("status").textContent);
  layout({rows:1,columns:2});
  await collect("mixed");
  reset();
  await loadFiles([jpg()]);
  layout({rows:1,columns:1,widthMm:54,paper:"Letter",landscape:true,ruler:true});
  await collect("letter");
  reset();
  await loadFiles([await raster("image/png")]);
  layout({rows:1,columns:1});
  input("stamp","SECRET private");
  $("date").click();
  assert(!/SECRET|private|filename|stamp|masks|crop|blob:/.test(JSON.stringify(call("get_sheet_job"))),"Private data exposed");
  await collect("stamped");
  reset();
  assert(!$("stamp").value&&!$("date").checked&&!session&&!items.length,"Clear");
  await loadFiles([await raster("image/png",true)]);
  layout({rows:1,columns:1});
  cap(500);await waitPreview();
  $("agree").click();$("prepare").click();
  await waitFor(()=>!task);
  assert(!output&&!downloadURL&&report.error==="tooLarge","Impossible target");
  cap(1600000);await collect("tight");
  assert(report.underLimit,"Limit report");
  await sendResult("done");log("PASS all browser checks");
}
tests().catch(async e=>{log("FAIL "+e.message);await sendResult("error",e.stack+" "+$("status").textContent)});
