import {ready,loadInput,dispose,fitPDF,renderSource,renderOutput} from "/fit/engine.js?v=175e7273c3747205";
import {hostAPI,enable} from "/fit/assistant.js?v=175e7273c3747205";
import {examples} from "/fit/example.js?v=175e7273c3747205";
export function mount(incoming){
const $=id=>document.getElementById(id);
const words=JSON.parse($("strings").content.textContent);
const t=(id,...args)=>(words[id]||id).replace(/\{(\d+)\}/g,(_,n)=>args[n]);
const format=n=>n.toLocaleString(document.documentElement.lang);
const bytes=n=>format(n)+" B";
const params=new URLSearchParams(location.search);
const sampleOnly=false;
let rows=[],problems=[],serial=0,revision=1,phase="loading",result=null,run=null;
let progress=null,tools=null,drag=null,example=false,loading=true;
const collapsed=new Set();
const newId=()=>{let n=++serial,s="";while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26)}return s};
const node=(tag,text,cls)=>{
  const el=document.createElement(tag);
  if(text!=null)el.textContent=text;
  if(cls)el.className=cls;
  return el;
};
function getLimit(){
  const raw=$("amount").value.trim().replace(",",".");
  const places=$("unit").value==="MB"?6:3;
  if(raw.length>24||!/^\d+(?:\.\d*)?$/.test(raw))return null;
  const [whole,part=""]=raw.split(".");
  if(/[1-9]/.test(part.slice(places)))return null;
  const n=Number(whole+part.slice(0,places).padEnd(places,"0"));
  return Number.isSafeInteger(n)&&n>0?n:null;
}
function setLimit(n,unit=n<1e6?"KB":"MB"){
  const digits=unit==="KB"?3:6,str=String(n).padStart(digits+1,"0");
  $("unit").value=unit;
  $("amount").value=(str.slice(0,-digits)+"."+str.slice(-digits)).replace(/\.?0+$/,"");
}
function status(){
  return {
    revision,state:phase,sample:example,pageCount:rows.length,order:rows.map(r=>r.id),
    limitBytes:getLimit(),keepSharp:rows.filter(r=>r.locked).map(r=>r.id),
    rotations:rows.map(r=>r.turn),searchablePages:rows.filter(r=>r.text).map(r=>r.id),
    photoPages:rows.filter(r=>r.image).map(r=>r.id),scanPages:rows.filter(r=>r.scan).map(r=>r.id),
    allowScanReduction:$("scans").checked,outputBytes:result?.blob.size??null,
    reducedPages:result?.changed.slice()||[],warnings:problems.map(p=>p.reason),progress
  };
}
function notice(text="",kind=""){
  $("status").className=kind;
  $("status").textContent=text;
}
function controls(){
  const n=getLimit(),busy=!!run;
  $("amount").setAttribute("aria-invalid",String(!n));
  $("cap").textContent=n?"< "+bytes(n):t("badLimit");
  $("cap").classList.toggle("error",!n);
  for(const b of $("presets").children){
    const [v,u]=b.textContent.split(" ");
    b.setAttribute("aria-pressed",String(n===+v*(u==="KB"?1e3:1e6)));
  }
  $("presetLink").hidden=!n;
  if(n)$("presetLink").href=document.querySelector('link[rel="canonical"]').href.replace(/[^/]+$/,"combine-pdf-under-limit")+"?limitBytes="+n;
  $("demo").hidden=!!rows.length||!!problems.length;
  $("demo").disabled=loading;
  $("demoLabel").hidden=!example;
  $("empty").hidden=!!rows.length;
  $("add").disabled=loading;
  $("add").hidden=example||sampleOnly;
  $("reset").hidden=loading||(!rows.length&&!problems.length);
  $("fit").disabled=loading||!n||!rows.length||!!problems.length;
  $("fit").hidden=busy;
  $("cancel").hidden=!busy;
  $("scanLabel").hidden=!rows.some(r=>r.scan);
  if($("scanLabel").hidden)$("scans").checked=false;
  $("info").textContent=loading?t("loading"):rows.length?t("pages",rows.length):t("hint");
}
function clearResult(){
  if($("compare").open)$("compare").close();
  clearCompare();
  if(result){
    if(result.url)URL.revokeObjectURL(result.url);
    result.doc.destroy().catch(()=>{});
  }
  result=null;
  $("download").removeAttribute("href");$("download").hidden=true;$("result").hidden=true;
  for(const k of ["size","balance","change"])$(k).textContent="";
}
function invalidate(){
  const active=!!run;
  run?.abort();run=null;progress=null;revision++;clearResult();
  phase=loading?"loading":problems.length?"unsupported_input":rows.length?"ready":"empty";
  notice(active?t("edited"):"");controls();
}
function cancel(){
  if(run){invalidate();phase="cancelled";notice(t("cancelled"))}
  return status();
}
function move(id,to){
  const from=rows.findIndex(r=>r.id===id);
  if(loading||from===to||from<0||to<0||to>=rows.length)return;
  collapsed.clear();
  rows.splice(to,0,rows.splice(from,1)[0]);invalidate();renderList();
  $(id+(to>from&&to<rows.length-1||to===0?"-down":"-up"))?.focus();
}
function renderList(){
  const list=$("pages");list.replaceChildren();
  // Keep contiguous multi-page documents together. After a page is moved
  // into another document, the flat list always reflects the exact PDF order.
  const groups=[];
  for(const row of rows){
    if(groups.at(-1)?.[0].group!==row.group)groups.push([]);
    groups.at(-1).push(row);
  }
  const containers=new Map();
  if(new Set(groups.map(g=>g[0].group)).size===groups.length){
    for(const [pos,g] of groups.entries()){
      if(g.length===1){containers.set(g[0].id,list);continue}
      const {group,file}=g[0],item=node("li",null,"group"),bar=node("div",null,"line between");
      const toggle=node("button",null,"link"),actions=node("div",null,"line actions"),pages=node("ol");
      pages.id="group-"+group;toggle.setAttribute("aria-controls",pages.id);
      function expand(){
        pages.hidden=collapsed.has(group);
        toggle.setAttribute("aria-expanded",String(!pages.hidden));
        toggle.textContent=(pages.hidden?"▸ ":"▾ ")+group+" · "+file.name+" ("+g.length+")";
      }
      toggle.onclick=()=>{if(pages.hidden)collapsed.delete(group);else collapsed.add(group);expand()};
      expand();
      for(const delta of [-1,1]){
        const key=delta<0?"up":"down",b=node("button",delta<0?"↑":"↓");
        b.setAttribute("aria-label",t(key)+" "+group);b.id=group+"-"+key;
        b.disabled=loading||!groups[pos+delta];
        b.onclick=()=>{
          [groups[pos],groups[pos+delta]]=[groups[pos+delta],groups[pos]];
          rows=groups.flat();invalidate();renderList();
          const target=$(b.id);(target.disabled?$(group+(delta>0?"-up":"-down")):target).focus();
        };
        actions.append(b);
      }
      const remove=node("button","×","remove");
      remove.setAttribute("aria-label",t("remove")+" "+group);remove.disabled=loading;
      remove.onclick=()=>removeFile(g[0]);actions.append(remove);
      bar.append(toggle,actions);item.append(bar,pages);
      containers.set(group,{item,pages});
    }
  }
  rows.forEach((row,index)=>{
    const {id}=row;
    const li=node("li"),pic=node("div",null,"thumb"),meta=node("div",null,"meta"),actions=node("div",null,"line actions");
    li.dataset.pageId=id;li.draggable=!loading;
    li.ondragstart=e=>{drag=id;e.dataTransfer.setData("text/plain",id);e.dataTransfer.effectAllowed="move"};
    li.ondragover=e=>{if(drag){e.preventDefault();e.stopPropagation();li.classList.add("over")}};
    li.ondragleave=()=>li.classList.remove("over");
    li.ondragend=()=>{drag=null;li.classList.remove("over");$("drop").classList.remove("over")};
    li.ondrop=e=>{if(!drag)return;e.preventDefault();e.stopPropagation();li.classList.remove("over");move(drag,index);drag=null};
    row.thumb.className="rot"+row.turn;row.thumb.setAttribute("aria-hidden","true");pic.append(row.thumb);
    meta.append(node("strong",id+" · "+row.file.name));
    const type=row.image?t("photo"):row.text?t("searchable"):row.scan?t("scan"):"PDF";
    meta.append(node("small",t("page")+" "+(index+1)+" / "+rows.length+" · "+type+(row.turn?" · "+row.turn+"°":"")));
    const label=node("label",null,"check"),cb=node("input");
    cb.type="checkbox";cb.checked=row.locked;cb.disabled=loading;cb.id=id+"-lock";
    cb.setAttribute("aria-label",t("lock")+" "+id);
    cb.onchange=()=>{row.locked=cb.checked;invalidate()};
    label.append(cb,t("lock"));meta.append(label);
    function button(key,symbol,action,disabled=false){
      const b=node("button",symbol,key);b.type="button";b.id=id+"-"+key;
      b.title=t(key)+" "+id;b.setAttribute("aria-label",b.title);
      b.disabled=disabled||loading;b.onclick=action;actions.append(b);
    }
    button("up","↑",()=>move(id,index-1),index===0);
    button("down","↓",()=>move(id,index+1),index===rows.length-1);
    button("rotate","↻",()=>{row.turn=(row.turn+90)%360;invalidate();renderList();$(id+"-rotate").focus()});
    // A linked PDF can pull in omitted page objects. Remove whole source files only.
    const group=containers.get(row.group);
    if(!group?.pages)button("remove","×",()=>removeFile(row));
    li.append(pic,meta,actions);
    if(group?.pages){
      if(!group.item.parentNode)list.append(group.item);
      group.pages.append(li);
    }else list.append(li);
  });
  const errors=$("issues");errors.replaceChildren();
  for(const problem of problems){
    const msg=node("div",problem.name+" · "+t(problem.reason)),skip=node("button",t("exclude"));
    skip.disabled=loading;skip.onclick=()=>{problems=problems.filter(p=>p!==problem);invalidate();renderList()};
    errors.append(msg,skip);
  }
  controls();
}
function removeFile(row){
  const group=rows.filter(r=>r.group===row.group);
  if(group.length>1&&!confirm(t("whole",group.length)))return;
  rows=rows.filter(r=>r.group!==row.group);
  invalidate();dispose(group);renderList();
  if(!rows.length&&!problems.length)reset();
  else (rows.length?$(rows[0].id+"-remove"):$("issues").querySelector("button"))?.focus();
}
function stopTools(){
  tools?.stop();tools=null;$("optin").checked=false;
  $("support").textContent=hostAPI()?t("off"):t("fallback");
}
function reset(){
  if(loading)return;
  stopTools();dispose(rows);rows=[];problems=[];example=false;serial=0;drag=null;collapsed.clear();
  $("picker").value="";$("scans").checked=false;
  invalidate();renderList();notice();
}
async function add(files,isSample=false){
  if(loading||!isSample&&(sampleOnly||example)||isSample&&(rows.length||problems.length))return;
  loading=true;example=isSample;invalidate();renderList();
  try{
    if(isSample)files=await examples();
    for(const file of files){
      try{
        const added=await loadInput(file,newId());
        if(added.length>5)collapsed.add(added[0].group);
        rows.push(...added);
      }
      catch(e){
        const reason=["form","signed","encrypted","unsupported","large"].includes(e.message)?e.message:"invalid";
        problems.push({name:file.name,reason});
      }
    }
  }catch{problems.push({name:t("demo"),reason:"invalid"})}
  finally{
    loading=false;invalidate();renderList();
    if(isSample&&!problems.length)notice(t("demoTip"));
  }
}
function finished(){
  const cap=getLimit(),n=result.blob.size;
  $("result").hidden=false;
  $("size").textContent=bytes(n);
  $("meter").max=cap;$("meter").value=Math.min(n,cap);
  $("meter").setAttribute("aria-valuetext",bytes(n)+" / "+bytes(cap));
  $("balance").textContent=t(result.under?"spare":"excess",bytes(result.under?cap-n:n-cap+1));
  $("change").textContent=t("base",bytes(result.baseBytes))+" "+
    (result.changed.length?t("reduced",result.changed.join(", ")):t("unchanged"));
  $("download").hidden=!result.under;
  if(result.under){
    result.url=URL.createObjectURL(result.blob);
    $("download").href=result.url;
    $("download").download=example?"combined-example.pdf":"combined.pdf";
  }
  phase=result.under?"needs_review":"over_limit";
  notice(t(result.under?"fits":"over"),result.under?"ok":"error");
}
async function start(focus=false){
  const cap=getLimit();
  if(loading||run||!cap||!rows.length||problems.length)return;
  clearResult();
  const controller=run=new AbortController(),snapshot=rows.map(row=>({...row}));
  phase="running";controls();if(focus)$("cancel").focus({preventScroll:true});
  try{
    const out=await fitPDF(snapshot,cap,$("scans").checked,controller.signal,(step,current,total)=>{
      if(run!==controller)return;
      progress={step,current,total};notice(t(step)+(total?" "+current+" / "+total:""));
    });
    if(controller!==run){out.doc.destroy().catch(()=>{});return}
    result=out;finished();
  }catch{
    if(controller!==run)return;
    clearResult();phase="verification_failed";notice(t("failure"),"error");
  }finally{
    if(run===controller){
      const returnFocus=focus&&document.activeElement===$("cancel");
      run=null;progress=null;controls();
      if(returnFocus)(result?$("review"):$("fit")).focus();
    }
  }
}
const job={status,cancel,preview(order,keepSharp,limit){
  const byId=new Map(rows.map(r=>[r.id,r]));
  rows=order.map(id=>({...byId.get(id),locked:keepSharp.includes(id)}));
  collapsed.clear();setLimit(limit);invalidate();renderList();start();return status();
}};

