import {MAX_IMAGES,MAX_AREAS,validPixelRect,validCrop,compatibleDimensions,marksOnImage,resolveImageGeometry,unresolvedMismatches,repeatMask,repeatCrop} from "./model.js?v=cb737dc470867f38";
import {openImage,renderToCanvas,paintMasks,edgeActivity,exportScreenshots,release} from "./image.js?v=cb737dc470867f38";
import {exampleScreenshots,DEMO_INITIAL_MASK} from "./example.js?v=cb737dc470867f38";
import {hostAPI,enable} from "./assistant.js?v=cb737dc470867f38";

const $=id=>document.getElementById(id);
const words=JSON.parse($("strings").content.textContent);
const t=(id,...args)=>(words[id]||id).replace(/\{(\d+)\}/g,(_,n)=>args[n]);
const node=(tag,text,cls)=>{
  const el=document.createElement(tag);
  if(text!==undefined)el.textContent=text;
  if(cls)el.className=cls;
  return el;
};
const formatSize=b=>b<1024?b+" B":b<1048576?(b/1024).toFixed(1)+" KB":(b/1048576).toFixed(2)+" MB";
const sampleOnly=new URLSearchParams(location.search).get("demo")==="1";
const maskFields=["x","y","w","h"].map($),cropFields=["cx","cy","cw","ch"].map($),paper=$("paper"),groupSize=4;

let images=[],problems=[],areas=[],undo=[],currentId=null,selected=null;
let imgSerial=0,areaSerial=0,inputSerial=0,revision=1,session=0;
let stage="empty",sample=false,result=null,progress=null,running=null,tools=null,loading=false;
let original=null,origScale=1,anchor=null,drag=null,replaceId=null,mode="mask",view=0,offset=0,gridReady=false;
let pendingCoords=false,pendingCrop=false;
const reviewed=new Set(),edgeWarnings=new Set(),selectedTargets=new Set(),allThumbs=new Set();

const byId=id=>images.find(img=>img.id===id)||null;
const includedImages=()=>images.filter(img=>!img.skipped);
const skippedImages=()=>images.filter(img=>img.skipped);
const currentImg=()=>byId(currentId);
const here=()=>currentId?marksOnImage(areas,currentId):[];
const active=()=>here().find(a=>a.id===selected)||null;
const placements=()=>images.reduce((sum,img)=>sum+(img.skipped?0:resolveImageGeometry(img,areas).activeMasks.length),0);
const tell=(text="",kind="")=>{$("status").textContent=text;$("status").className=kind};
const focus=id=>{$(id).focus({preventScroll:true});$(id).scrollIntoView({block:"nearest"})};
const jump=id=>$(id).scrollIntoView({block:"start"});

