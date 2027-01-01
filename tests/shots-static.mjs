// Run after node build.mjs. No network or browser required.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {definitions} from "../src/shots/assistant.js";
import {policy} from "../src/fit/build.mjs";
import {slug} from "../src/shots/build.mjs";
import {validPixelRect,validCrop,compatibleDimensions,resolveImageGeometry,repeatMask,repeatCrop,neutralFilename} from "../src/shots/model.js";
import {buildZip,crc32} from "../src/shots/zip.js";

const read=p=>readFileSync(new URL("../public/"+p,import.meta.url),"utf8");
const tool=JSON.parse(read("tools.json")).tools.find(item=>item.id===slug);
assert.ok(tool,"shots missing from tools.json");
assert.deepEqual(tool.tools,definitions);
assert.equal(tool.languages.length,10);
assert.equal(tool.maxFiles,40);
assert.equal(tool.maxAreas,32);
assert.ok(read("llms.txt").includes(tool.guide));

const headers=read("_headers");
for(const prefix of ["/","/:locale/"])
  assert.ok(headers.includes(prefix+slug+"\n  Content-Security-Policy: "+policy+"; frame-ancestors 'none'\n  Cache-Control: no-store"));
assert.ok(headers.includes("/shots/*\n  Cache-Control: public, max-age=0, must-revalidate"));

for(const code of tool.languages){
  const prefix=code==="en"?"":code+"/";
  const page=read(prefix+slug+".html"),guide=read(prefix+"help/"+slug+".html"),md=read(prefix+"help/"+slug+".md");
  const tr=JSON.parse(readFileSync(new URL("../i18n/shots."+code+".json",import.meta.url),"utf8"));
  for(const k of ["checking","failure","cropRule"])assert.ok(tr[k]&&!/\bPDF\b/i.test(tr[k])&&page.includes(tr[k]),code+" shots."+k);
  const version=page.match(/\/shots\/app\.js\?v=([a-f0-9]{16})"/)[1];
  for(const name of ["app.js","model.js","image.js","zip.js","assistant.js","example.js","workspace.css"]){
    const src=readFileSync(new URL("../src/shots/"+name,import.meta.url),"utf8");
    assert.equal(read("shots/"+name),src.replaceAll("BUILD_ID",version));
    assert.doesNotMatch(src,/\b(localStorage|sessionStorage|indexedDB|sendBeacon|XMLHttpRequest|WebSocket|eval)\b|navigator\.clipboard\b/);
  }
  for(const html of [page,guide]){
    assert.ok(html.includes(policy));
    assert.doesNotMatch(html,/\{\{|\}\}|googleads|googlesyndication|<iframe|adsbygoogle|BUILD_ID|undefined/);
    assert.ok(html.includes("workspace.css?v="+version));
  }
  assert.ok(page.includes('href="/'+prefix+'help/'+slug+'"'));
  assert.ok(md.includes('/'+prefix+slug+'?demo=1')&&definitions.every(d=>md.includes(d.name)));
  for(const source of ["index","pdf-to-jpg","pdf-to-png","jpg-to-pdf","png-to-pdf","redact-pdf"])
    assert.ok(read(prefix+source+".html").includes('href="/'+prefix+slug+'"'),`missing link in ${prefix}${source}.html`);
  for(const dir of ["","help/"])assert.ok(read("sitemap.xml").includes("/"+prefix+dir+slug+"</loc>"));
}

// Model unit checks: pixel bounds, tiny edge marks, crops, geometry resolution, repeat
assert.ok(validPixelRect([0,0,4,4],100,100));
assert.ok(validPixelRect([96,96,4,4],100,100));
for(const bad of [null,[],[0,0,0,10],[-1,0,10,10],[95,0,10,10],[0,0,10.5,10]])assert.ok(!validPixelRect(bad,100,100));
assert.ok(validCrop(null,100,100)&&validCrop([10,10,80,80],100,100)&&!validCrop([0,0,5,5],100,100));

const imgs=[
  {id:"S1",width:1280,height:720,crop:[100,50,1000,600],skipped:false},
  {id:"S2",width:1280,height:720,crop:null,skipped:false},
  {id:"S3",width:1440,height:810,crop:null,skipped:false}
];
assert.ok(compatibleDimensions(imgs[0],imgs[1])&&!compatibleDimensions(imgs[0],imgs[2]));
const areas=[
  {id:"M1",boxes:{S1:[50,40,200,200]}},    // partially inside crop [100,50,1000,600] -> [0,0,150,190]
  {id:"M2",boxes:{S1:[0,0,50,40]}}         // completely outside crop -> clippedMasks
];
const geo=resolveImageGeometry(imgs[0],areas);
assert.equal(geo.cropped,true);
assert.equal(geo.outWidth,1000);
assert.equal(geo.outHeight,600);
assert.deepEqual(geo.activeMasks[0].rect,[0,0,150,190]);
assert.equal(geo.clippedMasks.length,1);
assert.equal(geo.clippedMasks[0].id,"M2");

// Assistant repeat refuses incompatible dimensions; human repeat flags mismatch
assert.throws(()=>repeatMask(areas,imgs,"M1","S1",["S2","S3"],{allowMismatch:false}),e=>e.message==="incompatible_dimensions"&&e.incompatible[0]==="S3");
const withMismatch=repeatMask(areas,imgs,"M1","S1",["S2","S3"],{allowMismatch:true});
assert.deepEqual(withMismatch[0].boxes.S2,[50,40,200,200]);
assert.equal(withMismatch[0].boxes.S3,null);

const cropRes=repeatCrop(imgs,"S1",["S2","S3"]);
assert.deepEqual(cropRes.applied,["S2"]);
assert.deepEqual(cropRes.skippedIncompatible,["S3"]);
assert.deepEqual(cropRes.images[1].crop,[100,50,1000,600]);
const protectedImages=[...imgs,{...imgs[1],id:"S4",skipped:true},{...imgs[1],id:"S5",crop:[40,50,60,80]}];
assert.deepEqual(repeatCrop(protectedImages,"S1",["S4","S5"]).images,protectedImages);
assert.throws(()=>repeatCrop(imgs,"S2",["S1"]),/invalid_plan/);
assert.throws(()=>repeatMask(areas,protectedImages,"M1","S1",["S2","S4"]),/invalid_plan/);
assert.equal(neutralFilename(0,5),"redacted-01.png");
assert.equal(neutralFilename(9,10),"redacted-10.png");

// ZIP unit checks: neutral names, path traversal rejected, CRC32 valid
assert.equal(crc32(new TextEncoder().encode("123456789")),0xcbf43926);
const z=buildZip([{name:"redacted-01.png",bytes:new Uint8Array([1,2,3,4])}]);
assert.equal(z[0],0x50);assert.equal(z[1],0x4b);assert.equal(z[2],0x03);assert.equal(z[3],0x04);
for(const badName of ["","../a.png","dir/a.png",".hidden","a\\b.png"])
  assert.throws(()=>buildZip([{name:badName,bytes:new Uint8Array([1])}]));
assert.throws(()=>buildZip([{name:"a.png",bytes:new Uint8Array([1])},{name:"a.png",bytes:new Uint8Array([2])}]));

console.log("PASS shots pages, privacy headers, 60 links, guides, assistant contract, model and zip");
