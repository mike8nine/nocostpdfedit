// Run node build.mjs first. No dependencies or network required.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {routes,align,descriptor,reassign,tokenize,compareWords,comparePixels,summary,maxBytes,maxPages} from "../src/compare/model.js";
import {command,definitions,enable} from "../src/compare/assistant.js";
import {slug} from "../src/compare/build.mjs";
import {policy} from "../src/fit/build.mjs";
const read=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
const manifest=JSON.parse(read("tools.json")).tools.find(t=>t.id===slug);
assert.deepEqual(manifest.tools,definitions);
assert.equal(manifest.languages.length,10);
assert.equal(manifest.presets.length,10);
assert.equal(definitions.length,10);
assert.ok(read("llms.txt").includes(manifest.guide));
const headers=read("_headers"),map=read("sitemap.xml");
assert.ok(headers.split("\n").filter(l=>l.startsWith("/")).length<=100);
assert.ok(!headers.includes("\n/:locale\n"));
for(const path of Object.keys(routes))for(const pre of ["/","/:locale/"])
  assert.ok(headers.includes(pre+(path.startsWith("compare-")?"compare-*":path)+"\n  Content-Security-Policy: "+policy+"; frame-ancestors 'none'\n  Cache-Control: no-store\n  Cross-Origin-Opener-Policy: same-origin\n  X-Frame-Options: DENY"));