function status(){
  const inc=includedImages();
  return {
    revision,
    state:stage,
    sample,
    imageCount:images.length,
    images:images.map(img=>{
      const geo=resolveImageGeometry(img,areas);
      return {
        imageId:img.id,
        width:img.width,
        height:img.height,
        outWidth:geo.outWidth,
        outHeight:geo.outHeight,
        cropped:geo.cropped,
        skipped:img.skipped,
        marks:marksOnImage(areas,img.id).map(m=>m.id)
      };
    }),
    areas:areas.map(a=>({areaId:a.id,images:Object.keys(a.boxes)})),
    review:{
      pending:inc.map(i=>i.id).filter(id=>!reviewed.has(id)),
      unmarked:inc.filter(img=>!resolveImageGeometry(img,areas).activeMasks.length&&!resolveImageGeometry(img,areas).unresolved.length).map(i=>i.id),
      skipped:skippedImages().map(i=>i.id),
      dimensionMismatch:unresolvedMismatches(areas,images),
      edgeWarnings:[...edgeWarnings]
    },
    warnings:problems.map(p=>p.reason),
    progress,
    verification:result?{
      imagesChecked:result.imagesChecked,
      areasChecked:result.areasChecked,
      metadataStripped:true,
      pixelsVerified:true,
      warnings:["visual_review_required"]
    }:null
  };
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

function revokeDownloads(){
  if(!result)return;
  if(result.zipUrl)URL.revokeObjectURL(result.zipUrl);
  result.zipUrl=null;
  for(const item of result.outputs){
    if(item.url)URL.revokeObjectURL(item.url);
    item.url=null;
  }
}
function disposeResult(){
  closeFullModal();
  $("final").checked=false;
  $("downloadZip").hidden=true;$("downloadZip").removeAttribute("href");
  $("downloads").hidden=true;$("downloads").replaceChildren();
  $("report").replaceChildren();
  if(result){
    revokeDownloads();
    for(const item of result.outputs)release(item.thumb);
    result=null;
  }
}
function clearCanvas(){
  view++;anchor=drag=replaceId=null;
  if(original)release(original);
  original=null;paper.width=paper.height=0;
}
function reset(){
  session++;
  closeFullModal();
  running?.abort();running=null;progress=null;loading=false;
  clearCanvas();disposeResult();stopTools();
  for(const c of allThumbs)release(c);
  allThumbs.clear();
  images=[];problems=[];areas=[];undo=[];currentId=null;selected=null;
  imgSerial=0;areaSerial=0;inputSerial=0;sample=false;setMode("mask");
  reviewed.clear();edgeWarnings.clear();selectedTargets.clear();
  pendingCoords=pendingCrop=false;
  $("consent").checked=false;$("grid").replaceChildren();$("issues").replaceChildren();
  $("strip").replaceChildren();$("marks").replaceChildren();$("targets").replaceChildren();
  $("imageSelect").replaceChildren();$("numbers").open=false;$("cropPanel").open=false;
  $("zoom").value="1";maskFields.forEach(f=>f.value="");cropFields.forEach(f=>f.value="");
  stage="empty";revision++;tell();layout();
}

function layout(){
  const editing=stage==="editing",finished=stage==="needs_review",review=["review","approved"].includes(stage);
  const hasSession=images.length>0;
  $("start").hidden=hasSession;$("lead").hidden=hasSession;
  $("session").hidden=!hasSession;$("sample").hidden=!sample;
  $("clear").hidden=(!hasSession&&!problems.length&&!loading)||!!running;
  $("open").disabled=sampleOnly||loading||hasSession;$("demo").disabled=loading||hasSession||!!problems.length;
  $("addMore").hidden=sampleOnly||sample||!editing;
  $("work").hidden=!editing&&!finished;$("edit").hidden=!editing;
  $("toolMode").hidden=!editing;
  $("inspection").hidden=!review;$("verified").hidden=!finished;
  $("tip").hidden=finished;paper.classList.toggle("output",finished);
  $("cancel").hidden=!running;
  for(let i=1;i<=3;i++){
    const step=$("s"+i);
    if(i===(editing?1:review?2:3))step.setAttribute("aria-current","step");
    else step.removeAttribute("aria-current");
  }
}

function renderIssues(){
  const box=$("issues");box.replaceChildren();
  for(const p of problems){
    const row=node("div",undefined,"issue-row");
    row.append(node("span",p.label+" · "+t(p.reason)));
    const dismiss=node("button",t("dismiss"));dismiss.type="button";
    dismiss.onclick=()=>{
      problems=problems.filter(x=>x.id!==p.id);
      revision++;renderIssues();if(stage==="editing")syncActions();layout();
      if(!problems.length)tell();
    };
    row.append(dismiss);box.append(row);
  }
}

function renderStrip(){
  const strip=$("strip");strip.replaceChildren();
  const outputs=stage==="needs_review"?result?.outputs:null;
  const list=outputs?outputs.map(o=>byId(o.imageId)):images;
  list.forEach((img,idx)=>{
    const geo=resolveImageGeometry(img,areas);
    const card=node("div",undefined,"shot-card"+(img.id===currentId?" active":"")+(img.skipped?" skipped":"")+(geo.unresolved.length?" mismatch":""));
    card.setAttribute("role","listitem");
    const pick=node("button",undefined,"shot-pick");pick.type="button";
    if(img.id===currentId)pick.setAttribute("aria-current","true");
    const thumbBox=node("div",undefined,"shot-thumb");
    thumbBox.append(outputs?outputs[idx].thumb:img.thumb);
    const meta=node("div",undefined,"shot-meta");
    const dims=geo.cropped?img.width+"×"+img.height+" → "+geo.outWidth+"×"+geo.outHeight:img.width+"×"+img.height;
    meta.append(node("b",img.id+" · "+dims));
    let badgeText=t("unmarkedShort"),badgeCls="shot-badge";
    if(img.skipped){badgeText=t("skippedBadge")}
    else if(geo.unresolved.length){badgeText=t("mismatchShort");badgeCls+=" warn"}
    else if(geo.activeMasks.length){badgeText=t("markedBadge",geo.activeMasks.length);badgeCls+=" ok"}
    meta.append(node("span",badgeText,badgeCls));
    pick.append(thumbBox,meta);
    pick.disabled=stage!=="editing"&&stage!=="needs_review";
    pick.onclick=()=>{
      if(stage==="needs_review"){
        const outIdx=result.outputs.findIndex(o=>o.imageId===img.id);
        if(outIdx>=0)showOutput(outIdx);
      }else if(stage==="editing"){
        showImage(img.id);
      }
    };
    card.append(pick);
    if(stage==="editing"){
      const acts=node("div",undefined,"shot-acts");
      const left=node("button","←");left.type="button";left.disabled=idx===0;left.setAttribute("aria-label",t("moveEarlier")+" "+img.id);
      left.onclick=()=>reorderImage(idx,idx-1);
      const right=node("button","→");right.type="button";right.disabled=idx===images.length-1;right.setAttribute("aria-label",t("moveLater")+" "+img.id);
      right.onclick=()=>reorderImage(idx,idx+1);
      const rem=node("button","×","remove");rem.type="button";rem.setAttribute("aria-label",t("removeImage")+" "+img.id);
      rem.onclick=()=>removeImage(img.id);
      acts.append(left,right,rem);card.append(acts);
    }
    strip.append(card);
  });
}

function syncSelect(){
  const sel=$("imageSelect");sel.replaceChildren();
  if(stage==="needs_review"&&result){
    result.outputs.forEach((o,i)=>sel.add(new Option((i+1)+" / "+result.outputs.length+" · "+o.imageId+" ("+o.filename+")",String(i))));
  }else{
    images.forEach((img,i)=>sel.add(new Option((i+1)+" / "+images.length+" · "+img.id+" ("+img.width+"×"+img.height+")",img.id)));
    if(currentId)sel.value=currentId;
    const idx=images.findIndex(i=>i.id===currentId);
    $("prev").disabled=idx<=0;$("next").disabled=idx<0||idx>=images.length-1;
  }
}

async function addFiles(fileList,isSample=false){
  if(loading||running)return;
  if(!isSample&&(sampleOnly||sample))return;
  if(isSample&&(images.length||problems.length))return;
  if(stage!=="empty"&&stage!=="editing")return;
  if(stage==="editing"&&(pendingCrop||pendingCoords||replaceId||anchor||drag)){
    tell(t("bounds"),"error");focus("status");return;
  }
  const token=++session,previousCount=images.length;
  loading=true;if(isSample)sample=true;
  disposeResult();
  const prevStage=stage;stage="loading";revision++;layout();tell(t("loading"));
  try{
    const incoming=isSample?await exampleScreenshots():Array.from(fileList||[]);
    if(token!==session)return;
    if(!incoming.length){stage=images.length?"editing":"empty";loading=false;layout();tell();return}
    for(const file of incoming){
      const input=++inputSerial;
      if(images.length>=MAX_IMAGES){
        problems.push({id:input,label:t("inputItem",input),reason:"tooMany"});
        continue;
      }
      try{
        const loaded=await openImage(file);
        if(token!==session){release(loaded.thumb);return}
        loaded.id="S"+(++imgSerial);
        allThumbs.add(loaded.thumb);
        images.push(loaded);
      }catch(e){
        if(token!==session)return;
        const reason=["animated","unsupported","capacity","invalid"].includes(e.message)?e.message:"invalid";
        problems.push({id:input,label:t("inputItem",input),reason});
      }
    }
    // Undoing a previous edit must never discard files imported later.
    // Drop the oldest history through the last snapshot that cannot fit.
    const added=images.slice(previousCount);
    if(added.length){
      for(let i=undo.length-1;i>=0;i--){
        if(undo[i].images.length+added.length>MAX_IMAGES){undo.splice(0,i+1);break}
        undo[i].images.push(...added);
      }
      pruneThumbs();
    }
    if(isSample&&images.length){
      selected="M"+(++areaSerial);
      areas=[{id:selected,boxes:{[images[0].id]:DEMO_INITIAL_MASK.slice()}}];
    }
    loading=false;
    if(images.length){
      stage="editing";revision++;reviewed.clear();$("consent").checked=false;
      renderIssues();syncSelect();layout();
      await showImage(currentId||images[0].id,selected);
      if(token!==session)return;
      if(original)tell();
      jump("session");
    }else{
      stage=prevStage==="editing"?"editing":"empty";
      sample=false;revision++;renderIssues();layout();
      tell(t(problems[0]?.reason||"invalid"),"error");focus("status");
    }
  }catch{
    if(token!==session)return;
    loading=false;stage=images.length?"editing":"empty";if(!images.length)sample=false;
    revision++;renderIssues();layout();tell(t("failure"),"error");
  }
}

$("open").onclick=()=>$("picker").click();
$("addMore").onclick=()=>$("picker").click();
$("picker").onchange=()=>{
  const files=[...$("picker").files];$("picker").value="";
  if(files.length)addFiles(files);
};
$("demo").onclick=()=>addFiles([],true);
$("clear").onclick=()=>{reset();focus(sampleOnly?"demo":"open")};

for(const type of ["dragover","drop"])window.addEventListener(type,e=>{
  e.preventDefault();
  if((stage!=="empty"&&stage!=="editing")||sampleOnly||sample||loading)return;
  if(stage==="empty")$("drop").classList.toggle("over",type==="dragover");
  if(type==="drop"&&e.dataTransfer?.files?.length)addFiles(e.dataTransfer.files);
});
window.addEventListener("dragleave",()=>$("drop").classList.remove("over"));

// Deliberate paste only; never polls the Clipboard API.
window.addEventListener("paste",e=>{
  if((stage!=="empty"&&stage!=="editing")||sampleOnly||sample||loading)return;
  if(e.target?.matches?.("input,textarea"))return;
  const files=[];
  if(e.clipboardData?.files?.length)files.push(...e.clipboardData.files);
  else if(e.clipboardData?.items){
    for(const item of e.clipboardData.items){
      if(item.kind==="file"){const f=item.getAsFile();if(f)files.push(f)}
    }
  }
  if(files.length){e.preventDefault();addFiles(files)}
});
window.addEventListener("pagehide",()=>{if(images.length||problems.length||stage==="loading")reset();else stopTools()});

function cloneState(){
  return {
    images:images.map(img=>({...img,crop:img.crop?img.crop.slice():null})),
    areas:areas.map(a=>({id:a.id,boxes:Object.fromEntries(Object.entries(a.boxes).map(([k,v])=>[k,v?v.slice():null]))})),
    currentId,selected
  };
}
function pruneThumbs(){
  const live=new Set(images.map(i=>i.thumb));
  for(const snapshot of undo)for(const img of snapshot.images)live.add(img.thumb);
  for(const thumb of allThumbs)if(!live.has(thumb)){release(thumb);allThumbs.delete(thumb)}
}
function pushUndo(){
  undo.push(cloneState());
  if(undo.length>60){undo.shift();pruneThumbs()}
}
function commit(nextAreas,nextSelected,nextImages=null){
  if(nextAreas.length>MAX_AREAS)throw Error("capacity");
  pushUndo();
  if(nextImages)images=nextImages;
  areas=nextAreas;selected=nextSelected;
  revision++;reviewed.clear();$("consent").checked=false;
  anchor=drag=replaceId=null;
  tell();renderStrip();syncSelect();editControls();draw();
}

function reorderImage(from,to){
  if(stage!=="editing"||to<0||to>=images.length||from===to)return;
  pushUndo();
  const [moved]=images.splice(from,1);
  images.splice(to,0,moved);
  revision++;reviewed.clear();$("consent").checked=false;
  renderStrip();syncSelect();$("undo").disabled=false;renderTargets();syncActions();
}
function removeImage(id){
  if(stage!=="editing")return;
  const target=byId(id);if(!target)return;
  if(images.length===1){reset();return}
  pushUndo();
  images=images.filter(img=>img.id!==id);
  areas=areas.map(a=>{
    const boxes={...a.boxes};delete boxes[id];return {id:a.id,boxes};
  }).filter(a=>Object.keys(a.boxes).length);
  selectedTargets.delete(id);
  revision++;reviewed.clear();$("consent").checked=false;
  const changed=currentId===id;
  const nextId=changed?images[0].id:currentId;
  renderStrip();syncSelect();
  if(changed)showImage(nextId);
  else{renderTargets();syncActions();$("undo").disabled=false;$("count").textContent=t("count",placements(),includedImages().length,images.length)}
}

function setMode(next){
  mode=next;anchor=drag=replaceId=null;
  $("modeMask").setAttribute("aria-pressed",String(mode==="mask"));
  $("modeCrop").setAttribute("aria-pressed",String(mode==="crop"));
  updateTip();draw();
}
$("modeMask").onclick=()=>setMode("mask");
$("modeCrop").onclick=()=>setMode("crop");

function syncFields(rect){
  pendingCoords=false;
  maskFields.forEach((f,i)=>f.value=rect?rect[i]:"");
}
function syncCropFields(img){
  pendingCrop=false;
  const c=img?.crop||[0,0,img?.width||0,img?.height||0];
  cropFields.forEach((f,i)=>f.value=img?c[i]:"");
  if(!img){$("cropInfo").textContent="";return}
  const geo=resolveImageGeometry(img,areas);
  $("cropInfo").textContent=geo.cropped
    ?t("cropActive",img.width,img.height,geo.outWidth,geo.outHeight)
    :t("cropFull",img.width,img.height);
}
for(const f of maskFields)f.oninput=()=>{pendingCoords=true};
for(const f of cropFields)f.oninput=()=>{pendingCrop=true};

function renderTargets(){
  const box=$("targets");box.replaceChildren();
  const src=currentImg();
  if(!src)return;
  for(const img of images){
    if(img.id===src.id||img.skipped){selectedTargets.delete(img.id);continue}
    const compat=compatibleDimensions(src,img);
    const row=node("label",undefined,"target-row"+(compat?"":" incompat"));
    const cb=node("input");cb.type="checkbox";cb.checked=selectedTargets.has(img.id);
    cb.onchange=()=>{if(cb.checked)selectedTargets.add(img.id);else selectedTargets.delete(img.id);syncActions()};
    const info=node("span",img.id+" · "+img.width+"×"+img.height);
    const tag=node("small",compat?t("compat"):t("incompat"));
    row.append(cb,info,tag);box.append(row);
  }
}

function syncActions(){
  const img=currentImg();
  const ready=!!original&&!img?.skipped&&includedImages().length>1;
  $("repeatTools").disabled=!ready||(!active()?.rect&&!img.crop);
  $("repeat").disabled=!ready||!active()?.rect||!selectedTargets.size;
  $("cropRule").hidden=$("cropRepeat").hidden=!img.crop;
  $("cropRepeat").disabled=!ready||!img.crop||![...selectedTargets].some(id=>{
    const dest=byId(id);
    return dest&&!dest.skipped&&!dest.crop&&compatibleDimensions(img,dest);
  });
  $("review").disabled=!includedImages().length||!original||problems.length>0;
}
function editControls(){
  const img=currentImg();if(!img)return;
  const list=here();
  if(!active())selected=list[0]?.id||null;
  $("currentTitle").textContent=img.id+" · "+img.width+"×"+img.height;
  $("skipImage").checked=img.skipped;
  $("marks").replaceChildren();
  for(const a of list){
    const btn=node("button",a.id+(a.rect?"":" ⚠"));btn.type="button";
    btn.setAttribute("aria-pressed",String(a.id===selected));
    btn.onclick=()=>{selected=a.id;anchor=replaceId=null;setMode("mask");editControls();draw();$("marks").querySelector('[aria-pressed=true]')?.focus()};
    $("marks").append(btn);
  }
  $("count").textContent=t("count",placements(),includedImages().length,images.length);
  $("undo").disabled=!undo.length;
  $("editTools").hidden=!active();
  $("apply").disabled=!active()||!original;
  $("create").disabled=!original;
  $("cropApply").disabled=!original;
  $("cropReset").disabled=!original||!img.crop;
  renderTargets();
  syncActions();
  syncFields(active()?.rect);
  syncCropFields(img);
  updateTip();
}

function updateTip(){
  const key=anchor?"second":mode==="crop"?"cropTip":replaceId?"adjust":here().some(a=>!a.rect)?"mismatch":"draw";
  $("tip").textContent=t(key);$("tip").classList.toggle("active",key!=="draw");
}

async function showImage(id,markId=null){
  clearCanvas();const token=view;
  const img=byId(id);if(!img)return;
  currentId=id;selected=markId;
  const idx=images.indexOf(img);
  $("imageSelect").value=id;
  $("prev").disabled=idx<=0;$("next").disabled=idx>=images.length-1;
  paper.dataset.zoom=$("zoom").value;
  // Auto-preselect compatible targets when switching image if none selected
  selectedTargets.clear();
  for(const other of images)if(other.id!==id&&!other.skipped&&compatibleDimensions(img,other))selectedTargets.add(other.id);
  renderStrip();if(stage==="editing")editControls();
  try{
    const {canvas}=await renderToCanvas(img.blob,2400);
    if(token!==view){release(canvas);return}
    original=canvas;origScale=canvas.width/img.width;
    paper.width=canvas.width;paper.height=canvas.height;
    if(stage==="editing")editControls();
    draw();$("desk").scrollTo(0,0);
  }catch{
    if(token===view)tell(t("failure"),"error");
  }
}

let outputIndex=0;
async function showOutput(idx){
  if(!result||idx<0||idx>=result.outputs.length)return;
  clearCanvas();const token=view;
  outputIndex=idx;
  const out=result.outputs[idx];
  currentId=out.imageId;
  syncSelect();$("imageSelect").value=String(idx);
  $("prev").disabled=idx<=0;$("next").disabled=idx>=result.outputs.length-1;
  paper.dataset.zoom=$("zoom").value;
  renderStrip();
  $("final").disabled=true;
  try{
    const {canvas}=await renderToCanvas(out.blob,2400);
    if(token!==view){release(canvas);return}
    original=canvas;origScale=1;
    paper.width=canvas.width;paper.height=canvas.height;
    paper.getContext("2d").drawImage(original,0,0);
    $("final").disabled=false;
    $("desk").scrollTo(0,0);
  }catch{
    if(token===view){disposeResult();stage="editing";revision++;reviewed.clear();layout();showImage(images[0].id);tell(t("failure"),"error")}
  }
}

$("imageSelect").onchange=()=>{
  if(stage==="needs_review")showOutput(Number($("imageSelect").value));
  else showImage($("imageSelect").value);
};
$("prev").onclick=()=>{
  if(stage==="needs_review")showOutput(outputIndex-1);
  else{const idx=images.findIndex(i=>i.id===currentId);if(idx>0)showImage(images[idx-1].id)}
};
$("next").onclick=()=>{
  if(stage==="needs_review")showOutput(outputIndex+1);
  else{const idx=images.findIndex(i=>i.id===currentId);if(idx<images.length-1)showImage(images[idx+1].id)}
};
$("zoom").onchange=()=>paper.dataset.zoom=$("zoom").value;

function draw(ghost){
  if(!original)return;
  const ctx=paper.getContext("2d"),w=paper.width,h=paper.height;
  ctx.clearRect(0,0,w,h);
  ctx.drawImage(original,0,0);
  if(stage!=="editing")return;
  const img=currentImg();if(!img)return;
  const sx=w/img.width,sy=h/img.height;
  const boxes=here().filter(a=>a.rect&&a.id!==replaceId);
  paintMasks(paper,boxes.map(a=>a.rect),sx,sy);

  // Dim outside optional crop region so cropped output bounds stay unmistakable
  const cropRect=mode==="crop"&&ghost?ghost:img.crop;
  if(cropRect){
    const [cx,cy,cw,ch]=cropRect;
    const x=cx*sx,y=cy*sy,rw=cw*sx,rh=ch*sy;
    ctx.save();
    ctx.fillStyle="rgba(15,23,42,0.52)";
    ctx.fillRect(0,0,w,y);
    ctx.fillRect(0,y+rh,w,h-(y+rh));
    ctx.fillRect(0,y,x,rh);
    ctx.fillRect(x+rw,y,w-(x+rw),rh);
    ctx.strokeStyle="#0f766e";ctx.lineWidth=Math.max(2,w/340);ctx.setLineDash([8,5]);
    ctx.strokeRect(x,y,rw,rh);
    ctx.restore();
  }

  ctx.strokeStyle="#f04b19";ctx.lineWidth=Math.max(2,w/340);
  for(const a of boxes)if(a.id===selected){
    ctx.strokeRect(a.rect[0]*sx,a.rect[1]*sy,a.rect[2]*sx,a.rect[3]*sy);
  }
  if(ghost&&mode==="mask"){
    ctx.fillStyle="#17171695";
    ctx.fillRect(ghost[0]*sx,ghost[1]*sy,ghost[2]*sx,ghost[3]*sy);
    ctx.strokeRect(ghost[0]*sx,ghost[1]*sy,ghost[2]*sx,ghost[3]*sy);
  }else if(anchor){
    ctx.fillStyle=mode==="crop"?"#0f766e":"#f04b19";
    ctx.beginPath();ctx.arc(anchor[0]*sx,anchor[1]*sy,Math.max(4,w/110),0,2*Math.PI);ctx.fill();
  }
}

function pointerPx(e){
  const img=currentImg(),b=paper.getBoundingClientRect();
  return [
    Math.max(0,Math.min(img.width,Math.round(((e.clientX-b.left)/b.width)*img.width))),
    Math.max(0,Math.min(img.height,Math.round(((e.clientY-b.top)/b.height)*img.height)))
  ];
}
function pxRect(a,b){
  return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1])];
}
function putMask(rect,id){
  const img=currentImg();if(!img)return;
  if(!validPixelRect(rect,img.width,img.height)){tell(t("bounds"),"error");return}
  try{
    if(id){
      if(!here().some(a=>a.id===id))return;
      commit(areas.map(a=>a.id===id?{id,boxes:{...a.boxes,[currentId]:rect.slice()}}:a),id);
    }else{
      const newId="M"+(++areaSerial);
      commit([...areas,{id:newId,boxes:{[currentId]:rect.slice()}}],newId);
    }
  }catch{tell(t("capacity"),"error")}
}
function putCrop(rect){
  const img=currentImg();if(!img)return;
  if(rect!==null&&!validCrop(rect,img.width,img.height)){tell(t("cropBounds"),"error");return}
  const normalized=rect&&(rect[0]===0&&rect[1]===0&&rect[2]===img.width&&rect[3]===img.height)?null:rect;
  const nextImages=images.map(i=>i.id===img.id?{...i,crop:normalized?normalized.slice():null}:i);
  commit(areas,selected,nextImages);
}

