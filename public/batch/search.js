import {unit,validRect} from "./model.js?v=746007063aede1f6";

const RTL=/[\u0590-\u08FF\u200F\u202B\u202E\u2067\uFB1D-\uFEFC]/;
const LIGATURE=/[\uFB00-\uFB06]/;
const WORD_CHAR=/[\p{L}\p{N}\p{M}_]/u;

export function applyTransform(p,m){
  return [p[0]*m[0]+p[1]*m[2]+m[4],p[0]*m[1]+p[1]*m[3]+m[5]];
}

// Normalize whitespace runs and optional case folding while keeping every
// output index traceable back to the exact source character span.
export function normalizeWithMap(str,matchCase=false){
  let text="";
  const map=[];
  let inSpace=false,spaceStart=0,hadExpansion=false;
  for(let i=0;i<str.length;){
    const cp=str.codePointAt(i);
    const ch=String.fromCodePoint(cp);
    const next=i+ch.length;
    if(/\s/.test(ch)){
      if(!inSpace){inSpace=true;spaceStart=i}
      i=next;
      continue;
    }
    if(inSpace){
      text+=" ";
      map.push({start:spaceStart,end:i,space:true});
      inSpace=false;
    }
    const piece=matchCase?ch:ch.toLowerCase();
    if(piece.length!==ch.length)hadExpansion=true;
    for(let k=0;k<piece.length;k++){
      text+=piece[k];
      map.push({start:i,end:next,space:false});
    }
    i=next;
  }
  if(inSpace){
    text+=" ";
    map.push({start:spaceStart,end:str.length,space:true});
  }
  return {text,map,hadExpansion};
}

export function normalizeQuery(raw,matchCase=false){
  return normalizeWithMap(String(raw||"").trim(),matchCase).text.trim();
}

function isBoundary(text,start,end){
  const prev=start-(/[\uDC00-\uDFFF]/.test(text[start-1])?2:1);
  const before=prev>=0?String.fromCodePoint(text.codePointAt(prev)):"";
  const after=end<text.length?String.fromCodePoint(text.codePointAt(end)):"";
  return (!before||!WORD_CHAR.test(before))&&(!after||!WORD_CHAR.test(after));
}

function countOccurrences(text,query,wholeWord){
  if(!query||!text)return 0;
  let count=0,pos=0;
  while(pos<=text.length-query.length){
    const idx=text.indexOf(query,pos);
    if(idx<0)break;
    const end=idx+query.length;
    if(!wholeWord||isBoundary(text,idx,end)){
      count++;
      pos=end;
    }else pos=idx+1;
  }
  return count;
}

function toRect(box,vpW,vpH){
  if(box[2]<=0||box[3]<=0||box[0]>=vpW||box[1]>=vpH)return null;
  let x1=Math.max(0,Math.floor((box[0]/vpW)*unit));
  let y1=Math.max(0,Math.floor((box[1]/vpH)*unit));
  let x2=Math.min(unit,Math.ceil((box[2]/vpW)*unit));
  let y2=Math.min(unit,Math.ceil((box[3]/vpH)*unit));
  if(x2-x1<10){
    const mid=Math.round((x1+x2)/2);
    x1=Math.max(0,Math.min(unit-10,mid-5));
    x2=x1+10;
  }
  if(y2-y1<10){
    const mid=Math.round((y1+y2)/2);
    y1=Math.max(0,Math.min(unit-10,mid-5));
    y2=y1+10;
  }
  const r=[x1,y1,x2-x1,y2-y1];
  return validRect(r)?r:null;
}

