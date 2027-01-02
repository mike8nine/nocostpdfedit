// Run node build.mjs first. No dependencies or network required.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {routes,add,assign,protect,audit} from "../src/text/model.js";
import {command,definitions,enable} from "../src/text/assistant.js";
import {slug} from "../src/text/build.mjs";
import {policy} from "../src/fit/build.mjs";
import {detect,detectors,limit,maxMatches} from "../src/text/detect.js";
const read=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
const manifest=JSON.parse(read("tools.json")).tools.find(t=>t.id===slug);
assert.deepEqual(manifest.tools,definitions);
assert.equal(manifest.languages.length,10);
assert.equal(manifest.presets.length,9);
assert.equal(definitions.length,8);
assert.ok(read("llms.txt").includes(manifest.guide));
const headers=read("_headers"),map=read("sitemap.xml");
assert.ok(headers.split("\n").filter(l=>l.startsWith("/")).length<=100);
assert.ok(!headers.includes("\n/:locale\n"));
for(const path of Object.keys(routes))for(const pre of ["/","/:locale/"])
  assert.ok(headers.includes(pre+(path.startsWith("anonymize-")?"anonymize-*":path)+"\n  Content-Security-Policy: "+policy+"; frame-ancestors 'none'\n  Cache-Control: no-store\n  Cross-Origin-Opener-Policy: same-origin\n  X-Frame-Options: DENY"));