paper.onpointerdown=e=>{
  if(!original||stage!=="editing"||e.button!==0||!e.isPrimary)return;
  paper.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,start:anchor||pointerPx(e)};
};
paper.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return;
  const img=currentImg(),r=pxRect(drag.start,pointerPx(e));
  const ok=mode==="crop"?validCrop(r,img.width,img.height):validPixelRect(r,img.width,img.height);
  draw(ok?r:null);
};
paper.onpointerup=e=>{
  if(drag?.id!==e.pointerId||stage!=="editing")return;
  const img=currentImg(),r=pxRect(drag.start,pointerPx(e));
  const ok=mode==="crop"?validCrop(r,img.width,img.height):validPixelRect(r,img.width,img.height);
  if(ok){
    if(mode==="crop")putCrop(r);
    else putMask(r,replaceId);
  }else{
    anchor=anchor?null:drag.start;updateTip();draw();
  }
  drag=null;
};
paper.onpointercancel=()=>{drag=null;draw()};

document.addEventListener("keydown",e=>{
  if(stage!=="editing")return;
  if(e.key==="Escape"){drag=anchor=replaceId=null;syncFields(active()?.rect);syncCropFields(currentImg());updateTip();draw();tell()}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"&&!e.target.matches("input")){
    e.preventDefault();if(!($("undo").disabled))$("undo").click();
  }
});

