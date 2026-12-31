import {ready,openPDF,render,paint,release,exportPDF,example} from "./pdf.js?v=6affa29064fbefc8";
import {validRect,onPage,repeat,choices,missing,pixels,unit} from "./model.js?v=6affa29064fbefc8";
import {hostAPI,enable} from "./assistant.js?v=6affa29064fbefc8";

const $=id=>document.getElementById(id);
const words=JSON.parse($("strings").content.textContent);
const t=(id,...args)=>words[id].replace(/\{(\d+)\}/g,(_,n)=>args[n]);
const node=(tag,text,cls)=>{
  const el=document.createElement(tag);
  if(text!==undefined)el.textContent=text;
  if(cls)el.className=cls;
  return el;
};
const sampleOnly=new URLSearchParams(location.search).get("demo")==="1";
const fields=["x","y","w","h"].map($),paper=$("paper"),groupSize=4;
let source=null,areas=[],undo=[],current=1,selected=null,serial=0,revision=1;
let stage="loading",sample=false,result=null,progress=null,running=null,tools=null;
let original=null,anchor=null,drag=null,replaceId=null,view=0,offset=0,gridReady=false;
const reviewed=new Set(),edgeWarnings=new Set();
let pendingCoordinates=false;
const total=()=>source?.sizes.length||0;
const pages=()=>Array.from({length:total()},(_,i)=>i+1);
const placements=()=>areas.reduce((sum,a)=>sum+Object.keys(a.boxes).length,0);
const here=()=>onPage(areas,current);
const active=()=>here().find(a=>a.id===selected);
const tell=(text="",kind="")=>{$("status").textContent=text;$("status").className=kind};
const focus=id=>{$(id).focus({preventScroll:true});$(id).scrollIntoView({block:"nearest"})};
const jump=id=>$(id).scrollIntoView({block:"start"});
function status(){
  return {revision,state:stage,sample,pageCount:total(),areas:areas.map(a=>({areaId:a.id,pages:Object.keys(a.boxes).map(Number)})),
    review:{pending:pages().filter(n=>!reviewed.has(n)),unmarked:pages().filter(n=>!onPage(areas,n).length),layoutMismatch:missing(areas),edgeWarnings:[...edgeWarnings]},
    progress,verification:result?{pagesChecked:total(),areasChecked:result.checked,textLayer:false,annotations:false,
      attachments:false,sourceMetadata:false,warnings:["visual_review_required","image_only"]}:null};
}
function stopTools(){
  tools?.stop();tools=null;$("optin").checked=false;
  $("support").textContent=t(hostAPI()?"off":"fallback");
}
$("optin").onchange=async()=>{
  if(!$("optin").checked){stopTools();return}
  const currentTools=tools=enable(hostAPI(),job);
  try{await currentTools.ready;if(tools===currentTools)$("support").textContent=t("on")}
  catch{if(tools===currentTools){stopTools();$("support").textContent=t("fallback")}}
};
function disposeResult(){
  $("final").checked=false;$("download").hidden=true;$("download").removeAttribute("href");
  $("report").replaceChildren();
  if(result){URL.revokeObjectURL(result.url);result.doc.destroy().catch(()=>{});result=null}
}
function clearCanvas(){
  view++;anchor=drag=replaceId=null;
  if(original)release(original);
  original=null;paper.width=paper.height=0;
}
function reset(){
  running?.abort();running=null;progress=null;
  clearCanvas();disposeResult();stopTools();
  source?.doc.destroy().catch(()=>{});source=null;
  areas=[];undo=[];selected=null;current=1;sample=false;serial=0;edgeWarnings.clear();pendingCoordinates=false;
  reviewed.clear();$("consent").checked=false;$("grid").replaceChildren();
  $("marks").replaceChildren();$("page").replaceChildren();
  $("mode").value="all";$("range").hidden=true;$("range").value=$("except").value="";
  $("numbers").open=false;$("zoom").value="1";fields.forEach(f=>f.value="");
  stage="empty";revision++;tell();layout();
}
function layout(){
  const editing=stage==="editing",finished=stage==="needs_review",review=["review","approved"].includes(stage);
  $("start").hidden=!!source;$("lead").hidden=!!source;
  $("session").hidden=!source;$("sample").hidden=!sample;
  $("clear").hidden=!source||!!running;
  $("open").disabled=sampleOnly||stage!=="empty";$("demo").disabled=stage!=="empty";
  $("work").hidden=!editing&&!finished;$("edit").hidden=!editing;
  $("inspection").hidden=!review;$("verified").hidden=!finished;
  $("tip").hidden=finished;paper.classList.toggle("output",finished);
  $("cancel").hidden=!running;
  for(let i=1;i<=3;i++){
    const step=$("s"+i);
    if(i===(editing?1:review?2:3))step.setAttribute("aria-current","step");
    else step.removeAttribute("aria-current");
  }
}
async function load(file,isSample=false){
  if(stage!=="empty"||sampleOnly&&!isSample)return;
  stage="loading";const id=++revision;layout();tell(t("loading"));
  try{
    const opened=await openPDF(isSample?await example():file);
    if(id!==revision){await opened.doc.destroy();return}
    source=opened;sample=isSample;stage="editing";revision++;
    for(const n of pages())$("page").add(new Option(n+" / "+total(),n));
    if(sample){
      selected="M"+(++serial);
      areas=[{id:selected,boxes:{1:[2040,1890,3410,435]}}];
    }
    tell();layout();await show(1);jump("session");
  }catch(e){
    if(id!==revision)return;
    stage="empty";revision++;layout();
    tell(t(["capacity","invalid","form","encrypted","signed","overlay","unsupported"].includes(e.message)?e.message:"invalid"),"error");
    focus("status");
  }
}
$("open").onclick=()=>$("picker").click();
$("picker").onchange=()=>{
  const files=[...$("picker").files];$("picker").value="";
  if(files.length===1)load(files[0]);
};
$("demo").onclick=()=>load(null,true);
$("clear").onclick=()=>{reset();focus(sampleOnly?"demo":"open")};
for(const type of ["dragover","drop"])window.addEventListener(type,e=>{
  e.preventDefault();
  if(stage!=="empty"||sampleOnly)return;
  $("drop").classList.toggle("over",type==="dragover");
  if(type==="drop"){
    if(e.dataTransfer.files.length===1)load(e.dataTransfer.files[0]);
    else tell(t("one"),"error");
  }
});
window.addEventListener("dragleave",()=>$("drop").classList.remove("over"));
window.addEventListener("pagehide",()=>{if(source||stage==="loading")reset();else stopTools()});

