// Run after node build.mjs. No network or browser required.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {definitions} from "../src/batch/assistant.js";
import {policy} from "../src/fit/build.mjs";
import {slug} from "../src/batch/build.mjs";
import {choices,repeat,validRect,pixels,missing} from "../src/batch/model.js";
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
  for(const name of ["app.js","assistant.js","pdf.js","model.js","workspace.css"]){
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
console.log("PASS batch pages, privacy headers, 50 links, guides, assistant contract, geometry and exclusions");