$("undo").onclick=()=>{
  const prev=undo.pop();if(!prev)return;
  images=prev.images;areas=prev.areas;revision++;reviewed.clear();$("consent").checked=false;
  tell();renderStrip();syncSelect();showImage(prev.currentId,prev.selected);
};
$("skipImage").onchange=()=>{
  const img=currentImg();if(!img||stage!=="editing")return;
  const nextImages=images.map(i=>i.id===img.id?{...i,skipped:$("skipImage").checked}:i);
  commit(areas,selected,nextImages);
};
$("redraw").onclick=()=>{const next=replaceId?null:selected;setMode("mask");replaceId=next;draw();updateTip();jump("work")};
$("remove").onclick=()=>{
  const rest=areas.map(a=>{
    if(a.id!==selected)return a;
    const boxes={...a.boxes};delete boxes[currentId];return {id:a.id,boxes};
  }).filter(a=>Object.keys(a.boxes).length);
  commit(rest,null);
};

const readNums=list=>list.map(f=>f.value===""?NaN:Math.round(Number(f.value)));
$("apply").onclick=()=>putMask(readNums(maskFields),selected);
$("create").onclick=()=>putMask(readNums(maskFields),null);
$("cropApply").onclick=()=>putCrop(readNums(cropFields));
$("cropReset").onclick=()=>putCrop(null);
$("cropRepeat").onclick=()=>{
  if(stage!=="editing"||!currentImg()?.crop||currentImg().skipped)return;
  if(drag||anchor||replaceId||pendingCoords||pendingCrop){tell(t("bounds"),"error");focus("status");return}
  const targets=[...selectedTargets];
  if(!targets.length)return;
  const res=repeatCrop(images,currentId,targets);
  if(!res.applied.length){tell(t("noCompat"),"error");return}
  commit(areas,selected,res.images);
  tell(res.skippedIncompatible.length
    ?t("cropRepeatedMixed",res.applied.length,res.skippedIncompatible.join(", "))
    :t("cropRepeated",res.applied.length),"ok");
};