for(const code of manifest.languages){
  const prefix=code==="en"?"":code+"/";
  const guide=read(prefix+"help/"+slug+".html"),md=read(prefix+"help/"+slug+".md");
  const tr=JSON.parse(read("../i18n/compare."+code+".json"));
  for(const d of definitions)assert.ok(md.includes(d.name)&&guide.includes(d.name));
  for(const k of ["limits","caution","reportHint","aiNote"])assert.ok(md.includes(tr[k])&&guide.includes(tr[k]));
  for(const from of ["index","sign-pdf","edit-pdf","merge-pdf","redact-pdf"])
    assert.ok(read(prefix+from+".html").includes('href="/'+prefix+slug+'"'),from);
  for(const [path,kind] of Object.entries(routes)){
    const page=read(prefix+path+".html");
    const version=page.match(/\/comparison\/app.js\?v=([a-f0-9]{16})"/)[1];
    assert.ok(page.includes(tr[kind])&&page.includes('data-kind="'+kind+'"'));
    assert.ok(page.includes('href="/'+prefix+'help/'+slug+'.md"'));
    assert.ok(map.includes("/"+prefix+path+"</loc>")&&md.includes("/"+prefix+path+"?demo=1"));
    assert.equal((page.match(/hreflang=/g)||[]).length,10);
    for(const html of [guide,page]){
      assert.ok(html.includes(policy));
      assert.doesNotMatch(html,/doubleclick|googlesyndication|adsbygoogle|google-analytics|<iframe|<form|<script[^>]*src="http|\{\{|\bundefined\b/);
    }
    assert.ok(page.includes('spellcheck="false"')&&page.includes('autocomplete="off"'));
    const ids=[...page.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(new Set(ids).size,ids.length);
    for(const name of ["app.js","model.js","assistant.js","engine.js","output.js","worker.js","workspace.css"]){
      const src=read("../src/compare/"+name);
      assert.equal(read("comparison/"+name),src.replaceAll("BUILD_ID",version));
      assert.doesNotMatch(src,/\b(localStorage|sessionStorage|indexedDB|sendBeacon|XMLHttpRequest|WebSocket|fetch|eval|innerHTML|readText)\b/);
      if(name==="app.js")for(const [,id] of src.matchAll(/\$\("([^"]+)"\)/g))assert.ok(ids.includes(id),id);
    }
  }
}

assert.equal(manifest.maxBytesPerFile,maxBytes);
assert.equal(manifest.maxPagesPerFile,maxPages);
const box=[.1,.1,.8,.2];
const words=(str,strict=false)=>tokenize([{str,box}],strict);
const diff=(a,b,strict=false)=>compareWords(words(a,strict),words(b,strict),strict).edits;
assert.equal(diff("USD 40.12","USD 40.13")[0].next,"40.13");
assert.equal(diff("USD 40.12","USD 4012")[0].numeric,true);
assert.equal(diff("may give notice","must give notice")[0].dates,false);
assert.equal(diff("on 5 March 2027","on 6 March 2027")[0].dates,true);
assert.equal(diff("pay 5% on 2027-01-02","pay 7% on 2027-01-02")[0].dates,false);
assert.equal(diff("2027-01-02","2027-01-04")[0].dates,true);
assert.equal(diff("extra   space","extra space").length,0);
assert.equal(diff("extra   space","extra space",true).length,1);
assert.equal(diff("do not remove","do remove")[0].old,"not");
assert.equal(diff("They may","They may not")[0].next,"not");
assert.equal(diff("a@example.org $25.25","a@example.org $25.50")[0].oldContext,"a@example.org $25.25");
assert.equal(diff("Hello","hello").length,1);
assert.throws(()=>words("x".repeat(100001)),/capacity/);
assert.throws(()=>words("x ".repeat(16001)),/capacity/);
assert.equal(compareWords(words("x ".repeat(2200)),words("y ".repeat(2200))).partial,true);
for(const value of ["山田","Müller","Černý","龙","Łódź","אתי","🦊","अजय","Сергей","متن","δοκιμή","$&",'"><img src=test>']){
  const test=value+" 13.45%";
  assert.deepEqual(diff(test,test),[]);
  assert.equal(diff(test,value+" 13.44%")[0].old,"13.45%");
}
const testImage=(w,h)=>new Uint8ClampedArray(w*h*4).fill(255);
let pixels=0;
for(const width of [1,13,64,127])for(const height of [1,9,10,101,375]){
  const left=testImage(width,height);
  const check=right=>comparePixels({left,right,width,height});
  assert.equal(check(left).length,0);
  for(let n=0;n<50;n++){
    const x=n===49?width-1:17*n%width,y=n===49?height-1:13*n%height;
    const right=left.slice();
    right[(width*y+x)*4+n%3]--;
    const edits=check(right);
    assert.equal(edits.length,1);
    const [l,t,r,b]=edits[0].boxes[0][0];
    assert.ok(l<=x/width&&x/width<r&&t<=y/height&&y/height<b);
    pixels++;
  }
}
function page(n){return descriptor(words(String(n)),new Uint8Array([0,5,0]))}
const dataset=Array.from({length:12},(_,i)=>page(i+10));
function checkPairs(pairs,a,b){
  for(const [which,len] of [["a",a],["b",b]]){
    const nums=pairs.map(p=>p[which]).filter(Boolean).sort((a,b)=>a-b);
    assert.deepEqual(nums,Array.from({length:len},(_,i)=>i+1));
  }
}
const duplicate=align([page(1),page(1)],[page(1),page(1)]);
assert.ok(duplicate.every(p=>p.uncertain));
assert.throws(()=>reassign(duplicate,0,0));
assert.throws(()=>reassign(duplicate,9,1));
assert.ok(align([page(1)],[page(17)])[0].uncertain);
let cases=0;
for(let i=0;i<dataset.length;i++){
  const extra=dataset.toSpliced(i,0,page(0));
  const result=align(dataset,extra);
  assert.equal(result[i].a,0);
  assert.ok(result.every(p=>!p.moved));
  assert.equal(align(extra,dataset).find(p=>!p.b).a,i+1);
  for(let j=0;j<dataset.length;j++){
    const revised=dataset.toSpliced(i,1).toSpliced(j,0,dataset[i]);
    const pairs=align(dataset,revised);
    assert.equal(pairs[j].a,i+1);
    assert.equal(pairs.filter(p=>p.moved).length,Number(i!==j));
    for(let n=0;n<=dataset.length;n++){
      const fixed=reassign(pairs,i+1,n);
      assert.ok(fixed.some(p=>p.a===i+1&&p.b===n));
      checkPairs(fixed,dataset.length,dataset.length);
      cases++;
    }
  }
}
const edits=diff("Amount 14","Amount 15");
edits[0].done=true;
assert.equal(summary(edits).pending,0);
let state="empty",revision=1;
const job={status:()=>({state,revision}),configure:()=>revision++};
for(const d of definitions){
  assert.equal(d.inputSchema.additionalProperties,false);
  for(const p of [{text:"private"},[],null,1,"abc"])assert.equal(command(d.name,p,job).error,"invalid_request");
}
assert.equal(command("set_comparison_mode",{revision,mode:"read"},job).error,"invalid_mode");
assert.equal(command("set_comparison_options",{revision,strict:1,detail:true},job).error,"invalid_options");
assert.equal(command("set_comparison_mode",{revision,mode:"text"},job).revision,2);
assert.equal(command("run_comparison",{revision:1},job).error,"stale_revision");
assert.equal(command("run_comparison",{revision},job).error,"not_ready");
state="review";
for(const k of ["approve","download","sign","reveal","set_pair","transfer_excerpt","get_text","get_file"])
  assert.equal(command(k,{revision},job).error,"invalid_request");
assert.equal(command("filter_changes",{revision,filter:"original"},job).error,"invalid_filter");
assert.equal(command("navigate_change",{revision,direction:"export"},job).error,"invalid_direction");
const registry=new Map();
const session=enable({registerTool:t=>registry.set(t.name,t),unregisterTool:k=>registry.delete(k)},job);
await session.ready;
assert.equal(registry.size,10);
const saved=registry.get("get_comparison_job");
session.stop();
assert.equal(registry.size,0);
assert.equal(saved.execute().error,"disabled");
console.log("PASS 100 comparison pages, 20 guides, 50 links, assistant permissions, multilingual text, "+cases+" page pairings and "+pixels+" single-pixel changes.");
