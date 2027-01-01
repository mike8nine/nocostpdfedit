// Appended only to the loopback test build by tests/privacy.py --text.
import {command} from "./assistant.js?v=BUILD_ID";
var subject;
function capture(j){subject=j}
const tx=k=>document.getElementById("tx"+k);
const pre=node("pre");document.body.prepend(pre);
const log=msg=>pre.textContent+=msg+"\n";
const assert=(ok,why)=>{if(!ok)throw Error(why)};
const click=id=>tx(id).click();
const input=(el,v,ev="input")=>{el.value=v;el.dispatchEvent(new Event(ev,{bubbles:true}))};
const change=(key,v)=>input(tx(key),v,"change");
const status=()=>subject.status();
const act=(k,params={})=>command(k,{revision:status().revision,...params},subject);
const read=k=>command(k,{},subject);
const signal=async(name,body="")=>{
  const r=await fetch("/test/"+name,{method:"POST",headers:{"X-Test":"TOKEN_HERE"},body});
  if(!r.ok)throw Error("Server failed");
};
const wait=async()=>{
  for(let i=0;i<500;i++){
    if(status().state!=="running")return;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  throw Error("Run timed out");
};
function manual(word,group=0){
  const pos=tx("Source").value.indexOf(word);
  assert(pos>=0,"Not found");
  tx("Source").setSelectionRange(pos,pos+word.length);
  if(group)tx("Group").value=String(group);
  click("Add");
}
async function suite(){
  await document.fonts.ready;
  assert(standby instanceof Worker,"No worker");
  await new Promise(resolve=>{
    standby.addEventListener("message",resolve,{once:true});
    standby.postMessage({text:"test",enabled:[]});
  });
  let clipboard="";
  Object.defineProperty(navigator,"clipboard",{value:{writeText:async t=>{clipboard=t}}});
  await signal("offline");
  assert(!tx("Enable").checked&&status().state==="empty","Initial state");
  const rev=status().revision;
  act("set_replacement_mode",{mode:"custom"});
  assert(act("set_replacement_mode",{mode:"tokens",revision:rev}).error==="stale_revision","Revision");
  act("set_replacement_mode",{mode:"tokens"});
  act("set_protection_categories",{categories:detectors});
  const raw="Leo Park · Leo Park · Mr Park · lee@example.org\nŁódź 王 🦊 <img src=/test-pixel> 15 March 2027";
  input(tx("Source"),raw);
  assert(act("set_protection_categories",{categories:["phone"]}).error==="settings_locked","Agent mutation");
  act("run_sensitive_text_checks");await wait();
  assert(status().state==="review"&&tx("Hits").children.length===2,"Offline detection");
  assert(!tx("Output").querySelector("img")&&!clipboard,"HTML or clipboard leak");
  manual("Leo Park");manual("Mr Park",1);
  let tokens=[...tx("Output").querySelectorAll("mark")].map(x=>x.textContent);
  assert(tokens.length===5&&tokens[0]===tokens[1]&&tokens[0]!==tokens[2]&&tokens[2].startsWith("[PERSON_1_"),"Linked aliases");
  click("Undo");assert(tx("Output").textContent.includes("Mr Park"),"Undo");
  click("Redo");assert(!tx("Output").textContent.includes("Mr Park"),"Redo");
  click("Approve");tx("Hits").querySelector("input").click();
  assert(tx("Finish").disabled,"Expired consent");click("Undo");
  assert(!/Leo|Park|lee@|PERSON_1|img |test-pixel/.test(JSON.stringify(read("get_detection_summary"))),"Content in summary");
  click("Hide");assert(!tx("Source")&&!tx("Output")&&status().covered,"Screen cover");
  click("Hide");assert(!tx("Approve").checked&&tx("Finish").disabled,"Screen cover invalidation");
  click("Approve");click("Finish");click("Copy");
  assert(clipboard===tx("Output").textContent&&!clipboard.includes("Leo")&&!clipboard.includes("example.org"),"Copy boundary");
  input(tx("Response"),clipboard);
  const a=act("check_placeholder_integrity");
  assert(a.report.matched===5&&!a.report.missing&&!a.report.extra&&tx("RestoredPanel").hidden,"No implicit restore");
  click("Restore");assert(tx("Restored").textContent===raw&&tx("CopyFinal").disabled,"Exact restoration");
  click("Final");click("CopyFinal");assert(clipboard===raw,"Reviewed copy");
  const reply=tokens[2]+" "+tokens[0]+" "+tokens[0]+" "+tokens[0]+" [PERSON A]";
  input(tx("Response"),reply);
  const r=read("get_restoration_report");
  assert(r.report.unknown&&r.report.missing===2&&r.report.extra===1&&tx("RestoredPanel").hidden&&
    !tx("Restored").textContent&&tx("CopyFinal").disabled,"Modified reply checks");
  click("Restore");assert(tx("Restored").textContent==="Mr Park Leo Park Leo Park Leo Park [PERSON A]","No guessing");
  click("Clear");
  assert(!tx("Source").value&&!tx("Response").value&&!tx("Hits").textContent&&!tx("Output").textContent&&!tx("Restored").textContent&&
    !read("get_restoration_report").report,"Clearing");
  log("PASS reversible, aliases, offline, review, undo, screen cover, clipboard and assistant boundaries");
  for(const mode of ["erase","custom"]){
    change("Mode",mode);input(tx("Source"),"Mira and Mira");click("Scan");await wait();
    manual("Mira");
    if(mode==="custom"){
      assert(tx("Approve").disabled,"Incomplete replacement");
      input(tx("Hits").querySelector("input[type=text]"),"Tess");
      tx("Hits").querySelector("input[type=checkbox]").click();
      assert(tx("Output").textContent==="Mira and Tess","Toggle after changing custom text");
      click("Undo");assert(tx("Output").textContent==="Tess and Tess","Undo toggle");
    }
    const value=mode==="custom"?"Tess":"[REDACTED]";
    click("Approve");click("Finish");
    assert(status().state==="finished"&&!tx("Source").value&&!tx("Hits").textContent&&tx("Undo").disabled&&tx("Return").hidden&&
      tx("Back").hidden&&tx("ShareTip").hidden&&tx("Output").textContent===value+" and "+value,"Discarded source "+mode);
    click("Clear");
  }
  log("PASS permanent removal and custom replacements");
  input(tx("Source"),"sample@example.org");click("Scan");act("cancel_text_privacy_job");await wait();
  assert(status().state==="input"&&!tx("Source").readOnly,"Cancellation");
  click("Scan");await wait();assert(tx("Hits").children.length===1,"Fallback");
  click("Clear");click("Demo");await wait();
  assert(status().sample&&status().state==="review"&&tx("Hits").children.length>=6,"Demo");
  click("Clear");input(tx("Source"),"x".repeat(60001));assert(tx("Scan").disabled,"Capacity");
  click("Clear");input(tx("Source"),"test@example.org");click("Scan");click("Clear");await wait();
  assert(status().state==="empty"&&!tx("Output").textContent,"Late worker response");
  await signal("done");log("PASS all browser checks");
}
suite().catch(async e=>{log("FAIL "+e.message);await signal("error",e.stack)});