$("selectCompat").onclick=()=>{
  const src=currentImg();if(!src)return;
  selectedTargets.clear();
  for(const img of images)if(img.id!==src.id&&!img.skipped&&compatibleDimensions(src,img))selectedTargets.add(img.id);
  renderTargets();syncActions();
};
$("selectNone").onclick=()=>{selectedTargets.clear();renderTargets();syncActions()};

function propose(areaId,fromImageId,targetIds,allowMismatch=false){
  if(stage!=="editing"||!original||drag||anchor||replaceId||pendingCoords||pendingCrop)throw Error("bounds");
  const next=repeatMask(areas,images,areaId,fromImageId,targetIds,{allowMismatch});
  commit(next,areaId);
  const mism=unresolvedMismatches(areas,images);
  tell(mism.length?t("mismatch")+" "+mism.join(", "):t("count",placements(),includedImages().length,images.length),mism.length?"error":"ok");
  return status();
}
$("repeat").onclick=()=>{
  const validTargets=[...selectedTargets].filter(id=>byId(id));
  try{propose(selected,currentId,validTargets,true)}
  catch(e){
    tell(t(["noChange","bounds","incompatible_dimensions"].includes(e.message)?e.message:"invalid_plan"),"error");
    focus("status");
  }
};

// Paired crop helper (operates on the cropped image canvas)
function makeCrop(c,rect){
  const out=node("canvas"),w=c.width,h=c.height;
  const [x,y,a,b]=rect||[0,0,w,h];
  const cw=Math.min(w,Math.max(a*1.75,w*0.36)),ch=Math.min(h,Math.max(b*2.1,cw*0.26));
  const l=Math.max(0,Math.min(w-cw,x+(a-cw)/2)),top=Math.max(0,Math.min(h-ch,y+(b-ch)/2));
  const ratio=Math.min(1,780/cw,280/ch,Math.sqrt(95000/(cw*ch)));
  out.width=Math.max(1,Math.round(cw*ratio));out.height=Math.max(1,Math.round(ch*ratio));
  out.getContext("2d").drawImage(c,l,top,cw,ch,0,0,out.width,out.height);
  return out;
}
function makeThumb(c,maxW=720){
  const out=node("canvas"),scale=Math.min(1,maxW/Math.max(c.width,c.height));
  out.width=Math.max(1,Math.round(c.width*scale));out.height=Math.max(1,Math.round(c.height*scale));
  out.getContext("2d").drawImage(c,0,0,out.width,out.height);
  return out;
}

