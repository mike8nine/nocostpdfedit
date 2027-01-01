// Localhost test code only. Synthetic inputs, no document data in production APIs.
import {PDFDocument,PDFName,StandardFonts,degrees,rgb} from "/vendor/pdf-lib.esm.min.js";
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
async function searchFixture(kind){
  const d=await PDFDocument.create();
  const font=await d.embedFont(StandardFonts.Helvetica);
  d.setAuthor("SECRET AUTHOR");
  if(kind==="find_multi"){
    const p1=d.addPage([500,700]);
    p1.drawText("SECRET-REF",{x:40,y:620,size:15,font});
    p1.drawText("PUBLIC-KEEP",{x:40,y:500,size:15,font});
    p1.drawText("SECRET-REF",{x:40,y:420,size:15,font});
    p1.drawText("SECRET-REF",{x:40,y:180,size:15,font});
    const p2=d.addPage([500,700]);
    p2.drawText("KEEP-NEARBY",{x:40,y:360,size:15,font});
    p2.drawText("SECRET-REF",{x:260,y:360,size:15,font});
    const p3=d.addPage([500,700]);
    const wSec=font.widthOfTextAtSize("SEC",15);
    p3.drawText("SEC",{x:40,y:520,size:15,font});
    p3.drawText("RET-REF",{x:40+wSec,y:520,size:15,font});
    p3.drawText("COLUMN-B",{x:300,y:520,size:15,font});
    p3.drawText("Prefix SECRET-REF Suffix",{x:40,y:340,size:15,font});
    p3.drawText("SECRET-DIAG",{x:180,y:140,size:15,font,rotate:degrees(45)});
  }else if(kind==="find_rotated"){
    for(let i=0;i<4;i++){
      const p=d.addPage([300,400]);
      p.setCropBox(15,20,260,350);
      p.setRotation(degrees(i*90));
      if(i===2)p.node.set(PDFName.of("UserUnit"),d.context.obj(1.5));
      p.drawText("SECRET-FIND",{x:55,y:240,size:15,font});
      p.drawText("PUBLIC-STAY",{x:55,y:100,size:15,font});
    }
  }else if(kind==="find_mixed"){
    const p1=d.addPage([400,500]);
    const c1=node("canvas");c1.width=400;c1.height=500;
    const x1=c1.getContext("2d");x1.fillStyle="#fff";x1.fillRect(0,0,400,500);
    x1.fillStyle="#000";x1.font="bold 22px sans-serif";
    x1.fillText("SECRET-SCAN",40,90);x1.fillText("VISIBLE-SCAN",40,400);
    p1.drawImage(await d.embedPng(c1.toDataURL()),{x:0,y:0,width:400,height:500});
    release(c1);
    const p2=d.addPage([400,500]);
    const c2=node("canvas");c2.width=160;c2.height=60;
    const x2=c2.getContext("2d");x2.fillStyle="#eee";x2.fillRect(0,0,160,60);
    x2.fillStyle="#000";x2.font="bold 16px sans-serif";x2.fillText("IMG-BADGE",10,36);
    p2.drawImage(await d.embedPng(c2.toDataURL()),{x:210,y:400,width:160,height:60});
    release(c2);
    p2.drawText("SECRET-REAL",{x:40,y:340,size:16,font});
    p2.drawText("INACCURATE-OCR",{x:40,y:320,size:8,font,opacity:0});
    p2.drawText("PUBLIC-TEXT",{x:40,y:120,size:16,font});
  }else if(kind==="find_cap"){
    const p=d.addPage([500,800]);
    for(let i=0;i<34;i++)p.drawText("CAP",{x:30+(i%3)*150,y:760-Math.floor(i/3)*60,size:12,font});
  }else if(kind==="find_many"){
    const p=d.addPage([500,800]);
    for(let i=0;i<=maxSearchRegions;i++)p.drawText("CAP",{x:30+(i%5)*90,y:760-Math.floor(i/5)*17,size:10,font});
    p.drawText("Alex Alex",{x:30,y:30,size:12,font});
  }
  return new File([await d.save()],"SECRET-"+kind+".pdf",{type:"application/pdf"});
}
async function runFind(q,opts={}){
  $("query").value=q;
  $("matchCase").checked=Boolean(opts.matchCase);
  $("wholeWord").checked=Boolean(opts.wholeWord);
  await runSearch();
}
function excludeMatch(candidate){
  const i=searchState.candidates.indexOf(candidate);
  const box=$("matches").children[i].querySelector("input");
  assert(box.checked,"expected a selected match");
  box.click();
  assert(!candidate.selected&&candidate.manualSelection&&document.activeElement===$("matches").children[i].querySelector("input"),"match exclusion or focus lost");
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
  // Milestone 1: local Find & Redact end-to-end fixtures
  await load(await searchFixture("find_multi"));await waitFor(()=>original);
  const interrupted=runFind("SECRET-REF");
  $("findCancel").click();await interrupted;
  assert(!searchRun&&!searchState&&!$("matches").children.length,"cancel left stale matches");
  const changed=runFind("SECRET-REF");
  $("query").value="another";$("query").oninput();await changed;
  assert(!searchState&&!searchRun&&!$("matches").children.length,"edited query left stale matches");
  // 1. Case sensitivity & whole-word options
  await runFind("secret-ref",{matchCase:true});
  assert(searchState&&searchState.candidates.length===0,"case-sensitive mismatch");
  await runFind("RE",{wholeWord:true});
  assert(searchState&&searchState.candidates.length===0,"whole-word mismatch");
  // 2. Cross-column must NOT silently join, and must warn unresolved
  await runFind("SECRET-REF COLUMN-B");
  assert(searchState.candidates.length===0&&searchState.unresolvedPages.some(u=>u.page===3),"cross-column warning");
  // 3. Diagonal 45 deg text must NOT misplace, and must warn unresolved
  await runFind("SECRET-DIAG");
  assert(searchState.candidates.length===0&&searchState.unresolvedPages.some(u=>u.page===3),"diagonal warning");
  // 4. Manual overlap preservation + duplicate explanation + Undo + exclude + independent adjust
  put([600,850,2300,450],null); // manual M1 covering page 1 top SECRET-REF
  const manualId=selected;
  await runFind("secret-ref",{matchCase:false});
  assert(searchState.candidates.length===6,"expected 6 candidates, got "+searchState.candidates.length);
  const p1Cands=searchState.candidates.filter(c=>c.page===1);
  assert(p1Cands.length===3,"three occurrences on page 1");
  const coveredCand=p1Cands.find(c=>c.overlap.coveredBy===manualId);
  assert(coveredCand&&!coveredCand.selected,"covered candidate must default unchecked");
  $("review").click();
  assert(stage==="editing"&&searchState&&$("status").textContent===t("findPending"),"review silently dropped selected matches");
  $("remove").click();
  assert(!coveredCand.overlap.coveredBy&&coveredCand.selected,"removed mark left match suppressed");
  $("undo").click();await waitFor(()=>original);
  assert(!coveredCand.selected&&coveredCand.overlap.coveredBy===manualId,"undo did not restore coverage");
  $("x").oninput();
  $("addMatches").click();
  assert(pendingCoordinates&&areas.length===1,"search overwrote pending coordinates");
  syncFields(active().rect);
  const broadCand=searchState.candidates.find(c=>c.page===3&&c.broad);
  assert(broadCand,"broad partial-run candidate must be flagged");
  // Verify zero private query/match leak into WebMCP snapshot
  const searchSnap=JSON.stringify(call("get_redaction_job"))+JSON.stringify(call("get_review_status"));
  assert(!/SECRET|REF|COLUMN|Prefix|DIAG|query|candidates/i.test(searchSnap),"search leaked into assistant state");
  // Exclude bottom occurrence on page 1 (largest y) without changing others
  const bottomP1=p1Cands.reduce((a,b)=>a.rect[1]>b.rect[1]?a:b);
  excludeMatch(bottomP1);
  const revBeforeQueryEdit=revision;
  // Query edit clears stale search and bumps revision so stale AI calls fail
  $("query").value="stale-edit";$("query").oninput();
  assert(!searchState&&call("preview_repeat_redaction",{revision:revBeforeQueryEdit,areaId:manualId,fromPage:1,pages:[2]}).error==="stale_revision","stale edit/revision");
  // Re-run search via real Find button click, test Show button jumps to page 2, exclude bottom on page 1, accept
  $("query").value="SECRET-REF";$("matchCase").checked=false;$("wholeWord").checked=false;
  $("findBtn").click();
  await waitFor(()=>!searchRun&&searchState&&searchState.candidates.length===6);
  const p2MatchCard=[...$("matches").children].find(el=>el.textContent.includes(t("page")+" 2"));
  assert(p2MatchCard,"page 2 match card");
  p2MatchCard.querySelector(".match-acts button").click();
  await waitFor(()=>current===2&&original);
  assert(Number($("page").value)===2,"Show button switched to page 2");
  await show(1);
  const p1Again=searchState.candidates.filter(c=>c.page===1);
  const bottomAgain=p1Again.reduce((a,b)=>a.rect[1]>b.rect[1]?a:b);
  excludeMatch(bottomAgain);
  const countBeforeAccept=areas.length;
  $("addMatches").click();
  assert(areas.length>countBeforeAccept&&areas.some(a=>a.id===manualId),"accepted batch + manual kept");
  // Undo must remove entire accepted batch cleanly while keeping manual M1
  $("undo").click();await waitFor(()=>original);
  assert(areas.length===countBeforeAccept&&areas[0].id===manualId,"undo restored exact pre-accept state");
  assert(searchState.candidates.length===6&&searchState.candidates.filter(c=>c.selected).length===4&&
    !$("findPending").hidden,"undo left missing or unselected proposals");
  // Re-run search, exclude bottom on page 1 again, accept, then adjust page 2 independently
  await runFind("SECRET-REF");
  const p1Third=searchState.candidates.filter(c=>c.page===1);
  excludeMatch(p1Third.reduce((a,b)=>a.rect[1]>b.rect[1]?a:b));
  $("addMatches").click();
  const p2Area=onPage(areas,2)[0];
  assert(p2Area,"page 2 match committed");
  const p1SnapBefore=JSON.stringify(onPage(areas,1));
  await show(2,p2Area.id);
  const origP2Rect=onPage(areas,2)[0].rect.slice();
  put([Math.max(0,origP2Rect[0]-80),origP2Rect[1],Math.min(unit-Math.max(0,origP2Rect[0]-80),origP2Rect[2]+160),origP2Rect[3]],p2Area.id);
  assert(JSON.stringify(onPage(areas,1))===p1SnapBefore,"page 2 adjust left page 1 intact");
  await approve();await collect("find_multi");reset();
  assert(!$("query").value&&!textCache.size&&!searchState,"search reset hygiene");

  // 5. Rotated 0/90/180/270 + nonzero crop + UserUnit 1.5 Find & Redact
  await load(await searchFixture("find_rotated"));await waitFor(()=>original);
  await runFind("SECRET-FIND");
  assert(searchState.candidates.length===4,"rotated 4 matches: "+searchState.candidates.length);
  $("addMatches").click();
  assert(placements()===4,"rotated placements");
  await approve();await collect("find_rotated");reset();

  // 6. Scanned page + mixed scan/OCR/text page coverage warnings + manual fallback
  await load(await searchFixture("find_mixed"));await waitFor(()=>original);
  await runFind("SECRET-SCAN");
  assert(searchState.candidates.length===0&&searchState.unsearchablePages.includes(1)&&searchState.imagePages.includes(2),"scan coverage");
  assert($("findSummary").textContent.includes(t("findNone",1,2)),"zero-match honesty");
  await runFind("SECRET-REAL");
  assert(searchState.candidates.length===1&&searchState.candidates[0].page===2,"found real text on mixed page");
  $("addMatches").click();
  await show(1);
  put([600,1100,4800,1200],null); // manual mark on scanned page 1
  await approve();await collect("find_mixed");reset();

  // 7. Over-capacity atomic refusal (34 matches on 1 page > 32 cap)
  await load(await searchFixture("find_cap"));await waitFor(()=>original);
  await runFind("CAP");
  assert(searchState.candidates.length===34&&$("addMatches").disabled,"over-capacity disabled");
  assert(!acceptCandidates(searchState.candidates)&&areas.length===0,"atomic capacity refusal");
  reset();
  await load(await searchFixture("find_many"));await waitFor(()=>original);
  await runFind("CAP");
  assert(!searchState&&!areas.length&&$("findSummary").textContent===t("findLimit",maxSearchRegions),"preview budget omitted matches silently");
  await runFind("Alex");
  assert(searchState.hits===2&&searchState.candidates.length===1&&$("matches").textContent.includes(t("findGrouped",2)),"silent grouped matches");
  $("matches").querySelector("input").click();
  assert(!searchState.candidates[0].selected&&$("findPending").hidden,"clear checkbox");
  let cleared=false;
  const clearing=runFind("Alex").finally(()=>{cleared=true});
  reset();await waitFor(()=>cleared);await clearing;
  assert(stage==="empty"&&!source&&!textCache.size&&!searchState&&!$("query").value,"reset race");
  await load(await searchFixture("find_rotated"));await waitFor(()=>original);
  await runFind("Alex");
  assert(searchState.hits===0&&textCache.size===4,"stale matches in next document");
  reset();
  log("PASS Milestone 1 find_multi, find_rotated, find_mixed, capacity and privacy boundaries");

  await sendResult("done");log("PASS all batch checks");
}
tests().catch(async e=>{log("FAIL "+e.stack);await sendResult("error",e.stack)});
