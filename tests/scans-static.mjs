// Run node build.mjs first. No dependencies or network required.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {routes,defaults,create,edit,inspectPlan,ordered,validate,diagnostics,features,warnings,byteLimit,pageLimit} from "../src/scans/model.js";
import {command,definitions,enable} from "../src/scans/assistant.js";
import {slug} from "../src/scans/build.mjs";
import {policy} from "../src/fit/build.mjs";
const read=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
const manifest=JSON.parse(read("tools.json")).tools.find(t=>t.id===slug);
assert.deepEqual(manifest.tools,definitions);
assert.equal(manifest.languages.length,10);
assert.equal(manifest.presets.length,8);
assert.equal(definitions.length,11);
assert.ok(read("llms.txt").includes(manifest.guide));
const headers=read("_headers"),map=read("sitemap.xml");
assert.ok(headers.split("\n").filter(l=>l.startsWith("/")).length<=100);
assert.ok(!headers.includes("\n/:locale\n"));
for(const path of Object.keys(routes))for(const pre of ["/","/:locale/"])
  assert.ok(headers.includes(pre+path+"\n  Content-Security-Policy: "+policy+"; frame-ancestors 'none'\n  Cache-Control: no-store\n  Cross-Origin-Opener-Policy: same-origin\n  X-Frame-Options: DENY"));
