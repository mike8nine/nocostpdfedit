// Run after node build.mjs. No network or browser required.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {definitions} from "../src/batch/assistant.js";
import {policy} from "../src/fit/build.mjs";
import {slug} from "../src/batch/build.mjs";
import {choices,repeat,validRect,pixels,missing} from "../src/batch/model.js";
import {normalizeWithMap,findInPage,overlapInfo,planCommit} from "../src/batch/search.js";
const read=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
const tool=JSON.parse(read("tools.json")).tools.find(item=>item.id===slug);
assert.deepEqual(tool.tools,definitions);
assert.equal(tool.languages.length,10);
assert.ok(read("llms.txt").includes(tool.guide));
const headers=read("_headers");
for(const prefix of ["/","/:locale/"])
  assert.ok(headers.includes(prefix+slug+"\n  Content-Security-Policy: "+policy+"; frame-ancestors 'none'\n  Cache-Control: no-store"));
for(const code of tool.languages){
  const prefix=code==="en"?"":code+"/";
  const page=read(prefix+slug+".html"),guide=read(prefix+"help/"+slug+".html"),md=read(prefix+"help/"+slug+".md");
  const version=page.match(/\/batch\/app.js\?v=([a-f0-9]{16})"/)[1];
  for(const name of ["app.js","assistant.js","pdf.js","model.js","search.js","workspace.css"]){
    const src=readFileSync(new URL("../src/batch/"+name,import.meta.url),"utf8");
    assert.equal(read("batch/"+name),src.replaceAll("BUILD_ID",version));
    assert.doesNotMatch(src,/\b(localStorage|sessionStorage|indexedDB|sendBeacon|XMLHttpRequest|WebSocket|eval)\b/);
  }
  for(const html of [page,guide]){
    assert.ok(html.includes(policy));
    assert.doesNotMatch(html,/\{\{|\}\}|googleads|googlesyndication|<iframe|adsbygoogle|BUILD_ID|undefined/);
    assert.ok(html.includes("workspace.css?v="+version));
  }
  assert.ok(page.includes('href="/'+prefix+'help/'+slug+'"'));
  assert.ok(md.includes('/'+prefix+slug+'?demo=1')&&definitions.every(d=>md.includes(d.name)));
  for(const source of ["index","redact-pdf","redact-bank-statement","redact-payslip","redact-medical-records"])
    assert.ok(read(prefix+source+".html").includes('href="/'+prefix+slug+'"'));
  for(const dir of ["","help/"])assert.ok(read("sitemap.xml").includes("/"+prefix+dir+slug+"</loc>"));
}
for(const bad of [null,[],[1,1,1,1],[0,0,500,0],[-100,0,100,100],[9001,0,1000,100],[0,0,100,NaN]])assert.ok(!validRect(bad));
assert.deepEqual(pixels([0,0,10000,10000],673,891,1),[0,0,673,891]);
assert.deepEqual(choices("range","1-3, 5-7, 9","3, 5-6",9),[1,2,7,9]);
const base={width:500,height:600,rotation:0,left:1,bottom:3};
const sizes=[base,base,{...base,left:2},{...base,rotation:180},{...base,width:499},{...base,bottom:0},base];
const custom=[500,600,300,450],first=[0,0,1000,1000];
const marks=[{id:"M1",boxes:{1:first,2:custom}}];
const updated=repeat(marks,sizes,"M1",1,[1,2,3,4,5,6,7]);
assert.deepEqual(missing(updated),[3,4,5,6]);
assert.deepEqual(updated[0].boxes[2],custom);
assert.deepEqual(updated[0].boxes[7],first);
assert.equal(Object.keys(marks[0].boxes).length,2);
// Search normalization, geometry, column breaks, broad runs, overlaps and capacity
const norm=normalizeWithMap("A  \tİB",false);
assert.equal(norm.text,"a i\u0307b");
assert.equal(norm.hadExpansion,true);
assert.deepEqual(norm.map[2],{start:4,end:5,space:false});
assert.deepEqual(norm.map[3],{start:4,end:5,space:false});
const vp={width:600,height:800,transform:[1,0,0,-1,0,800]};
const run=(str,x,y,w,h=12,extra={})=>({str,dir:"ltr",width:w,height:h,transform:[h,0,0,h,x,y],fontName:"f1",hasEOL:false,...extra});
const splitRes=findInPage({page:1,viewport:vp,items:[run("SEC",50,700,24),run("RET",74,700,24),run("COL2",260,700,40)],query:"secret"});
assert.equal(splitRes.candidates.length,1);
assert.equal(splitRes.candidates[0].broad,false);
assert.equal(splitRes.unresolved,0);
const colRes=findInPage({page:1,viewport:vp,items:[run("SEC",50,700,24),run("RET",74,700,24),run("COL2",260,700,40)],query:"SECRET COL2"});
assert.equal(colRes.candidates.length,0);
assert.ok(colRes.unresolved>=1&&colRes.reasons.includes("layout_break"));
const lineRes=findInPage({page:1,viewport:vp,items:[run("Alex",50,700,30,12,{hasEOL:true}),run("Example",50,680,50)],query:"Alex Example"});
assert.equal(lineRes.candidates.length,0);
assert.ok(lineRes.unresolved>=1&&lineRes.reasons.includes("layout_break"));
const broadRes=findInPage({page:1,viewport:vp,items:[run("Holder: Alex Example",50,700,140)],query:"Alex"});
assert.equal(broadRes.candidates.length,1);
assert.equal(broadRes.candidates[0].broad,true);
assert.ok(broadRes.candidates[0].reasons.includes("partial_run"));
const twice=findInPage({page:1,viewport:vp,items:[run("Alex Alex",50,700,70)],query:"Alex"});
assert.equal(twice.candidates.length,1);
assert.equal(twice.candidates[0].occurrences,2);
assert.equal(twice.candidates[0].broad,true);
for(const str of ["𐐀Alex","Alex𐐀","Alex\u0301"]){
  assert.equal(findInPage({page:1,viewport:vp,items:[run(str,50,700,70)],query:"Alex",wholeWord:true}).candidates.length,0);
}
const outside=findInPage({page:1,viewport:vp,items:[run("Alex",700,700,30)],query:"Alex"});
assert.equal(outside.candidates.length,0);
assert.ok(outside.unresolved);
const rtlRes=findInPage({page:1,viewport:vp,items:[{...run("SECRET",50,700,50),dir:"rtl"}],query:"SECRET"});
assert.equal(rtlRes.candidates.length,0);
assert.ok(rtlRes.unresolved>=1&&rtlRes.reasons.includes("rtl"));
const vertRes=findInPage({page:1,viewport:vp,items:[{...run("SECRET",50,700,50),dir:"ttb"}],query:"SECRET"});
assert.equal(vertRes.candidates.length,0);
assert.ok(vertRes.unresolved>=1&&vertRes.reasons.includes("vertical"));
const diagRes=findInPage({page:1,viewport:vp,items:[{str:"SECRET",dir:"ltr",width:50,height:12,transform:[8.5,8.5,-8.5,8.5,100,400],fontName:"f1",hasEOL:false}],query:"SECRET"});
assert.equal(diagRes.candidates.length,0);
assert.ok(diagRes.unresolved>=1&&diagRes.reasons.includes("skewed"));
// 90-deg rotated page with nonzero crop origin [10,15] and UserUnit 1.5
const rotVp={width:370*1.5,height:250*1.5,transform:[0,1.5,1.5,0,-15*1.5,-10*1.5]};
const rotRes=findInPage({page:2,viewport:rotVp,items:[run("TOKEN",40,100,48,14)],query:"TOKEN"});
assert.equal(rotRes.candidates.length,1);
assert.ok(validRect(rotRes.candidates[0].rect));
// Overlap & atomic capacity planning
const ov=overlapInfo([1000,1000,1000,500],[{id:"M1",rect:[950,950,1100,600]}]);
assert.equal(ov.coveredBy,"M1");
const part=overlapInfo([1000,1000,1000,500],[{id:"M1",rect:[1500,1000,1000,500]}]);
assert.equal(part.coveredBy,null);
assert.deepEqual(part.overlaps,["M1"]);
for(const w of [950,999]){
  assert.deepEqual(overlapInfo([0,0,1000,100],[{id:"M1",rect:[0,0,w,100]}]),{coveredBy:null,overlaps:["M1"]});
}
const baseAreas=[{id:"M1",boxes:{1:[100,100,500,500]}}];
const plan=planCommit(baseAreas,[
  {page:1,rect:[2000,1000,1000,300]},
  {page:1,rect:[2000,3000,1000,300]},
  {page:2,rect:[4000,1000,1000,300]}
],32,1);
assert.equal(plan.areas.length,3);
assert.deepEqual(plan.addedIds,["M2","M3"]);
assert.ok(plan.areas[1].boxes[1]&&plan.areas[1].boxes[2]&&plan.areas[2].boxes[1]);
const full31=Array.from({length:31},(_,i)=>({id:"M"+(i+1),boxes:{1:[100,100,200,200]}}));
assert.throws(()=>planCommit(full31,[{page:1,rect:[1000,1000,500,300]},{page:1,rect:[1000,2000,500,300]}],32,31),e=>e.message==="capacity"&&e.needed===2&&e.available===1);
assert.equal(full31.length,31);
console.log("PASS batch pages, privacy headers, 50 links, guides, assistant contract, geometry, search and exclusions");