function syncFields(rect){
  pendingCoordinates=false;
  fields.forEach((f,i)=>f.value=rect?rect[i]/100:"");
}
for(const field of fields)field.oninput=()=>{pendingCoordinates=true};
function editControls(){
  const list=here();
  if(!active())selected=list[0]?.id||null;
  $("marks").replaceChildren();
  for(const a of list){
    const btn=node("button",a.id+(a.rect?"":" ⚠"));
    btn.setAttribute("aria-pressed",String(a.id===selected));
    btn.onclick=()=>{selected=a.id;anchor=replaceId=null;editControls();draw();$("marks").querySelector('[aria-pressed=true]').focus()};
    $("marks").append(btn);
  }
  $("count").textContent=t("count",placements(),total());
  $("undo").disabled=!undo.length;
  $("editTools").hidden=!active();
  $("apply").disabled=!active()||!original;
  $("repeatTools").disabled=!active()?.rect||total()<2||!original;
  $("review").disabled=!areas.length||!original;
  $("create").disabled=!original;
  syncFields(active()?.rect);
  updateTip();
}
function updateTip(){
  const key=anchor?"second":replaceId?"adjust":here().some(a=>!a.rect)?"mismatch":"draw";
  $("tip").textContent=t(key);$("tip").classList.toggle("active",key!=="draw");
}
async function show(n,id=null){
  clearCanvas();const token=view;
  current=n;selected=id;$("page").value=n;
  $("prev").disabled=n===1;$("next").disabled=n===total();
  $("paper").dataset.zoom=$("zoom").value;
  if(stage==="editing")editControls();
  try{
    const c=await render(result?.doc||source.doc,n,2350);
    if(token!==view){release(c);return}
    original=c;paper.width=c.width;paper.height=c.height;
    if(stage==="editing")editControls();
    draw();$("desk").scrollTo(0,0);
  }catch{
    if(token===view){
      if(result){disposeResult();stage="editing";revision++;reviewed.clear();layout();editControls()}
      tell(t("failure"),"error");
    }
  }
}
$("page").onchange=()=>show(Number($("page").value));
$("prev").onclick=()=>show(current-1);
$("next").onclick=()=>show(current+1);
$("zoom").onchange=()=>paper.dataset.zoom=$("zoom").value;