for(const code of manifest.languages){
  const prefix=code==="en"?"":code+"/";
  const guide=read(prefix+"help/"+slug+".html"),md=read(prefix+"help/"+slug+".md");
  const tr=JSON.parse(read("../i18n/text."+code+".json"));
  for(const d of definitions)assert.ok(md.includes(d.name)&&guide.includes(d.name));
  for(const k of ["limits","lifetime","integrity","aiNote"])assert.ok(md.includes(tr[k])&&guide.includes(tr[k]));
  for(const from of ["index","redact-pdf","redact-bank-statement","ocr-pdf"])
    assert.ok(read(prefix+from+".html").includes('href="/'+prefix+slug+'"'),from);
  for(const [path,kind] of Object.entries(routes)){
    const page=read(prefix+path+".html");
    const version=page.match(/\/anonymizer\/app.js\?v=([a-f0-9]{16})"/)[1];
    assert.ok(page.includes(tr[kind])&&page.includes('data-preset="'+kind+'"'));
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
    for(const name of ["app.js","model.js","assistant.js","detect.js","worker.js","workspace.css"]){
      const src=read("../src/text/"+name);
      assert.equal(read("anonymizer/"+name),src.replaceAll("BUILD_ID",version));
      assert.doesNotMatch(src,/\b(localStorage|sessionStorage|indexedDB|sendBeacon|XMLHttpRequest|WebSocket|fetch|eval|innerHTML|readText)\b/);
      if(name==="app.js")for(const [,id] of src.matchAll(/\$\("([^"]+)"\)/g))assert.ok(ids.includes("tx"+id),id);
    }
  }
}

assert.equal(manifest.maxCharacters,limit);
assert.equal(manifest.maxMatches,maxMatches);
assert.equal(manifest.maxReplyCharacters,limit*2);
const hits=(s,enabled=detectors)=>detect(s,enabled).map(h=>[h.kind,s.slice(h.start,h.end)]);
for(const [kind,values] of Object.entries({
  email:["leo+review@example.org","δοκιμή@example.org","naïve@exemple.fr","x.y@example.co.uk"],
  iban:["GB82 WEST 1234 5698 7654 32","DE89 3704 0044 0532 0130 00"],
  card:["4111 1111 1111 1111","378282246310005","5555-5555-5555-4444"],
  ip:["192.0.2.1","2001:db8::1","2001:0db8:0000:0000:0000:ff00:0042:8329"],
  date:["2027-03-04","04/03/2027","4 March 2027","March 4, 2027"],
  amount:["€2,450.10","120,00 EUR","£150"],
  phone:["+1 (202) 555-0142","+44 20 7946 0958","202-555-0182"]
})){
  for(const value of values)assert.deepEqual(hits("Example "+value+"!"),[[kind,value]]);
}
assert.deepEqual(hits("GB82 WEST 1234 5698 7654 32 DE89 3704 0044 0532 0130 00"),
  [["iban","GB82 WEST 1234 5698 7654 32"],["iban","DE89 3704 0044 0532 0130 00"]]);
assert.deepEqual(hits("202-555-0182 202-555-0183"),[["phone","202-555-0182"],["phone","202-555-0183"]]);
assert.deepEqual(hits("2026-03-10 555-555-0199"),[["date","2026-03-10"],["phone","555-555-0199"]]);
assert.deepEqual(hits("GB81 WEST 1234 5698 7654 32, 4111 1111 1111 1112, 256.0.0.1",["iban","card","ip"]),[]);
assert.deepEqual(detect("2027-03-04 and €150"),[]);
assert.deepEqual(detect("leo@example.org",[]),[]);
assert.throws(()=>detect("a".repeat(limit+1)),/capacity/);
assert.throws(()=>detect("a@example.org ".repeat(maxMatches+1)),/capacity/);
assert.throws(()=>detect("abc",["unknown"]),/capacity/);
assert.throws(()=>add("🦊",[],0,1,"term"),/invalid/);
assert.throws(()=>add(" ",[],0,1,"term"),/invalid/);
const names="John Johnson john John";
const first=add(names,[],0,4,"person");
assert.deepEqual(first.map(x=>x.start),[0,18]);
assert.equal(first[0].token,first[1].token);
assert.equal(add(names,[],0,4,"person",true,false).length,3);
assert.throws(()=>add(names,first,1,7,"term"),/overlap/);
const distinct=add(names,first,18,22,"person",false);
assert.notEqual(distinct[0].group,distinct[1].group);
const linked=add(names,first,13,17,"person",true,true,1);
assert.equal(linked[1].group,1);
assert.notEqual(linked[0].token,linked[1].token);
const result=protect(names,linked,"tokens");
assert.equal(audit(result.text,result.map).text,names);
assert.equal(protect(names,first,"erase").text,"[REDACTED] Johnson john [REDACTED]");
assert.equal(protect(names,first,"erase").map.size,0);
assert.equal(protect(names,first,"custom").unfilled,2);
assert.equal(protect(names,first.map(h=>({...h,custom:"Alex"})),"custom").map.size,0);
const key=first[0].token;
for(const changed of [key.replace("_1_","_2_"),key.toLowerCase(),key.slice(1,-1),"[PERSON A]","[UNKNOWN_1_FFFFFFFF]"]){
  const check=audit(changed,result.map);
  assert.equal(check.text,changed);
  assert.ok(check.unknown&&check.missing===3&&!check.matched);
}
assert.equal(audit(key,new Map()).text,key);
assert.equal(audit(key.repeat(3),result.map).extra,1);
assert.equal(audit(key,new Map([[key,{original:linked[1].token,count:1}],[linked[1].token,{original:"other",count:1}]])).text,linked[1].token);
assert.throws(()=>audit("a".repeat(limit*2+1),result.map),/capacity/);
assert.throws(()=>audit(key.repeat(5),new Map([[key,{original:"a".repeat(limit),count:1}]])),/capacity/);
const many="a@example.org ".repeat(maxMatches);
const compiled=protect(many,assign(many,[],detect(many)),"tokens");
assert.equal(compiled.map.size,1);
assert.equal(audit(compiled.text,compiled.map).text,many);
let count=0;
const words=["नमस्ते","李雷","O’Connor","A\u0301","👩‍🔬","Łukasz","مرحبا","Саша","שלום","<img>"];
for(const val of words)for(const edge of ["[","]","🐶","\r\n","\t","é"," ","[PERSON_1]","$&","…"]){
  for(let n=1;n<=20;n++){
    const raw=edge+val+edge.repeat(n)+val+edge;
    const items=add(raw,[],edge.length,edge.length+val.length,"person",true,false);
    const safe=protect(raw,items,"tokens");
    assert.equal(items.length,2);
    assert.ok(!safe.text.includes(val));
    assert.equal(audit(safe.text,safe.map).text,raw);
    count++;
  }
}
const job={status:()=>({revision:2,state:"empty"})};
for(const d of definitions){
  assert.equal(d.inputSchema.additionalProperties,false);
  for(const p of [{text:"private"},[],null,1,"abc"])assert.equal(command(d.name,p,job).error,"invalid_request");
}
assert.equal(command("set_protection_categories",{revision:2,categories:["email","email"]},job).error,"invalid_categories");
assert.equal(command("set_replacement_mode",{revision:2,mode:"read"},job).error,"invalid_mode");
assert.equal(command("run_sensitive_text_checks",{revision:1},job).error,"stale_revision");
assert.equal(command("check_placeholder_integrity",{revision:2},job).error,"no_reply");
assert.equal(command("restore",{revision:2},job).error,"invalid_request");
const registry=new Map();
const session=enable({registerTool:t=>registry.set(t.name,t),unregisterTool:k=>registry.delete(k)},job);
await session.ready;
assert.equal(registry.size,8);
const saved=registry.get("get_text_privacy_job");
session.stop();
assert.equal(registry.size,0);
assert.equal(saved.execute().error,"disabled");
console.log("PASS 90 text workspaces, 20 guides, 40 links, assistant schemas, detection, safety limits and "+count+" multilingual round trips.");