function backToEdit(id,markId=null){
  closeFullModal();
  revision++;disposeResult();stage="editing";reviewed.clear();edgeWarnings.clear();$("consent").checked=false;
  $("grid").replaceChildren();tell();layout();syncSelect();showImage(id||images[0].id,markId);jump("session");
}
$("back").onclick=()=>backToEdit(currentId,selected);
$("revise").onclick=()=>backToEdit(images[0].id,null);

let modalToken=0,modalPair=[];
function clearFullModal(){
  modalToken++;
  for(const c of modalPair)release(c);
  modalPair=[];
  release($("fullBefore"));release($("fullAfter"));
  $("fullStatus").textContent="";
}
function closeFullModal(){
  if($("fullModal").open)$("fullModal").close();
  clearFullModal();
}
function drawFullModal(){
  if(modalPair.length!==2)return;
  const z=+$("fullZoom").value;
  $("fullPair").classList.toggle("magnified",z>1);
  $("fullX").disabled=$("fullY").disabled=z===1;
  modalPair.forEach((src,i)=>{
    const dest=$(i?"fullAfter":"fullBefore");
    const w=src.width/z,h=z===1?src.height:Math.min(src.height/z,w*0.68);
    const scale=Math.min(1,960/Math.max(w,h));
    dest.width=Math.max(1,Math.round(w*scale));
    dest.height=Math.max(1,Math.round(h*scale));
    const sx=(src.width-w)*(+$("fullX").value/100);
    const sy=(src.height-h)*(+$("fullY").value/100);
    dest.getContext("2d").drawImage(src,sx,sy,w,h,0,0,dest.width,dest.height);
  });
}
async function loadFullModal(id){
  const token=++modalToken;
  for(const c of modalPair)release(c);
  modalPair=[];
  release($("fullBefore"));release($("fullAfter"));
  const img=byId(id);
  if(!img)return;
  $("fullStatus").textContent=t("loading");
  try{
    const geo=resolveImageGeometry(img,areas);
    const [cx,cy,cw,ch]=geo.crop;
    const {canvas:full}=await renderToCanvas(img.blob,0);
    if(token!==modalToken){release(full);return}
    const before=node("canvas");before.width=cw;before.height=ch;
    before.getContext("2d").drawImage(full,cx,cy,cw,ch,0,0,cw,ch);
    release(full);
    const after=node("canvas");after.width=cw;after.height=ch;
    after.getContext("2d").drawImage(before,0,0);
    paintMasks(after,geo.activeMasks.map(m=>m.rect),1,1);
    modalPair=[before,after];
    drawFullModal();
    const dims=geo.cropped?img.width+"×"+img.height+" → "+cw+"×"+ch:cw+"×"+ch;
    const note=edgeWarnings.has(img.id)?" · "+t("edge"):!geo.activeMasks.length?" · "+t("unmarked"):"";
    $("fullStatus").textContent=img.id+" · "+dims+" · "+t("markedBadge",geo.activeMasks.length)+note;
  }catch{
    if(token===modalToken)$("fullStatus").textContent=t("failure");
  }
}
function openFullModal(id){
  const inc=includedImages();
  if(!inc.length)return;
  $("fullWhich").replaceChildren(...inc.map(img=>new Option(img.id+" · "+img.width+"×"+img.height,img.id)));
  $("fullWhich").value=inc.some(i=>i.id===id)?id:inc[0].id;
  $("fullZoom").value="1";$("fullX").value="50";$("fullY").value="50";
  if(!$("fullModal").open)$("fullModal").showModal();
  loadFullModal($("fullWhich").value);
}
$("fullWhich").onchange=()=>loadFullModal($("fullWhich").value);
for(const id of ["fullZoom","fullX","fullY"])$(id).oninput=drawFullModal;
$("fullClose").onclick=closeFullModal;
$("fullModal").onclose=clearFullModal;

