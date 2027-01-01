// Appended only to the loopback test copy. All inputs are synthetic.
import {command,definitions} from "./assistant.js?v=BUILD_ID";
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

const changeStock=(stock,fit=true,marginMm=0)=>act("set_label_stock",{stock,fit,marginMm});
const prepare=()=>act("preview_label_pdf");
const noLink=()=>!url&&$("download").hidden&&!$("download").hasAttribute("href");
async function collect(name){
  assert(prepare().error==="human_consent_required","Consent bypass");
  $("agree").click();
  assert(prepare().state==="running","Did not start "+name+" "+$("issues").textContent);
  await waitFor(()=>!task);
  assert(result,name+" "+$("status").textContent);
  assert(noLink(),"Early download");
  assert(changeStock("inch").error==="not_editing","Review mutated");
  for(let n=0;n<included().length;n++){
    if(n)$("next").click();
    assert(noLink(),"Skipped review");
    await waitFor(()=>displayed);
    $("reviewed").click();
  }
  assert(url&&$("download").href===url,"Missing link");
  const stats=call("get_label_report").report;
  assert(stats.verified&&stats.bytes===result.blob.size&&stats.reviewed===included().length,"Report");
  await sendResult(name,result.blob);
  $("reviewed").click();assert(noLink(),"Link not revoked");
  $("edit").click();assert(!result&&!$("agree").checked,"Old consent");
  log("PASS "+name);
}
async function tests(){
  await waitFor(()=>loaded&&testUrl);await document.fonts.ready;
  await sendResult("offline");
  assert(!session&&!$("enable").checked&&mode()==="clean","Default privacy");
  const registry=new Map();
  const fake=enable({registerTool:d=>registry.set(d.name,d),unregisterTool:k=>registry.delete(k)},job);
  await fake.ready;
  const old=registry.get("get_label_job");
  assert(registry.size===definitions.length&&old.execute({}).state==="editing","Registry");
  fake.stop();assert(!registry.size&&old.execute({}).error==="disabled","Revocation");
  assert(call("get_label_report",{text:"private"}).error==="invalid_request","Extra arguments");
  assert(changeStock("letter").error==="invalid_plan"&&changeStock("inch",true,-1).error==="invalid_plan","Bad stock");
  await sendResult("test_inch",await calibration("inch"));
  await sendResult("test_metric",await calibration("metric"));
  const rev=revision;
  $("demo").click();await waitFor(()=>!task);
  assert(sample&&pages.length===1,"Demo "+$("status").textContent);
  const p=current();
  assert(p.turn===90&&p.suggestion&&p.crop[2]===152.4&&p.crop[3]===101.6,"Detection "+JSON.stringify(p.crop));
  assert(act("set_label_layout",{pageIds:[p.id,p.id],rotation:90}).error==="invalid_plan","Duplicate");
  assert(act("detect_label_regions",{pageIds:["P999"]}).error==="invalid_plan","Unknown ID");
  assert(act("set_label_layout",{pageIds:[p.id],rotation:90,revision:rev}).error==="stale_revision","Revision");
  await loadFiles(await examples("a4"));assert(pages.length===1,"Mixed sample");
  $("agree").click();assert(prepare().state==="running","Cancellation");
  act("cancel_label_job");await waitFor(()=>!task);
  assert(!result&&report.error==="cancelled"&&noLink(),"Cancel");
  await collect("clean");
  $("vector").click();assert(mode()==="vector","Vector opt-in");
  await collect("vector");
  $("clean").click();changeStock("metric",false);
  assert(blocked()&&p.flags.includes("clipped")&&$("agree").disabled,"Clipping guard");
  changeStock("metric");assert(p.flags.includes("reduced"),"Missing scale warning");
  await collect("metric");
  reset();
  const files=await examples("batch"),a4=await examples("a4");
  await loadFiles([files[0],new File(["bad"],"invalid.pdf")]);assert(!pages.length,"Partial import");
  await loadFiles(Array(41).fill(files[0]));assert(!pages.length,"Capacity");
  const data=new DataTransfer();
  data.items.add(files[0]);data.items.add(a4[0]);
  $("picker").files=data.files;$("picker").dispatchEvent(new Event("change"));
  await waitFor(()=>!task);
  assert(pages.length===4&&current().id==="P1"&&!$("picker").files.length&&pages[3].suggestion,"Multi-file picker and reset");
  const [a,b,c,d]=pages;
  const repeatTo=pageIds=>act("repeat_label_crop",{fromPageId:a.id,pageIds});
  assert(repeatTo([b.id]).error==="choose_crop_first","Human crop required");
  $("apply").click();assert(a.manual,"Manual crop");
  assert(repeatTo([b.id,d.id]).error==="invalid_plan","Mixed geometry");
  assert(!repeatTo([b.id,c.id]).error&&c.flags.includes("uncertain"),"Shift warning");
  assert(act("detect_label_regions",{pageIds:[a.id]}).error==="manual_crop","Overwrote crop");
  assert(!act("detect_label_regions",{pageIds:[c.id]}).error,"Restore detection");
  $("save").click();
  const stored=localStorage.getItem(key);
  assert(stored&&!/sample|file|name|id|url|blob|TEST123|receipt/i.test(stored),"Private persistence");
  $("full").click();$("restore").click();assert(a.crop[2]===152.4,"Restore");
  go(d);$("restore").click();assert(!d.manual&&$("status").textContent===s.mismatch,"Incompatible template");
  $("forget").click();assert(!localStorage.getItem(key),"Forget");
  $("skip").click();go(b);$("skip").click();
  assert(!/filename|sample.pdf|blob:|receipt|TEST123|crop"|sourceFile/.test(JSON.stringify(call("get_label_job"))),"Private data exposed");
  await collect("batch");
  reset();assert(!pages.length&&!session&&!saved&&noLink(),"Clear");
  const drag=new DataTransfer();drag.items.add(b64File("ROTATED_HERE","private.pdf","application/pdf"));
  $("drop").dispatchEvent(new DragEvent("drop",{dataTransfer:drag,bubbles:true}));
  await waitFor(()=>!task);assert(pages.length===4,"Drop");
  for(const [i,page] of pages.entries()){
    go(page);$("full").click();
    act("set_label_layout",{pageIds:[page.id],rotation:(360-i*90)%360});
    assert(page.turn===(360-i*90)%360,"Turn");
  }
  await collect("rotate_clean");
  $("vector").click();await collect("rotate_vector");
  $("clean").click();
  const box=board.getBoundingClientRect();
  const ptr=(type,x,y)=>board.dispatchEvent(new PointerEvent(type,{isPrimary:true,button:0,pointerId:1,
    clientX:box.left+x*box.width,clientY:box.top+y*box.height}));
  board.setPointerCapture=()=>{};
  ptr("pointerdown",.1,.2);ptr("pointerup",.1,.2);
  assert(pending&&changeStock("metric").error==="not_editing","Crop lock");
  ptr("pointerdown",.8,.7);ptr("pointerup",.8,.7);
  assert(!pending&&current().crop[0]>0,"Two corners");
  ptr("pointerdown",.02,.02);ptr("pointermove",.4,.4);ptr("pointerup",.98,.98);
  assert(current().crop[0]<5&&current().flags.includes("edge"),"Drag and edge warning");
  coords[2].value="999";coords[2].dispatchEvent(new Event("input"));$("apply").click();
  assert(pending&&$("agree").disabled&&$("save").disabled,"Uncommitted values");
  $("abortCrop").click();assert(!pending,"Discard numeric crop");
  reset();
  await loadFiles([b64File("SCAN_HERE","sensitive.pdf","application/pdf")]);
  assert(current().suggestion&&current().crop[2]===101.6&&current().crop[3]===152.4,"Scanned page detection");
  await collect("scan");
  await sendResult("done");log("PASS all browser checks");
}
tests().catch(async e=>{log("FAIL "+e.message);await sendResult("error",e.stack+" "+$("status").textContent)});
