// Appended only to the loopback test build by tests/scans.py.
import {command} from "./assistant.js?v=BUILD_ID";
import {checkAppearance} from "./engine.js?v=BUILD_ID";
const testFiles=FIXTURES_HERE;
const resultLog=document.createElement("pre");
document.body.prepend(resultLog);
function log(message){resultLog.textContent+=message+"\n"}
function assert(value,msg){if(!value)throw Error(msg)}
async function post(name,body=""){
  const response=await fetch("/test/"+name,{method:"POST",headers:{"X-Test":"TOKEN_HERE"},body});
  assert(response.ok,"Server "+name+" "+await response.text());
}
const checkJob=k=>command(k,{},job);
const act=(k,params={})=>command(k,{revision,...params},job);
const click=id=>$(id).click();
function change(id,value){
  $(id).value=value;$(id).dispatchEvent(new Event("change",{bubbles:true}));
}
async function waitUntil(check,what){
  for(let i=0;i<4000;i++){
    if(check())return;
    await new Promise(resolve=>setTimeout(resolve,15));
  }
  throw Error("Timeout "+what+" "+document.getElementById("status")?.textContent);
}
const idle=()=>waitUntil(()=>!active,"idle");
function fixture(k){
  return new File([Uint8Array.from(atob(testFiles[k]),c=>c.charCodeAt(0))],"PRIVATE"+k+".pdf",{type:"application/pdf"});
}
function select(side,...names){
  const transfer=new DataTransfer();
  for(const name of names)transfer.items.add(fixture(name));
  const input=$("input"+side);
  input.files=transfer.files;input.dispatchEvent(new Event("change"));
  assert(!input.files.length,"Picker cleared");
}
async function start(a,b,mode="two"){
  click("clear");change("mode",mode);
  select(0,a);if(b)select(1,b);
  click("start");await idle();
  assert(state==="review","Preview "+mode+" "+$("status").textContent);
}
async function save(name){
  assert(!$("approve").disabled&&!$("approve").checked&&$("verify").disabled,"Explicit approval "+name);
  click("approve");
  assert(act("verify_merged_pdf").state==="building","Verify "+name);
  await idle();
  assert(state==="verified"&&$("download").href.startsWith("blob:")&&!$("download").hidden,"Output "+name+" "+$("status").textContent);
  await post(name,output.blob);
}
async function testSuite(){
  await ready;
  if(document.readyState!=="complete")await new Promise(resolve=>window.addEventListener("load",resolve,{once:true}));
  await document.fonts.ready;
  await post("offline");
  assert(!session&&!$("enable").checked,"Opt in");
  select(0,"135");select(1,"642");
  assert(act("run_scan_checks").state==="checking","Checking");
  await idle();
  assert(state==="checked"&&checkJob("get_scan_summary").summary.pages===6,"Counts");
  assert(act("preview_scan_merge").state==="review","Preview");
  assert(act("verify_merged_pdf").error==="human_consent_required","Consent");
  assert(act("navigate_sheet",{sheet:3}).state==="review"&&current===2,"Navigate");
  click("looked");
  assert(checkJob("get_review_progress").reviewed===1,"Progress");
  const info=JSON.stringify(checkJob("get_scan_summary"));
  assert(!/PRIVATE|thumb|blob|text|filename|data:|file:|base64/.test(info),"Metadata only");
  click("cover");
  assert(covered&&!document.getElementById("pairs"),"Hidden");
  act("navigate_sheet",{sheet:1});
  assert(covered&&!document.getElementById("pairs"),"Remains hidden");
  click("cover");click("swap");click("undo");click("redo");click("undo");
  assert(label(plan.stacks[0][0])==="A1"&&!looked.size,"Undo");
  $("view0").querySelector("button").click();
  await waitUntil(()=>$("zoomCanvas").width===1050,"Zoom");
  click("close");await save("reverse");
  click("checkCopy");click("znext");
  await waitUntil(()=>$("zoomCanvas").width===1050,"Output preview");
  click("close");
  const first=$("view0");
  first.querySelector('[data-action="rotate"]').click();
  assert(state==="review"&&!output&&!$("download").hasAttribute("href")&&!$("approve").checked,"Invalidated");
  click("undo");
  first.querySelectorAll('[data-action="move"]')[1].click();
  await save("edit");
  log("PASS assistant boundary, manual review, undo, zoom, invalidation and reordering");
  click("clear");select(0,"135");select(1,"246");
  assert(act("set_stack_order",{side:"back",reverse:false}).reverse[1]===false,"Set order");
  click("start");await idle();await save("forward");
  await start("135642",null,"one");await save("one");
  await start("163452",null,"mixed");click("reverseBulk1");await save("mixed");
  await start("123456",null,"mixed");click("rotateStackBulk1");click("rotateStackBulk1");await save("turn");
  await start("13562",null,"one");
  assert($("approve").disabled&&job.summary().unresolved===1,"Unresolved odd count");
  click("next");$("view1").querySelector('[data-action="blank"]').click();await save("blank");
  click("undo");$("view1").querySelector('[data-action="gap"]').click();await save("gap");
  click("reset");change("split","5");assert(!plan&&state==="ready","Reject impossible split");
  change("split","2");assert(job.summary().fronts===2,"Manual split");
  await start("11_","246");
  assert(job.summary().duplicate===2&&job.summary().blankFlag===1,"Blank and duplicate");
  first.querySelector('[data-action="exclude"]').click();
  assert(job.summary().excluded===1&&$("approve").disabled,"Explicit exclusion");
  click("undo");assert(job.summary().excluded===0,"Restore exclusion");
  await start("rotated",null,"mixed");await save("crop");
  await start("scan","scan");await save("scanned");
  log("PASS mixed order, split point, reverse, blanks, rotations, omissions, scanned PDFs and text");
  click("clear");change("mode","images");
  select(0,"photo0","photo2");select(1,"photo3","photo1");
  click("start");await idle();await save("photos");
  const c=await renderOutput(output.doc,0,512),d=await renderOutput(output.doc,3,512);
  let failed=false;
  try{checkAppearance(c,d,true)}catch{failed=true}
  assert(failed,"Wrong image blocked");release(c);release(d);
  click("clear");select(0,"135");select(1,"642");click("start");
  assert(act("cancel_scan_merge").state==="ready","Cancel import");
  click("start");await idle();click("approve");click("verify");click("cancel");
  assert(state==="review"&&!output&&!$("approve").checked,"Cancel verification");
  click("approve");click("verify");click("clear");
  assert(!groups&&!source.length&&!files.flat().length&&state==="empty"&&!output,"Clear");
  for(const k of ["signed","layers","encrypted","limit","action","overlay","form"]){
    click("clear");select(0,k);select(1,"642");click("start");await idle();
    assert(state==="ready"&&!plan&&!output&&$("status").textContent!==s.failure,"Reject "+k);
  }
  click("clear");change("mode","images");select(0,"scan");select(1,"photo0");click("start");await idle();
  assert($("status").textContent===s.imagesOnly,"Reject PDF in image mode");
  log("PASS PNG, JPEG, wrong image, cancellation, clearing and unsupported documents");
  click("clear");click("demo");await idle();click("approve");click("verify");await idle();
  assert(output&&sample,"Verified sample");
  const name=new URLSearchParams(location.search).get("target")||"privacy";
  const transfer=$("targets").querySelector('[data-next="'+name+'"]');
  assert(transfer.disabled,"Handoff consent");click("allowMove");transfer.click();
  const byId=id=>document.getElementById(id);
  await waitUntil(()=>name==="fit"?byId("fit")&&!byId("fit").disabled:name==="batch"?byId("page")?.length===6:byId("work")&&!byId("work").hidden,"Handoff "+name);
  assert(!output&&!session&&!groups&&!source.length&&!byId("pairs")&&!byId("enable")?.checked&&!byId("optin")?.checked,"Handoff cleanup");
  if(name==="fit")assert(byId("presetLink").href.includes("combine-pdf-under-limit"),"Fit preset URL");
  document.body.prepend(resultLog);
  log("PASS approved handoff "+name);await post("done");log("PASS all browser checks");
}
testSuite().catch(async e=>{document.body.prepend(resultLog);log("FAIL "+e.message);await post("error",e.stack)});