let compareToken=0,pair=[];
function clearCompare(){
  compareToken++;
  for(const c of pair)c.width=c.height=0;
  pair=[];
  for(const k of ["before","after"])$(k).width=$(k).height=0;
  $("which").replaceChildren();
}
function drawPair(){
  const z=+$("zoom").value;
  document.querySelector(".pair").classList.toggle("magnified",z>1);
  $("x").disabled=$("y").disabled=z===1;
  pair.forEach((img,i)=>{
    const dest=$(i?"after":"before");
    const w=img.width/z,h=z===1?img.height:Math.min(img.height/z,w*.65);
    const scale=900/Math.max(w,h);
    dest.width=Math.max(1,Math.round(scale*w));dest.height=Math.max(1,Math.round(scale*h));
    dest.getContext("2d").drawImage(img,(img.width-w)*$("x").value/100,(img.height-h)*$("y").value/100,w,h,0,0,dest.width,dest.height);
  });
}
async function showPair(){
  const k=++compareToken,i=+$("which").value,row=rows[i],doc=result?.doc;
  if(!row||!doc)return;
  for(const c of [...pair,$("before"),$("after")])c.width=c.height=0;
  pair=[];$("reviewStatus").textContent=t("loading");
  try{
    const size=Math.max(row.width,row.height);
    const side=Math.min(3000,Math.max(1200,Math.ceil(size*3)));
    const a=await renderSource(row,side);
    if(k!==compareToken)return;
    const b=await renderOutput(doc,i,side);
    if(k!==compareToken)return;
    pair=[a,b];drawPair();$("reviewStatus").textContent=t("reviewHint");
  }catch{if(k===compareToken)$("reviewStatus").textContent=t("failure")}
}
$("review").onclick=()=>{
  if(!result)return;
  $("which").replaceChildren(...rows.map((r,i)=>new Option(t("page")+" "+(i+1)+" · "+r.id,String(i))));
  $("which").selectedIndex=Math.max(0,rows.findIndex(r=>r.id===result.changed[0]));
  $("zoom").value=1;$("x").value=$("y").value=50;
  $("compare").showModal();showPair();
};
$("which").onchange=showPair;
for(const k of ["zoom","x","y"])$(k).oninput=drawPair;
$("close").onclick=()=>$("compare").close();
$("compare").onclose=clearCompare;
$("fit").onclick=()=>{revision++;start(true)};
$("cancel").onclick=()=>{cancel();$("fit").focus()};
$("reset").onclick=reset;
$("demo").onclick=()=>add([],true);
$("add").onclick=()=>$("picker").click();
$("picker").onchange=()=>{const files=Array.from($("picker").files);$("picker").value="";if(files.length)add(files)};
$("amount").oninput=$("unit").onchange=$("scans").onchange=invalidate;
for(const b of $("presets").children)b.onclick=()=>{
  const [value,unit]=b.textContent.split(" ");$("amount").value=value;$("unit").value=unit;invalidate();
};
window.addEventListener("dragover",e=>e.preventDefault());
window.addEventListener("drop",e=>e.preventDefault());
$("drop").ondragover=e=>{if(!drag&&!sampleOnly&&!example){e.preventDefault();$("drop").classList.add("over")}};
$("drop").ondragleave=e=>{if(!$("drop").contains(e.relatedTarget))$("drop").classList.remove("over")};
$("drop").ondrop=e=>{
  e.preventDefault();$("drop").classList.remove("over");
  if(e.dataTransfer.files.length&&!drag&&!loading&&!example&&!sampleOnly)add(Array.from(e.dataTransfer.files));
};
$("optin").onchange=async()=>{
  if(!$("optin").checked){stopTools();return}
  const current=tools=enable(hostAPI(),job);
  try{await current.ready;if(tools===current)$("support").textContent=t("on")}
  catch{if(tools===current){stopTools();$("support").textContent=t("fallback")}}
};
window.addEventListener("pagehide",()=>{
  stopTools();cancel();clearResult();dispose(rows);rows=[];problems=[];renderList();
});
window.addEventListener("pageshow",e=>{if(e.persisted)location.reload()});
const initial=Number(params.get("limitBytes"));
if(Number.isSafeInteger(initial)&&initial>0)setLimit(initial);
stopTools();controls();
ready.then(()=>{
  loading=false;phase="empty";$("optin").disabled=!hostAPI();controls();
  add([incoming]);incoming=null;
}).catch(()=>{phase="unavailable";notice(t("startup"),"error");$("info").textContent=""});
}
