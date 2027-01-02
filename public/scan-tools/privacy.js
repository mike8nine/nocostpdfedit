import {ready,release,render,paint} from "/batch/pdf.js?v=175e7273c3747205";
import {parsePages} from "/batch/model.js?v=175e7273c3747205";
import {flags,selection,region} from "/privacy-check/model.js?v=175e7273c3747205";
import {inspect,picture} from "/privacy-check/inspect.js?v=175e7273c3747205";
import {build,verifyCopy} from "/privacy-check/copy.js?v=175e7273c3747205";
import {example} from "/privacy-check/example.js?v=175e7273c3747205";
import {hostAPI,enable} from "/privacy-check/assistant.js?v=175e7273c3747205";
import {mountText} from "/anonymizer/app.js?v=175e7273c3747205";
export function mount(incoming){
const $=id=>document.getElementById(id);
const s=JSON.parse($("strings").content.textContent),kind=document.body.dataset.kind;
const canvas=$("canvas"),ctx=canvas.getContext("2d",{alpha:false});
let file=null,sample=false,data=null,copy=null,task=null,revision=1,session=null,link=null;
let loaded=false,index=0,displayed=false,serial=0,background=null,tab="visual",mode="",start=null,first=null;
const reviewed=new Set();
const total=()=>copy?copy.image?1:copy.sizes.length:data?.pages.length||0;
const page=()=>data.pages[index];
const pending=()=>!!(first||start);
const say=(message="",error=false)=>{
  $("status").className=error?"error":"";
  $("status").textContent=message;
};
const show=(id,v)=>$(id).hidden=!v;
function range(){
  if(!data)return [];
  try{return selection(parsePages($("range").value,data.pages.length),data.pages.length)}
  catch{return []}
}
function valid(){
  return data&&!data.blocked&&!task&&!copy&&!pending()&&displayed&&tab==="visual"&&
    ($("image").checked||range().length>0);
}
function state(){
  if(task)return "running";
  if(!data)return "empty";
  if(copy)return reviewed.size===total()?"reviewed":"needs_review";
  if(data.blocked)return "inspection_only";
  if(!valid())return "pending";
  return $("agree").checked?"approved":"editing";
}
function disableLink(){
  if(link)URL.revokeObjectURL(link);
  link=null;$("download").removeAttribute("href");show("download",false);
}
function controls(){
  const busy=!!task;
  show("start",!data);show("work",data);show("clear",file||data||busy);show("cancel",busy);
  $("choose").disabled=$("demo").disabled=busy||!loaded;
  if(!data)return;
  show("source",!copy);show("output",!copy);show("result",copy);
  show("blocked",data.blocked);show("options",!data.blocked);
  show("back",tab!=="visual");$("back").disabled=busy;
  show("reviewLabel",copy);show("tabs",!copy);show("draw",!copy&&!data.blocked);
  show("zoomWrap",tab==="visual");
  $("prev").disabled=busy||index===0;
  $("next").disabled=busy||index>=total()-1;
  $("page").disabled=busy;
  for(const id of ["visual","text","info"]){
    $(id).disabled=busy;$(id).setAttribute("aria-pressed",String(tab===id));
  }
  show("words",tab==="text");show("view",tab==="visual");show("properties",tab==="info");
  for(const id of ["mask","trim","undo","resetCrop","detail","image","rescan","edit"])$(id).disabled=busy;
  $("rescan").disabled=busy||pending();
  $("range").disabled=busy||$("image").checked;
  $("undo").disabled=busy||!page()?.marks.length;
  $("resetCrop").disabled=busy||!page()?.crop;
  for(const id of ["mask","trim"])$(id).setAttribute("aria-pressed",String(mode===id));
  $("drawTip").textContent=first?s.second:mode==="trim"?s.cropTip:mode?s.draw:s.pick;
  canvas.classList.toggle("active",!!mode&&!busy&&!copy);
  $("agree").disabled=!valid();
  $("prepare").disabled=!valid()||!$("agree").checked;
  const ids=$("image").checked?[index+1]:range();
  $("included").textContent=ids.length?s.page+" · "+ids.join(", "):s.rangeError;
  $("included").className="hint"+(ids.length?"":" bad");
  $("reviewed").disabled=!copy||!displayed||busy;
  $("reviewed").checked=reviewed.has(index);
  $("reviews").textContent=s.review+" · "+reviewed.size+" / "+total();
  if(copy&&!busy&&reviewed.size===total()){
    if(!link)link=URL.createObjectURL(copy.blob);
    $("download").href=link;
    $("download").download=copy.image?"private-section.png":"private-copy.pdf";
    $("download").textContent=(copy.image?s.download.replace("PDF","PNG"):s.download)+" ↓";
    show("download",true);
  }else disableLink();
}
function changed(){
  revision++;$("agree").checked=false;
  say(sample?s.exampleNote:"");controls();
}
function disposeCopy(){
  disableLink();reviewed.clear();
  if(copy?.out)release(copy.out);
  copy?.doc?.destroy().catch(()=>{});copy=null;
}
function clearPicture(){
  serial++;displayed=false;
  if(background&&background!==copy?.out)release(background);
  background=null;canvas.width=canvas.height=0;
}
function clear(){
  task?.abort();task=null;stopAI();clearPicture();disposeCopy();
  data?.doc.destroy().catch(()=>{});file=data=null;index=0;sample=false;
  first=start=null;tab="visual";mode="";
  for(const id of ["draft","extracted","range","file"])$(id).value="";
  for(const id of ["agree","reviewed","image","detail"])$(id).checked=false;
  for(const id of ["details","findings","page","proof","pageAlert","copied","included","reviews"])$(id).replaceChildren();
  $("copyText").disabled=true;
  $("allowMove").checked=false;$("allowMove").disabled=$("moveText").disabled=true;
  $("zoom").value=$("paper").dataset.zoom="1";
  revision++;say();controls();
}
function button(label,fn){
  const el=document.createElement("button");el.textContent=label;el.onclick=fn;return el;
}
function line(parent,tag,text){
  const el=document.createElement(tag);el.textContent=text;parent.append(el);return el;
}
function report(){
  const list=$("findings");list.replaceChildren();
  const chars=data.pages.reduce((a,p)=>a+p.text.length,0);
  const hits=data.pages.filter(p=>p.text).map(p=>p.n);
  for(const k of ["text",...flags]){
    const {pages,count}=k==="text"?{pages:hits,count:chars}:data.report[k];
    if(!count&&!["text","metadata","comments","attachments","links","covers","images"].includes(k))continue;
    const b=button("",()=>{
      if(task)return;
      const target=k==="text"?"text":["metadata","comments","attachments","links"].includes(k)?"info":"visual";
      const n=(tab!==target&&pages.includes(index+1)?index+1:pages.find(n=>n>index+1))||pages[0]||index+1;
      navigate(n-1,target);
      $("viewer").scrollIntoView({block:"start"});
    });
    const label=line(b,"span",k==="text"?s.characters:s[k]);
    if(pages.length)line(label,"small",s.page+" "+pages.slice(0,8).join(", ")+(pages.length>8?" …":""));
    line(b,"strong",String(count));
    b.classList.toggle("warn",count>0&&k!=="text");
    list.append(b);
  }
}
function details(){
  const div=$("details");div.replaceChildren();
  for(const [title,entries] of [[s.report,data.details],[s.page+" "+(index+1),page().details]]){
    line(div,"h3",title);
    if(!entries.length)line(div,"p","—");
    for(const [key,value] of entries){
      line(div,"small",s[key]);line(div,"pre",value).dir="auto";
    }
  }
}
function draw(temp){
  if(!background||!displayed)return;
  const w=canvas.width,h=canvas.height;
  ctx.drawImage(background,0,0);
  if(copy)return;
  const box=([x,y,a,b])=>[x*w/10000,y*h/10000,a*w/10000,b*h/10000];
  ctx.strokeStyle="#f38528";ctx.lineWidth=Math.max(2,w/300);
  for(const [x,y,a,b] of page().hits)ctx.strokeRect(x*w-3,y*h-3,a*w+6,b*h+6);
  paint(canvas,page().marks.map(rect=>({rect})));
  const crop=mode==="trim"&&temp?temp:page().crop;
  if(crop){
    const [x,y,a,b]=box(crop);
    ctx.fillStyle="rgba(25,20,20,.56)";ctx.beginPath();ctx.rect(0,0,w,h);ctx.rect(x,y,a,b);ctx.fill("evenodd");
    ctx.strokeStyle="#02827b";ctx.strokeRect(x,y,a,b);
  }
  if(mode==="mask"&&temp){ctx.fillStyle="black";ctx.fillRect(...box(temp))}
  if(first){ctx.fillStyle="#ed7339";ctx.fillRect(first[0]*w/10000-7,first[1]*h/10000-7,14,14)}
}
async function preview(){
  clearPicture();const token=serial;
  controls();const p=page();
  $("canvas").setAttribute("aria-label",copy?s.review:s.before);
  const warnings=copy?[]:flags.filter(k=>p[k]).map(k=>s[k]);
  show("pageAlert",warnings.length);$("pageAlert").textContent=warnings.join(" · ");
  if(tab==="info"){details();return}
  if(tab==="text"){
    $("extracted").value=p.text;$("extracted").placeholder=s.emptyText;
    $("extracted").setSelectionRange(0,0);$("addText").disabled=!p.text||data.blocked;
    return;
  }
  try{
    const c=copy?copy.out||await render(copy.doc,index+1,2000):
      data.blocked?(await picture(data.doc,index+1,1800)).c:await render(data.doc,index+1,1800);
    if(token!==serial){if(c!==copy?.out)release(c);return}
    background=c;canvas.width=c.width;canvas.height=c.height;displayed=true;
    draw();
    if(ctx.isContextLost?.())throw Error("failure");
    $("paper").scrollTop=$("paper").scrollLeft=0;
  }catch{if(token===serial){displayed=false;say(s.failure,true)}}
  finally{if(token===serial)controls()}
}
function navigate(i,next=tab){
  if(task||!data||i<0||i>=total())return;
  index=i;tab=copy?"visual":next;first=start=null;mode="";
  $("page").value=String(index);
  $("extracted").value="";$("details").replaceChildren();
  if(!copy)changed();
  return preview();
}
function pages(){
  $("page").replaceChildren();
  for(let i=0;i<total();i++)$("page").add(new Option((i+1)+" / "+total()+(copy?" · P"+copy.ids[i]:""),String(i)));
}
function begin(){
  task=new AbortController();revision++;controls();
  const current=task;
  return {signal:current.signal,progress:(key,n,m)=>{
    if(task===current)say(s[key]+" · "+n+" / "+m);
  }};
}
function failure(e,signal){
  if(task?.signal!==signal)return;
  task=null;revision++;$("agree").checked=false;
  const key=["invalid","encrypted","capacity","bounds","unsupported"].includes(e.message)?e.message:"failure";
  say(signal.aborted?s.cancel:s[key],!signal.aborted);controls();
}
async function scan(input,demo=false){
  if(task||copy||!loaded)return;
  const old=data;
  const {signal,progress}=begin();say(s.loading);
  try{
    const source=demo&&!input?await example():input;
    const fresh=await inspect(source,signal,progress);
    if(signal.aborted){await fresh.doc.destroy();throw Error()}
    if(old){
      fresh.pages.forEach((p,i)=>{p.crop=old.pages[i].crop;p.marks=old.pages[i].marks});
      old.doc.destroy().catch(()=>{});
    }else{
      $("range").value=fresh.pages.length===1?"1":"1-"+fresh.pages.length;
      $("detail").checked=false;$("image").checked=kind==="section";
    }
    file=source;data=fresh;sample=demo;task=null;
    report();pages();
    await navigate(old?index:0,old?tab:kind==="strip"?"info":kind==="readAI"?"text":"visual");
    if(data&&!old&&kind==="section"&&!data.blocked){mode="trim";controls()}
  }catch(e){failure(e,signal)}
}
async function run(recheck=false){
  if(task||(!recheck&&state()!=="approved")||(recheck&&(!copy||copy.image||reviewed.size)))return;
  const image=$("image").checked,ids=image?[index+1]:range();
  const old=copy;
  const {signal,progress}=begin();$("agree").checked=false;mode="";
  try{
    const result=recheck?await verifyCopy(old.blob,old.sizes,old.areas,signal,progress):
      await build(data,ids,$("detail").checked,image,signal,progress);
    if(signal.aborted){
      if(result.out)release(result.out);
      await result.doc?.destroy();throw Error();
    }
    result.ids=recheck?old.ids:ids;
    disposeCopy();copy=result;task=null;revision++;pages();
    $("proof").textContent=(copy.image?"PNG · "+copy.out.width+" × "+copy.out.height:
      [s.noText,s.noMeta,s.noNotes].join(" · "))+" · "+copy.blob.size+" B";
    say(sample?s.exampleNote:"");
    await navigate(0);if(copy)$("viewer").scrollIntoView({block:"start"});
  }catch(e){
    if(recheck&&task?.signal===signal){disposeCopy();pages()}
    failure(e,signal);
    if(recheck&&data&&!task&&!copy){index=0;await preview();say(signal.aborted?s.cancel:s.failure,true)}
  }
}
function point(e){
  const r=canvas.getBoundingClientRect();
  return [Math.round((e.clientX-r.left)*10000/r.width),Math.round((e.clientY-r.top)*10000/r.height)];
}
function cancelDraw(){
  start=first=null;draw();controls();
}
canvas.onpointerdown=e=>{
  if(!mode||!displayed||!e.isPrimary||e.button!==0||copy||task||data.blocked)return;
  canvas.setPointerCapture(e.pointerId);start=point(e);changed();
};
canvas.onpointermove=e=>{
  if(!start||!e.isPrimary)return;
  try{draw(region(first||start,point(e)))}catch{draw()}
};
canvas.onpointerup=e=>{
  if(!start||!e.isPrimary)return;
  const p=point(e),a=first||start;start=null;
  if(!first&&Math.hypot(p[0]-a[0],p[1]-a[1])<35){first=a;draw();controls();return}
  first=null;
  try{
    const rect=region(a,p);
    if(mode==="trim")page().crop=rect;
    else if(page().marks.length<100)page().marks.push(rect);
    else throw Error("capacity");
    changed();
  }catch{say(s.bounds,true);controls()}
  draw();
};
canvas.onpointercancel=cancelDraw;
document.addEventListener("keydown",e=>{if(e.key==="Escape"){mode="";cancelDraw()}});
for(const id of ["mask","trim"])$(id).onclick=()=>{mode=mode===id?"":id;cancelDraw();changed()};
$("undo").onclick=()=>{page().marks.pop();cancelDraw();changed()};
$("resetCrop").onclick=()=>{page().crop=null;cancelDraw();changed()};
$("page").onchange=()=>navigate(Number($("page").value));
$("prev").onclick=()=>navigate(index-1);
$("next").onclick=()=>navigate(index+1);
for(const id of ["visual","text","info"])$(id).onclick=()=>navigate(index,id);
$("zoom").onchange=()=>$("paper").dataset.zoom=$("zoom").value;
$("agree").onchange=()=>{revision++;controls()};
for(const id of ["range","detail","image"])$(id).oninput=changed;
$("rescan").onclick=()=>scan(file,sample);
$("back").onclick=()=>{navigate(index,"visual");$("viewer").scrollIntoView({block:"start"})};
$("cancel").onclick=()=>task?.abort();
$("prepare").onclick=()=>run();
$("edit").onclick=()=>{const n=copy.ids[index];disposeCopy();pages();navigate(n-1)};
$("reviewed").onchange=()=>{
  if(task||!copy||!displayed)return;
  if($("reviewed").checked)reviewed.add(index);else reviewed.delete(index);
  revision++;controls();
};
function draftChanged(){
  $("copied").textContent="";
  $("copyText").disabled=!$("draft").value.trim()||data?.blocked;
  $("allowMove").checked=false;$("moveText").disabled=true;
  $("allowMove").disabled=$("copyText").disabled;
}
$("allowMove").onchange=()=>{$("moveText").disabled=!$("allowMove").checked};
$("moveText").onclick=()=>{
  if(!data||data.blocked||task||tab!=="text"||!$("allowMove").checked||!$("draft").value.trim())return;
  const excerpt=$("draft").value,demo=sample;
  clear();
  document.querySelector("main").hidden=true;
  document.ondrop=e=>e.preventDefault();document.ondragover=e=>e.preventDefault();
  mountText(excerpt,demo);
  window.scrollTo(0,0);
};
$("draft").oninput=draftChanged;
$("addText").onclick=()=>{
  if(!data||data.blocked||task||tab!=="text")return;
  const field=$("extracted"),part=field.value.slice(field.selectionStart,field.selectionEnd);
  if(!part.trim()){field.focus();$("copied").textContent=s.excerpt;return}
  $("draft").value+=($("draft").value?"\n":"")+part;draftChanged();
};
$("copyText").onclick=async()=>{
  if(!data||task||tab!=="text"||data.blocked)return;
  const value=$("draft").value;
  try{await navigator.clipboard.writeText(value);if($("draft").value===value)$("copied").textContent=" ✓"}
  catch{$("draft").focus();$("draft").select();$("copied").textContent=" Ctrl+C / ⌘C"}
};
function open(files){
  if(task||data||!files.length)return;
  if(files.length!==1){say(s.one,true);return}
  scan(files[0]);
}
$("choose").onclick=()=>$("file").click();
$("file").onchange=e=>{open([...e.target.files]);e.target.value=""};
$("demo").onclick=()=>scan(null,true);
$("clear").onclick=clear;
document.ondragover=e=>{e.preventDefault();if(!data)$("drop").classList.add("over")};
document.ondragleave=e=>{if(!e.relatedTarget)$("drop").classList.remove("over")};
document.ondrop=e=>{e.preventDefault();$("drop").classList.remove("over");open([...e.dataTransfer.files])};

const job={
  status:()=>({revision,state:state(),sample,pages:data?.pages.length||0,
    selected:copy?copy.ids.slice():data?$("image").checked?[index+1]:range():[],resolution:$("detail").checked?"detail":"standard",
    format:$("image").checked?"png":"pdf",reviewed:reviewed.size}),
  report:()=>({original:data?.report??null,inspectionOnly:data?.blocked??false,
    output:copy&&!task?{verified:true,pages:total(),bytes:copy.blob.size,visualReviewRequired:true}:null}),
  start:()=>{if($("image").checked)return {error:"human_only"};run();return job.status()},
  stop:()=>{task?.abort();return {cancelRequested:true}},
  scan:()=>{scan(file,sample);return job.status()},
  verify:()=>{run(true);return job.status()},
  select:ids=>{$("range").value=ids.join(", ");$("image").checked=false;changed()},
  resolution:value=>{$("detail").checked=value==="detail";changed()}
};
function stopAI(){
  session?.stop();session=null;$("enable").checked=false;
  $("aiStatus").textContent=hostAPI()?s.off:s.fallback;
}
$("enable").onchange=async()=>{
  if(!$("enable").checked){stopAI();return}
  const current=session=enable(hostAPI(),job);
  try{await current.ready;if(session===current)$("aiStatus").textContent=s.on}
  catch{if(session===current){stopAI();$("aiStatus").textContent=s.fallback}}
};
window.addEventListener("pagehide",clear);
async function init(){
  try{
    await ready;await document.fonts.ready;
    loaded=true;clear();$("enable").disabled=!hostAPI();
    await scan(incoming);incoming=null;
  }catch{say(s.startup,true)}
}
init();
}