function draw(ghost){
  if(!original)return;
  const ctx=paper.getContext("2d"),w=paper.width,h=paper.height;
  ctx.drawImage(original,0,0);
  if(stage!=="editing")return;
  const boxes=here().filter(a=>a.rect&&a.id!==replaceId);
  paint(paper,boxes);
  ctx.strokeStyle="#f04b19";ctx.lineWidth=Math.max(2,w/340);
  for(const a of boxes)if(a.id===selected)ctx.strokeRect(...pixels(a.rect,w,h));
  if(ghost){
    const pos=pixels(ghost,w,h);
    ctx.fillStyle="#17171695";ctx.fillRect(...pos);ctx.strokeRect(...pos);
  }else if(anchor){
    ctx.fillStyle="#f04b19";ctx.beginPath();ctx.arc(w*anchor[0]/unit,h*anchor[1]/unit,w/110,0,2*Math.PI);ctx.fill();
  }
}
function commit(next,id){
  if(next.length>32)throw Error("capacity");
  undo.push({areas,selected,current});if(undo.length>60)undo.shift();
  areas=next;selected=id;revision++;reviewed.clear();
  $("consent").checked=false;anchor=drag=replaceId=null;
  tell();editControls();draw();
}
function put(rect,id){
  if(!validRect(rect)){tell(t("bounds"),"error");return}
  try{
    if(id){
      if(!here().some(a=>a.id===id))return;
      commit(areas.map(a=>a.id===id?{id,boxes:{...a.boxes,[current]:rect}}:a),id);
    }else{
      const newId="M"+(++serial);
      commit([...areas,{id:newId,boxes:{[current]:rect}}],newId);
    }
  }catch{tell(t("capacity"),"error")}
}
function coords(e){
  const b=paper.getBoundingClientRect();
  return [(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height].map(v=>Math.max(0,Math.min(unit,Math.round(v*unit))));
}
function rectangle(a,b){return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1])]}
paper.onpointerdown=e=>{
  if(!original||stage!=="editing"||e.button!==0||!e.isPrimary)return;
  paper.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,start:anchor||coords(e)};
};
paper.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return;
  const r=rectangle(drag.start,coords(e));draw(validRect(r)?r:null);
};
paper.onpointerup=e=>{
  if(drag?.id!==e.pointerId||stage!=="editing")return;
  const r=rectangle(drag.start,coords(e));
  if(validRect(r))put(r,replaceId);
  else{anchor=anchor?null:drag.start;updateTip();draw()}
  drag=null;
};
paper.onpointercancel=()=>{drag=null;draw()};
document.addEventListener("keydown",e=>{
  if(stage!=="editing")return;
  if(e.key==="Escape"){drag=anchor=replaceId=null;syncFields(active()?.rect);updateTip();draw();tell()}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"&&!e.target.matches("input")){
    e.preventDefault();$("undo").click();
  }
});
$("undo").onclick=()=>{
  const prev=undo.pop();areas=prev.areas;revision++;reviewed.clear();
  tell();show(prev.current,prev.selected);
};
$("redraw").onclick=()=>{anchor=null;replaceId=replaceId?null:selected;draw();updateTip();jump("work")};
$("remove").onclick=()=>{
  const rest=areas.map(a=>{
    if(a.id!==selected)return a;
    const boxes={...a.boxes};delete boxes[current];return {id:a.id,boxes};
  }).filter(a=>Object.keys(a.boxes).length);
  commit(rest,null);
};
function values(){return fields.map(f=>f.value===""?NaN:Math.round(Number(f.value)*100))}
$("apply").onclick=()=>put(values(),selected);
$("create").onclick=()=>put(values(),null);
$("mode").onchange=()=>$("range").hidden=$("mode").value!=="range";
function propose(id,from,targets){
  if(stage!=="editing"||!original||drag||anchor||replaceId||pendingCoordinates)throw Error("bounds");
  const next=repeat(areas,source.sizes,id,from,targets);
  commit(next,id);
  const mismatch=missing(areas);
  tell(mismatch.length?t("mismatch")+" "+mismatch.join(", "):t("count",placements(),total()),mismatch.length?"error":"ok");
  return status();
}
$("repeat").onclick=()=>{
  try{propose(selected,current,choices($("mode").value,$("range").value,$("except").value,total()))}
  catch(e){tell(t(["noChange","bounds"].includes(e.message)?e.message:"rangeError"),"error");focus("status")}
};

