// Run node build.mjs first. No dependencies or network required.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {routes,region,selection,darkBand,summary,cropPixels} from "../src/privacy/model.js";
import {command,definitions,enable} from "../src/privacy/assistant.js";
import {slug} from "../src/privacy/build.mjs";
import {policy} from "../src/fit/build.mjs";
const read=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
const manifest=JSON.parse(read("tools.json")).tools.find(t=>t.id===slug);
assert.deepEqual(manifest.tools,definitions);
assert.equal(manifest.languages.length,10);
assert.equal(manifest.presets.length,7);
assert.equal(definitions.length,8);
assert.ok(read("llms.txt").includes(manifest.guide));
const headers=read("_headers"),map=read("sitemap.xml");
assert.ok(!headers.includes("\n/:locale\n"));
for(const path of Object.keys(routes))for(const pre of ["/","/:locale/"])
  assert.ok(headers.includes(pre+path+"\n  Content-Security-Policy: "+policy+"; frame-ancestors 'none'\n  Cache-Control: no-store\n  Cross-Origin-Opener-Policy: same-origin\n  X-Frame-Options: DENY"));
for(const code of manifest.languages){
  const prefix=code==="en"?"":code+"/";
  const guide=read(prefix+"help/"+slug+".html"),md=read(prefix+"help/"+slug+".md");
  const tr=JSON.parse(read("../i18n/privacy."+code+".json"));
  for(const d of definitions)assert.ok(md.includes(d.name)&&guide.includes(d.name));
  for(const k of ["limits","blocked","textWarning","aiNote"])assert.ok(md.includes(tr[k])&&guide.includes(tr[k]));
  for(const from of ["index","edit-pdf","redact-pdf","extract-pdf-pages","ocr-pdf"])
    assert.ok(read(prefix+from+".html").includes('href="/'+prefix+slug+'"'),from);
  for(const [path,kind] of Object.entries(routes)){
    const page=read(prefix+path+".html");
    const version=page.match(/\/privacy-check\/app.js\?v=([a-f0-9]{16})"/)[1];
    assert.ok(page.includes(tr[kind])&&page.includes('data-kind="'+kind+'"'));
    assert.ok(page.includes('href="/'+prefix+'help/'+slug+'.md"'));
    assert.ok(map.includes("/"+prefix+path+"</loc>")&&md.includes("/"+prefix+path+"?demo=1"));
    assert.equal((page.match(/hreflang=/g)||[]).length,10);
    for(const html of [guide,page]){
      assert.ok(html.includes(policy));
      assert.doesNotMatch(html,/doubleclick|googlesyndication|adsbygoogle|google-analytics|<iframe|<form|<script[^>]*src="http|\{\{|\bundefined\b/);
    }
    const ids=[...page.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(new Set(ids).size,ids.length);
    for(const name of ["app.js","model.js","example.js","assistant.js","inspect.js","copy.js","workspace.css"]){
      const src=read("../src/privacy/"+name);
      assert.equal(read("privacy-check/"+name),src.replaceAll("BUILD_ID",version));
      assert.doesNotMatch(src,/\b(localStorage|sessionStorage|indexedDB|sendBeacon|XMLHttpRequest|WebSocket|fetch|eval|innerHTML|readText)\b/);
      if(name==="app.js")for(const [,id] of src.matchAll(/\$\("([^"]+)"\)/g))assert.ok(ids.includes(id),id);
    }
  }
}
assert.deepEqual(selection([3,1,2],3),[1,2,3]);
for(const ids of [[1,1],[0],[3],[],["1"],[1.1]])assert.throws(()=>selection(ids,2));
assert.deepEqual(region([9100,4200],[100,500]),[100,500,9000,3700]);
for(const b of [[10001,300],[-2,400],[3,4],[12.5,700]])assert.throws(()=>region([0,0],b));
let count=0;
for(const width of [309,780,1111,1800,2600])
  for(const height of [392,799,1800,2600])
    for(let i=0;i<60;i++){
      const left=i*102,top=i*37;
      const r=[left,top,9600-left,9980-top];
      const [x,y,w,h]=cropPixels(r,width,height);
      assert.ok(x*10000>=left*width&&y*10000>=top*height);
      assert.ok((x+w)*10000<=9600*width&&(y+h)*10000<=9980*height);
      count++;
    }
const img={data:new Uint8Array(64*64*4),width:64,height:64};
for(const [x,y] of [[0,0],[1,1],[32,50]])assert.equal(darkBand(img,[x,y],[1,0],[0,1],29,10),true);
img.data.fill(255);
assert.equal(darkBand(img,[0,4],[1,0],[0,1],29,10),false);
const report=summary({global:{metadata:1},pages:[{n:2,text:"hidden",comments:2,details:["Secret"]}]});
assert.deepEqual(report.comments,{count:2,pages:[2]});
assert.doesNotMatch(JSON.stringify(report),/hidden|Secret/);
const job={status:()=>({revision:2,state:"editing",pages:3})};
for(const d of definitions){
  assert.equal(d.inputSchema.additionalProperties,false);
  assert.equal(command(d.name,{extra:true},job).error,"invalid_request");
}
assert.equal(command("preview_private_copy",{revision:2},job).error,"human_consent_required");
const registry=new Map();
const session=enable({registerTool:t=>registry.set(t.name,t),unregisterTool:k=>registry.delete(k)},job);
await session.ready;
assert.equal(registry.size,8);
const saved=registry.get("get_privacy_job");
session.stop();
assert.equal(registry.size,0);
assert.equal(saved.execute().error,"disabled");
console.log("PASS 70 privacy workspaces, 20 guides, 50 links, assistant schemas, revocation and "+count+" crop boundaries.");
