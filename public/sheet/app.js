import {ready,render} from "/batch/pdf.js?v=16504da180347b02";
import {renderToCanvas,release} from "/shots/image.js?v=16504da180347b02";
import {validRect,pixels} from "/batch/model.js?v=16504da180347b02";
import {full,routes,defaults,turn,plan,geometry} from "./model.js?v=16504da180347b02";
import {ingest,cropped,compose,build} from "./engine.js?v=16504da180347b02";
import {examples} from "./example.js?v=16504da180347b02";
import {enable,hostAPI} from "./assistant.js?v=16504da180347b02";

const $=id=>document.getElementById(id);
const s=JSON.parse($("strings").content.textContent);
const kind=document.body.dataset.kind;
const [,,rows,columns]=Object.values(routes).find(([key])=>key===kind);
const initial={...defaults,rows,columns};
const format=(str,...vals)=>str.replace(/\{(\d+)\}/g,(_,n)=>vals[n]);
const nextFrame=()=>new Promise(ok=>setTimeout(ok,0));
let items=[],revision=1,seq=0,sample=false,loaded=false;
let index=0,paintId=0,displayed=false,problem="",report=null,progress=null;
let output=null,downloadURL=null,task=null,session=null,active=null;
const reviewed=new Set();
function note(message="",error=false){
  $("status").className=error?"error":"";
  $("status").textContent=message;
}
function errorCode(e){
  const known=["signed","encrypted","unsupported","overlay","form","invalid","capacity","tooLarge","badLimit","layoutError"];
  return e?.name==="AbortError"?"cancelled":known.includes(e?.message)?e.message:e?.message==="animated"?"unsupported":"failure";
}
function options(){
  return {paper:$("paperType").value,landscape:$("landscape").value==="1",ruler:$("ruler").checked,
    ...Object.fromEntries(["rows","columns","marginMm","gapMm","widthMm"].map(k=>
      [k,k==="widthMm"&&!$(k).value&&!$(k).validity.badInput?0:$(k).valueAsNumber]))};
}
function writeOptions(o){
  $("paperType").value=o.paper;$("landscape").value=Number(o.landscape);
  $("ruler").checked=o.ruler;
  for(const k of ["rows","columns","marginMm","gapMm","widthMm"])$(k).value=k==="widthMm"&&!o[k]?"":o[k];
}
function stamp(){
  const d=new Date();
  const day=[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
  return [$("stamp").value.trim(),$("date").checked?day:""].filter(Boolean).join(" · ");
}
function limit(){
  const el=$("cap");
  if(!el.value&&el.validity.valid)return 0;
  const bytes=el.valueAsNumber*Number($("unit").value),n=Math.round(bytes);
  if(!el.validity.valid||!Number.isSafeInteger(n)||n<1||n>1e9||Math.abs(n-bytes)>.000001)throw Error("badLimit");
  return n;
}
function removePreview(){
  release($("paper").querySelector("canvas"));
  $("paper").replaceChildren();
  displayed=false;
}
function discard(){
  ++paintId;
  removePreview();
  if(downloadURL)URL.revokeObjectURL(downloadURL);
  downloadURL=null;$("download").removeAttribute("href");$("download").hidden=true;
  output?.doc.destroy().catch(()=>{});
  output=null;report=null;reviewed.clear();
  $("agree").checked=false;
}
function pageCount(){return Math.ceil(items.length/geometry(options()).per)}
function controls(){
  const busy=!!task,lock=busy||!loaded||!!active,done=!!output;
  $("settings").disabled=lock||done;
  $("settings").hidden=done;
  $("result").hidden=!done;
  $("inputs").hidden=done;
  $("clear").hidden=lock||!(items.length||session||sample||$("stamp").value||problem);
  $("empty").hidden=!!items.length;
  $("stage").hidden=!items.length;
  $("sample").hidden=!sample;
  $("demo").hidden=!!items.length;
  $("add").disabled=$("camera").disabled=lock||sample;
  $("demo").disabled=lock;
  $("consent").hidden=!items.length;
  $("agree").disabled=!!problem||!displayed;
  $("prepare").disabled=!$("agree").checked||!!problem||!displayed;
  $("cancel").hidden=!busy;
  $("heading").textContent=done?s.after:items.length?s.layout:s.drop;
  $("count").textContent=items.length?s.image+" × "+items.length:"";
  $("reviewLine").hidden=!done;
  $("reviewed").disabled=!displayed;
  $("reviewed").checked=reviewed.has(index);
  $("pages").inert=lock||done;
  let count=0;
  try{count=pageCount()}catch{}
  $("prev").disabled=lock||!index;
  $("next").disabled=lock||index+1>=count;
  $("number").textContent=count?s.page+" "+(index+1)+" / "+count:"";
  if(done){
    $("remaining").textContent=s.review+" · "+reviewed.size+" / "+count;
    if(reviewed.size===count&&displayed){
      downloadURL??=URL.createObjectURL(output.blob);
      $("download").href=downloadURL;$("download").hidden=false;
    }else{
      $("download").hidden=true;$("download").removeAttribute("href");
      if(downloadURL)URL.revokeObjectURL(downloadURL);
      downloadURL=null;
    }
  }
  for(const el of $("presets").children)el.setAttribute("aria-pressed",String(el.dataset.grid===[$("rows").value,$("columns").value].join(",")));
}
async function preview(){
  const token=++paintId;
  removePreview();
  problem="";
  if(!task)note();
  try{
    const opts=options(),layout=plan(items,opts);
    for(const box of layout.pages.flat()){
      const dim=$("pages").querySelector('[data-id="'+box.item.id+'"] .dimensions');
      if(dim)dim.textContent=[box.width,box.height].map(n=>Number(n.toFixed(2)).toLocaleString(document.documentElement.lang)).join(" × ")+" mm";
    }
    limit();
    index=Math.max(0,Math.min(index,layout.pages.length-1));
    controls();
    if(!items.length)return;
    const c=output?await render(output.doc,index+1,2900):
      (await compose(layout,index,opts,stamp(),110,null,true)).canvas;
    if(token!==paintId){release(c);return}
    c.setAttribute("aria-label",$("number").textContent);
    $("paper").replaceChildren(c);
    $("paper").scrollTo(0,0);
    displayed=true;
  }catch(e){
    if(token!==paintId)return;
    $("pages").querySelectorAll(".dimensions").forEach(el=>el.textContent="");
    problem=errorCode(e);note(s[problem],true);
  }
  controls();
}
function changed(list=false){
  revision++;discard();
  if(list)showItems();
  preview();
}
function navigate(n){
  index=n;revision++;
  preview();
}
function showItems(){
  const list=$("pages");
  list.querySelectorAll("canvas").forEach(release);
  list.replaceChildren();
  items.forEach((it,i)=>{
    const line=document.createElement("li"),pic=document.createElement("span"),name=document.createElement("div");
    line.draggable=true;line.dataset.id=it.id;
    pic.className="thumb";name.className="meta";
    try{pic.append(cropped(it,it.thumb))}catch{pic.textContent="—"}
    name.textContent=it.id+" · "+(it.turn*90)+"°";
    const dim=document.createElement("small");
    dim.className="dimensions";name.append(dim);
    if(it.masks.length){
      const label=document.createElement("small");
      label.textContent=format(s.markedBadge,it.masks.length);
      name.append(label);
    }
    const actions=document.createElement("div");
    actions.className="line actions";
    for(const [key,text,title] of [["edit",s.mark,s.mark],["up","↑",s.up],["down","↓",s.down],["rotate","↻",s.rotate],["remove","×",s.removeImage]]){
      const b=document.createElement("button");
      b.textContent=text;b.title=title;b.setAttribute("aria-label",title+" "+it.id);b.dataset.action=key;
      b.disabled=key==="up"&&!i||key==="down"&&i===items.length-1;
      b.onclick=()=>{
        if(task||output||active)return;
        if(key==="edit")return openEditor(it);
        if(key==="rotate")turn(it);
        else if(key==="remove"){items.splice(i,1);release(it.thumb);if(!items.length)sample=false}
        else return move(i,key==="up"?i-1:i+1);
        focusItem(i);changed(true);
      };
      actions.append(b);
    }
    line.ondragstart=e=>{e.dataTransfer.setData("text/plain",it.id);dragging=it};
    line.ondragend=()=>{dragging=null;line.classList.remove("over")};
    line.ondragover=e=>{if(dragging){e.preventDefault();line.classList.add("over")}};
    line.ondragleave=()=>line.classList.remove("over");
    line.ondrop=e=>{
      if(!dragging||task||output)return;
      e.stopPropagation();e.preventDefault();
      move(items.indexOf(dragging),i);dragging=null;
    };
    line.append(pic,name,actions);list.append(line);
  });
}
let dragging=null;
function focusItem(i){
  try{index=Math.floor(i/geometry(options()).per)}catch{index=0}
}
function move(from,to){
  if(from<0||to<0||to>=items.length)return;
  items.splice(to,0,items.splice(from,1)[0]);
  focusItem(to);changed(true);
}
async function loadFiles(files,demo=false){
  if(!loaded||task||active||output||sample||demo&&items.length||!demo&&!files.length)return;
  const controller=task=new AbortController();
  revision++;discard();controls();note(s.loading);
  let error;
  try{
    const added=await ingest(demo?await examples(kind):files,items,controller.signal);
    for(const it of added)it.id="I"+(++seq);
    focusItem(items.length);items.push(...added);sample=demo;
  }catch(e){error=errorCode(e)}
  finally{task=null;changed(true)}
  if(error)note(s[error],true);
}
function cancel(){
  task?.abort();revision++;
  return job.status();
}
async function run(){
  if(task||active||output||!items.length||!$("agree").checked||problem||!displayed)return;
  const controller=task=new AbortController(),signal=controller.signal;
  revision++;report=null;progress={stage:"building",page:1};controls();
  try{
    await nextFrame();
    const result=await build(items,options(),stamp(),limit(),signal,(stage,page,dpi)=>{
      progress={stage,page,dpi};note(s[stage]+" · "+page+" / "+pageCount()+" · "+dpi+" DPI");
    });
    if(signal.aborted){await result.doc.destroy();signal.throwIfAborted()}
    output=result;
    const bytes=output.blob.size;
    report={bytes,dpi:output.dpi,verified:true,underLimit:limit()?bytes<limit():null};
    $("passed").textContent=format(s.passed,pageCount(),output.checked)+" "+s.noMeta+". "+s.noText+".";
    $("size").textContent=bytes.toLocaleString(document.documentElement.lang)+" B · "+output.dpi+" DPI";
    index=0;$("zoom").value="1";$("paper").dataset.zoom="1";
    $("agree").checked=false;
  }catch(e){
    const error=signal.aborted?"cancelled":errorCode(e);
    report={error};note(s[error],true);
    $("agree").checked=false;
  }finally{
    revision++;task=progress=null;controls();
    if(output){
      await preview();
      $("drop").scrollIntoView({block:"start"});
    }
  }
}
let src=null,board=null,start=null,first=null;
const coord=["x","y","w","h"].map($);
function point(e){
  const r=board.getBoundingClientRect();
  const part=n=>Math.min(10000,Math.max(0,Math.round(n*10000)));
  return [part((e.clientX-r.left)/r.width),part((e.clientY-r.top)/r.height)];
}
function rect([a,b],[x,y]){return [Math.min(a,x),Math.min(b,y),Math.abs(x-a),Math.abs(y-b)]}
function paintEditor(draft){
  const c=board,g=c.getContext("2d");
  g.drawImage(src,0,0);
  g.fillStyle="#000";
  for(const mask of active.masks)g.fillRect(...pixels(mask,c.width,c.height,1));
  const [x,y,w,h]=pixels(active.crop,c.width,c.height);
  g.fillStyle="#121217aa";
  g.beginPath();g.rect(0,0,c.width,c.height);g.rect(x,y,w,h);g.fill("evenodd");
  g.lineWidth=Math.max(c.width,c.height)/260;g.strokeStyle="#ed4836";
  if(active.crop.some((v,i)=>v!==full[i]))g.strokeRect(x,y,w,h);
  if(draft&&validRect(draft))g.strokeRect(...pixels(draft,c.width,c.height));
  if(first)g.fillRect(first[0]*c.width/10000-5,first[1]*c.height/10000-5,10,10);
  $("undo").disabled=!active.masks.length;
  $("resetCrop").disabled=active.crop.every((v,i)=>v===full[i]);
}
function resetDraw(){
  start=first=null;
  $("tip").textContent=$("mode").value==="crop"?s.cropTip:s.draw;
  coord.forEach(el=>el.value="");
  paintEditor();
}
function addRect(box){
  const crop=$("mode").value==="crop";
  if(!validRect(box)||crop&&Math.min(box[2],box[3])<100||!crop&&active.masks.length>=32){
    $("tip").textContent=active.masks.length>=32&&!crop?s.capacity:s.bounds;
    return;
  }
  if(crop)active.crop=box;
  else active.masks.push(box);
  revision++;resetDraw();
}
async function openEditor(item){
  active=item;revision++;discard();controls();
  focusItem(items.indexOf(item));
  let raw;
  try{
    raw=(await renderToCanvas(item.blob,2000)).canvas;
    src=cropped({...item,masks:[]},raw,true);
    board=document.createElement("canvas");
    board.width=src.width;board.height=src.height;
    $("mat").replaceChildren(board);
    $("editorTitle").textContent=s.mark+" · "+item.id;
    $("mode").value="mask";
    board.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return;
      board.setPointerCapture(e.pointerId);start=point(e);
    };
    board.onpointermove=e=>{if(e.isPrimary&&(start||first))paintEditor(rect(first||start,point(e)))};
    board.onpointerup=e=>{
      if(!start||!e.isPrimary)return;
      const r=rect(first||start,point(e));
      if(!first&&Math.max(r[2],r[3])<45){
        first=start;$("tip").textContent=s.second;
      }else{first=null;addRect(r)}
      start=null;paintEditor();
    };
    board.onpointercancel=resetDraw;
    resetDraw();$("editor").showModal();
  }catch(e){active=null;changed();note(s[errorCode(e)],true)}
  finally{release(raw)}
}
$("mode").onchange=resetDraw;
$("apply").onclick=()=>addRect(coord.map(el=>el.validity.valid?Math.round(el.valueAsNumber*100):NaN));
$("undo").onclick=()=>{active.masks.pop();revision++;resetDraw()};
$("resetCrop").onclick=()=>{active.crop=full;revision++;resetDraw()};
$("done").onclick=()=>$("editor").close();
$("editor").oncancel=e=>{if(start||first){e.preventDefault();resetDraw()}};
$("editor").onclose=()=>{
  release(src);release(board);$("mat").replaceChildren();
  board=src=active=null;changed(true);
};

