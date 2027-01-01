// Pixel-exact mask and optional crop model for batch screenshot redaction.
// All coordinates are oriented integer pixels [x, y, width, height].
export const MAX_IMAGES=40;
export const MAX_AREAS=32;
export const MAX_FILE_BYTES=32*1024*1024;
export const MAX_SIDE=16384;
export const MAX_PIXELS=52000000;

export function validPixelRect(r,w,h,minSize=1){
  const minW=Math.min(minSize,w),minH=Math.min(minSize,h);
  return Array.isArray(r)&&r.length===4&&r.every(Number.isSafeInteger)&&
    r[0]>=0&&r[1]>=0&&r[2]>=minW&&r[3]>=minH&&r[0]+r[2]<=w&&r[1]+r[3]<=h;
}

export function validCrop(crop,w,h){
  if(crop===null||crop===undefined)return true;
  return validPixelRect(crop,w,h,8);
}

export function compatibleDimensions(a,b){
  return Boolean(a&&b)&&a.width===b.width&&a.height===b.height;
}

export function marksOnImage(areas,imageId){
  return areas.filter(a=>Object.hasOwn(a.boxes,imageId)).map(a=>({id:a.id,rect:a.boxes[imageId]}));
}

// Resolve every mask on an image against its active crop (or full bounds).
// Must be called after any crop change so review and export stay exact.
export function resolveImageGeometry(img,areas){
  const crop=img.crop||[0,0,img.width,img.height];
  const [cx,cy,cw,ch]=crop;
  const activeMasks=[],clippedMasks=[],unresolved=[];
  for(const item of marksOnImage(areas,img.id)){
    if(!item.rect){
      unresolved.push(item.id);
      continue;
    }
    const [rx,ry,rw,rh]=item.rect;
    const x1=Math.max(rx,cx),y1=Math.max(ry,cy);
    const x2=Math.min(rx+rw,cx+cw),y2=Math.min(ry+rh,cy+ch);
    if(x2>x1&&y2>y1){
      activeMasks.push({id:item.id,sourceRect:item.rect,rect:[x1-cx,y1-cy,x2-x1,y2-y1]});
    }else{
      clippedMasks.push({id:item.id,sourceRect:item.rect});
    }
  }
  return {
    crop,
    cropped:Boolean(img.crop&&(cx!==0||cy!==0||cw!==img.width||ch!==img.height)),
    outWidth:cw,
    outHeight:ch,
    activeMasks,
    clippedMasks,
    unresolved
  };
}

export function unresolvedMismatches(areas,images){
  const ids=new Set();
  for(const img of images){
    if(img.skipped)continue;
    for(const item of marksOnImage(areas,img.id)){
      if(!item.rect)ids.add(img.id);
    }
  }
  return [...ids];
}

export function repeatMask(areas,images,areaId,fromImageId,targetIds,{allowMismatch=false}={}){
  const byId=new Map(images.map(img=>[img.id,img]));
  const srcImg=byId.get(fromImageId);
  const area=areas.find(a=>a.id===areaId);
  const rect=area?.boxes[fromImageId];
  if(!srcImg||srcImg.skipped||!area||!validPixelRect(rect,srcImg.width,srcImg.height)||
    !Array.isArray(targetIds)||!targetIds.length||new Set(targetIds).size!==targetIds.length||
    !targetIds.every(id=>byId.has(id)&&!byId.get(id).skipped))throw Error("invalid_plan");

  const incompatible=targetIds.filter(id=>!Object.hasOwn(area.boxes,id)&&!compatibleDimensions(srcImg,byId.get(id)));
  if(!allowMismatch&&incompatible.length){
    const err=Error("incompatible_dimensions");
    err.incompatible=incompatible;
    throw err;
  }

  const boxes={...area.boxes};
  for(const id of targetIds){
    // Repetition only adds proposals. Existing per-image marks stay intact.
    if(Object.hasOwn(boxes,id))continue;
    const target=byId.get(id);
    boxes[id]=compatibleDimensions(srcImg,target)?rect.slice():null;
  }
  if(Object.keys(boxes).length===Object.keys(area.boxes).length)throw Error("noChange");
  return areas.map(a=>a===area?{id:area.id,boxes}:a);
}

export function repeatCrop(images,fromImageId,targetIds){
  const byId=new Map(images.map(img=>[img.id,img]));
  const srcImg=byId.get(fromImageId);
  if(!srcImg||srcImg.skipped||!srcImg.crop||!validCrop(srcImg.crop,srcImg.width,srcImg.height)||
    !Array.isArray(targetIds)||!targetIds.length||
    !targetIds.every(id=>byId.has(id)))throw Error("invalid_plan");
  const targetSet=new Set(targetIds),applied=[],skippedIncompatible=[];
  const next=images.map(img=>{
    if(!targetSet.has(img.id)||img.id===fromImageId||img.skipped||img.crop)return img;
    if(!compatibleDimensions(srcImg,img)){skippedIncompatible.push(img.id);return img}
    applied.push(img.id);
    return {...img,crop:srcImg.crop.slice()};
  });
  return {images:next,applied,skippedIncompatible};
}

export function neutralFilename(index,total){
  const digits=Math.max(2,String(Math.max(1,total)).length);
  return "redacted-"+String(index+1).padStart(digits,"0")+".png";
}
