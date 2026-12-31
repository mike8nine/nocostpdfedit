// Localhost test code only. Synthetic inputs, no document data in production APIs.
import {PDFDocument,PDFName,degrees,rgb} from "/vendor/pdf-lib.esm.min.js";
import {command,definitions} from "./assistant.js?v=BUILD_ID";
import {verify} from "./pdf.js?v=BUILD_ID";
const reportNode=document.createElement("pre");
document.body.prepend(reportNode);
const log=s=>reportNode.textContent+=s+"\n";
const assert=(ok,why)=>{if(!ok)throw Error(why)};
async function sendResult(name,body=""){
  const res=await fetch("/test/"+name,{method:"POST",headers:{"X-Test":"TOKEN_HERE"},body});
  if(!res.ok)throw Error(await res.text());
}
const waitFor=async fn=>{
  for(let i=0;i<1000;i++){
    if(fn())return;
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  throw Error("timeout "+stage+" "+$("status").textContent);
};
const call=(name,input={})=>command(name,input,job);
const preview=()=>call("preview_redacted_copy",{revision});
const repeatPlan=()=>({revision,areaId:selected,fromPage:current,pages:[1,2,3,4]});
const repeatCall=props=>call("preview_repeat_redaction",{...repeatPlan(),...props});
function rectangleEvent(x,y,type){
  const b=paper.getBoundingClientRect();
  const e={clientX:b.left+x*b.width,clientY:b.top+y*b.height,isPrimary:true,button:0,pointerId:77};
  paper["onpointer"+type](e);
}
function touch(x,y){rectangleEvent(x,y,"down");rectangleEvent(x,y,"up")}
async function approve(){
  await inspect(0);
  assert(!preview().state&&$("download").hidden,"early preview or download");
  while(reviewed.size<total()){
    await waitFor(()=>gridReady);
    $("approve").click();
  }
  assert(preview().error==="human_review_required","missing consent");
  $("consent").click();
  assert(stage==="approved","not approved");
}
async function collect(name){
  assert(preview().state==="running","preview refused");
  await waitFor(()=>stage!=="running");
  assert(result&&stage==="needs_review",name+" "+$("status").textContent);
  assert($("download").hidden&&!$("download").hasAttribute("href"),"download before visual review");
  $("final").click();
  assert($("download").href===result.url&&$("download").download==="redacted-copy.pdf","link");
  assert(call("get_verification_report").verification.areasChecked===placements(),"verification count");
  await sendResult(name,result.blob);
  log("PASS "+name);
}
async function fixture(kind,count){
  const d=await PDFDocument.create();
  d.setAuthor("SECRET AUTHOR");d.setTitle("SECRET TITLE");
  for(let i=0;i<count;i++){
    const page=d.addPage([300,400]);
    if(kind==="rotation"){
      page.setCropBox(10,15,250,370);page.setRotation(degrees(i*90));
      if(i===2)page.node.set(PDFName.of("UserUnit"),d.context.obj(1.5));
    }
    if(kind==="private"){
      page.drawText("SECRET",{x:30,y:320,size:16});
      page.drawText("SECRET OCR",{x:30,y:310,size:6,opacity:0});
      page.drawText("Public row",{x:50,y:110,size:20});
      const note=d.context.obj({Type:"Annot",Subtype:"Text",Rect:[50,300,65,315],Contents:PDFName.of("SECRET")});
      page.node.set(PDFName.of("Annots"),d.context.obj([d.context.register(note)]));
    }
    if(kind==="scan"){
      const c=node("canvas");c.width=300;c.height=400;
      const ctx=c.getContext("2d");ctx.fillStyle="white";ctx.fillRect(0,0,300,400);
      ctx.fillStyle="black";ctx.font="bold 20px sans-serif";
      ctx.fillText("SECRET",30,60);ctx.fillText("Visible",50,320);
      page.drawImage(await d.embedPng(c.toDataURL()),{x:0,y:0,width:300,height:400});
    }
    if(kind==="form")d.getForm().createTextField("SECRET").addToPage(page,{x:40,y:40});
    if(kind==="signed")d.catalog.set(PDFName.of("Perms"),d.context.obj({}));
    if(kind==="overlay"){
      const box=d.context.obj({Type:"Annot",Subtype:"Square",Rect:[50,280,140,310]});
      page.node.set(PDFName.of("Annots"),d.context.obj([d.context.register(box)]));
    }
  }
  if(kind==="private")await d.attach(new TextEncoder().encode("SECRET ATTACHMENT"),"SECRET.txt");
  return new File([await d.save()],"SECRET.pdf",{type:"application/pdf"});
}
async function tests(){
  await ready;await waitFor(()=>stage==="empty");await sendResult("offline");
  assert(!tools&&definitions.length===6,"opt in");
  const registry=new Map();
  const binding=enable({registerTool:d=>registry.set(d.name,d),unregisterTool:k=>registry.delete(k)},job);
  await binding.ready;
  const old=registry.get("get_redaction_job");
  binding.stop();assert(registry.size===0&&old.execute({}).error==="disabled","off");
  assert(choices("range","1-3, 5, 5","2",5).join()==="1,3,5"&&choices("even","","",4).join()==="2,4","ranges");
  for(const s of ["2-1","0","1-9","2,","2 3","","1.2"]){
    let rejected=false;try{choices("range",s,"",5)}catch{rejected=true}
    assert(rejected,"bad range "+s);
  }
  await load(null,true);
  assert(stage==="editing"&&original&&sample,"example load "+$("status").textContent);
  $("x").oninput();$("review").click();
  assert(repeatCall().error&&stage==="editing","uncommitted coordinate change");
  syncFields(active().rect);
  assert(repeatCall({revision:revision-1}).error&&repeatCall({pages:[1,5]}).error&&repeatCall({areaId:"M9"}).error&&
    repeatCall({pages:[2,2]}).error&&repeatCall({pages:[1.5]}).error&&repeatCall({download:true}).error,"bad plan");
  assert(repeatCall().review.pending.length===4&&placements()===4,"repeat");
  const snapshot=JSON.stringify(call("get_redaction_job"));
  assert(!/TEST|9876|SECRET|2040|boxes|blob:/.test(snapshot),"private information leaked");
  await inspect(0);
  assert($("grid").children[2].querySelector(".caution"),"shifted example was not flagged");
  assert(call("get_review_status").review.edgeWarnings.includes(3),"missing assistant warning");
  assert(repeatCall().error,"repeat during review");
  editing(3,areas[0].id);await waitFor(()=>original);
  $("x").value=33.5;$("apply").click();
  assert(here()[0].rect[0]===3350&&areas[0].boxes[1][0]===2040,"per page override");
  $("remove").click();assert(!here().length,"remove");
  $("undo").click();await waitFor(()=>original);
  assert(here()[0].rect[0]===3350,"undo");
  await approve();assert(preview().state==="running","start");
  assert(call("cancel_redaction",{revision}).state==="cancelled"&&!result,"cancel");
  $("consent").click();await collect("example");
  const bytes=new Uint8Array(await result.blob.arrayBuffer());
  const altered=await PDFDocument.load(bytes,{updateMetadata:false});
  altered.setAuthor("SECRET");
  for(const [data,plan] of [[await altered.save(),areas],[bytes,[{id:"M1",boxes:{1:[100,100,8000,8000]}}]]]){
    let refused=false;
    try{await verify(data,source.sizes,plan,new AbortController().signal,()=>{})}catch{refused=true}
    assert(refused,"tampered export accepted");
  }
  $("revise").click();assert(!result&&!$("download").hasAttribute("href")&&!reviewed.size,"stale export");
  reset();
  log("PASS assistant contract, review, undo, cancellation, stale link, tamper detection");
  for(const kind of ["signed","form","invalid","encrypted","overlay"]){
    const file=kind==="invalid"?new Blob(["abc"]):kind==="encrypted"?
      new Blob([Uint8Array.from(atob("ENCRYPTED_HERE"),c=>c.charCodeAt(0))]):await fixture(kind,1);
    await load(file);
    assert(stage==="empty"&&$("status").textContent===t(kind),kind+" "+$("status").textContent);
  }
  await load(await fixture("rotation",4));
  put([1000,1000,2500,2200],null);
  const first=selected;
  assert(repeatCall().review.layoutMismatch.length===3,"rotation flags");
  await inspect(0);assert(!gridReady&&$("approve").disabled,"unresolved page");
  editing(1,first);await waitFor(()=>original);
  put([9500,9500,500,500],null);
  for(let n=2;n<=4;n++){
    await show(n,first);put([1000,1000,2500,2200],first);put([9500,9500,500,500],null);
  }
  assert(!missing(areas).length&&placements()===8,"layout correction");
  await approve();await collect("rotation");reset();
  for(const [kind,count] of [["private",2],["scan",1],["groups",7]]){
    await load(await fixture(kind,count));assert(original,"load "+kind+" "+$("status").textContent);
    const capture=paper.setPointerCapture;paper.setPointerCapture=()=>{};
    if(kind==="scan"){touch(.05,.05);touch(.46,.4)}
    else{rectangleEvent(.05,.05,"down");rectangleEvent(.46,.4,"up")}
    paper.setPointerCapture=capture;
    assert(areas.length===1,"draw "+kind);
    if(count>1){$("mode").value=kind==="groups"?"odd":"all";$("repeat").click()}
    assert(!JSON.stringify(status()).includes("SECRET"),"filename in state");
    await approve();await collect(kind);reset();
    assert(!source&&!areas.length&&!result&&!tools&&!original,"reset");
  }
  await sendResult("done");log("PASS all batch checks");
}
tests().catch(async e=>{log("FAIL "+e.stack);await sendResult("error",e.stack)});
