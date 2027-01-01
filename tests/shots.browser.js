// Localhost test code only. Synthetic images, zero document data in production APIs.
import {command,definitions} from "./assistant.js?v=BUILD_ID";
import {verifyPng,stripPngMetadata,inspectImageBytes} from "./image.js?v=BUILD_ID";

const reportNode=document.createElement("pre");
document.body.prepend(reportNode);
const log=s=>reportNode.textContent+=s+"\n";
const assert=(ok,why)=>{if(!ok)throw Error(why)};
const fromB64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const b64File=(b64,name,type)=>new File([fromB64(b64)],name,{type});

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

async function approveAll(){
  await inspect(0);
  assert(call("preview_redacted_screenshots",{revision}).error==="human_review_required","early preview");
  assert($("downloads").hidden&&$("downloadZip").hidden,"early download");
  const inc=includedImages();
  while(reviewed.size<inc.length){
    await waitFor(()=>gridReady);
    $("approve").click();
  }
  assert(call("preview_redacted_screenshots",{revision}).error==="human_review_required","missing consent");
  $("consent").click();
  assert(stage==="approved","not approved");
}

async function runExport(){
  assert(call("preview_redacted_screenshots",{revision}).state==="running","start refused");
  await waitFor(()=>stage!=="running");
  assert(result&&stage==="needs_review","export failed: "+$("status").textContent);
  await waitFor(()=>original&&!$("final").disabled);
  const thumbs=[...$("strip").querySelectorAll("canvas")];
  assert(thumbs.length===result.outputs.length&&thumbs.every((t,i)=>t===result.outputs[i].thumb&&!allThumbs.has(t)),"unredacted final thumbnails");
  assert($("downloads").hidden&&$("downloadZip").hidden,"download before final check");
  assert(!result.zipUrl&&!result.outputs.some(i=>i.url)&&!$("downloads").innerHTML.includes("blob:"),"URL before final check");
  $("final").click();
  assert(!$("downloads").hidden,"downloads did not appear");
  $("final").click();
  assert(!result.zipUrl&&!result.outputs.some(i=>i.url)&&!$("downloads").querySelector("[href]")&&!$("downloadZip").hasAttribute("href"),"stale URL after withdrawing consent");
  $("final").click();
}

async function rejectsPng(bytes,geometry,label){
  try{await verifyPng(bytes,geometry,new AbortController().signal)}
  catch{return}
  throw Error("verifier accepted "+label);
}

async function makeCanvasFile(w,h,drawFn,name="SECRET-shot.png"){
  const c=node("canvas");c.width=w;c.height=h;
  drawFn(c.getContext("2d"),w,h);
  const blob=await new Promise(ok=>c.toBlob(ok,"image/png"));
  c.width=c.height=0;
  return new File([blob],name,{type:"image/png"});
}