function itemMetrics(item,styles,vp){
  const str=typeof item?.str==="string"?item.str:"";
  const hasInk=str.trim().length>0;
  const style=styles?.[item.fontName];
  if(item.dir==="ttb"||item.dir==="btt"||style?.vertical)return {ok:false,reason:"vertical",str,hasInk};
  if(item.dir==="rtl"||RTL.test(str))return {ok:false,reason:"rtl",str,hasInk};
  const tr=item.transform;
  if(!Array.isArray(tr)||tr.length!==6||!tr.every(Number.isFinite))return {ok:false,reason:"invalid_box",str,hasInk};
  const [a,b,c,d,tx,ty]=tr;
  const lenU=Math.hypot(a,b),lenV=Math.hypot(c,d);
  if(lenU<1e-4||lenV<1e-4)return {ok:false,reason:"invalid_box",str,hasInk};
  const ux=a/lenU,uy=b/lenU,vx=c/lenV,vy=d/lenV;
  if(Math.abs(ux*vy-uy*vx)<0.5)return {ok:false,reason:"skewed",str,hasInk};
  const w=Number(item.width),h=Math.max(Number(item.height)||0,lenV);
  if(!Number.isFinite(w)||!Number.isFinite(h)||h<=0||w<0||(hasInk&&w<=0))return {ok:false,reason:"invalid_box",str,hasInk};

  const m=vp.transform;
  const start=applyTransform([tx,ty],m);
  const end=applyTransform([tx+ux*w,ty+uy*w],m);
  const topPt=applyTransform([tx+vx*h,ty+vy*h],m);
  const vh=Math.hypot(topPt[0]-start[0],topPt[1]-start[1]);
  const dvx=end[0]-start[0],dvy=end[1]-start[1],vLen=Math.hypot(dvx,dvy);
  if(hasInk&&(vLen<1e-3||vh<1e-3))return {ok:false,reason:"invalid_box",str,hasInk};

  let vu;
  if(vLen>=1e-3){
    if(Math.min(Math.abs(dvx),Math.abs(dvy))>0.04*vLen)return {ok:false,reason:"skewed",str,hasInk};
    vu=[dvx/vLen,dvy/vLen];
  }else{
    const dirPt=applyTransform([tx+ux,ty+uy],m);
    const dx=dirPt[0]-start[0],dy=dirPt[1]-start[1],dl=Math.hypot(dx,dy);
    if(dl<1e-4)return {ok:false,reason:"invalid_box",str,hasInk};
    vu=[dx/dl,dy/dl];
  }

  const rawAsc=Number.isFinite(style?.ascent)&&style.ascent>0?style.ascent:0.92;
  const rawDesc=Number.isFinite(style?.descent)&&style.descent<0?style.descent:-0.26;
  const asc=Math.max(0.78,Math.min(1.25,rawAsc));
  const desc=Math.min(-0.18,Math.max(-0.48,rawDesc));
  const corners=[
    applyTransform([tx+vx*desc*h,ty+vy*desc*h],m),
    applyTransform([tx+ux*w+vx*desc*h,ty+uy*w+vy*desc*h],m),
    applyTransform([tx+ux*w+vx*asc*h,ty+uy*w+vy*asc*h],m),
    applyTransform([tx+vx*asc*h,ty+vy*asc*h],m)
  ];
  const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
  const box=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
  if(hasInk&&(box[2]<=0||box[3]<=0||box[0]>=vp.width||box[1]>=vp.height))
    return {ok:false,reason:"off_page",str,hasInk};
  return {ok:true,str,hasInk,start,end,vu,vh,box,hasEOL:Boolean(item.hasEOL),hasLigature:LIGATURE.test(str)};
}