// Compare the same crop before and after each mask. Include surrounding
// context and both edges so that shifted text is visible to the reviewer.
function crop(c,rect){
  const out=node("canvas"),w=c.width,h=c.height;
  const [x,y,a,b]=rect?pixels(rect,w,h):[0,0,w,h];
  const cw=Math.min(w,Math.max(a*1.6,w*.34)),ch=Math.min(h,Math.max(b*2,cw*.24));
  const l=Math.max(0,Math.min(w-cw,x+(a-cw)/2)),top=Math.max(0,Math.min(h-ch,y+(b-ch)/2));
  const ratio=Math.min(1,850/cw,300/ch,Math.sqrt(100000/(cw*ch)));
  out.width=Math.round(cw*ratio);out.height=Math.round(ch*ratio);
  out.getContext("2d").drawImage(c,l,top,cw,ch,0,0,out.width,out.height);
  return out;
}
// A warning only. A clear edge cannot rule out a word elsewhere on the page.
function inkAtEdge(c,rect){
  const [x,y,w,h]=pixels(rect,c.width,c.height);
  for(const [l,top,a,b] of [[x-3,y,2,h],[x+w+1,y,2,h],[x,y-3,w,2],[x,y+h+1,w,2]]){
    if(l<0||top<0||l+a>c.width||top+b>c.height)continue;
    const rgba=c.getContext("2d").getImageData(l,top,a,b).data;
    let dark=0;
    for(let i=0;i<rgba.length;i+=4)if(rgba[i]+rgba[i+1]+rgba[i+2]<410)dark++;
    if(dark>=4)return true;
  }
  return false;
}
function editing(n,id){
  revision++;disposeResult();stage="editing";reviewed.clear();edgeWarnings.clear();$("consent").checked=false;
  $("grid").replaceChildren();tell();layout();show(n,id);jump("session");
}
$("back").onclick=()=>editing(current,selected);
$("revise").onclick=()=>editing(1,null);
function card(n){
  const el=node("article",undefined,"card");
  const header=node("div",undefined,"line between");
  const open=node("button",t("adjustPage"));
  open.setAttribute("aria-label",t("adjustPage")+" · "+n);
  const items=onPage(areas,n);
  open.onclick=()=>editing(n,items.find(a=>!a.rect)?.id||items[0]?.id);
  header.append(node("b",t("page")+" "+n+" / "+total()),open);
  el.append(header);return el;
}
async function inspect(start){
  clearCanvas();const token=view;
  offset=start;stage="review";revision++;gridReady=false;layout();
  $("approve").disabled=true;$("confirm").hidden=true;$("consent").checked=false;$("prepare").disabled=true;
  $("earlier").disabled=start===0;
  const end=Math.min(start+groupSize,total());
  $("progress").textContent=(start+1)+"–"+end+" / "+total();
  $("grid").replaceChildren();tell(t("loading"));jump("session");
  let blocked=false;
  try{
    for(let n=start+1;n<=end;n++){
      const c=await render(source.doc,n,1650);
      try{
        if(token!==view)return;
        const el=card(n),items=onPage(areas,n),parts=[];
        if(!items.length)el.append(node("p",t("unmarked"),"caution"),crop(c));
        for(const a of items){
          if(!a.rect){
            blocked=true;
            el.append(node("p",a.id+" · "+t("mismatch"),"caution"),crop(c));
          }else{
            const before=crop(c,a.rect);
            el.append(node("small",a.id+" · "+t("before")),before);
            if(inkAtEdge(c,a.rect)){
              edgeWarnings.add(n);el.append(node("p",t("edge"),"caution"));
            }
            const after=node("div");el.append(after);parts.push({after,rect:a.rect});
          }
        }
        paint(c,items.filter(a=>a.rect));
        for(const part of parts)part.after.append(node("small",t("after")),crop(c,part.rect));
        $("grid").append(el);
      }finally{release(c)}
    }
    tell(blocked?t("mismatch"):"",blocked?"error":"");
    gridReady=!blocked;$("approve").disabled=blocked;
  }catch{if(token===view)tell(t("failure"),"error")}
}
$("review").onclick=()=>{
  if(anchor||replaceId||drag||pendingCoordinates){tell(t("bounds"),"error");focus("status");return}
  reviewed.clear();inspect(0);
};
$("earlier").onclick=()=>inspect(Math.max(0,offset-groupSize));
$("approve").onclick=()=>{
  if(!gridReady||stage!=="review")return;
  for(let n=offset+1;n<=Math.min(offset+groupSize,total());n++)reviewed.add(n);
  revision++;
  const next=pages().find(n=>!reviewed.has(n));
  if(next){inspect(Math.floor((next-1)/groupSize)*groupSize);return}
  $("approve").disabled=true;$("confirm").hidden=false;focus("consent");
};
$("consent").onchange=()=>{
  const ok=$("consent").checked&&reviewed.size===total()&&!missing(areas).length;
  stage=ok?"approved":"review";revision++;$("prepare").disabled=!ok;
};
function cancel(){
  running?.abort();running=null;progress=null;stage="cancelled";revision++;
  layout();$("inspection").hidden=false;$("prepare").disabled=true;
  $("consent").checked=false;tell(t("cancelled"));return status();
}
$("cancel").onclick=cancel;
function start(){
  if(stage!=="approved"||reviewed.size!==total()||!$("consent").checked||missing(areas).length)
    return {error:"human_review_required"};
  const token=running=new AbortController();
  stage="running";revision++;layout();focus("cancel");
  const report=(step,n)=>{
    if(running!==token)return;
    progress={step,page:n,total:total()};tell(t(step)+" · "+n+" / "+total());
  };
  exportPDF(source,areas,token.signal,report).then(async output=>{
    if(running!==token){await output.doc.destroy();return}
    running=null;progress=null;stage="needs_review";revision++;
    result={...output,url:URL.createObjectURL(output.blob)};
    $("grid").replaceChildren();
    $("report").replaceChildren(...[t("passed",total(),result.checked),t("noText"),t("noNotes"),t("noMeta")]
      .map(s=>node("li",s)));
    $("zoom").value="1";layout();tell(t("warning"),"ok");
    await show(1);if(result)focus("final");
  }).catch(e=>{
    if(running!==token)return;
    cancel();tell(t(e.message==="capacity"?"capacity":"failure"),"error");
  });
  return status();
}
$("prepare").onclick=start;
$("final").onchange=()=>{
  const ok=stage==="needs_review"&&!!result&&$("final").checked;
  $("download").hidden=!ok;
  if(ok)$("download").href=result.url;else $("download").removeAttribute("href");
};
const job={status,repeat:propose,start,cancel};
ready.then(()=>{
  stage="empty";$("optin").disabled=!hostAPI();stopTools();tell();layout();
  if(sampleOnly)load(null,true);
}).catch(()=>tell(t("startup"),"error"));