async function inspect(start){
  clearCanvas();const token=view;
  const inc=includedImages();
  if(!inc.length){backToEdit(images[0]?.id);return}
  offset=start;stage="review";revision++;gridReady=false;layout();renderStrip();
  $("approve").disabled=true;$("confirm").hidden=true;$("consent").checked=false;$("prepare").disabled=true;
  $("earlier").disabled=start===0;
  const end=Math.min(start+groupSize,inc.length);
  $("progress").textContent=(start+1)+"–"+end+" / "+inc.length;
  const skipped=skippedImages();
  $("skippedNote").hidden=!skipped.length;
  if(skipped.length)$("skippedNote").textContent=t("skippedNote",skipped.map(s=>s.id).join(", "));
  $("grid").replaceChildren();tell(t("loading"));jump("session");
  let blocked=false;
  try{
    for(let i=start;i<end;i++){
      const img=inc[i];
      const geo=resolveImageGeometry(img,areas);
      const {canvas:full}=await renderToCanvas(img.blob,0);
      // Extract cropped view at true pixel coordinates so crops and edge checks are exact
      const [cx,cy,cw,ch]=geo.crop;
      const croppedBefore=node("canvas");croppedBefore.width=cw;croppedBefore.height=ch;
      croppedBefore.getContext("2d",{willReadFrequently:true}).drawImage(full,cx,cy,cw,ch,0,0,cw,ch);
      release(full);
      const croppedAfter=node("canvas");croppedAfter.width=cw;croppedAfter.height=ch;
      croppedAfter.getContext("2d",{willReadFrequently:true}).drawImage(croppedBefore,0,0);
      paintMasks(croppedAfter,geo.activeMasks.map(m=>m.rect),1,1);
      try{
        if(token!==view)return;
        const el=node("article",undefined,"card");
        const header=node("div",undefined,"line between");
        const dims=geo.cropped?img.width+"×"+img.height+" → "+cw+"×"+ch:cw+"×"+ch;
        const title=node("b",img.id+" · "+dims);
        const btnRow=node("div",undefined,"line");
        const fullBtn=node("button",t("fullView"));fullBtn.type="button";
        fullBtn.setAttribute("aria-label",t("fullView")+" · "+img.id);
        fullBtn.onclick=()=>openFullModal(img.id);
        const editBtn=node("button",t("adjustImage"));editBtn.type="button";
        editBtn.setAttribute("aria-label",t("adjustImage")+" · "+img.id);
        editBtn.onclick=()=>backToEdit(img.id,geo.unresolved[0]||geo.activeMasks[0]?.id||null);
        btnRow.append(fullBtn,editBtn);
        header.append(title,btnRow);el.append(header);

        if(geo.unresolved.length){
          blocked=true;
          el.append(node("p",geo.unresolved.join(", ")+" · "+t("mismatch"),"caution"),makeThumb(croppedBefore,640));
        }
        if(geo.clippedMasks.length){
          el.append(node("p",t("clippedOutside",geo.clippedMasks.map(m=>m.id).join(", ")),"hint"));
        }
        if(!geo.activeMasks.length&&!geo.unresolved.length){
          el.append(node("p",t("unmarked"),"caution"),makeThumb(croppedBefore,640));
        }
        for(const m of geo.activeMasks){
          const row=node("div",undefined,"pair-row");
          const colA=node("div"),colB=node("div");
          colA.append(node("small",m.id+" · "+t("before")),makeCrop(croppedBefore,m.rect));
          colB.append(node("small",m.id+" · "+t("after")),makeCrop(croppedAfter,m.rect));
          row.append(colA,colB);el.append(row);
          if(edgeActivity(croppedBefore,m.rect)){
            edgeWarnings.add(img.id);
            el.append(node("p",m.id+" · "+t("edge"),"caution"));
          }
        }
        $("grid").append(el);
      }finally{release(croppedBefore);release(croppedAfter)}
    }
    tell(blocked?t("mismatch"):"",blocked?"error":"");
    gridReady=!blocked;$("approve").disabled=blocked;
  }catch{if(token===view)tell(t("failure"),"error")}
}