// Build a transient per-page text layout index from PDF.js getTextContent().
// Pure geometry; zero DOM or network dependencies.
export function indexPage({page,viewport,items,styles={}}){
  const segments=[],skipped=[],rawParts=[];
  let searchable=false,cur=null,pendingSpace=false,breakNext=true;

  function flush(){
    if(cur&&cur.items.length){
      segments.push(cur);
      let piece="";
      for(let i=0;i<cur.items.length;i++){
        if(i>0&&cur.joinSpaces[i-1]&&piece&&!piece.endsWith(" ")&&!/^\s/.test(cur.items[i].str))piece+=" ";
        piece+=cur.items[i].str;
      }
      if(piece.trim())rawParts.push(piece.trim());
    }
    cur=null;pendingSpace=false;
  }

  for(const item of items||[]){
    if(typeof item?.str!=="string"){
      if(item?.hasEOL){flush();breakNext=true}
      continue;
    }
    if(item.str.trim().length>0)searchable=true;

    if(!item.str.length){
      if(item.hasEOL){flush();breakNext=true}
      continue;
    }

    const info=itemMetrics(item,styles,viewport);
    if(!info.ok){
      flush();breakNext=true;
      if(info.hasInk){
        skipped.push({str:info.str,reason:info.reason});
        rawParts.push(info.str.trim());
      }
      continue;
    }

    if(!info.hasInk){
      if(cur)pendingSpace=true;
      if(info.hasEOL){flush();breakNext=true}
      continue;
    }

    if(cur&&!breakNext){
      const prev=cur.items[cur.items.length-1];
      const sameDir=info.vu[0]*prev.vu[0]+info.vu[1]*prev.vu[1]>0.998;
      const heightRatio=Math.max(info.vh,prev.vh)/Math.min(info.vh,prev.vh);
      const dx=info.start[0]-prev.end[0],dy=info.start[1]-prev.end[1];
      const along=dx*prev.vu[0]+dy*prev.vu[1];
      const perp=Math.abs(-dx*prev.vu[1]+dy*prev.vu[0]);
      const maxH=Math.max(info.vh,prev.vh),minH=Math.min(info.vh,prev.vh);
      const sameLine=sameDir&&heightRatio<=1.6&&perp<=0.38*maxH&&along>=-0.35*minH&&along<=1.85*maxH;
      if(!sameLine)flush();
      else if(along>0.14*minH)pendingSpace=true;
    }else{
      flush();
    }

    if(!cur)cur={items:[],joinSpaces:[]};
    else cur.joinSpaces.push(pendingSpace);
    cur.items.push(info);
    pendingSpace=false;
    breakNext=info.hasEOL;
    if(info.hasEOL)flush();
  }
  flush();

  const rawText=rawParts.join(" ");
  return {page,viewport:{width:viewport.width,height:viewport.height},searchable,segments,skipped,rawText};
}

export function findInIndex(indexed,{query,matchCase=false,wholeWord=false,maxRegions=Infinity}){
  const normQuery=normalizeQuery(query,matchCase);
  if(!normQuery)return {page:indexed.page,searchable:indexed.searchable,candidates:[],unresolved:0,reasons:[]};
  const candidates=[],seen=new Map();
  let matchedCount=0;
  const vpW=indexed.viewport.width,vpH=indexed.viewport.height;

  for(const seg of indexed.segments){
    let segText="";
    const segMap=[];
    for(let idx=0;idx<seg.items.length;idx++){
      const it=seg.items[idx];
      if(idx>0){
        const needSpace=seg.joinSpaces[idx-1]&&segText.length>0&&!segText.endsWith(" ")&&!/^\s/.test(it.str);
        if(needSpace){
          segText+=" ";
          segMap.push({gap:true});
        }
      }
      const norm=normalizeWithMap(it.str,matchCase);
      let startAt=0;
      if(segText.endsWith(" ")&&norm.text.startsWith(" "))startAt=1;
      for(let k=startAt;k<norm.text.length;k++){
        segText+=norm.text[k];
        segMap.push({itemIdx:idx,start:norm.map[k].start,end:norm.map[k].end,space:norm.map[k].space});
      }
    }

    let pos=0;
    while(pos<=segText.length-normQuery.length){
      const found=segText.indexOf(normQuery,pos);
      if(found<0)break;
      const end=found+normQuery.length;
      if(wholeWord&&!isBoundary(segText,found,end)){pos=found+1;continue}

      const touched=[];
      let firstSpan=null,lastSpan=null;
      for(let k=found;k<end;k++){
        const entry=segMap[k];
        if(entry.gap)continue;
        if(!firstSpan)firstSpan=entry;
        lastSpan=entry;
        if(touched[touched.length-1]!==entry.itemIdx)touched.push(entry.itemIdx);
      }

      if(touched.length&&firstSpan&&lastSpan){
        const firstItem=seg.items[firstSpan.itemIdx];
        const lastItem=seg.items[lastSpan.itemIdx];
        const leadText=firstItem.str.slice(0,firstSpan.start).trim().length>0;
        const trailText=lastItem.str.slice(lastSpan.end).trim().length>0;
        const hasLig=touched.some(i=>seg.items[i].hasLigature);
        // Never infer character widths by evenly splitting a proportional-font run.
        // Cover the full spanning run(s) and label clearly for human adjustment.
        const broad=leadText||trailText||hasLig;
        const reasons=[];
        if(leadText||trailText)reasons.push("partial_run");
        if(hasLig)reasons.push("ligature");

        let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,maxH=0;
        const vu=firstItem.vu;
        for(const i of touched){
          const b=seg.items[i].box;
          minX=Math.min(minX,b[0]);minY=Math.min(minY,b[1]);
          maxX=Math.max(maxX,b[2]);maxY=Math.max(maxY,b[3]);
          maxH=Math.max(maxH,seg.items[i].vh);
        }
        const horizontal=Math.abs(vu[0])>=Math.abs(vu[1]);
        const padAlong=Math.max(0.8,0.08*maxH),padPerp=Math.max(0.6,0.06*maxH);
        const px=horizontal?padAlong:padPerp,py=horizontal?padPerp:padAlong;
        const rect=toRect([minX-px,minY-py,maxX+px,maxY+py],vpW,vpH);
        if(rect){
          matchedCount++;
          const key=rect.join(",");
          // A single proportional text run can contain several hits. Report
          // them together so accepting one cannot silently cover the others.
          const previous=seen.get(key);
          if(previous){
            previous.occurrences++;
            previous.broad=true;
          }else{
            if(candidates.length>=maxRegions)throw Error("findLimit");
            const candidate={page:indexed.page,rect,broad,reasons,occurrences:1};
            seen.set(key,candidate);
            candidates.push(candidate);
          }
        }
      }
      pos=end;
    }
  }

  const reasons=new Set();
  let skippedHits=0;
  for(const item of indexed.skipped){
    const n=normalizeQuery(item.str,matchCase);
    const hits=countOccurrences(n,normQuery,wholeWord);
    if(hits>0){skippedHits+=hits;reasons.add(item.reason)}
  }
  const fallbackText=normalizeQuery(indexed.rawText,matchCase);
  const fallbackCount=countOccurrences(fallbackText,normQuery,wholeWord);
  const unplacedCross=Math.max(0,fallbackCount-matchedCount-skippedHits);
  if(unplacedCross>0)reasons.add("layout_break");
  const unresolved=Math.max(skippedHits,Math.max(0,fallbackCount-matchedCount));

  return {page:indexed.page,searchable:indexed.searchable,candidates,unresolved,reasons:[...reasons]};
}