for(const code of manifest.languages){
  const prefix=code==="en"?"":code+"/";
  const guide=read(prefix+"help/"+slug+".html"),md=read(prefix+"help/"+slug+".md");
  const tr=JSON.parse(read("../i18n/scans."+code+".json"));
  for(const d of definitions)assert.ok(md.includes(d.name)&&guide.includes(d.name));
  for(const k of ["orderHint","safety","moveNote","aiNote"])assert.ok(md.includes(tr[k])&&guide.includes(tr[k]));
  for(const from of ["index","merge-pdf","organize-pdf","rotate-pdf","jpg-to-pdf","split-pdf"])
    assert.ok(read(prefix+from+".html").includes('href="/'+prefix+slug+'"'),from);
  for(const [path,kind] of Object.entries(routes)){
    const page=read(prefix+path+".html");
    const version=page.match(/\/scan-tools\/app.js\?v=([a-f0-9]{16})"/)[1];
    assert.ok(page.includes(tr[kind])&&page.includes('data-kind="'+kind+'"'));
    assert.ok(page.includes('href="/'+prefix+'help/'+slug+'.md"'));
    assert.ok(map.includes("/"+prefix+path+"</loc>")&&md.includes("/"+prefix+path+"?demo=1"));
    assert.equal((page.match(/hreflang=/g)||[]).length,10);
    assert.ok(page.includes('href="data:image/svg+xml;base64,')&&!page.includes('"/favicon.svg"'));
    for(const html of [guide,page]){
      assert.ok(html.includes(policy));
      assert.doesNotMatch(html,/doubleclick|googlesyndication|adsbygoogle|google-analytics|<iframe|<form|<script[^>]*src="http|\{\{|\bundefined\b/);
    }
    assert.ok(page.includes('<template id="view-privacy">')&&page.includes('autocomplete="off"'));
    const ids=[...page.split('<template id="view-fit"')[0].matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
    assert.equal(new Set(ids).size,ids.length);
    for(const name of ["app.js","model.js","assistant.js","engine.js","workspace.css"]){
      const src=read("../src/scans/"+name);
      assert.equal(read("scan-tools/"+name),src.replaceAll("BUILD_ID",version));
      assert.doesNotMatch(src,/\b(localStorage|sessionStorage|indexedDB|sendBeacon|XMLHttpRequest|WebSocket|fetch|eval|innerHTML|readText)\b/);
      if(name==="app.js")for(const [,id] of src.matchAll(/\$\("([^"]+)"\)/g))assert.ok(ids.includes(id),id);
    }
  }
}

assert.equal(manifest.maxBytes,byteLimit);
assert.equal(manifest.maxPages,pageLimit);
for(const target of ["fit","batch","privacy"]){
  const js=read("scan-tools/"+target+".js");
  assert.ok(js.includes("export function mount(incoming)")&&js.includes("incoming=null;"));
  assert.doesNotMatch(js,/\b(localStorage|sessionStorage|indexedDB|sendBeacon|XMLHttpRequest|WebSocket|fetch)\b/);
}
const row=id=>({id,width:300,height:480,flags:[]});
const make=seq=>[...seq].map(row);
const sequence=(plan,source)=>ordered(plan,source).map(r=>r.blank?"_":r.id).join("");
for(const kind of Object.values(routes)){
  const opt=defaults(kind);
  const back=opt.reverse[1]?"642":"246";
  const groups=opt.mode==="mixed"?[make("1"+back[0]+"3"+back[1]+"5"+back[2]),[]]:[make("135"),make(back)];
  const p=create(groups,opt);
  assert.equal(sequence(p,groups.flat()),"123456");
  assert.deepEqual(p.stacks[1].map(r=>r.turn),Array(3).fill(kind==="turnEven"?180:0));
}
for(let n=1;n<=pageLimit/2;n++){
  for(const a of [false,true])for(const b of [false,true])for(const mode of ["two","one","images","mixed"]){
    const src=Array.from({length:2*n},(_,i)=>row(String(i)));
    const parts=[0,1].map(side=>src.filter((_,i)=>i%2===side));
    if(a)parts[0].reverse();
    if(b)parts[1].reverse();
    const groups=mode==="one"?[parts.flat(),[]]:mode==="mixed"?[parts[0].flatMap((p,i)=>[p,parts[1][i]]),[]]:parts;
    const plan=create(groups,{...defaults("title"),mode,reverse:[a,b]});
    assert.deepEqual(ordered(plan,src).map(r=>r.id),src.map(r=>r.id));
    assert.equal(inspectPlan(plan).unresolved,0);
  }
}
const groups=[make("135"),make("62")],source=groups.flat();
const plan=create(groups,defaults("title"));
const change=(p,type,side,at,more)=>edit(p,{type,side,at,...more},source);
assert.throws(()=>ordered(plan,source),/mismatch/);
assert.throws(()=>change(plan,"gap",0,1));
assert.throws(()=>change(plan,"rotate",-1,1));
assert.throws(()=>change(plan,"move",1,1,{to:-1}));
assert.throws(()=>create([source,[]],{...defaults("title"),mode:"one",split:5}));
assert.throws(()=>validate({stacks:[source,source],excluded:[]},source));
const p=change(plan,"blank",1,1);
assert.equal(sequence(p,source),"123_56");
assert.equal(sequence(change(plan,"gap",1,1),source),"12356");
assert.equal(sequence(change(p,"swap",0,0,{other:1,to:2}),source),"623_51");
assert.equal(sequence(change(p,"move",0,2,{to:0}),source),"521_36");
assert.equal(ordered(change(p,"rotate",0,1),source)[3].width,480);
assert.equal(diagnostics(change(p,"rotate",0,1),source).counts.turned,1);
assert.equal(inspectPlan(change(p,"exclude",0,1)).excluded,1);
assert.equal(inspectPlan(plan).unresolved,1);
const white=new Uint8Array(4096).fill(255),ink=white.slice();ink.fill(0,0,500);
const flags=warnings([white,ink,ink].map(pixels=>({...row("x"),signature:features(pixels)})));
assert.deepEqual(flags,[new Set(["blankFlag"]),new Set(["duplicate"]),new Set(["duplicate"])]);
const job={status:()=>({revision:2,state:"empty"}),configure:()=>{}};
const cmd=(name,args)=>command(name,args,job);
assert.equal(cmd("get_scan_merge_job",{file:"private"}).error,"invalid_request");
assert.equal(cmd("set_scan_input_mode",{revision:2,mode:"abc"}).error,"invalid_mode");
assert.equal(cmd("set_stack_rotation",{revision:2,side:"back",degrees:-90}).error,"invalid_setting");
assert.equal(cmd("set_stack_order",{revision:2,side:"front",reverse:"false"}).error,"invalid_setting");
assert.equal(cmd("preview_scan_merge",{revision:1}).error,"stale_revision");
assert.equal(cmd("verify_merged_pdf",{revision:2}).error,"human_consent_required");
for(const name of ["approve","download","transfer","exclude","show"])assert.equal(cmd(name,{}).error,"invalid_request");
const registered=new Map();
const session=enable({registerTool:t=>registered.set(t.name,t),unregisterTool:k=>registered.delete(k)},job);
await session.ready;assert.equal(registered.size,11);
const call=registered.get("get_scan_merge_job").execute;
assert.deepEqual(call(),job.status());session.stop();
assert.equal(registered.size,0);assert.equal(call().error,"disabled");
console.log("PASS 80 localized scan workspaces, 800 ordering cases, repairs, warnings, private tools and opt-in controls");
