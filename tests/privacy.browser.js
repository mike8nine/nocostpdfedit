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

const fixtures=FIXTURES_HERE;
const noLink=()=>!link&&!$("download").hasAttribute("href")&&$("download").hidden;
const openTest=name=>scan(b64File(fixtures[name],"PRIVATE-"+name+".pdf","application/pdf"));
async function idle(){await waitFor(()=>!task&&(!data||displayed))}
function drag(x,y,a,b,taps=false){
  const r=canvas.getBoundingClientRect();
  const ptr=(f,u,v)=>canvas["onpointer"+f]({isPrimary:true,button:0,pointerId:1,clientX:r.left+r.width*u,clientY:r.top+r.height*v});
  const old=canvas.setPointerCapture;
  canvas.setPointerCapture=()=>{};
  try{
    ptr("down",x,y);
    if(taps){ptr("up",x,y);assert(first&&$("agree").disabled,"Incomplete mark");ptr("down",a,b)}
    ptr("move",a,b);ptr("up",a,b);
  }finally{canvas.setPointerCapture=old}
}
async function collect(name){
  assert(state()==="editing"&&noLink(),"Not editing "+name+" "+state());
  assert(act("preview_private_copy").error==="human_consent_required","Consent bypass");
  $("agree").click();
  assert(state()==="approved"&&act("set_page_selection",{pages:[1]}).error,"Approval lock");
  if($("image").checked){
    assert(act("preview_private_copy").error==="human_only","PNG delegation");
    $("prepare").click();
  }else assert(act("preview_private_copy").state==="running","Preview");
  await idle();
  assert(copy&&state()==="needs_review"&&noLink(),"Export "+name+" "+$("status").textContent);
  if(name==="demo"){
    assert(act("verify_private_copy").state==="running","Recheck");
    await idle();
    assert(copy&&copy.sizes.length===3&&noLink(),"Recheck failed");
  }
  for(let i=0;i<total();i++){
    await navigate(i);
    assert(noLink(),"Review bypass");
    $("reviewed").click();
  }
  assert(state()==="reviewed"&&link&&call("get_privacy_report").output.verified,"Report or download");
  await sendResult(name,copy.blob);
  $("reviewed").click();assert(noLink(),"Stale download");
  $("edit").click();await idle();
  assert(!copy&&!reviewed.size&&noLink(),"Stale copy");
  log("PASS "+name);
}
async function tests(){
  await waitFor(()=>loaded);
  await sendResult("offline");
  await scan(null,true);
  assert(data&&displayed,"Opening demo "+$("status").textContent);
  const a=data.report;
  assert(a.covers.count===1&&a.covers.pages[0]===1&&a.attachments.count===1&&a.comments.count&&a.links.count&&a.metadata.count,"Demo detection "+JSON.stringify(a));
  assert(data.pages[0].text.includes("4821")&&!data.blocked,"Extracted text or limitations");
  await navigate(0,"text");
  const field=$("extracted");
  field.setSelectionRange(0,11);$("addText").click();
  assert($("draft").value===field.value.slice(0,11),"Text selection");
  await navigate(0,"info");
  assert($("details").textContent.includes("Avery")&&$("details").textContent.includes("internal-note"),"Hidden details");
  assert(act("set_privacy_options",{resolution:"detail"}).error==="not_editing","Editing outside preview");
  $("back").click();await idle();
  assert(!/Avery|4821|internal-note|example\.invalid|FIELDWORK|PRIVATE-|blob:|DEMO|Review the hidden/i.test(JSON.stringify(call("get_privacy_report"))),"Private payload");
  const rev=revision;
  assert(act("set_privacy_options",{resolution:"detail"}).resolution==="detail","Options");
  assert(act("set_page_selection",{pages:[2],revision:rev}).error==="stale_revision","Revision");
  for(const pages of [[0],[4],[1,1],[]])assert(act("set_page_selection",{pages}).error,"Range");
  assert(call("get_privacy_job",{text:"test"}).error,"Extra keys");
  assert(act("run_privacy_checks").state==="running","Rescan");
  await idle();
  $("agree").click();act("preview_private_copy");act("cancel_privacy_job");
  await idle();assert(noLink()&&!copy&&data,"Cancel");
  await collect("demo");
  act("set_page_selection",{pages:[2]});
  await navigate(1);
  $("mask").click();drag(.42,.43,.58,.57,true);
  $("undo").click();assert(!page().marks.length,"Undo");
  drag(.42,.43,.58,.57);
  await collect("page");
  assert(index===1&&range().join()==="2","Source page after editing a subset");
  clear();
  assert(!$("draft").value&&!$("extracted").value&&!$("details").textContent&&!file&&!data&&canvas.width===0,"Clear");
  for(const [name,key] of [["form","forms"],["overlay","overlay"],["signed","signed"],["layers","layers"]]){
    await openTest(name);
    assert(data&&data.report[key].count&&data.blocked&&state()==="inspection_only"&&$("options").hidden,"Blocked "+name+" "+$("status").textContent);
    assert(act("preview_private_copy").error,"Blocked export");clear();
  }
  for(const bad of ["limit","encrypted"]){
    await openTest(bad);
    assert(!data&&$("status").classList.contains("error"),bad);clear();
  }
  await scan(new Blob(["broken"]));assert(!data,"Invalid document");clear();
  await openTest("action");
  assert(data?.report.actions.count,"Document actions");clear();
  await openTest("source");
  assert(page().text.includes("INVISIBLE-3355")&&page().covers===1&&!page().images,"Hidden text");
  $("trim").click();drag(.2,.2,.8,.8,true);
  $("mask").click();drag(.24,.21,.53,.30);
  assert(page().marks.length&&page().crop,"Crop and mask");
  await collect("crop");
  $("image").click();await collect("section");clear();
  await openTest("rotated");
  assert(data.report.outside.count===4&&data.report.covers.count===4,"Rotated detection "+JSON.stringify(data.report));
  await navigate(0,"info");
  assert(!$("details").querySelector("img")&&$("details").textContent.includes("<img"),"Document text became HTML");
  for(let i=0;i<4;i++){await navigate(i,"visual");$("mask").click();drag(.1,.12,.2,.2)}
  await collect("rotated");clear();
  await openTest("scan");
  assert(!page().text&&page().images&&page().emptyText,"Scanned image");
  await collect("scan");
  $("agree").click();act("preview_private_copy");await idle();
  copy.blob=new Blob(["tampered"]);
  act("verify_private_copy");await idle();
  assert(!copy&&noLink()&&$("status").classList.contains("error"),"Tamper blocked");
  clear();
  scan(null,true);clear();await new Promise(r=>setTimeout(r,200));
  assert(!task&&!data&&!file&&noLink(),"Late load after clear");
  await scan(null,true);await navigate(0,"text");
  const phrase="Project statement";
  const pos=$("extracted").value.indexOf(phrase);
  assert(pos>=0&&$("moveText").disabled,"Excerpt selection unavailable");
  $("extracted").setSelectionRange(pos,pos+phrase.length);$("addText").click();
  assert($("draft").value===phrase&&$("moveText").disabled,"No implicit handoff");
  $("allowMove").click();
  $("draft").dispatchEvent(new Event("input"));
  assert($("moveText").disabled,"Stale handoff consent");
  $("allowMove").click();$("moveText").click();
  await waitFor(()=>!$("txManual").hidden);
  assert(!file&&!data&&!$("draft").value&&!$("extracted").value&&$("txSource").value===phrase&&
    !$("txEnable").checked&&!location.href.includes("Project")&&!$("txApp").hidden,"Excerpt-only handoff");
  $("txClear").click();assert(!$("txSource").value,"Clear transferred excerpt");
  log("PASS offline PDF handoff");
  await sendResult("done");log("PASS all browser checks");
}
tests().catch(async e=>{log("FAIL "+e.message);await sendResult("error",e.stack+" "+$("status").textContent)});