const job={
  status(){
    let bytes=null,pages=0;
    try{bytes=limit();pages=pageCount()}catch{}
    const state=progress?"running":task?"loading":active?"private_edit":output?"needs_review":
      $("agree").checked&&!problem&&displayed?"approved":"editing";
    return {revision,state,sample,items:items.map(({id,turn})=>({id,rotation:turn*90})),layout:options(),
      limitBytes:bytes,pages,report:{...report,progress,reviewed:reviewed.size,...(problem?{error:problem}:{})}};
  },
  layout(o){plan(items,o);writeOptions(o);$("more").open=true;index=0;changed()},
  limit(n){$("cap").value=n||"";$("unit").value="1";$("more").open=true;changed()},
  rotate(ids){
    const changedItems=items.filter(it=>ids.includes(it.id));
    const copies=items.map(it=>{const copy={...it};if(changedItems.includes(it))turn(copy);return copy});
    plan(copies,options());
    changedItems.forEach(turn);changed(true);
  },
  reorder(ids){items=ids.map(id=>items.find(it=>it.id===id));index=0;changed(true)},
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
  if(task||active)return;
  stop();items.forEach(it=>release(it.thumb));items=[];sample=false;index=0;
  writeOptions(initial);$("stamp").value=$("cap").value="";$("date").checked=false;
  $("unit").value="1000000";$("zoom").value="1";$("paper").dataset.zoom="1";
  $("more").open=$("assistant").open=false;
  changed(true);
}
$("add").onclick=()=>$("picker").click();
$("camera").onclick=()=>$("capture").click();
for(const el of [$("picker"),$("capture")])el.onchange=()=>{
  const files=Array.from(el.files);el.value="";loadFiles(files);
};
document.addEventListener("paste",e=>{
  if(e.target.closest("input,textarea")||active)return;
  const files=Array.from(e.clipboardData?.files||[]);
  if(files.length){e.preventDefault();loadFiles(files)}
});
document.ondragover=e=>{
  e.preventDefault();
  if(!dragging&&!sample&&!task&&!active&&!output)$("drop").classList.add("over");
};
document.ondragleave=e=>{if(!e.relatedTarget)$("drop").classList.remove("over")};
document.ondrop=e=>{
  e.preventDefault();$("drop").classList.remove("over");
  if(!dragging)loadFiles(Array.from(e.dataTransfer.files));
};
$("demo").onclick=()=>loadFiles([],true);
$("clear").onclick=reset;
$("prev").onclick=()=>navigate(index-1);
$("next").onclick=()=>navigate(index+1);
$("zoom").onchange=()=>$("paper").dataset.zoom=$("zoom").value;
$("agree").onchange=()=>{revision++;controls()};
$("settings").oninput=e=>{
  if(e.target.id!=="agree"){index=0;changed()}
};
$("presets").onclick=e=>{
  const button=e.target.closest("button");if(!button)return;
  [$("rows").value,$("columns").value]=button.dataset.grid.split(",");
  index=0;changed();
};
$("prepare").onclick=run;
$("cancel").onclick=cancel;
$("edit").onclick=()=>changed(true);
$("reviewed").onchange=()=>{
  if(!displayed||!output)return;
  if($("reviewed").checked)reviewed.add(index);else reviewed.delete(index);
  revision++;controls();
};
window.addEventListener("pagehide",stop);
async function init(){
  reset();
  try{
    await ready;await document.fonts.ready;
    loaded=true;controls();$("enable").disabled=!hostAPI();
    if(new URLSearchParams(location.search).get("demo")==="1")await loadFiles([],true);
  }catch{note(s.startup,true)}
}
init();
