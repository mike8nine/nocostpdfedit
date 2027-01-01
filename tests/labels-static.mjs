// Run node build.mjs first. These checks do not require a web server.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stocks,validate,whole,validCrop,layout,routes,defaults,compatible,restore,template,suggest,warnings} from "../src/labels/model.js";

import {definitions,command} from "../src/labels/assistant.js";
import {slug} from "../src/labels/build.mjs";
import {policy} from "../src/fit/build.mjs";

const read=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
const manifest=JSON.parse(read("tools.json")).tools.find(t=>t.id===slug);
assert.deepEqual(manifest.tools,definitions);
assert.equal(manifest.languages.length,10);
assert.equal(manifest.presets.length,6);
assert.ok(read("llms.txt").includes(manifest.guide));
const headers=read("_headers"),sitemap=read("sitemap.xml");
for(const path of Object.keys(routes))for(const prefix of ["/","/:locale/"])
  assert.ok(headers.includes(prefix+path+"\n  Content-Security-Policy: "+policy+"; frame-ancestors 'none'\n  Cache-Control: no-store\n  Cross-Origin-Opener-Policy: same-origin\n  X-Frame-Options: DENY"));
for(const code of manifest.languages){
  const prefix=code==="en"?"":code+"/";
  const guide=read(prefix+"help/"+slug+".html"),md=read(prefix+"help/"+slug+".md");
  const tr=JSON.parse(readFileSync(new URL("../i18n/labels."+code+".json",import.meta.url),"utf8"));
  for(const d of definitions)assert.ok(md.includes(d.name)&&guide.includes(d.name));
  for(const key of ["clean","vector"]){
    const warning=tr[key]+" — "+tr[key+"Hint"];
    assert.ok(md.includes(warning)&&guide.includes(warning),code+" "+key+" output guidance");
  }
  for(const from of ["index","rotate-pdf","extract-pdf-pages","split-pdf"])
    assert.ok(read(prefix+from+".html").includes('href="/'+prefix+slug+'"'));
  for(const [path,[kind]] of Object.entries(routes)){
    const page=read(prefix+path+".html");
    const version=page.match(/\/labels\/app.js\?v=([a-f0-9]{16})"/)[1];
    assert.ok(page.includes(tr[kind])&&page.includes('data-kind="'+kind+'"'));
    assert.ok(page.includes('href="/'+prefix+'help/'+slug+'.md"'));
    assert.ok(sitemap.includes("/"+prefix+path+"</loc>")&&md.includes("/"+prefix+path+"?demo=1"));
    assert.equal((page.match(/hreflang=/g)||[]).length,10);
    for(const html of [guide,page]){
      assert.ok(html.includes(policy));
      assert.doesNotMatch(html,/doubleclick|googlesyndication|adsbygoogle|google-analytics|<iframe|<form|<script[^>]*src="http|\{\{|\bundefined\b/);
    }
    for(const name of ["app.js","model.js","example.js","assistant.js","engine.js","workspace.css"]){
      const src=readFileSync(new URL("../src/labels/"+name,import.meta.url),"utf8");
      assert.equal(read("labels/"+name),src.replaceAll("BUILD_ID",version));
      assert.doesNotMatch(src,/\b(sessionStorage|indexedDB|sendBeacon|XMLHttpRequest|WebSocket|fetch|eval|innerHTML)\b/);
    }
  }
}
const page={w:215.9,h:279.4,rotation:0,turn:90,crop:[31.75,19,152.4,101.6]};
assert.equal(layout(page,defaults).scale,1);
assert.ok(layout(page,{...defaults,fit:false,stock:"metric"}).clipped);
assert.ok(Math.abs(layout(page,{...defaults,stock:"metric"}).scale-100/101.6)<1e-8);
assert.ok(!compatible(page,{...page,rotation:90}));
assert.ok(!validCrop([0,5,500,12],page));
assert.deepEqual(whole(page),[0,0,215.9,279.4]);
const saved=template({...page,id:"P1",file:"private",address:"private",map:"private"},defaults);
assert.deepEqual(restore(page,saved),defaults);
assert.doesNotMatch(JSON.stringify(saved),/P1|private/);
assert.throws(()=>restore(page,{...saved,rotation:270}));
assert.throws(()=>restore(page,{...saved,crop:[0,0,999,999]}));
for(const bad of [{stock:"constructor"},{stock:"__proto__"},{marginMm:16},{fit:1},{marginMm:NaN}]){
  assert.throws(()=>validate({...defaults,...bad}));
}
let count=0;
for(const stock of Object.keys(stocks))for(const marginMm of [0,.5,1.25,4,10,15])
for(const fit of [true,false])for(const turn of [0,90,180,270])
for(const [w,h] of [[101.6,152.4],[100,150],[210,297],[215.9,279.4],[56,32],[50,300],[600,600],[10,10]]){
  const g=layout({...page,w,h,crop:[0,0,w,h],turn},{stock,fit,marginMm});
  assert.ok(Math.abs(g.w/g.h-(turn%180?h/w:w/h))<1e-9);
  assert.ok(g.scale<=1&&g.scale>0);
  assert.equal(g.clipped,g.x<marginMm-1e-8||g.y<marginMm-1e-8);
  if(fit)assert.equal(g.clipped,false);
  count++;
}
const map={width:420,height:594,bits:new Uint8Array(420*594)};
const p={map,w:210,h:297,crop:[0,0,210,297],turn:0};
assert.equal(suggest(p),null);
assert.ok(warnings(p,defaults).includes("blank"));
for(const x of [10,196])for(let y=100;y<=390;y++)map.bits[y*420+x]=1;
for(const y of [100,390])for(let x=10;x<=196;x++)map.bits[y*420+x]=1;
assert.equal(suggest(p)[2],101.6);
assert.ok(warnings({...p,crop:[5,50,94,146]},defaults).includes("edge"));
const job={status:()=>({revision:2,state:"editing",pages:[{id:"P1"}]})};
for(const d of definitions){
  assert.equal(command(d.name,{revision:2,private:"abc"},job).error,"invalid_request");
  assert.doesNotMatch(d.name,/download|approve|skip|upload|save|print|read_text/);
}
assert.equal(command("set_label_stock",{revision:1,stock:"inch",fit:true,marginMm:0},job).error,"stale_revision");
console.log("PASS 60 workspaces, 20 guides, 40 links, assistant contract, stored settings and "+count+" label layouts.");