$("review").onclick=()=>{
  if(anchor||replaceId||drag||pendingCoords||pendingCrop||problems.length||!includedImages().length){
    tell(t(problems.length?"resolveIssues":"bounds"),"error");focus("status");return;
  }
  reviewed.clear();edgeWarnings.clear();inspect(0);
};
$("earlier").onclick=()=>inspect(Math.max(0,offset-groupSize));
$("approve").onclick=()=>{
  if(!gridReady||stage!=="review")return;
  const inc=includedImages();
  for(let i=offset;i<Math.min(offset+groupSize,inc.length);i++)reviewed.add(inc[i].id);
  revision++;
  const nextIdx=inc.findIndex(img=>!reviewed.has(img.id));
  if(nextIdx>=0){inspect(Math.floor(nextIdx/groupSize)*groupSize);return}
  $("approve").disabled=true;$("confirm").hidden=false;focus("consent");
};
$("consent").onchange=()=>{
  const inc=includedImages();
  const ok=$("consent").checked&&inc.length>0&&inc.every(i=>reviewed.has(i.id))&&!unresolvedMismatches(areas,images).length&&!problems.length;
  stage=ok?"approved":"review";revision++;$("prepare").disabled=!ok;
};

function cancel(){
  running?.abort();running=null;progress=null;stage="cancelled";revision++;
  layout();$("inspection").hidden=false;$("prepare").disabled=true;
  $("consent").checked=false;tell(t("cancelled"));return status();
}
$("cancel").onclick=cancel;

function start(){
  closeFullModal();
  const inc=includedImages();
  if(stage!=="approved"||!inc.length||!inc.every(i=>reviewed.has(i.id))||!$("consent").checked||unresolvedMismatches(areas,images).length||problems.length)
    return {error:"human_review_required"};
  const token=running=new AbortController();
  stage="running";revision++;layout();focus("cancel");
  const report=(step,n,tot)=>{
    if(running!==token)return;
    progress={step,image:n,total:tot};tell(t(step)+" · "+n+" / "+tot);
  };
  exportScreenshots(images,areas,token.signal,report).then(async output=>{
    if(running!==token)return;
    running=null;progress=null;stage="needs_review";revision++;
    result=output;
    $("grid").replaceChildren();
    $("report").replaceChildren(...[
      t("passed",result.imagesChecked,result.areasChecked),
      t("dimsChecked"),
      t("noMeta"),
      t("pixelsChecked")
    ].map(s=>node("li",s)));
    $("downloads").replaceChildren(...result.outputs.map(item=>{
      const li=node("li");
      const a=node("a",undefined,"button");
      a.download=item.filename;
      a.append(node("span",item.filename+" ("+item.imageId+" · "+item.width+"×"+item.height+")"),node("small",formatSize(item.bytes.length)));
      li.append(a);
      return li;
    }));
    $("zoom").value="1";layout();tell(t("warning"),"ok");
    await showOutput(0);
    if(result)focus("final");
  }).catch(e=>{
    if(running!==token)return;
    cancel();tell(t(e.message==="capacity"?"capacity":"failure"),"error");
  });
  return status();
}
$("prepare").onclick=start;
$("final").onchange=()=>{
  const ok=stage==="needs_review"&&!!result&&!!original&&$("final").checked;
  if(!ok)revokeDownloads();
  $("downloads").hidden=!ok;
  for(const [idx,a] of $("downloads").querySelectorAll("a").entries()){
    if(ok){
      const item=result.outputs[idx];
      item.url??=URL.createObjectURL(item.blob);
      a.href=item.url;
    }else a.removeAttribute("href");
  }
  if(ok&&result.zipBlob)result.zipUrl??=URL.createObjectURL(result.zipBlob);
  const hasZip=ok&&!!result.zipUrl;
  $("downloadZip").hidden=!hasZip;
  if(hasZip)$("downloadZip").href=result.zipUrl;else $("downloadZip").removeAttribute("href");
};

const job={status,repeat:(areaId,fromId,ids)=>propose(areaId,fromId,ids,false),start,cancel};
$("optin").disabled=!hostAPI();
stopTools();layout();
if(sampleOnly)addFiles([],true);
