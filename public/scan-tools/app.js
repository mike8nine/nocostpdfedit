import {defaults,create,edit,inspectPlan,diagnostics,size} from "./model.js?v=175e7273c3747205";
import {ready,inspectFiles,merge,dispose,release,examples,renderSource,renderOutput} from "./engine.js?v=175e7273c3747205";
import {enable,hostAPI} from "./assistant.js?v=175e7273c3747205";
import {mount as fit} from "./fit.js?v=175e7273c3747205";
import {mount as batch} from "./batch.js?v=175e7273c3747205";
import {mount as privacy} from "./privacy.js?v=175e7273c3747205";

const nodes=new Map([...document.querySelectorAll("[id]")].map(el=>[el.id,el]));
const $=key=>nodes.get(key),s=JSON.parse($("strings").content.textContent);
const kind=document.body.dataset.kind,sampleOnly=new URLSearchParams(location.search).get("demo")==="1";
const sides=[0,1],labels=[s.front,s.back],targets={privacy,batch,fit};
const el=(tag,text)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;return node};
const range=n=>Array.from({length:n},(_,i)=>new Option(String(i+1),String(i)));
let options=defaults(kind),files=[[],[]],groups=null,source=[],plan=null,output=null,downloadURL;
let revision=1,state="empty",available=false,sample=false,covered=false,transferred=false;
let active=null,session=null,current=0,history=[],future=[],looked=new Set(),drag=null;
let zoom=0,zoomPage=0,copy=false,paintID=0;
const paired=()=>["two","images"].includes(options.mode);
const review=()=>["review","approved","verified","building"].includes(state);
const fileState=()=>files[0].length&&(!paired()||files[1].length)?"ready":files.flat().length?"choosing":"empty";
const status=message=>{$("status").textContent=message||""};
function report(e){
  status(s[e.message]&&Object.hasOwn(s,e.message)?s[e.message]:s.failure);
  $("status").scrollIntoView({block:"nearest"});
}
const find=id=>source.find(row=>row.id===id);
const label=row=>row?.id?(find(row.id).source?"B":"A")+find(row.id).number:row?.blank?s.blank:row?.gap?s.gap:"?";
function settings(){
  const photos=options.mode==="images";
  $("mode").value=options.mode;
  $("splitRow").hidden=options.mode!=="one";
  $("split").value=options.split||"";
  $("slot1").hidden=!paired();
  $("slots").classList.toggle("single",!paired());
  for(const i of sides){
    $("input"+i).multiple=photos;
    $("input"+i).accept=photos?"image/jpeg,image/png,.jpeg,.jpg,.png":"application/pdf,.pdf";
    $("name"+i).textContent=paired()?(i?"B · ":"A · ")+labels[i]:s[options.mode];
    $("file"+i).textContent=files[i].length?(files[i].length+" × "+(photos?"JPG / PNG":"PDF")):(photos?"JPG / PNG":s.choose);
    $("slot"+i).classList.toggle("set",!!files[i].length);
    $("reverse"+i).checked=options.reverse[i];
    $("rot"+i).value=options.rotation[i];
  }
  $("illustration").replaceChildren(...Array.from({length:6},(_,j)=>{
    const i=j%2,n=Math.floor(j/2),item=el("span",(i?"B":"A")+(options.reverse[i]?3-n:n+1));
    item.className=i?"back":"front";return item;
  }));
}
function controls(){
  const busy=!!active;
  $("clear").disabled=!available;
  $("cancel").hidden=!busy;
  $("setup").hidden=review();
  $("review").hidden=!review();
  $("demo").disabled=!available||state!=="empty";
  $("mode").disabled=busy||state!=="empty";
  for(const i of sides){
    $("slot"+i).disabled=!available||busy||sampleOnly||sample;
    $("reverse"+i).disabled=$("rot"+i).disabled=busy;
  }
  $("split").disabled=busy;
  $("start").disabled=busy||!["ready","checked"].includes(state);
  $("review").inert=busy;
  $("approve").disabled=busy||!plan||!!inspectPlan(plan).unresolved;
  $("approve").checked=["approved","verified","building"].includes(state);
  $("verify").hidden=!!output;
  $("verify").disabled=state!=="approved";
  $("output").hidden=$("download").hidden=!output;
  $("targets").querySelectorAll("button").forEach(b=>b.disabled=!output||!$("allowMove").checked);
  $("cover").textContent=covered?s.show:s.hide;
  $("cover").setAttribute("aria-pressed",String(covered));
  $("shield").hidden=!covered;
}
function closeZoom(){
  zoom++;$("zoomBox").close();release($("zoomCanvas"));
}
function dropOutput(){
  closeZoom();
  if(downloadURL)URL.revokeObjectURL(downloadURL);
  output?.doc.destroy().catch(()=>{});
  downloadURL=output=null;
  $("download").removeAttribute("href");$("passed").textContent="";
  $("allowMove").checked=false;
  $("output").querySelector("details").open=false;
}
function resetReview(){
  dropOutput();paintID++;current=0;drag=null;history=[];future=[];looked.clear();
  $("pairs").replaceChildren();$("large").querySelectorAll(".sideView").forEach(n=>n.replaceChildren());
  for(const k of ["sheet","totals","warnings","checks","omitted","zpage","zoomTitle"])$(k).replaceChildren();
}
function forget(){
  resetReview();dispose(source);source=[];groups=plan=null;
}
function stopAssistant(){
  session?.stop();session=null;$("enable").checked=false;$("aiStatus").textContent=s.off;
}
function clear(){
  active?.abort();active=null;
  stopAssistant();forget();
  sample=covered=false;files=[[],[]];options=defaults(kind);
  $("assistant").before($("inside"));
  for(const i of sides)$("input"+i).value="";
  state="empty";revision++;settings();controls();status();
}
function configure(key,value,side){
  if(active||review())return;
  if(key==="mode"){
    if(state!=="empty")return;
    options={...defaults(kind),mode:value,reverse:[false,value==="mixed"?kind==="reverseEven":defaults(kind).reverse[1]]};
    if(value!=="mixed")options.rotation=[0,0];
  }else if(key==="split")options.split=value;
  else options[key][side]=value;
  revision++;status();
  if(groups){
    try{plan=create(groups,options);state="checked";status(totals())}
    catch(e){plan=null;state="ready";report(e)}
  }
  settings();controls();
}
function choose(side,list){
  if(!available||sampleOnly||active||sample||review()||(!paired()&&side)||!list.length)return;
  if(options.mode!=="images"&&list.length!==1){status(s.oneFile);return}
  forget();files[side]=Array.from(list);state=fileState();revision++;status();settings();controls();
}
function totals(){
  const [a,b]=plan.stacks;
  return labels[0]+" × "+a.length+" + "+labels[1]+" × "+b.length+" → "+s.pages+" × "+inspectPlan(plan).pages;
}
function begin(stage){
  active=new AbortController();state=stage;revision++;controls();
  const {signal}=active;
  const progress=(key,side,n,count)=>{
    if(!signal.aborted)status((sample?s.exampleNote+" · ":"")+s[key]+(side<0?"":side?" B":" A")+(count?" "+n+" / "+count:""));
  };
  return {signal,progress};
}
function cancel(){
  if(!active)return;
  active.abort();active=null;state=state==="building"?"review":fileState();revision++;
  status(s.cancelled);controls();
}
async function check(open=false,demo=false){
  if(!available||active||!(demo?state==="empty":state==="ready"))return;
  const {signal,progress}=begin("checking");
  try{
    if(demo){
      const built=await examples(options);
      if(signal.aborted)return;
      files=built;sample=true;settings();
    }
    if(!groups){
      const rows=await inspectFiles(files,options.mode,signal,progress);
      if(signal.aborted){dispose(rows.flat());return}
      groups=rows;source=rows.flat();
    }
    plan=create(groups,options);
    active=null;state="checked";revision++;status(totals());controls();
    if(open)preview();
  }catch(e){
    if(signal.aborted)return;
    active=null;state=fileState();revision++;controls();report(e);
  }
}
function preview(){
  if(state!=="checked"||!plan)return;
  state="review";revision++;status(sample?s.exampleNote:"");controls();draw();
}
async function verify(){
  if(state!=="approved"||!$("approve").checked||active||covered)return;
  const {signal,progress}=begin("building");
  try{
    const result=await merge(plan,source,signal,progress);
    if(signal.aborted){result.doc.destroy().catch(()=>{});return}
    output=result;downloadURL=URL.createObjectURL(output.blob);
    $("download").href=downloadURL;
    const bytes=output.blob.size;
    const fileSize=bytes<1048576?Math.ceil(bytes/1024)+" KiB":(bytes/1048576).toFixed(2)+" MiB";
    $("passed").textContent=s.passed+" · "+s.pages+" × "+output.doc.numPages+" · "+fileSize;
    state="verified";status(s.passed);
  }catch(e){
    if(signal.aborted)return;
    dropOutput();state="review";report(e);
  }
  revision++;active=null;controls();
  (output?$("output"):$("status")).scrollIntoView({block:"nearest"});
}
function apply(action){
  if(active||!review()||covered)return;
  try{
    if(action==="undo"||action==="redo"){
      const undo=action==="undo",from=undo?history:future;
      if(!from.length)return;
      (undo?future:history).push(plan);plan=from.pop();
    }else{
      const changed=edit(plan,action,source);
      history.push(plan);if(history.length>50)history.shift();
      future=[];plan=changed;
      if(action.type==="move"||action.type==="swap")current=action.to;
    }
  }catch(e){report(e);return}
  current=Math.min(current,size(plan)-1);
  state="review";revision++;looked.clear();dropOutput();controls();draw();status(sample?s.exampleNote:"");
}
function thumbnail(row){
  if(!row?.id)return el("span",label(row));
  const img=find(row.id).thumb,c=el("canvas"),ctx=c.getContext("2d");
  c.width=row.turn%180?img.height:img.width;c.height=row.turn%180?img.width:img.height;
  ctx.translate(c.width/2,c.height/2);ctx.rotate(row.turn*Math.PI/180);
  ctx.drawImage(img,-img.width/2,-img.height/2);
  return c;
}
function card(row,side,at,hints){
  const n=el("span");
  n.append(thumbnail(row),el("small",label(row)+(hints?.length?" !":"")));
  if(row){
    n.draggable=true;
    n.ondragstart=e=>{drag={side,at};e.dataTransfer.effectAllowed="move";e.dataTransfer.setData("text/plain","scan")};
    n.ondragend=()=>{drag=null};
    n.ondragover=e=>{if(drag)e.preventDefault()};
    n.ondrop=e=>{
      e.preventDefault();
      if(drag&&(drag.side!==side||drag.at!==at))apply({type:"swap",...drag,other:side,to:at});
      drag=null;
    };
  }
  return n;
}
function draw(){
  const {tags,counts}=diagnostics(plan,source),facts=inspectPlan(plan);
  $("totals").textContent=totals();
  $("missing").hidden=!facts.unresolved;
  $("omitted").textContent=[...plan.excluded.map(label),facts.gaps?s.gap+" × "+facts.gaps:"",facts.blankInserted?s.blank+" × "+facts.blankInserted:""].filter(Boolean).join(" · ");
  if(facts.excluded)$("omitted").prepend(s.exclude+" · ");
  $("warnings").replaceChildren(...Object.keys(counts).filter(k=>counts[k]).map(k=>el("span",s[k]+" × "+counts[k])));
  $("sheet").replaceChildren(...range(facts.sheets));
  $("undo").disabled=!history.length;$("redo").disabled=!future.length;
  $("pairs").replaceChildren(...Array.from({length:facts.sheets},(_,i)=>{
    const b=el("button");b.append(el("b",i+1));
    for(const side of sides){
      const row=plan.stacks[side][i];
      b.append(card(row,side,i,tags.get(row?.id)));
    }
    b.setAttribute("aria-label",s.sheet+" "+(i+1)+" · "+plan.stacks.map(a=>label(a[i])).join(" / "));
    b.onclick=()=>go(i);return b;
  }));
  focusSheet();
}
function progressView(){
  $("looked").checked=looked.has(current);
  $("checks").textContent=s.reviewed+" · "+looked.size+" / "+size(plan);
  $("pairs").children[current].classList.toggle("seen",looked.has(current));
}
function go(i){
  if(!review()||active||i<0||i>=size(plan))return;
  closeZoom();current=i;revision++;focusSheet();
}
function focusSheet(){
  const n=size(plan),{tags}=diagnostics(plan,source),id=++paintID;
  $("sheet").value=current;$("prev").disabled=!current;$("next").disabled=current===n-1;
  $("swap").disabled=!plan.stacks.every(a=>a[current]);
  const list=$("pairs");
  [...list.children].forEach((b,i)=>b.setAttribute("aria-current",String(i===current)));
  const item=list.children[current];
  for(const [offset,dim,pos,limit] of [["offsetTop","offsetHeight","scrollTop","clientHeight"],["offsetLeft","offsetWidth","scrollLeft","clientWidth"]]){
    if(item[offset]<list[pos]||item[offset]+item[dim]>list[pos]+list[limit])list[pos]=item[offset];
  }
  progressView();
  let number=plan.stacks.reduce((t,a)=>t+a.slice(0,current).filter(r=>!r.gap).length,0);
  for(const side of sides){
    const stack=plan.stacks[side],row=stack[current],view=$("view"+side),actions=el("div");
    actions.className="line adjust";
    const shown=el("button");
    shown.className="paper";shown.disabled=!row?.id;
    const caption=label(row)+(row&&!row.gap?" → "+s.page+" "+(++number):"");
    shown.append(thumbnail(row));shown.setAttribute("aria-label",s.zoom+" · "+caption);
    shown.onclick=()=>openZoom(false,side);
    view.replaceChildren(el("strong",caption),shown);
    if(row?.id){
      renderSource(find(row.id),640,row.turn).then(canvas=>{
        if(id===paintID)shown.replaceChildren(canvas);else release(canvas);
      }).catch(()=>{if(id===paintID)status(s.failure)});
      for(const k of tags.get(row.id))view.append(el("small",s[k]));
    }
    const add=(type,text,to,disabled=false,title=text)=>{
      const b=el("button",text);
      b.disabled=disabled;b.dataset.action=type;b.setAttribute("aria-label",labels[side]+" · "+title);b.title=title;
      b.onclick=()=>apply({side,at:current,type,to});actions.append(b);
    };
    if(row){
      if(row.id)add("rotate","↻",null,false,s.rotate);
      add("move","↑",current-1,!current,s.up);add("move","↓",current+1,current===stack.length-1,s.down);
      add("exclude",s.exclude);
    }
    if(stack.length<n&&current<=stack.length){add("blank","+ "+s.blank);add("gap",s.gap)}
    view.append(actions);
  }
}
async function showZoom(i){
  const token=++zoom;
  zoomPage=i;$("zpage").value=i;
  $("zprev").disabled=!i;$("znext").disabled=i===$("zpage").length-1;
  if(!copy&&!plan.stacks[1-i][current]?.id)$("zprev").disabled=$("znext").disabled=true;
  const canvas=$("zoomCanvas");release(canvas);
  $("zoomTitle").textContent=copy?"PDF · "+s.page+" "+(i+1):s.sheet+" "+(current+1)+" · "+labels[i];
  const pct=parseInt($("scale").value);
  try{
    const row=plan.stacks[i]?.[current],side=Math.min(2600,14*pct);
    if(!copy&&!row?.id)return;
    const c=copy?await renderOutput(output.doc,i,side):await renderSource(find(row.id),side,row.turn);
    if(token===zoom){
      canvas.width=c.width;canvas.height=c.height;canvas.dataset.scale=pct;
      canvas.getContext("2d").drawImage(c,0,0);$("scroll").scrollTo(0,0);
    }
    release(c);
  }catch{if(token===zoom){closeZoom();status(s.failure)}}
}
function openZoom(result,i){
  copy=result;$("zpage").replaceChildren(...(result?range(output.doc.numPages):labels.map((v,j)=>new Option(v,String(j)))));
  if(!result)for(const j of sides)$("zpage").options[j].disabled=!plan.stacks[j][current]?.id;
  $("scale").value="100%";$("zoomBox").showModal();showZoom(i);
}
const job={
  status:()=>({revision,state,covered,sample,mode:options.mode,split:options.split,
    reverse:options.reverse.slice(),rotation:options.rotation.slice()}),
  summary:()=>plan?{...inspectPlan(plan),...diagnostics(plan,source).counts,
    fronts:plan.stacks[0].length,backs:plan.stacks[1].length}:null,
  progress:()=>({sheets:plan?size(plan):0,unresolved:plan?inspectPlan(plan).unresolved:0,reviewed:looked.size}),
  configure,check,preview,go,verify,cancel
};
$("enable").onchange=async()=>{
  const sessionWanted=$("enable").checked;
  stopAssistant();
  if(!sessionWanted)return;
  $("enable").checked=true;
  const next=session=enable(hostAPI(),job);
  try{await next.ready;if(session===next)$("aiStatus").textContent=s.on}
  catch{if(session===next){stopAssistant();$("aiStatus").textContent=s.fallback}}
};
$("cover").onclick=()=>{
  if(covered){$("assistant").before($("inside"));covered=false;if(review())focusSheet()}
  else{
    if(active)cancel();
    dropOutput();if(review())state="review";
    $("inside").remove();covered=true;
  }
  status(sample?s.exampleNote:"");revision++;controls();
};
$("clear").onclick=clear;
$("cancel").onclick=cancel;
$("mode").onchange=e=>configure("mode",e.target.value);
$("split").onchange=e=>configure("split",e.target.value===""?0:e.target.valueAsNumber);
$("demo").onclick=()=>check(true,true);
$("start").onclick=()=>state==="checked"?preview():check(true);
$("reset").onclick=()=>{
  if(active)return;
  resetReview();plan=create(groups,options);state="checked";revision++;settings();controls();status(totals());
};
for(const i of sides){
  $("reverse"+i).onchange=e=>configure("reverse",e.target.checked,i);
  $("rot"+i).onchange=e=>configure("rotation",Number(e.target.value),i);
  $("slot"+i).onclick=()=>$("input"+i).click();
  $("input"+i).onchange=e=>{choose(i,e.target.files);e.target.value=""};
  $("slot"+i).ondragover=e=>{e.preventDefault();e.currentTarget.classList.add("over")};
  $("slot"+i).ondragleave=e=>e.currentTarget.classList.remove("over");
  $("slot"+i).ondrop=e=>{e.preventDefault();e.currentTarget.classList.remove("over");choose(i,e.dataTransfer.files)};
  for(const type of ["reverse","rotateStack"])$(type+"Bulk"+i).onclick=()=>apply({side:i,at:0,type});
}
$("swap").onclick=()=>apply({type:"swap",side:0,at:current,other:1,to:current});
$("undo").onclick=()=>apply("undo");$("redo").onclick=()=>apply("redo");
$("sheet").onchange=e=>go(Number(e.target.value));
$("prev").onclick=()=>go(current-1);$("next").onclick=()=>go(current+1);
$("looked").onchange=e=>{if(e.target.checked)looked.add(current);else looked.delete(current);revision++;progressView()};
$("approve").onchange=e=>{
  if(active||covered||!review()||inspectPlan(plan).unresolved)return;
  dropOutput();state=e.target.checked?"approved":"review";revision++;controls();status(sample?s.exampleNote:"");
};
$("verify").onclick=verify;
$("checkCopy").onclick=()=>openZoom(true,0);
$("close").onclick=closeZoom;
$("zoomBox").oncancel=closeZoom;
$("zpage").onchange=e=>showZoom(Number(e.target.value));
$("zprev").onclick=()=>showZoom(zoomPage-1);$("znext").onclick=()=>showZoom(zoomPage+1);
$("scale").onchange=()=>showZoom(zoomPage);
$("allowMove").onchange=controls;
$("targets").onclick=e=>{
  const name=e.target.dataset.next;
  if(!Object.hasOwn(targets,name)||!output||!$("allowMove").checked||covered||active)return;
  const incoming=new File([output.blob],"double-sided.pdf",{type:"application/pdf"});
  clear();transferred=true;
  $("scanCSS").disabled=true;
  if(name==="privacy")$("privacyCSS").media=$("textCSS").media="all";
  if(name==="batch")$("batchCSS").media="all";
  document.body.replaceChildren($("view-"+name).content);
  document.body.dataset.kind="title";
  document.title=s[name+"Tool"]+" · nocostpdfedit";
  nodes.clear();window.scrollTo(0,0);targets[name](incoming);
};
window.addEventListener("pagehide",()=>{if(!transferred)clear()});
settings();controls();status(s.loading);
ready.then(()=>{
  available=true;controls();status();
  $("enable").disabled=!hostAPI();
  if(!hostAPI())$("aiStatus").textContent=s.fallback;
  if(sampleOnly)check(true,true);
}).catch(()=>status(s.startup));
