// Run node build.mjs first. These checks do not require a web server.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {geometry,full,plan,turn,routes,defaults,project} from "../src/sheet/model.js";
import {validRect} from "../src/batch/model.js";
import {definitions,command} from "../src/sheet/assistant.js";
import {slug} from "../src/sheet/build.mjs";
import {policy} from "../src/fit/build.mjs";

const read=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
const manifest=JSON.parse(read("tools.json")).tools.find(t=>t.id===slug);
assert.deepEqual(manifest.tools,definitions);
assert.equal(manifest.languages.length,10);
assert.equal(manifest.presets.length,6);
assert.ok(read("llms.txt").includes(manifest.guide));
const headers=read("_headers"),map=read("sitemap.xml");
for(const path of Object.keys(routes))for(const prefix of ["/","/:locale/"])
  assert.ok(headers.includes(prefix+path+"\n  Content-Security-Policy: "+policy+"; frame-ancestors 'none'\n  Cache-Control: no-store\n  Cross-Origin-Opener-Policy: same-origin\n  X-Frame-Options: DENY"));
for(const code of manifest.languages){
  const prefix=code==="en"?"":code+"/";
  const guide=read(prefix+"help/"+slug+".html"),md=read(prefix+"help/"+slug+".md");
  const tr=JSON.parse(readFileSync(new URL("../i18n/sheet."+code+".json",import.meta.url),"utf8"));
  for(const d of definitions)assert.ok(md.includes(d.name)&&guide.includes(d.name));
  for(const from of ["index","merge-pdf","jpg-to-pdf","png-to-pdf","watermark-id-copy"])
    assert.ok(read(prefix+from+".html").includes('href="/'+prefix+slug+'"'));
  for(const [path,[kind]] of Object.entries(routes)){
    const page=read(prefix+path+".html");
    const version=page.match(/\/sheet\/app.js\?v=([a-f0-9]{16})"/)[1];
    assert.ok(page.includes(tr[kind])&&page.includes('data-kind="'+kind+'"'));
    assert.ok(page.includes('href="/'+prefix+'help/'+slug+'.md"'));
    assert.ok(map.includes("/"+prefix+path+"</loc>")&&md.includes("/"+prefix+path+"?demo=1"));
    assert.equal((page.match(/hreflang=/g)||[]).length,10);
    for(const html of [guide,page]){
      assert.ok(html.includes(policy));
      assert.doesNotMatch(html,/doubleclick|googlesyndication|adsbygoogle|google-analytics|<iframe|<form|<script[^>]*src="http|\{\{|\bundefined\b/);
    }
    for(const name of ["app.js","model.js","example.js","assistant.js","engine.js","workspace.css"]){
      const src=readFileSync(new URL("../src/sheet/"+name,import.meta.url),"utf8");
      assert.equal(read("sheet/"+name),src.replaceAll("BUILD_ID",version));
      assert.doesNotMatch(src,/\b(localStorage|sessionStorage|indexedDB|sendBeacon|XMLHttpRequest|WebSocket|fetch|eval|innerHTML)\b/);
    }
  }
}
const item={turn:0,width:856,height:540,crop:full,masks:[[0,0,10000,10000],[400,400,700,400]]};
const saved=structuredClone(item);
for(let i=0;i<4;i++)turn(item);
assert.deepEqual(item,saved);
assert.throws(()=>geometry({...defaults,marginMm:50,rows:6,gapMm:40}));
assert.throws(()=>plan([item],{...defaults,widthMm:110}));
assert.throws(()=>plan([{...item,turn:1}],{...defaults,widthMm:90}));
const pair=plan([item,item],{...defaults,columns:1,widthMm:85.6}).pages[0];
assert.ok(Math.abs(pair[0].height-54)<1e-8);
assert.ok(Math.abs(pair[1].y-pair[0].y-54-5)<1e-8);
const clipped=plan([{...item,crop:[1000,1200,9000,8800]}],defaults);
assert.equal(project(clipped.pages[0][0],clipped.w,clipped.h).length,1);
let cases=0;
for(const paper of ["A4","Letter"])for(const landscape of [false,true])for(const ruler of [false,true])
for(const marginMm of [0,10])for(const gapMm of [0,5])
for(let rows=1;rows<=6;rows++)for(let columns=1;columns<=6;columns++){
  const o={...defaults,paper,landscape,ruler,marginMm,gapMm,rows,columns};
  const items=Array.from({length:40},(_,i)=>({...item,turn:i%4}));
  const {w,h,pages}=plan(items,o);
  assert.equal(pages.length,Math.ceil(40/(rows*columns)));
  for(const p of pages)for(const box of p){
    assert.ok(box.x>=marginMm-1e-7&&box.y>=marginMm-1e-7);
    assert.ok(box.x+box.width<=w-marginMm+1e-7&&box.y+box.height<=h-marginMm-(ruler?12:0)+1e-7);
    assert.ok(project(box,w,h).every(validRect));
  }
  cases++;
}
const job={status:()=>({revision:2,state:"editing",items:[{id:"I1"}]})};
for(const d of definitions){
  assert.equal(command(d.name,{revision:2,private:"abc"},job).error,"invalid_request");
  assert.doesNotMatch(d.name,/download|approve|mask|crop|stamp|upload|paste|file/);
}
assert.equal(command("set_output_limit",{revision:1,bytes:1024},job).error,"stale_revision");
console.log("PASS 60 workspace pages, 20 guides, 50 entry links, assistant schemas and "+cases+" print grids.");