export function findInPage({page,viewport,items,styles={},query,matchCase=false,wholeWord=false}){
  return findInIndex(indexPage({page,viewport,items,styles}),{query,matchCase,wholeWord});
}

export function overlapInfo(rect,existingBoxes){
  if(!validRect(rect))return {coveredBy:null,overlaps:[]};
  const [x,y,w,h]=rect,area=w*h;
  const overlaps=[];
  let coveredBy=null;
  for(const box of existingBoxes||[]){
    const b=box.rect;
    if(!validRect(b))continue;
    const ix=Math.max(x,b[0]),iy=Math.max(y,b[1]);
    const ix2=Math.min(x+w,b[0]+b[2]),iy2=Math.min(y+h,b[1]+b[3]);
    if(ix2>ix&&iy2>iy){
      const inter=(ix2-ix)*(iy2-iy);
      overlaps.push(box.id);
      if(!coveredBy&&inter===area)coveredBy=box.id;
    }
  }
  return {coveredBy,overlaps};
}

// Allocate fresh area IDs by per-page multiplicity slot so multiple matches on
// the same page never overwrite each other and existing marks stay intact.
// Refuses atomically if remaining area capacity is insufficient.
export function planCommit(areas,selectedCandidates,maxAreas=32,nextSerial=0){
  const byPage=new Map();
  for(const cand of selectedCandidates||[]){
    if(!validRect(cand.rect))throw Error("bounds");
    if(!byPage.has(cand.page))byPage.set(cand.page,[]);
    byPage.get(cand.page).push(cand);
  }
  let needed=0;
  for(const list of byPage.values())needed=Math.max(needed,list.length);
  if(!needed)throw Error("noChange");
  const available=Math.max(0,maxAreas-areas.length);
  if(needed>available){
    const err=Error("capacity");
    err.needed=needed;
    err.available=available;
    throw err;
  }
  let serial=nextSerial;
  const created=Array.from({length:needed},()=>({id:"M"+(++serial),boxes:{}}));
  const assignments=new Map();
  for(const [page,matches] of byPage){
    for(const [i,c] of matches.entries()){
      created[i].boxes[page]=c.rect;
      assignments.set(c,created[i].id);
    }
  }
  return {
    areas:[...areas,...created],
    assignments,
    serial,
    addedIds:created.map(a=>a.id),
    count:selectedCandidates.length
  };
}
