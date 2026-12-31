// Appended to the workspace module by the loopback test server only.
// All files are synthetic. The test-only response channel stays on loopback.
import { PDFDocument, PDFName } from "/vendor/pdf-lib.esm.min.js";
import { command, definitions } from "./assistant.js?v=BUILD_ID";
const reportNode=document.createElement("pre");
reportNode.id="testReport";
document.body.prepend(reportNode);
const log=s=>reportNode.textContent+=s+"\n";
const assert=(ok,why)=>{if(!ok)throw Error(why)};
async function sendResult(name,body=""){
  const res=await fetch("/test/"+name,{method:"POST",headers:{"X-Test":"TOKEN_HERE"},body});
  if(!res.ok)throw Error(await res.text());
}
const checkFile=async name=>{
  assert(result?.blob.size===status().outputBytes && phase==="needs_review" &&
    !$("download").hidden && $("download").href===result.url,name+" status or download");
  await sendResult(name,result.blob);
  log("PASS "+name);
};
const waitFor=async fn=>{
  for(let i=0;i<1000;i++){
    if(fn())return;
    await new Promise(resolve=>setTimeout(resolve,25));
  }
  throw Error("timeout "+phase);
};
const file=(blob,name="SENSITIVE-PERSONAL.pdf")=>new File([blob],name,{type:"application/pdf"});
const makeDoc=async fn=>{
  const doc=await PDFDocument.create();await fn(doc);
  return file(await doc.save());
};
async function makePhoto(kind,color){
  const c=document.createElement("canvas");
  c.width=640;c.height=460;const ctx=c.getContext("2d");ctx.fillStyle=color;ctx.fillRect(0,0,c.width,c.height);
  const b=await new Promise(ok=>c.toBlob(ok,kind,.95));
  assert(b.type===kind,"image fixture "+kind);
  return new File([b],"same-name",{type:kind});
}
async function test(){
  await ready;await waitFor(()=>!loading);
  const violations=[];
  window.addEventListener("securitypolicyviolation",e=>violations.push(e.violatedDirective));
  await document.fonts.ready;
  assert(!tools&&!$("optin").checked,"assistant enabled on load");
  const calls=new Map();
  const fake={registerTool:(d,{signal})=>{calls.set(d.name,d);signal.addEventListener("abort",()=>calls.delete(d.name))}};
  const registration=enable(fake,job);await registration.ready;
  assert(calls.size===3&&definitions.length===3,"wrong tool count");
  const read=()=>calls.get("get_pdf_job").execute({});
  const plan=extra=>calls.get("preview_pdf_fit").execute({revision,order:read().order,keepSharp:read().keepSharp,limitBytes:getLimit(),...extra});
  // No further files will be served until the run ends.
  await sendResult("offline");
  for(const [value,unit,expected] of [["1.999999","MB",1999999],["1,25","KB",1250],["0","KB",null],
    ["-1","MB",null],["0.0000001","MB",null],["1e9","MB",null],["","MB",null],["0.001","KB",1]]) {
    $("amount").value=value;$("unit").value=unit;assert(getLimit()===expected,"size "+value);
  }
  setLimit(5e6);
  await add([],true);
  assert(rows.length===3&&!problems.length,"bad sample "+JSON.stringify(problems));
  const originals=rows.map(row=>row.file);
  await start();await checkFile("base");
  const base=result.blob.size;
  assert(result.changed.length===0,"unnecessary compression");
  $("amount").value="2";$("amount").dispatchEvent(new Event("input"));
  assert(!result&&!$("download").hasAttribute("href"),"stale link after edit");
  $("fit").click();await waitFor(()=>!run);await checkFile("fit");
  assert(result.changed.length>0&&read().searchablePages.join()==="A","text not preserved");
  $("review").click();await waitFor(()=>pair.length===2);$("zoom").value="4";drawPair();
  assert($("after").width>30&&$("before").width===$("after").width,"bad comparison");
  $("close").click();
  $("B-lock").click();
  const before=read();
  for(const [key,value] of [["A-lock",false],["B-lock",true]])assert($(key).checked===value,"wrong lock state");
  for(const extra of [{keepSharp:[]},{order:["A","B"]},{order:["A","B","B"]},{limitBytes:NaN},
    {order:["A","B","D"]},{extra:1},{keepSharp:["B","X"]},{order:[]},{limitBytes:1.5}]){
    assert(plan(extra).error==="invalid_plan","accepted bad agent command");
  }
  assert(plan({revision:revision-1}).error==="stale_revision","accepted stale command");
  assert(JSON.stringify(before)===JSON.stringify(read()),"invalid call modified job");
  assert(!JSON.stringify(read()).match(/receipt|cover letter|estimate|\.jpg|\.pdf|blob:/i),"assistant content leak");
  const started=plan({order:["B","A","C"],limitBytes:2000000});
  assert(started.state==="running"&&started.revision===before.revision+1,"plan failed");
  await waitFor(()=>!run);await checkFile("protected");
  assert(read().reducedPages.join()==="C","locked photo changed");
  const stale=read().revision;
  plan({limitBytes:1e6});
  assert(calls.get("cancel_pdf_fit").execute({revision:stale}).error==="stale_revision","stale cancel accepted");
  assert(calls.get("cancel_pdf_fit").execute({revision}).state==="cancelled","failed cancellation");
  assert(!result&&!run,"cancel left result");
  plan({limitBytes:1e6});$("C-up").click();
  assert(!run&&!result&&read().order.join()==="B,C,A","human edit lost");
  plan({limitBytes:1e6});
  await waitFor(()=>!run);
  assert(phase==="over_limit"&&$("download").hidden&&result.blob.size>=1e6,"bad impossible limit");
  assert(read().keepSharp.join()==="B","human lock lost");
  const old=calls.get("get_pdf_job");
  registration.stop();assert(!calls.size&&old.execute({}).error==="disabled","revocation failed");
  log("PASS AI contract, hidden details, locks, interruption and review");
  reset();
  await add([originals[0]]);setLimit(1e6);await start();
  const exact=result.blob.size;
  setLimit(exact);await start();
  assert(phase==="over_limit"&&result.blob.size===exact,"equal should not pass");
  setLimit(exact+1);await start();await checkFile("exact");
  reset();
  const text=await makeDoc(d=>{for(let i=1;i<=2;i++)d.addPage([340,250]).drawText("Text page "+i,{x:20,y:90,size:20})});
  const red=await makePhoto("image/png","red"),blue=await makePhoto("image/webp","blue");
  setLimit(5e6);
  await add([text,red,blue]);
  assert(rows.length===4&&!problems.length,"mixed input "+JSON.stringify(problems));
  $("A-down").click();
  assert(readStatus().order.join()==="B,A.1,A.2,C","failed to move file group");
  $("A-up").click();
  const toggle=document.querySelector('[aria-controls="group-A"]');
  toggle.click();assert($("group-A").hidden,"group did not collapse");toggle.click();
  move("A.2",0);move("B",1);await start();await checkFile("mixed");
  $("A.2-rotate").click();await start();await checkFile("rotated");
  reset();
  const scan=await makeDoc(async d=>{
    const jpg=await d.embedJpg(await originals[1].arrayBuffer());
    const pg=d.addPage([600,780]);
    pg.drawImage(jpg,{x:0,y:0,width:600,height:780});
    const layer=d.addPage([600,780]);
    layer.drawText("OCR LAYER",{x:45,y:200});
    layer.drawImage(await d.embedPng(await red.arrayBuffer()),{x:0,y:0,width:600,height:780});
  });
  await add([scan]);
  assert(rows[0]?.scan&&!rows[1]?.scan&&rows[1]?.text,"scan detection");
  setLimit(1100000);
  await start();assert(phase==="over_limit"&&!result.changed.length,"scan changed without consent");
  $("scans").click();await start();await checkFile("scan");
  assert(result.changed.join()==="A.1","OCR page flattened");
  reset();
  const jpg=await makePhoto("image/jpeg","orange"),bytes=new Uint8Array(await jpg.arrayBuffer());
  const exif=Uint8Array.of(255,225,0,34,69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,6,0,0,0,0,0,0,0);
  const camera=new File([bytes.slice(0,2),exif,bytes.slice(2)],"phone.jpg",{type:"image/jpeg"});
  await add([camera]);await start();await checkFile("camera");
  reset();
  const big=document.createElement("canvas");
  big.width=4032;big.height=3024;
  const ctx=big.getContext("2d");
  ctx.fillStyle="#174a2c";ctx.fillRect(0,0,big.width,big.height);
  ctx.fillStyle="white";ctx.font="bold 80px sans-serif";ctx.fillText("12 MP camera check",230,450);
  const large=await new Promise(ok=>big.toBlob(ok,"image/jpeg",.98));
  big.width=big.height=0;
  await add([new File([large],"12mp.jpg",{type:"image/jpeg"})]);
  setLimit(5e6);await start();
  assert(result?.under&&rows[0].pixels===4032,"large camera image");
  setLimit(result.blob.size-1);await start();
  assert(result?.under&&result.changed.join()==="A","reduction for a one-byte excess");
  reset();
  log("PASS whole-file groups, 12 MP camera and one-byte excess");
  const form=await makeDoc(d=>{const p=d.addPage();d.getForm().createTextField("PRIVATE-TEXT").addToPage(p)});
  const signed=await makeDoc(d=>{const p=d.addPage();p.node.set(PDFName.of("Annots"),d.context.obj([d.context.register(d.context.obj({Type:"Annot",FT:"Sig",Subtype:"Widget"}))]))});
  const encrypted=file(Uint8Array.from(atob("ENCRYPTED_HERE"),c=>c.charCodeAt(0)));
  await add([text,form,signed,encrypted,file("broken"),file("%PDF-1.6 invalid")]);
  assert(problems.map(p=>p.reason).join()==="form,signed,encrypted,unsupported,invalid","preflight "+JSON.stringify(problems));
  assert(phase==="unsupported_input"&&$("fit").disabled&&!JSON.stringify(readStatus()).includes("SENSITIVE"),"problem hidden");
  function readStatus(){return command("get_pdf_job",{},job)}
  while(problems.length)$("issues").querySelector("button").click();
  assert(rows.length===2&&phase==="ready","lost valid input");
  reset();
  assert(readStatus().state==="empty"&&!rows.length&&!result,"reset incomplete");
  assert(!violations.length,"content security "+violations);
  log("PASS offline, exact limit, scan consent, OCR, file errors and reset");
  await sendResult("done");log("PASS all browser and independent checks");
}
test().catch(async e=>{
  log("FAIL "+(e.stack||e));await sendResult("error",String(e.stack||e)).catch(()=>{});
});
