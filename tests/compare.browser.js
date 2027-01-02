// Appended only to the loopback test build by tests/compare.py.
import {command} from "./assistant.js?v=BUILD_ID";
import {PDFDocument,StandardFonts,rgb} from "/vendor/pdf-lib.esm.min.js";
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
  throw Error("Timeout "+what+" "+$("status").textContent);
}
const idle=()=>waitUntil(()=>!task,"idle");
const visible=()=>waitUntil(()=>shown&&!task,"preview");
function fixture(k){
  return new File([Uint8Array.from(atob(testFiles[k]),c=>c.charCodeAt(0))],k+".pdf",{type:"application/pdf"});
}
async function generated(lines){
  const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica);
  for(const [text,x=30] of lines){
    const p=pdf.addPage([440,550]);p.drawText(text,{x,y:410,font,size:14,color:rgb(.1,.2,.3)});
  }
  return new File([await pdf.save()],"Private-test.pdf",{type:"application/pdf"});
}
function chooseFiles(a,b){
  for(const [i,f] of [a,b].entries()){
    const data=new DataTransfer();data.items.add(f);
    $("input"+i).files=data.files;$("input"+i).dispatchEvent(new Event("change"));
  }
}
async function testSuite(){
  await ready;await document.fonts.ready;
  await waitUntil(()=>online,"startup");
  // Exercise the same worker before disabling all ordinary asset requests.
  await pair([{pages:[]},{pages:[]}],new AbortController().signal);
  const links=new Map(),create=URL.createObjectURL.bind(URL),remove=URL.revokeObjectURL.bind(URL);
  URL.createObjectURL=blob=>{const url=create(blob);links.set(url,blob);return url};
  URL.revokeObjectURL=url=>{links.delete(url);remove(url)};
  await post("offline");
  assert(!$("enable").checked&&$("start").disabled&&!covered,"Initial state");
  click("demo");await visible();
  const totals=checkJob("get_comparison_summary");
  assert(totals.counts.total===9&&totals.counts.text===4&&totals.counts.numbers===3&&
    totals.counts.dates===1&&totals.counts.visual===4&&totals.counts.pages===1,"Demo totals "+JSON.stringify(totals));
  assert(items.some(e=>e.old==="4,500.00"&&!e.dates&&e.next==="4,250.00"),"Amount");
  assert(items.some(e=>e.old==="may"&&!e.dates&&e.next==="must"),"Modal verb");
  assert(items.some(e=>e.old==="30"&&e.next==="60"),"Notice");
  assert(items.some(e=>e.type==="visual"&&e.index===2),"Signature mark change");
  assert(pairs[2].a===2&&pairs[2].b===3&&!pairs[2].moved&&!pairs[1].a,"Page pairing");
  assert(checkJob("get_page_pairing_summary").pairing.added===1,"Inserted page");
  assert(!/Mira|Lane|USD|4,250|2027|pdf|notice/i.test(JSON.stringify(totals)),"Leaking assistant");
  assert(!act("filter_changes",{filter:"dates"}).error,"Dates filter");await visible();
  assert(list().length===1&&selected.old==="2027-03-01","Date filter");
  assert(act("set_comparison_mode",{mode:"text"}).error==="settings_locked","Lock");
  assert(act("navigate_change",{revision:totals.revision,direction:"next"}).error==="stale_revision","Revision");
  click("cover");
  assert(!document.getElementById("draft")&&!document.getElementById("canvas0")&&!cache.length,"Screen cover");
  act("filter_changes",{filter:"numbers"});act("navigate_change",{direction:"next"});
  assert(covered&&!shown&&!document.body.innerText.includes("2027-03-15"),"Covered navigation");
  click("cover");await visible();
  act("filter_changes",{filter:"all"});await visible();
  change("view","blink");assert(blink,"Blink");
  change("view","overlayView");assert(!blink&&!$("mix").hidden,"Overlay");
  change("view","side");change("zoom","200%");assert($("stage").dataset.zoom==="200","Zoom");
  click("reviewed");assert(checkJob("get_review_progress").reviewed===1,"Review");
  log("PASS demo, counts, pairing, navigation and privacy");
  for(const format of ["counts","txt","md","current","pdf"]){
    change("format",format);
    assert($("prepare").disabled&&!$("save").hasAttribute("href"),"Stale report");
    click("reportOK");click("prepare");await idle();
    const href=$("save").href;
    assert(links.has(href),"Report generation "+format+" "+$("status").textContent);
    await post(format,links.get(href));
    click("reportOK");assert(!links.has(href),"URL not revoked");
  }
  log("PASS all report options");
  change("left","2");change("right","2");click("pair");await visible();
  assert(pairs[index].a===2&&pairs[index].b===2&&!items.some(e=>e.done),"Manual pairing reset");
  click("clear");
  assert(!$("draft").value&&!$("info").textContent&&!docs.length&&!files.some(Boolean)&&!items.length&&!$("canvas0").width,"Clear");
  const file=await generated([["Old amount 100.00 <img src=/test-pixel>"]]);
  const next=await generated([["Old amount 100.01 <img src=/other-pixel>"]]);
  chooseFiles(file,file);
  await waitUntil(()=>slots.every(b=>b.dataset.pages==="1"&&b.querySelector("canvas")),"Thumbnails");
  act("run_comparison");act("cancel_comparison");await idle();
  assert(status().state==="ready"&&!docs.length&&!slots.some(b=>b.querySelector("canvas")),"Cancel");
  act("run_comparison");await visible();
  assert(!items.length&&$("info").textContent===s.zero&&$("reviewed").disabled,"Identical");
  click("clear");
  act("set_comparison_options",{strict:false,detail:true});act("set_comparison_mode",{mode:"text"});
  chooseFiles(file,next);click("start");await visible();
  assert(items.some(i=>i.old==="100.00"&&i.next==="100.01")&&!items.some(e=>e.type==="visual")&&!$("info").querySelector("img"),"Decimal");
  click("clear");
  chooseFiles(file,await generated([["Old amount 100.00 <img src=/test-pixel>",60]]));click("start");await visible();
  assert(items.some(i=>i.type==="visual")&&!items.some(i=>i.type==="text"),"Formatting only");
  click("clear");
  for(const k of ["scan","rotated","overlay"]){
    chooseFiles(fixture(k),fixture(k));click("start");await visible();
    assert(items.some(e=>e.type==="uncertain"),"No false all-clear "+k);
    click("clear");
  }
  for(const k of ["encrypted","limit","broken"]){
    chooseFiles(k==="broken"?new File(["bad"],"wrong.pdf"):fixture(k),file);click("start");await idle();
    assert(!shown&&!docs.length&&$("status").classList.contains("error"),"Rejected "+k);click("clear");
  }
  log("PASS identical, changed decimal, layout, scan, rotation, annotations, cancellation and errors");
  chooseFiles(fixture("multilingual0"),fixture("multilingual1"));click("start");await visible();
  assert(items.some(e=>e.old==="42,51"&&e.next==="42,50")&&items.some(e=>e.type==="visual"),"Embedded Unicode font");
  click("clear");
  chooseFiles(fixture("image0"),fixture("image1"));change("mode","visual");click("start");await visible();
  assert(items.some(e=>e.type==="visual")&&items.some(e=>e.reason?.includes("scan"))&&
    !items.some(e=>e.type==="text"),"Changed scan");
  click("clear");
  const pages=Array.from({length:60},(_,n)=>["Page "+(n+1)+" of 60"]);
  const original=await generated(pages);
  chooseFiles(original,await generated(pages.toSpliced(36,1,["Page 37 of 60 edited"])));
  click("start");await visible();
  assert(pairs.length===60&&items.some(e=>e.index===36&&e.next==="edited")&&
    !items.some(e=>e.index!==36&&e.type!=="uncertain"),"60-page comparison");
  click("clear");log("PASS embedded multilingual text, image-only change and 60-page pair");
  click("demo");await visible();
  assert($("sign").disabled,"Consent gate");
  click("signOK");click("sign");await idle();
  assert(signing&&signing.n===1&&!docs.length&&!items.length&&!files.some(Boolean)&&$("makeCopy").disabled,"Isolated drawing");
  // A line on a fictional page only. The original remains unchanged.
  const rect=ink.getBoundingClientRect();
  ink.setPointerCapture=()=>{};
  for(const [type,x,y] of [["pointerdown",.4,.85],["pointermove",.58,.85],["pointerup",.58,.85]])
    ink.dispatchEvent(new PointerEvent(type,{button:0,pointerId:3,isPrimary:true,clientX:rect.left+x*rect.width,clientY:rect.top+y*rect.height}));
  assert(inked&&$("makeCopy").disabled,"Drawing approval");
  click("inkOK");click("makeCopy");await idle();
  assert(links.has($("copy").href),"Drawing PDF "+$("status").textContent);
  await post("drawing",links.get($("copy").href));click("erase");
  assert(!inked&&$("copy").hidden,"Drawing cleared");click("clear");
  chooseFiles(file,next);click("start");click("clear");
  assert(!docs.length&&status().state==="empty","Stale loading");
  const contact=await generated([["Email mira@example.org for USD 200"]]);
  chooseFiles(contact,await generated([["Email mira@example.org for USD 201"]]));
  click("start");await visible();
  assert($("draft").value.includes("mira@example.org")&&$("move").disabled,"Contact excerpt");
  click("allowMove");$("draft").dispatchEvent(new Event("input"));
  assert($("move").disabled,"Stale excerpt consent");click("allowMove");
  const text=$("draft").value;click("move");
  await waitUntil(()=>!document.getElementById("txManual").hidden,"Anonymizer");
  const protectedText=document.getElementById("txOutput").textContent;
  assert(root.hidden&&!files.some(Boolean)&&!docs.length&&!$("draft").value&&document.getElementById("txSource").value===text&&
    !document.getElementById("txEnable").checked&&!protectedText.includes("@example")&&
    new Set(protectedText.match(/\[EMAIL_[^\]]+\]/g)).size===1,"Private excerpt transfer");
  document.getElementById("txClear").click();
  log("PASS drawing, clear, excerpt consent and anonymization");
  await post("done");log("PASS all browser checks");
}
testSuite().catch(async e=>{log("FAIL "+e.message);await post("error",e.stack)});
