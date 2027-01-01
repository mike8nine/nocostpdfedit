import {ready,render,read,release} from "/batch/pdf.js?v=9a5be7d930c4072e";
import {defaults,stocks,round,layout,validCrop,compatible,whole,autoTurn,warnings,template,restore} from "./model.js?v=9a5be7d930c4072e";
import {build,ingest,dispose,draft} from "./engine.js?v=9a5be7d930c4072e";
import {calibration,examples} from "./example.js?v=9a5be7d930c4072e";
import {enable,hostAPI} from "./assistant.js?v=9a5be7d930c4072e";

const $=id=>document.getElementById(id);
const s=JSON.parse($("strings").content.textContent),kind=document.body.dataset.kind;
const coords=Array.from("xywh",$);
const key="nocostpdfedit.label-layout.v1";
let pages=[],index=0,seq=0,revision=1,sample=false,loaded=false;
let stock="inch",saved=null,session=null,task=null,progress=null,result=null,report=null;
let url=null,testUrl=null,proof=0,paintId=0,displayed=false,pending=false,first=null,start=null;
const reviewed=new Set();
const included=()=>pages.filter(p=>!p.skip);
const current=()=>pages[index];
const mode=()=>$("vector").checked?"vector":"clean";
const opts=()=>({stock,marginMm:$("margin").valueAsNumber,fit:$("fit").checked});
const dims=(w,h)=>w+" × "+h+" mm";
const readout=(msg="",error=false)=>{
  $("status").className=error?"error":"";
  $("status").textContent=msg;
};
function code(e){
  return e?.name==="AbortError"?"cancelled":
    ["capacity","invalid","unsupported","signed","overlay","form","encrypted","mismatch","bounds","clipped"].includes(e?.message)?e.message:"failure";
}
function free(c){if(c)release(c)}
function unlink(){
  if(url)URL.revokeObjectURL(url);
  url=null;$("download").removeAttribute("href");$("download").hidden=true;
}
function discard(){
  ++paintId;
  result?.doc.destroy().catch(()=>{});
  result=report=null;reviewed.clear();unlink();
  $("agree").checked=false;
  $("paper").dataset.zoom=$("zoom").value="1";
}
function inspect(p){
  if(p.skip)return [];
  try{return warnings(p,opts())}catch{return ["bounds"]}
}
function assess(){
  for(const p of pages)p.flags=inspect(p);
}
function blocked(){
  return pending||first||start||!included().length||included().some(p=>p.flags.some(f=>["clipped","bounds","blank"].includes(f)));
}
function controls(){
  const busy=!!task,done=!!result,locked=busy||!loaded;
  const n=pages.length,p=current(),list=done?included():pages;
  $("clear").hidden=locked||!(n||sample||session);
  $("stage").hidden=!n;
  $("empty").hidden=!!n;
  $("inputs").hidden=done;
  $("add").disabled=locked||sample||pending;
  $("demo").hidden=!!n;
  $("demo").disabled=locked;
  $("sample").hidden=!sample;
  $("settings").hidden=done;
  $("settings").disabled=locked||pending;
  $("finished").hidden=!done;
  $("cropControls").hidden=$("original").hidden=$("skipRow").hidden=done;
  $("cropControls").disabled=locked||p?.skip;
  for(const name of ["detect","full","turn","save","restore"])$(name).disabled=pending;
  $("abortCrop").hidden=!pending;
  $("skip").checked=!!p?.skip;$("skip").disabled=locked||pending;
  $("pair").classList.toggle("single",done);
  $("reviewControls").hidden=!done;
  $("reviewed").checked=reviewed.has(p?.id);
  $("reviewed").disabled=!done||!displayed;
  $("prev").disabled=locked||pending||list.indexOf(p)<=0;
  $("next").disabled=locked||pending||list.indexOf(p)>=list.length-1;
  $("which").disabled=locked||pending;
  $("cancel").hidden=!busy;
  $("forget").hidden=!saved||busy;
  $("restore").hidden=!saved;
  $("repeat").disabled=locked||pending||!p||!pages.some(q=>q!==p&&!q.skip&&!q.manual&&compatible(p,q));
  $("approval").hidden=!n;
  $("agree").disabled=!!blocked();
  $("prepare").disabled=!$("agree").checked||!!blocked();
  $("total").textContent=s.page+" · "+included().length+" / "+n;
  const flagged=list.filter(q=>q.flags.length).map(q=>q.id);
  $("flags").textContent=flagged.length?s.review+" · "+flagged.join(", "):"";
  $("flags").hidden=!flagged.length;
  for(const b of $("presets").children)b.setAttribute("aria-pressed",String(stock===b.dataset.stock));
  if(done){
    $("remaining").textContent=s.review+" · "+reviewed.size+" / "+list.length;
    if(reviewed.size===list.length&&displayed){
      url??=URL.createObjectURL(result.blob);$("download").href=url;$("download").hidden=false;
    }else unlink();
  }
}
function draw(selection){
  const c=$("source"),ctx=c.getContext("2d"),p=current();
  if(!p)return;
  ctx.drawImage(p.thumb,0,0);
  const sx=c.width/p.w,sy=c.height/p.h;
  const [x,y,w,h]=selection||p.crop;
  ctx.fillStyle="#15131390";ctx.beginPath();
  ctx.rect(0,0,c.width,c.height);ctx.rect(x*sx,y*sy,w*sx,h*sy);ctx.fill("evenodd");
  ctx.strokeStyle="#df461d";ctx.lineWidth=Math.max(c.width,c.height)/180;
  ctx.setLineDash([14,7]);ctx.strokeRect(x*sx,y*sy,w*sx,h*sy);
  if(first){ctx.fillStyle="#ef531d";ctx.fillRect(first[0]*sx-7,first[1]*sy-7,14,14)}
}
async function preview(){
  const token=++paintId,p=current(),done=!!result,list=done?included():pages;
  displayed=false;first=start=null;pending=false;
  $("tip").textContent=s.cropTip;
  free($("paper").querySelector("canvas"));$("paper").replaceChildren();
  $("which").replaceChildren(...list.map((q,i)=>new Option((done?(i+1)+" / "+list.length+" · "+q.id:q.id+" / "+pages.length)+(q.skip?" —":q.flags.length?" ⚠":""),q.id)));
  controls();
  if(!p){release($("source"));return}
  $("which").value=p.id;
  $("sourceSize").textContent=dims(p.w,p.h);$("roll").textContent=dims(...stocks[stock]);
  $("issues").textContent=p.skip?s.except:p.flags.map(f=>s[f]).join(" ");
  $("scale").textContent="";$("position").textContent=p.id+" · "+p.turn+"°";
  if(!result){
    $("source").width=p.thumb.width;$("source").height=p.thumb.height;
    draw();
    coords.forEach((el,i)=>el.value=p.crop[i]);
  }
  try{
    if(p.skip)return;
    const g=layout(p,opts());
    $("scale").textContent=round(g.scale*100)+"% · "+dims(round(g.w),round(g.h));
    const c=result?await render(result.doc,list.indexOf(p)+1,2000):draft(p,opts());
    if(token!==paintId){release(c);return}
    c.setAttribute("aria-label",s.preview+" "+p.id);
    $("paper").append(c);$("paper").scrollTo(0,0);displayed=true;
  }catch(e){if(token===paintId)readout(s[code(e)],true)}
  controls();
}
function changed(){
  revision++;discard();readout();assess();preview();
}
function go(p){
  if(!p||pending||task)return;
  index=pages.indexOf(p);revision++;readout();preview();
}
function step(n){
  const list=result?included():pages;go(list[list.indexOf(current())+n]);
}
function crop(r,automatic=false){
  const p=current();
  if(!validCrop(r,p)){readout(s.bounds,true);return}
  p.crop=r;p.turn=autoTurn(r);p.manual=!automatic;p.uncertain=automatic&&!p.suggestion;
  changed();
}
function repeat(p,targets){
  if(!targets.length||targets.some(q=>!compatible(p,q)||q.skip||q.manual||q===p))throw Error("mismatch");
  for(const q of targets){
    q.crop=p.crop.slice();q.turn=p.turn;
    q.uncertain=!q.suggestion||q.suggestion.some((n,i)=>Math.abs(n-p.crop[i])>2);
  }
  changed();
}
function stockChange(o){
  const different=stock!==o.stock;
  stock=o.stock;$("margin").value=o.marginMm;$("fit").checked=o.fit;
  if(different||!testUrl)printTest();
  changed();
}
async function printTest(){
  const ticket=++proof;
  if(testUrl)URL.revokeObjectURL(testUrl);
  testUrl=null;$("test").removeAttribute("href");$("test").hidden=true;
  try{
    const blob=await calibration(stock);
    if(ticket!==proof)return;
    if(kind==="test"){
      const doc=await read(new Uint8Array(await blob.arrayBuffer()));
      try{
        const c=await render(doc,1,960);
        if(ticket!==proof){release(c);return}
        c.className="proof";c.setAttribute("aria-label",s.test);
        free($("empty").querySelector("canvas"));$("empty").replaceChildren(c);
        $("drop").classList.add("calibration");
      }finally{await doc.destroy()}
    }
    testUrl=URL.createObjectURL(blob);$("test").href=testUrl;$("test").hidden=false;
  }catch{if(ticket===proof)readout(s.failure,true)}
}
async function loadFiles(files,demo=false){
  if(!loaded||task||pending||result||sample||demo&&pages.length||!demo&&!files.length)return;
  const controller=task=new AbortController();
  revision++;discard();controls();readout(s.loading);
  let error;
  try{
    const items=await ingest(demo?await examples(kind):files,pages,controller.signal,n=>readout(s.loading+" "+n));
    for(const p of items)p.id="P"+(++seq);
    index=pages.length;pages.push(...items);sample=demo;
  }catch(e){error=controller.signal.aborted?"cancelled":code(e)}
  finally{task=null;changed()}
  if(error)readout(s[error],true);
}
function cancel(){
  task?.abort();revision++;return job.status();
}
async function run(){
  if(task||result||blocked()||!$("agree").checked)return;
  const controller=task=new AbortController(),signal=controller.signal,list=included();
  revision++;progress={stage:"building",page:1};report=null;controls();
  try{
    await new Promise(resolve=>setTimeout(resolve,0));
    const output=await build(list,opts(),mode(),signal,(stage,n)=>{
      progress={stage,page:n};readout(s[stage]+" · "+n+" / "+list.length);
    });
    if(signal.aborted){await output.doc.destroy();signal.throwIfAborted()}
    result=output;index=pages.indexOf(list[0]);
    report={verified:true,stockMm:stocks[stock],pages:list.length,bytes:result.blob.size,mode:mode()};
    $("size").textContent=report.bytes.toLocaleString(document.documentElement.lang)+" B";
    $("passed").textContent=s.page+" × "+list.length+" · "+dims(...report.stockMm)+(mode()==="clean"?" · "+s.noMeta+". "+s.noText+".":"");
    $("modeNote").textContent=mode()==="clean"?s.cleanHint:s.vectorHint;
    readout();
  }catch(e){
    const error=signal.aborted?"cancelled":code(e);report={error};
    readout(s[error],true);
  }finally{
    revision++;task=progress=null;$("agree").checked=false;
    if(result){
      await preview();
      $("drop").scrollIntoView({block:"start"});
    }else controls();
  }
}
const job={
  status(){
    const state=progress?"running":task?"loading":result?"needs_review":pending||first||start?"choosing_crop":
      $("agree").checked&&!blocked()?"approved":"editing";
    return {revision,state,sample,settings:opts(),mode:mode(),
      pages:pages.map(p=>({id:p.id,sourceMm:[p.w,p.h],rotation:p.turn,manual:p.manual,skipped:p.skip,warnings:p.flags.slice()})),
      report:{...report,progress,reviewed:reviewed.size,warnings:pages.filter(p=>p.flags.length).map(p=>({id:p.id,flags:p.flags.slice()}))}};
  },
  stock:stockChange,
  detect(ids){
    for(const p of pages)if(ids.includes(p.id)){
      p.crop=p.suggestion||whole(p);p.turn=autoTurn(p.crop);p.uncertain=!p.suggestion;
    }
    changed();
  },
  turn(ids,angle){for(const p of pages)if(ids.includes(p.id))p.turn=angle;changed()},
  repeat(id,ids){repeat(pages.find(p=>p.id===id),pages.filter(p=>ids.includes(p.id)))},
  start(){run();return job.status()},cancel
};
function stop(){
  session?.stop();session=null;
  $("enable").checked=false;
  $("aiStatus").textContent=hostAPI()?s.off:s.fallback;
}
$("enable").onchange=async()=>{
  if(!$("enable").checked){stop();controls();return}
  const current=session=enable(hostAPI(),job);
  controls();
  try{await current.ready;if(current===session)$("aiStatus").textContent=s.on}
  catch{if(current===session){stop();$("aiStatus").textContent=s.fallback;controls()}}
};
function reset(){
  if(task)return;
  stop();dispose(pages);pages=[];index=seq=0;sample=false;
  $("clean").checked=true;$("assistant").open=false;
  stockChange({...defaults,stock:kind==="resize"?"metric":"inch"});
}
$("add").onclick=()=>$("picker").click();
$("picker").onchange=e=>{
  const files=Array.from(e.target.files);e.target.value="";loadFiles(files);
};
document.ondragover=e=>{
  e.preventDefault();
  if(!sample&&!task&&!result&&!pending)$("drop").classList.add("over");
};
document.ondragleave=e=>{if(!e.relatedTarget)$("drop").classList.remove("over")};
document.ondrop=e=>{
  e.preventDefault();$("drop").classList.remove("over");loadFiles(Array.from(e.dataTransfer.files));
};
$("demo").onclick=()=>loadFiles([],true);
$("clear").onclick=reset;
$("prev").onclick=()=>step(-1);
$("next").onclick=()=>step(1);
$("which").onchange=e=>go(pages.find(p=>p.id===e.target.value));
$("skip").onchange=e=>{current().skip=e.target.checked;changed()};
$("turn").onclick=()=>{current().turn=(current().turn+90)%360;changed()};
$("detect").onclick=()=>crop(current().suggestion||whole(current()),true);
$("full").onclick=()=>crop(whole(current()));
$("repeat").onclick=()=>{
  const p=current();
  const targets=pages.filter(q=>q!==p&&!q.manual&&!q.skip&&compatible(p,q));
  repeat(p,targets);
  readout(s.repeat+" · "+targets.map(q=>q.id).join(", "));
};
$("save").onclick=()=>{
  try{
    const t=template(current(),opts());restore(current(),t);
    localStorage.setItem(key,JSON.stringify(t));saved=t;controls();readout(s.saved);
  }catch{readout(s.failure,true)}
};
$("forget").onclick=()=>{
  try{localStorage.removeItem(key);saved=null;controls();readout()}
  catch{readout(s.failure,true)}
};
$("restore").onclick=()=>{
  try{
    const p=current(),o=restore(p,saved);
    p.crop=saved.crop.slice();p.turn=saved.turn;p.manual=true;p.uncertain=true;
    stockChange(o);
  }catch{readout(s.mismatch,true)}
};
function point(e){
  const b=$("source").getBoundingClientRect();
  const axis=(v,n)=>round(Math.min(n,Math.max(0,v*n)));
  return [axis((e.clientX-b.left)/b.width,current().w),axis((e.clientY-b.top)/b.height,current().h)];
}
function rect([a,b],[x,y]){return [Math.min(a,x),Math.min(b,y),round(Math.abs(x-a)),round(Math.abs(y-b))]}
function beginCrop(){
  pending=true;revision++;$("agree").checked=false;controls();
  $("tip").textContent=s.apply+" · Esc";
}
function cancelCrop(){
  if(task||result||!current())return;
  revision++;readout();preview();
}
const board=$("source");
board.onpointerdown=e=>{
  if(task||result||current().skip||!e.isPrimary||e.button!==0)return;
  board.setPointerCapture(e.pointerId);start=point(e);beginCrop();
};
board.onpointermove=e=>{if(e.isPrimary&&(start||first))draw(rect(first||start,point(e)))};
board.onpointerup=e=>{
  if(!start||!e.isPrimary)return;
  const r=rect(first||start,point(e));
  if(!first&&Math.max(r[2],r[3])<2){
    first=start;start=null;$("tip").textContent=s.second;draw();return;
  }
  start=first=null;
  if(validCrop(r,current()))crop(r);
  else{cancelCrop();readout(s.bounds,true)}
};
board.onpointercancel=cancelCrop;
$("abortCrop").onclick=cancelCrop;
document.onkeydown=e=>{if(e.key==="Escape"&&pending)cancelCrop()};
for(const el of coords)el.oninput=()=>{
  first=start=null;beginCrop();
  const r=coords.map(input=>input.valueAsNumber);
  if(validCrop(r,current()))draw(r);
};
$("apply").onclick=()=>{
  if(coords.some(el=>!el.validity.valid)){readout(s.bounds,true);return}
  crop(coords.map(el=>el.valueAsNumber));
};
$("presets").onclick=e=>{
  const b=e.target.closest("button");if(!b)return;
  stock=b.dataset.stock;printTest();changed();
};
$("settings").oninput=e=>{if(e.target.id!=="agree")changed()};
$("agree").onchange=()=>{revision++;controls()};
$("prepare").onclick=run;
$("cancel").onclick=cancel;
$("edit").onclick=changed;
$("zoom").onchange=()=>$("paper").dataset.zoom=$("zoom").value;
$("reviewed").onchange=()=>{
  if(!displayed||!result)return;
  if($("reviewed").checked)reviewed.add(current().id);else reviewed.delete(current().id);
  revision++;controls();
};
window.addEventListener("pagehide",stop);
async function init(){
  try{saved=JSON.parse(localStorage.getItem(key))}catch{}
  try{
    await ready;await document.fonts.ready;
    loaded=true;reset();$("enable").disabled=!hostAPI();
    if(new URLSearchParams(location.search).get("demo")==="1")await loadFiles([],true);
  }catch{readout(s.startup,true)}
}
init();
