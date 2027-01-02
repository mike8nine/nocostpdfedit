import {reassign,summary,matches,maxBytes} from "./model.js?v=c2c8d8609adc6ee7";
import {ready,picture,release,load,pair,changes,example,thumbnail} from "./engine.js?v=c2c8d8609adc6ee7";
import {label,pageLabel,highlight,report,signingPage,signedCopy} from "./output.js?v=c2c8d8609adc6ee7";
import {enable,hostAPI} from "./assistant.js?v=c2c8d8609adc6ee7";
import {mountText} from "/anonymizer/app.js?v=c2c8d8609adc6ee7";

const root=document.getElementById("compare");
const els=new Map([...root.querySelectorAll("[id]")].map(el=>[el.id,el]));
const $=id=>els.get(id),s=JSON.parse($("strings").content.textContent);
const kind=document.body.dataset.kind;
const preset={textTitle:"text",contract:"numbers",numbersTitle:"numbers",scanTitle:"visual",overlayTitle:"visual"};
const field=id=>$(id).value;
const show=(id,on)=>$(id).hidden=!on;
const say=(msg="",warn=false)=>{$("status").className=warn?"error":"";$("status").textContent=msg};
const display=(id,text)=>$(id).textContent=text;
const options=()=>({mode:field("mode"),strict:$("strict").checked,detail:$("detail").checked});
const msg=(e)=>["capacity","encrypted","unsupported","invalid","signed","form","overlay"].includes(e?.message)?s[e.message]:s.failure;
const canvases=["canvas0","canvas1"].map($);
const slots=["slot0","slot1"].map($);
const thumbs=[null,null];
function dropThumb(i){
  thumbs[i]?.abort();thumbs[i]=null;
  const slot=slots[i],canvas=slot.querySelector("canvas");
  if(canvas){release(canvas);canvas.remove()}
  slot.querySelector("svg").hidden=false;
  delete slot.dataset.pages;
}
async function previewFile(i){
  dropThumb(i);
  const file=files[i];
  if(!file)return;
  const controller=thumbs[i]=new AbortController(),slot=slots[i];
  try{
    const {image,count}=await thumbnail(file,controller.signal);
    if(thumbs[i]!==controller){release(image);return}
    slot.dataset.pages=String(count);
    slot.querySelector("svg").hidden=true;slot.prepend(image);controls();
  }catch(e){if(!controller.signal.aborted&&!task)say(msg(e),true)}
}
const actions=[...$("filters").querySelectorAll("button")];
const viewName=()=>field("view");
let files=[null,null],docs=[],pairs=[],items=[],filter="all",index=0,selected=null;
let revision=1,task=null,preview=null,cache=[],blink=null,session=null,shown=false;
let sample=false,covered=false,signing=null,drawing=null,inked=false,handed=false,online=false;
function status(){
  const state=signing?"signing":task?.name||((docs.length===2)?"review":files.every(Boolean)?"ready":files.some(Boolean)?"choosing":"empty");
  return {state,revision,covered,sample,...options(),...(state==="review"?{filter}:{})};
}
function aiStop(){
  session?.stop();session=null;$("enable").checked=false;
  display("aiStatus",hostAPI()?s.off:s.fallback);
}
function discard(id){
  const link=$(id);
  if(link.hasAttribute("href"))URL.revokeObjectURL(link.href);
  link.removeAttribute("href");link.removeAttribute("download");link.hidden=true;
}
function revoke(){
  discard("save");discard("copy");
  for(const id of ["reportOK","allowMove","signOK","inkOK"])$(id).checked=false;
}
function destroy(list){
  for(const d of list)d.doc.destroy().catch(()=>{});
}
function wipeView(){
  clearInterval(blink);blink=null;preview?.abort();preview=null;shown=false;
  for(const c of [...canvases,...cache])if(c)release(c);
  cache=[];display("draft","");$("draft").value="";$("info").replaceChildren();
}
function resetResults(){
  wipeView();revoke();destroy(docs);
  docs=[];pairs=[];items=[];selected=null;index=0;filter="all";
  for(const id of ["list","pairs","left","right","count","reviewCount","warning","current","cap0","cap1"])$(id).replaceChildren();
  for(const id of ["manual","exportBox","excerpt"])$(id).open=false;
  $("zoom").selectedIndex=0;$("opacity").value="50";$("target").selectedIndex=0;$("format").selectedIndex=0;
  $("view").value=kind==="overlayTitle"?"overlayView":"side";
  $("stage").dataset.zoom="100";
}
function controls(){
  const busy=!!task,review=docs.length===2,can=shown&&review&&!busy&&!covered;
  root.classList.toggle("active",review||!!signing);
  show("setup",!review&&!signing);show("results",review);show("signing",!!signing);
  show("assistant",!signing);show("cancel",busy);show("shield",covered);
  display("cover",covered?s.show:s.hide);$("cover").setAttribute("aria-pressed",String(covered));
  slots.forEach((b,i)=>{
    const f=files[i];
    b.disabled=busy||!online;b.classList.toggle("picked",!!f);
    const count=b.dataset.pages;
    display("file"+i,f?f.name+" · "+Math.ceil(f.size/1024)+" KiB"+(count?" · "+s.pages+" "+count:""):s.choose);
  });
  for(const id of ["mode","strict","detail"])$(id).disabled=busy;
  $("start").disabled=!online||busy||!files.every(Boolean);
  $("demo").disabled=!online||busy||files.some(Boolean);
  display("modeHint",s[options().mode+"Hint"]);
  $("reviewed").disabled=!can||!selected;
  $("reviewed").checked=!!selected?.done;
  $("pair").disabled=!can;
  $("move").disabled=!can||!$("allowMove").checked||!$("draft").value.trim()||$("draft").value.length>60000;
  $("sign").disabled=!can||!$("signOK").checked||!(+field("target")?pairs[index]?.b:pairs[index]?.a);
  $("prepare").disabled=!can||!$("reportOK").checked;
  $("makeCopy").disabled=busy||covered||!inked||!$("inkOK").checked;
  $("erase").disabled=busy||!inked;
  for(const el of $("results").querySelectorAll("button,select,input,textarea")){
    if(["reviewed","move","pair","prepare","sign","prev","next","follow"].includes(el.id))continue;
    el.disabled=busy;
  }
  $("inkOK").disabled=busy;
  if(review)navState();
}
function uncover(){
  if(covered)$("assistant").before($("inside"));
  covered=false;
}
function clear(){
  task?.controller.abort();task=null;revision++;aiStop();resetResults();
  for(const id of ["paperBase","ink"])release($(id));
  files=[null,null];signing=null;drawing=null;inked=false;sample=false;
  $("mode").value=preset[kind]||"complete";$("strict").checked=kind==="diff";
  $("detail").checked=["scanTitle","beforeSign"].includes(kind);
  $("assistant").open=false;display("signPage","");
  for(const i of [0,1]){dropThumb(i);$("input"+i).value=""}
  uncover();say();controls();
}
async function perform(name,fn){
  if(task||handed)return;
  const controller=new AbortController(),t=task={name,controller};
  const {signal}=controller;revision++;say(s.loading);controls();
  const progress=(n,total)=>{if(!signal.aborted)say(s.loading+" "+n+" / "+total)};
  try{await fn(signal,progress)}
  catch(e){if(!signal.aborted)say(msg(e),true)}
  finally{if(t===task){task=null;revision++;controls()}}
}
function cancel(){
  if(!task)return;
  task.controller.abort();task=null;revision++;say(s.cancelled);controls();
}
function run(repair=null){
  if(!online||task||!files.every(Boolean)||(!repair&&docs.length))return;
  dropThumb(0);dropThumb(1);
  return perform("running",async(signal,progress)=>{
    const opts=options(),work=repair?docs:[],source=files.slice();
    let keep=false;
    try{
      if(!repair)for(const f of source){
        work.push(await load(f,opts,signal,progress));signal.throwIfAborted();
      }
      const aligned=repair||await pair(work,signal);
      const edits=await changes(work,aligned,opts,signal,progress);
      signal.throwIfAborted();
      docs=work;keep=true;pairs=aligned;items=edits;filter="all";
      const at=repair?pairs.findIndex(p=>p.a===+field("left")&&p.b===+field("right")):-1;
      const set=(el,arr)=>el.replaceChildren(...arr.map((v,i)=>new Option(v,String(i))));
      set($("pairs"),pairs.map(pageLabel));
      for(const [i,id] of ["left","right"].entries())set($(id),["—",...docs[i].pages.map((_,n)=>String(n+1))]);
      say(sample?s.exampleNote:"");
      choose(at>=0?items.find(it=>it.index===at):items[0],Math.max(at,0));
      if(!covered)root.scrollIntoView({block:"start"});
    }finally{if(!keep&&!repair)destroy(work)}
  });
}
function upload(i,file){
  if(!file||task||docs.length||signing||handed||covered)return;
  dropThumb(i);files[i]=null;sample=false;revision++;
  if(!file.size||file.size>maxBytes)say(s.capacity,true);
  else if(!/\.pdf$/i.test(file.name)&&file.type!=="application/pdf")say(s.invalid,true);
  else{files[i]=file;say();previewFile(i)}
  controls();
}
slots.forEach((b,i)=>{
  const input=$("input"+i);
  b.onclick=()=>input.click();
  input.onchange=()=>{upload(i,input.files[0]);input.value=""};
  b.ondragover=e=>{e.preventDefault();b.classList.add("over")};
  b.ondragleave=()=>b.classList.remove("over");
  b.ondrop=e=>{
    e.preventDefault();b.classList.remove("over");
    if(e.dataTransfer.files.length!==1){say(s.one,true);return}
    upload(i,e.dataTransfer.files[0]);
  };
});
document.ondrop=document.ondragover=e=>e.preventDefault();
$("demo").onclick=async()=>{
  if(files.some(Boolean)||task||covered)return;
  await perform("loading",async signal=>{
    const f=await Promise.all([example(false),example(true)]);signal.throwIfAborted();
    files=f;sample=true;
  });
  if(sample&&!task)await run();
};
$("start").onclick=()=>run();$("pair").onclick=()=>{
  const a=+field("left"),b=+field("right");
  try{run(reassign(pairs,a,b))}catch{say(s.invalid,true)}
};
$("reset").onclick=()=>{resetResults();revision++;say();controls();previewFile(0);previewFile(1)};
$("clear").onclick=clear;$("cancel").onclick=cancel;
for(const id of ["mode","detail","strict"])$(id).onchange=()=>{revision++;controls()};
function list(){return items.filter(item=>matches(item,filter))}
function navState(){
  const all=list(),i=all.indexOf(selected);
  display("current",(i+1)+" / "+all.length);
  $("prev").disabled=!!task||i<=0;
  $("next").disabled=$("follow").disabled=!!task||i>=all.length-1;
}
function updateList(){
  const data=summary(items),visible=list();
  display("count",s.total+" · "+data.total);
  display("reviewCount",s.reviewed+" · "+data.reviewed+" / "+items.length);
  $("warning").className="hint"+(data.uncertain?" attention":"");
  display("warning",s[options().mode+"Hint"]+" "+(data.uncertain?s.uncertain+" · "+data.uncertain+". ":"")+s.caution+" "+s.limits);
  for(const b of actions){
    const k=b.dataset.filter;
    b.setAttribute("aria-pressed",String(k===filter));
    b.textContent=k==="all"?s.every+" "+data.total:s[k]+" "+data[k];
  }
  const panel=$("list");
  panel.replaceChildren();
  let active;
  for(const [i,e] of visible.entries()){
    const btn=document.createElement("button"),small=document.createElement("small");
    small.textContent=s.page+" "+pageLabel(pairs[e.index]);
    btn.textContent=(e.done?"✓ ":"")+(i+1)+" · "+label(e,s);
    btn.append(small);
    btn.onclick=()=>choose(e);
    btn.setAttribute("aria-current",String(e===selected));
    if(e===selected)active=btn;
    panel.append(btn);
  }
  if(active)panel.scrollTop=active.offsetTop-panel.offsetTop-45;
  if(!visible.length)panel.textContent=s.zero;
}
function details(){
  const p=pairs[index],e=selected;
  $("pairs").value=String(index);$("left").value=String(p.a);$("right").value=String(p.b);
  const info=$("info");info.replaceChildren();
  if(!e)info.textContent=s.zero;
  else if(e.type==="text"){
    const del=document.createElement("del"),ins=document.createElement("ins");
    const visible=t=>!t?"—":!t.trim()?t.replaceAll(" ","·").replaceAll("\n","↵").replaceAll("\t","⇥"):t;
    del.textContent=visible(e.old);ins.textContent=visible(e.next);del.dir=ins.dir="auto";
    info.append(del," → ",ins);
    $("draft").value=s.before+"\n"+e.oldContext+"\n\n"+s.revised+"\n"+e.newContext;
  }else info.textContent=label(e,s)+(e.reason?" · "+e.reason.map(k=>s[k]).join(" · "):"");
  show("excerpt",e?.type==="text");
  $("excerpt").open=false;
  updateList();controls();
}
function choose(item,at=0){
  revision++;wipeView();revoke();selected=item||null;index=item?.index??at;
  details();if(!covered)render();
}
function navigate(direction){
  if(task||!docs.length)return false;
  const arr=list(),i=arr.indexOf(selected),n=direction==="first"?0:i+(direction==="next"?1:-1);
  if(!arr[n])return false;
  choose(arr[n]);return true;
}
function setFilter(k){
  if(task||!docs.length)return;
  filter=k;choose(list()[0],index);
}
for(const btn of actions)btn.onclick=()=>setFilter(btn.dataset.filter);
$("prev").onclick=()=>navigate("previous");
$("next").onclick=$("follow").onclick=()=>navigate("next");
$("pairs").onchange=()=>{
  const at=+field("pairs");filter="all";choose(items.find(it=>it.index===at),at);
};
$("reviewed").onchange=()=>{
  if(!shown||!selected||covered||task)return;
  selected.done=$("reviewed").checked;revision++;revoke();
  if(filter==="pending")choose(list()[0],index);
  else{updateList();controls()}
};
window.addEventListener("keydown",ev=>{
  if(!docs.length||task||covered||ev.altKey||ev.ctrlKey||ev.metaKey||/INPUT|SELECT|TEXTAREA/.test(ev.target.tagName))return;
  if(["j","k"].includes(ev.key)){ev.preventDefault();navigate(ev.key==="j"?"next":"previous")}
});
function paint(){
  clearInterval(blink);blink=null;
  if(!shown||covered)return;
  const p=pairs[index],e=selected;
  const mode=!p.a||!p.b?"side":viewName();
  $("stage").dataset.view=mode;
  $("stage").dataset.zoom=parseInt(field("zoom"),10);
  const title=[s.before+" · "+(p.a||"—"),s.revised+" · "+(p.b||"—")];
  const draw=(dest,i)=>{
    const c=canvases[dest],src=cache[i];
    show("canvas"+dest,!!src);display("cap"+dest,title[i]);if(!src)return;
    c.width=src.width;c.height=src.height;
    c.getContext("2d").drawImage(src,0,0);
    if(e)highlight(c,e.boxes[i],i);
  };
  show("mix",mode==="overlayView");
  if(mode==="side"){draw(0,0);draw(1,1)}
  if(mode==="original"||mode==="revised")draw(0,Number(mode==="revised"));
  if(mode==="blink"){
    let side=0;draw(0,side);
    blink=setInterval(()=>{if(!document.hidden)draw(0,side^=1)},900);
  }
  if(mode==="overlayView"){
    const c=canvases[0];
    c.hidden=false;
    c.width=Math.max(...cache.map(o=>o.width));c.height=Math.max(...cache.map(o=>o.height));
    const g=c.getContext("2d");
    g.drawImage(cache[0],0,0);g.globalAlpha=Number(field("opacity"))/100;
    g.drawImage(cache[1],0,0);g.globalAlpha=1;
    display("cap0",title.join(" / "));
  }
}
function center(){
  for(const [i,id] of ["pan0","pan1"].entries()){
    const pan=$(id),boxes=selected?.boxes,rect=boxes?.[i][0]||boxes?.[1-i][0];
    pan.scrollTop=rect?pan.scrollHeight*(rect[1]+rect[3])/2-pan.clientHeight/2:0;
    pan.scrollLeft=rect?pan.scrollWidth*(rect[0]+rect[2])/2-pan.clientWidth/2:0;
  }
}
async function render(){
  const local=preview=new AbortController(),{signal}=local;
  const work=[],p=pairs[index];
  try{
    for(const [i,n] of [p.a,p.b].entries()){
      const f=docs[i];
      work.push(n?await picture(f.doc,n,options().detail?2200:1550,signal):null);
      signal.throwIfAborted();
      if(n)(await f.doc.getPage(n)).cleanup();
      signal.throwIfAborted();
    }
    cache=work;shown=true;paint();controls();center();
  }catch(e){
    for(const c of work)if(c)release(c);
    if(!signal.aborted){shown=false;say(msg(e),true);controls()}
  }
}
for(const [i,id] of ["pan0","pan1"].entries()){
  const source=$(id),dest=$("pan"+(1-i));
  source.onscroll=()=>{
    if(!shown||covered||viewName()!=="side")return;
    for(const [axis,key] of [["Height","scrollTop"],["Width","scrollLeft"]]){
      const range=source["scroll"+axis]-source["client"+axis];
      const other=dest["scroll"+axis]-dest["client"+axis];
      if(range&&other){
        const next=source[key]/range*other;
        if(Math.abs(dest[key]-next)>1)dest[key]=next;
      }
    }
  };
}
$("zoom").onchange=$("view").onchange=()=>{paint();center()};
$("opacity").oninput=paint;
$("cover").onclick=()=>{
  if(covered){
    uncover();
    if(docs.length){details();render()}
  }else{
    if(task&&task.name!=="running")cancel();
    revoke();drawing=null;window.getSelection()?.removeAllRanges();
    if(docs.length)wipeView();
    covered=true;$("inside").remove();
  }
  revision++;say();controls();
};
function setOutput(id,blob,name){
  discard(id);$(id).href=URL.createObjectURL(blob);$(id).download=name;show(id,true);
}
$("format").onchange=()=>{revoke();controls()};
$("reportOK").onchange=()=>{discard("save");controls()};
$("prepare").onclick=()=>{
  if(!shown||covered||!$("reportOK").checked||task)return;
  const format=field("format");
  discard("save");
  perform("exporting",async(signal,progress)=>{
    const output=await report({docs,pairs,items,options:options(),s,format,current:index,signal,progress});
    signal.throwIfAborted();
    setOutput("save",output,"comparison."+(output.type==="application/pdf"?"pdf":format==="md"?"md":"txt"));
    say(s.passed);
  });
};
$("draft").oninput=()=>{$("allowMove").checked=false;controls()};
$("allowMove").onchange=controls;
$("move").onclick=()=>{
  if(!shown||covered||task||selected?.type!=="text"||$("move").disabled)return;
  const excerpt=$("draft").value,fictional=sample;
  clear();handed=true;root.hidden=true;
  const guide=document.querySelector("nav .line a");
  guide.href=guide.href.replace("compare-pdf","anonymize-text");
  mountText(excerpt,fictional);window.scrollTo(0,0);
};
$("target").onchange=()=>{$("signOK").checked=false;controls()};
$("signOK").onchange=controls;
$("sign").onclick=()=>{
  if(!shown||covered||task||$("sign").disabled)return;
  const i=+field("target"),file=files[i],n=i?pairs[index].b:pairs[index].a;
  perform("opening",async signal=>{
    const c=await signingPage(file,n,signal);
    signal.throwIfAborted();
    aiStop();resetResults();files=[null,null];signing={file,n};
    for(const id of ["paperBase","ink"]){$(id).width=c.width;$(id).height=c.height}
    $("paperBase").getContext("2d").drawImage(c,0,0);release(c);
    display("signPage",(i?s.revised:s.before)+" · "+s.page+" "+n);
    say(sample?s.exampleNote:"");window.scrollTo(0,0);
  });
};
const ink=$("ink"),pen=ink.getContext("2d");
function point(e){
  const r=ink.getBoundingClientRect();
  return [(e.clientX-r.left)*ink.width/r.width,(e.clientY-r.top)*ink.height/r.height];
}
ink.onpointerdown=e=>{
  if(!signing||covered||task||!e.isPrimary||e.button!==0)return;
  ink.setPointerCapture(e.pointerId);drawing=e.pointerId;revoke();controls();
  pen.beginPath();pen.moveTo(...point(e));pen.lineWidth=ink.width/430;pen.strokeStyle="#173470";pen.lineCap="round";
};
ink.onpointermove=e=>{
  if(drawing!==e.pointerId||task)return;
  pen.lineTo(...point(e));pen.stroke();inked=true;controls();
};
ink.onpointerup=ink.onlostpointercapture=ink.onpointercancel=()=>{drawing=null};
$("erase").onclick=()=>{ink.width=ink.width;drawing=null;inked=false;revoke();controls()};
$("inkOK").onchange=()=>{discard("copy");controls()};
$("makeCopy").onclick=()=>{
  if(!signing||!inked||drawing!==null||covered||!$("inkOK").checked||task)return;
  discard("copy");
  perform("exporting",async signal=>{
    const result=await signedCopy(signing.file,signing.n,ink,signal);signal.throwIfAborted();
    setOutput("copy",result,"signed-copy.pdf");say(s.passed);
  });
};
const job={
  status,run,cancel,navigate,filter:setFilter,summary:()=>summary(items),
  pairing:()=>({
    originalPages:docs[0].pages.length,revisedPages:docs[1].pages.length,
    paired:pairs.filter(p=>p.a&&p.b).length,added:pairs.filter(p=>!p.a).length,removed:pairs.filter(p=>!p.b).length,
    moved:pairs.filter(p=>p.moved).length,uncertain:pairs.filter(p=>p.uncertain).length
  }),
  configure:values=>{
    for(const [key,value] of Object.entries(values)){
      if(key==="mode")$("mode").value=value;else $(key).checked=value;
    }
    revision++;controls();
  }
};
$("enable").onchange=async()=>{
  if(!$("enable").checked){aiStop();return}
  const current=session=enable(hostAPI(),job);
  try{await current.ready;if(session===current)display("aiStatus",s.on)}
  catch{if(session===current){aiStop();display("aiStatus",s.fallback)}}
};
window.addEventListener("pagehide",clear);
$("enable").disabled=!hostAPI();clear();
ready.then(()=>{
  online=true;controls();
  if(new URLSearchParams(location.search).get("demo")==="1")$("demo").click();
}).catch(()=>say(s.startup,true));