async function tests(){
  await waitFor(()=>stage==="empty");
  if(document.readyState!=="complete")await new Promise(r=>window.addEventListener("load",r,{once:true}));
  await new Promise(r=>setTimeout(r,300));
  await sendResult("offline");

  // 1. Assistant opt-in & off lifecycle
  assert(!tools&&definitions.length===6,"default off");
  const registry=new Map();
  const binding=enable({registerTool:d=>registry.set(d.name,d),unregisterTool:k=>registry.delete(k)},job);
  await binding.ready;
  const oldTool=registry.get("get_screenshot_job");
  binding.stop();
  assert(registry.size===0&&oldTool.execute({}).error==="disabled","unregister");

  // 2. Fictional 5-screenshot support demo (S1..S4 1280x720, S3 shifted sidebar, S5 1440x810)
  await addFiles([],true);
  await waitFor(()=>stage==="editing"&&original&&images.length===5);
  assert(sample&&areas.length===1,"demo loaded");

  // Assistant boundary checks
  const snap0=JSON.stringify(call("get_screenshot_job"));
  assert(!/ticket-01|HarborDesk|Alex|demo_9876|256|645|blob:|data:/i.test(snap0),"private leak in job");
  // Reject incompatible S5, stale revision, extra field, duplicate IDs
  const incompat=call("preview_repeat_mask",{revision,areaId:"M1",fromImageId:"S1",imageIds:["S2","S5"]});
  assert(incompat.error==="incompatible_dimensions"&&incompat.incompatible.includes("S5"),"incompatible not rejected");
  assert(call("preview_repeat_mask",{revision:revision-1,areaId:"M1",fromImageId:"S1",imageIds:["S2"]}).error==="stale_revision","stale rev");
  assert(call("preview_repeat_mask",{revision,areaId:"M1",fromImageId:"S1",imageIds:["S2","S2"]}).error==="invalid_plan","dup ids");
  assert(call("preview_repeat_mask",{revision,areaId:"M1",fromImageId:"S1",imageIds:["S2"],extra:1}).error==="invalid_request","extra field");

  // Valid compatible repeat S1 -> S2, S3, S4
  const rep=call("preview_repeat_mask",{revision,areaId:"M1",fromImageId:"S1",imageIds:["S2","S3","S4"]});
  assert(!rep.error&&placements()===4,"repeat failed");

  // Review must detect shifted sidebar on S3 via edgeWarnings and unmarked S5
  await inspect(0);
  await waitFor(()=>gridReady);
  const revStatus=call("get_screenshot_review_status");
  assert(revStatus.review.edgeWarnings.includes("S3"),"S3 shifted sidebar not flagged");
  assert(revStatus.review.unmarked.includes("S5"),"S5 unmarked not flagged");
  assert(call("preview_repeat_mask",{revision,areaId:"M1",fromImageId:"S1",imageIds:["S2"]}).error==="not_editing","repeat during review");
  // Exercise zoomable Full-view review modal (1x -> 4x zoom, pan sliders, clean close & canvas release)
  openFullModal("S3");
  await waitFor(()=>$("fullModal").open&&modalPair.length===2&&$("fullBefore").width>0&&$("fullAfter").width>0);
  assert($("fullX").disabled&&$("fullY").disabled,"sliders should be disabled at 1x");
  $("fullZoom").value="4";$("fullZoom").oninput();
  assert(!$("fullX").disabled&&!$("fullY").disabled&&$("fullPair").classList.contains("magnified"),"4x zoom failed");
  $("fullX").value="25";$("fullY").value="35";$("fullX").oninput();
  assert($("fullBefore").width>0&&$("fullAfter").width>0,"panned modal canvases empty");
  $("fullClose").click();
  assert(!$("fullModal").open&&modalPair.length===0&&$("fullBefore").width===0,"modal did not release canvases");

  // Back to edit: widen S3 per-image without altering S1, mask S5, test Undo
  backToEdit("S3","M1");
  await waitFor(()=>original&&currentId==="S3");
  $("w").value="360";$("apply").click();
  assert(areas[0].boxes.S3[2]===360&&areas[0].boxes.S1[2]===256,"per-image override failed");
  $("undo").click();await waitFor(()=>original);
  assert(areas[0].boxes.S3[2]===256,"undo failed");
  $("w").value="360";$("apply").click();
  await showImage("S5");await waitFor(()=>original&&currentId==="S5");
  putMask([10,60,300,730],null);
  assert(areas.length===2,"S5 mask added");

  // Cancel test during export, then approve & collect demo_zip
  await approveAll();
  assert(call("preview_redacted_screenshots",{revision}).state==="running","start for cancel");
  assert(call("cancel_screenshot_redaction",{revision}).state==="cancelled"&&!result,"cancel failed");
  $("consent").click();
  await runExport();
  assert(result.outputs.length===5&&result.zipBlob&&$("downloadZip").href===result.zipUrl,"zip output");
  assert(call("get_screenshot_verification_report").verification.imagesChecked===5,"verify report");
  await sendResult("demo_zip",result.zipBlob);

  const first=result.outputs[0],expected=resolveImageGeometry(images[0],areas);
  assert(first.thumb.getContext("2d").getImageData(16,35,1,1).data.join()==="0,0,0,255","sidebar visible on final thumbnail");
  await rejectsPng(first.bytes,{...expected,outWidth:10},"wrong dimensions");
  const crc=first.bytes.slice();crc[crc.length-1]^=1;
  await rejectsPng(crc,expected,"bad checksum");
  const tail=new Uint8Array(first.bytes.length+1);tail.set(first.bytes);
  await rejectsPng(tail,expected,"trailing data");
  const altered=await makeCanvasFile(first.width,first.height,(ctx,w,h)=>{
    ctx.fillStyle="#000";ctx.fillRect(0,0,w,h);
    ctx.fillStyle="#fff";ctx.fillRect(265,704,1,1);
  });
  await rejectsPng(stripPngMetadata(new Uint8Array(await altered.arrayBuffer())),expected,"one exposed corner pixel");

  // Stale download revocation on revise
  $("revise").click();
  assert(!result&&!$("downloadZip").hasAttribute("href")&&$("downloads").hidden,"stale links survived");
  reset();
  log("PASS demo_zip, WebMCP boundaries, shifted S3 detection, undo, cancel, tamper, stale links");

  // 3. Transparent PNG with hidden RGB under alpha=0 + EXIF/tEXt/iTXt/tIME + tiny 4x4 corner marks + deliberate paste
  const transFile=b64File("TRANSPARENT_PNG_HERE","SECRET-trans.png","image/png");
  const hidden=stripPngMetadata(new Uint8Array(await transFile.arrayBuffer()));
  await rejectsPng(hidden,{outWidth:240,outHeight:160,activeMasks:[]},"nonzero transparent RGB");
  const filters=fromB64("FILTER_PNG_HERE");
  const geometry={outWidth:3,outHeight:5,activeMasks:[{rect:[1,0,1,5]}]};
  const filtered=await verifyPng(filters,geometry,new AbortController().signal);
  assert(filtered.masksChecked===1,"PNG row filters");
  release(filtered.thumb);
  await rejectsPng(filters,{...geometry,activeMasks:[{rect:[2,0,1,5]}]},"transparent mask");
  const pending=addFiles([transFile]);reset();await pending;
  assert(stage==="empty"&&!images.length&&!allThumbs.size,"late import resurrected reset files");
  const dt=new DataTransfer();dt.items.add(transFile);
  const pasteEvt=new Event("paste",{cancelable:true});
  Object.defineProperty(pasteEvt,"clipboardData",{value:{files:dt.files}});
  window.dispatchEvent(pasteEvt);
  await waitFor(()=>stage==="editing"&&original&&images.length===1);
  // Mask center secret + tiny 4x4 marks at top-left (0,0) and bottom-right (W-4,H-4)
  const capture=paper.setPointerCapture;paper.setPointerCapture=()=>{};
  function pointer(x,y,type){
    const b=paper.getBoundingClientRect();
    paper["onpointer"+type]({isPrimary:true,button:0,pointerId:3,clientX:b.left+x*b.width/240,clientY:b.top+y*b.height/160});
  }
  pointer(30,30,"down");pointer(150,90,"up");
  pointer(0,0,"down");pointer(0,0,"up");pointer(4,4,"down");pointer(4,4,"up");
  paper.setPointerCapture=capture;
  assert(areas.length===2&&here()[0].rect.join()==="30,30,120,60"&&here()[1].rect.join()==="0,0,4,4","drag and two-corner geometry");
  putMask([images[0].width-4,images[0].height-4,4,4],null);
  await approveAll();
  await runExport();
  assert(result.outputs.length===1&&!result.zipBlob,"single export has no zip");
  await sendResult("transparent_png",result.outputs[0].blob);
  reset();
  log("PASS transparent_png (paste, hidden RGB scrub, metadata strip, tiny edge marks)");

  // 4. EXIF-rotated JPEGs (orientation 6 = 90 CW) + optional crop + crop change geometry resolution
  const exif1=b64File("EXIF_JPEG_HERE","SECRET-cam1.jpg","image/jpeg");
  const exif2=b64File("EXIF_JPEG_HERE","SECRET-cam2.jpg","image/jpeg");
  let huge=false;
  try{inspectImageBytes(Uint8Array.from([255,216,255,194,0,8,8,0,70,120,0,3]))}
  catch(e){huge=e.message==="capacity"}
  assert(huge,"huge JPEG frame reached decoder");
  await addFiles([exif1,exif2]);
  await waitFor(()=>stage==="editing"&&original&&images.length===2);
  // Raw JPEG is 400x240 with EXIF Orientation=6 -> oriented 240x400
  assert(images[0].width===240&&images[0].height===400,"EXIF orientation not applied: "+images[0].width+"x"+images[0].height);
  putMask([20,20,120,80],null);   // M1 inside crop
  putMask([10,340,100,40],null);  // M2 outside final crop
  putCrop([10,10,200,300]);       // initial crop
  putCrop([15,15,180,280]);       // changed crop -> resolves M1 to [5,5,120,80] and clips M2 outside!
  $("selectNone").click();
  assert($("cropRepeat").disabled&&images[1].crop===null,"unselected crop target");
  $("selectCompat").click();
  $("cropRepeat").click();
  assert(images[1].crop&&images[1].crop[2]===180&&images[1].crop[3]===280,"crop repeat failed");
  assert($("cropRepeat").disabled,"existing crop can be overwritten");
  const repExif=call("preview_repeat_mask",{revision,areaId:"M1",fromImageId:"S1",imageIds:["S2"]});
  assert(!repExif.error,"repeat on EXIF pair");
  await approveAll();
  await runExport();
  assert(result.outputs.length===2&&result.outputs[0].width===180&&result.outputs[0].height===280,"cropped dims");
  await sendResult("exif_crop_zip",result.zipBlob);
  reset();
  log("PASS exif_crop_zip (EXIF rotation, crop geometry resolution, metadata strip)");

  // 5. Corrupt, animated APNG, unsupported files, >40 batch cap, hi-DPI + mixed + skip + ordering
  const apng=b64File("APNG_HERE","SECRET-anim.png","image/png");
  const corrupt=new File([new Uint8Array([0x89,0x50,0x4E,0x47,0x0D,0x0A,0x1A,0x0A,0,0,0,1])],"SECRET-bad.png",{type:"image/png"});
  const textFile=new File(["hello"],"SECRET.txt",{type:"text/plain"});
  const dropFiles=new DataTransfer();dropFiles.items.add(transFile);dropFiles.items.add(textFile);
  window.dispatchEvent(new DragEvent("drop",{dataTransfer:dropFiles,cancelable:true}));
  await waitFor(()=>stage==="editing"&&original&&images.length===1);
  assert(problems[0].label===t("inputItem",2),"wrong rejected input number");
  $("issues").querySelector("button").click();
  putMask([1,1,4,4],null);
  $("redraw").click();$("redraw").click();assert(!replaceId,"redraw stuck");
  await addFiles([transFile]);
  $("undo").click();await waitFor(()=>original);
  assert(images.length===2&&!areas.length,"undo discarded later import");
  reorderImage(0,1);
  assert(!$("prev").disabled&&$("next").disabled,"stale navigation after reorder");
  $("prev").click();await waitFor(()=>currentId==="S2"&&original);
  putCrop([0,0,40,40]);
  assert(!$("cropRepeat").disabled,"crop without mask unavailable");
  await showImage("S1");
  assert($("cropRepeat").disabled&&byId("S2").crop,"null crop can clear active crop");
  $("modeCrop").click();reset();
  assert($("modeMask").getAttribute("aria-pressed")==="true","stale mode after reset");
  const hiDpi=await makeCanvasFile(2800,1800,(ctx,w,h)=>{
    ctx.fillStyle="#ffffff";ctx.fillRect(0,0,w,h);
    ctx.fillStyle="#c00";ctx.fillRect(100,100,500,300);
    ctx.fillStyle="#0a7";ctx.fillRect(1600,1000,600,400);
  },"SECRET-hidpi.png");
  const skipTarget=await makeCanvasFile(640,480,(ctx,w,h)=>{
    ctx.fillStyle="#222";ctx.fillRect(0,0,w,h);
  },"SECRET-skip.png");
  const smallOk=await makeCanvasFile(800,600,(ctx,w,h)=>{
    ctx.fillStyle="#f4f4f0";ctx.fillRect(0,0,w,h);
    ctx.fillStyle="#145";ctx.fillRect(40,40,220,120);
  },"SECRET-small.png");

  await addFiles([apng,corrupt,textFile,hiDpi,skipTarget,smallOk]);
  await waitFor(()=>stage==="editing"&&original&&images.length===3);
  assert(problems.length===3,"corrupt/apng/unsupported must be reported explicitly");
  assert(problems.some(p=>p.reason==="animated")&&problems.some(p=>p.reason==="invalid")&&problems.some(p=>p.reason==="unsupported"),"wrong error reasons");
  assert($("review").disabled,"review must stay blocked while input warnings remain");
  // Dismiss all 3 explicit warnings
  while($("issues").querySelector("button"))$("issues").querySelector("button").click();
  assert(problems.length===0,"dismiss issues");

  // Mask hi-DPI image S1, explicitly skip S2, leave S3 unmarked (must NOT silently disappear!)
  putMask([100,100,500,300],null);
  await showImage("S2");await waitFor(()=>original&&currentId==="S2");
  $("skipImage").click();
  assert(byId("S2").skipped&&status().review.skipped.includes("S2"),"skip status");
  assert(call("preview_repeat_mask",{revision,areaId:"M1",fromImageId:"S1",imageIds:["S2"]}).error==="invalid_plan","assistant repeated onto skipped screenshot");
  // Verify oversized batch (>40) explicitly flags tooMany without silently dropping
  const tiny=await makeCanvasFile(16,16,(ctx)=>{ctx.fillStyle="#fff";ctx.fillRect(0,0,16,16)},"tiny.png");
  const many=Array.from({length:39},()=>tiny);
  await addFiles(many); // 3 + 39 = 42 -> 2 excess reported as tooMany
  await waitFor(()=>stage==="editing"&&original&&images.length===40);
  assert(problems.filter(p=>p.reason==="tooMany").length===2,"oversized batch not reported");
  while($("issues").querySelector("button"))$("issues").querySelector("button").click();
  // Remove the 37 extra tiny images so we cleanly export S1 (hi-DPI) + S3 (small, S2 skipped)
  while(images.length>3)removeImage(images[images.length-1].id);
  await waitFor(()=>original&&images.length===3);
  assert(images.map(i=>i.id).join()==="S1,S2,S3","ordering preserved");
  await approveAll();
  await runExport();
  assert(result.outputs.length===2&&result.outputs[0].width===2800&&result.outputs[1].width===800,"mixed_skip outputs");
  await sendResult("mixed_skip_zip",result.zipBlob);
  reset();
  assert(!images.length&&!areas.length&&!problems.length&&!result&&!tools,"clean reset");

  await sendResult("done");
  log("PASS all screenshot redaction checks");
}
tests().catch(async e=>{log("FAIL "+e.stack);await sendResult("error",e.stack)});
