export const routes=Object.fromEntries(["merge-double-sided-scans","merge-odd-even-pdf","interleave-pdf","alternate-mix-pdf","merge-front-back-scans","reverse-even-pages-pdf","rotate-every-other-page","single-sided-scanner-to-double-sided-pdf"]
  .map((path,i)=>[path,["title","odd","interleave","alternate","frontBack","reverseEven","turnEven","simplex"][i]]));
export const modes=["two","one","images","mixed"],turns=[0,90,180,270];
export const pageLimit=100,byteLimit=64*1024*1024;
const ensure=(condition,reason="invalid")=>{if(!condition)throw Error(reason)};
export function defaults(kind){
  const even=kind==="reverseEven"||kind==="turnEven";
  return {mode:even?"mixed":"two",reverse:[false,!["odd","interleave","alternate","turnEven"].includes(kind)],
    rotation:[0,kind==="turnEven"?180:0],split:0};
}
export function lengths(groups,options){
  const [a,b]=groups.map(g=>g.length);
  if(options.mode==="one"){
    const split=options.split===0?Math.ceil(a/2):options.split;
    ensure(Number.isInteger(split)&&split>0&&split<a,"splitHint");
    return [split,a-split];
  }
  if(options.mode==="mixed")return [Math.ceil(a/2),Math.floor(a/2)];
  return [a,b];
}
export function create(groups,options){
  ensure(modes.includes(options.mode)&&options.rotation.length===2&&options.rotation.every(d=>turns.includes(d)));
  const [n,m]=lengths(groups,options);
  ensure(n&&m&&n+m<=pageLimit,"capacity");
  let parts=groups;
  if(options.mode==="one")parts=[groups[0].slice(0,n),groups[0].slice(n)];
  if(options.mode==="mixed")parts=[0,1].map(side=>groups[0].filter((_,i)=>i%2===side));
  const stacks=parts.map((pages,side)=>{
    const rows=pages.map(row=>({id:row.id,turn:options.rotation[side]}));
    return options.reverse[side]?rows.reverse():rows;
  });
  const result={stacks,excluded:[]};
  validate(result,groups.flat());
  return result;
}
export function validate(plan,source){
  const ids=new Set(source.map(r=>r.id));
  ensure(ids.size===source.length&&plan.stacks.length===2);
  for(const entry of [...plan.stacks.flat(),...plan.excluded]){
    if(entry.gap||entry.blank){ensure(!entry.id&&!(entry.gap&&entry.blank));continue}
    ensure(ids.delete(entry.id)&&turns.includes(entry.turn));
  }
  ensure(!ids.size);
  const rows=plan.stacks.flat();
  ensure(rows.some(r=>r.id)&&rows.filter(r=>!r.gap).length<=pageLimit&&
    plan.stacks.every(s=>s.length<=pageLimit),"capacity");
}
export function edit(plan,action,source){
  const {side,at,type,to,other}=action;
  ensure([0,1].includes(side)&&Number.isInteger(at)&&at>=0);
  const stacks=plan.stacks.map(a=>a.slice()),excluded=plan.excluded.slice();
  const a=stacks[side],entry=a[at];
  if(type==="blank"||type==="gap"){
    // Only fill a short stack. Insertion shifts everything below it by one sheet.
    ensure(a.length<stacks[1-side].length&&at<=a.length);
    a.splice(at,0,{[type]:true});
  }else if(type==="reverse")a.reverse();
  else if(type==="rotateStack")stacks[side]=a.map(e=>e.id?{...e,turn:(e.turn+90)%360}:e);
  else{
    ensure(entry);
    if(type==="exclude"){
      if(entry.id)excluded.push(entry);
      a.splice(at,1);
    }else if(type==="rotate"){
      ensure(entry.id);a[at]={...entry,turn:(entry.turn+90)%360};
    }else if(type==="swap"){
      ensure([0,1].includes(other)&&Number.isInteger(to)&&stacks[other][to]);
      a[at]=stacks[other][to];stacks[other][to]=entry;
    }else if(type==="move"){
      ensure(Number.isInteger(to)&&to>=0&&to<a.length);
      a.splice(at,1);a.splice(to,0,entry);
    }else throw Error("invalid");
  }
  const next={stacks,excluded};validate(next,source);return next;
}
export const size=plan=>Math.max(...plan.stacks.map(a=>a.length));
export function inspectPlan(plan){
  const [a,b]=plan.stacks,rows=[...a,...b];
  let unresolved=0;
  for(let i=0;i<size(plan);i++)if(!a[i]||!b[i]||(!a[i].id&&!b[i].id))unresolved++;
  return {sheets:size(plan),unresolved,excluded:plan.excluded.length,blankInserted:rows.filter(r=>r.blank).length,
    gaps:rows.filter(r=>r.gap).length,pages:rows.filter(r=>!r.gap).length};
}
export function ordered(plan,source){
  validate(plan,source);ensure(!inspectPlan(plan).unresolved,"mismatch");
  const map=new Map(source.map(r=>[r.id,r]));
  const result=[];
  for(let i=0;i<size(plan);i++){
    const pair=plan.stacks.map(a=>a[i]);
    for(const [side,r] of pair.entries()){
      if(r.gap)continue;
      if(r.id)result.push({...map.get(r.id),turn:r.turn});
      else{
        const match=pair[1-side],other=map.get(match.id);
        const [width,height]=match.turn%180?[other.height,other.width]:[other.width,other.height];
        result.push({blank:true,id:"blank-"+i,width,height,turn:0});
      }
    }
  }
  return result;
}
// These are review hints, never reasons to remove a page.
export function features(bytes){
  const data=new Uint8Array(bytes.length/4);
  let dark=0,ink=0;
  for(let i=0,j=0;i<bytes.length;i+=4,j++){
    const d=255-Math.min(bytes[i],bytes[i+1],bytes[i+2]);
    data[j]=d;ink+=d;if(d>45)dark++;
  }
  return {data,blank:dark<=data.length*.001&&ink<=data.length*9};
}
export function warnings(pages){
  const flags=pages.map(()=>new Set()),thumbs=pages.map(p=>p.signature);
  for(const [i,t] of thumbs.entries()){
    if(t.blank){flags[i].add("blankFlag");continue}
    for(let j=0;j<i;j++){
      const u=thumbs[j];
      if(u.blank||u.data.length!==t.data.length||Math.abs(pages[i].width/pages[i].height-pages[j].width/pages[j].height)>.01)continue;
      let delta=0;
      for(let k=0;k<t.data.length&&delta<=t.data.length*1.1;k++)delta+=Math.abs(t.data[k]-u.data[k]);
      if(delta<=t.data.length*1.1){flags[i].add("duplicate");flags[j].add("duplicate")}
    }
  }
  return flags;
}
export function diagnostics(plan,source){
  const map=new Map(source.map(r=>[r.id,r])),first=plan.stacks.flat().find(r=>r.id);
  const dims=r=>{
    const p=map.get(r.id);
    return r.turn%180?[p.height,p.width]:[p.width,p.height];
  };
  const [w,h]=dims(first);
  const tags=new Map(),counts={blankFlag:0,duplicate:0,mixedSize:0,turned:0};
  for(const row of plan.stacks.flat()){
    if(!row.id)continue;
    const page=map.get(row.id),list=[...page.flags],[width,height]=dims(row);
    if(Math.abs(Math.max(width,height)-Math.max(w,h))>2||Math.abs(Math.min(width,height)-Math.min(w,h))>2)list.push("mixedSize");
    const angle=r=>((map.get(r.id).angle||0)+r.turn)%360;
    if(angle(row)!==angle(first)||(width>height)!==(w>h))list.push("turned");
    for(const k of list)counts[k]++;
    tags.set(row.id,list);
  }
  return {tags,counts};
}
