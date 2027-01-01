import {readFileSync} from "node:fs";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {definitions} from "./assistant.js";
import {categories,detectors} from "./detect.js";
import {routes,modes} from "./model.js";
import {policy} from "../fit/build.mjs";

export const slug=Object.keys(routes)[0];
const pick=(table,keys)=>Object.fromEntries(keys.split(" ").map(k=>{
  if(!table[k])throw Error("Missing shared text "+k);
  return [k,table[k]];
}));
export function buildText({here,out,esc,baseURL,languages,sitemap,catalog,json,fitText,batchText}){
  const read=f=>readFileSync(join(here,"src/text",f),"utf8");
  const files=["app.js","model.js","detect.js","worker.js","assistant.js","workspace.css"];
  const hash=createHash("sha256");
  for(const file of files)hash.update(read(file));
  for(const file of ["fit/workspace.css"])hash.update(readFileSync(join(here,"public",file)));
  const version=hash.digest("hex").slice(0,16);
  for(const f of files)out("anonymizer/"+f,read(f).replaceAll("BUILD_ID",version));

  const texts={},en=json("text","en"),panels={};
  for(const {code,site,base,dir} of languages){
    const tr=json("text",code);
    for(const key of Object.keys(en))if(!tr?.[key])throw Error(code+" text."+key);
    const s=texts[code]={
      ...pick(fitText[code],"private help tools privacy clear demo cancel before assistant observe enable on off fallback commands exampleNote"),
      ...pick(batchText[code],"how searching wholeWord"),...tr
    };
    const lang=site.meta.htmlLang,guide=base+"/help/"+slug,route=base+"/"+slug;
    const steps=[s.manual,s.selectTip,s.step2,s.step3,s.integrity];
    const options=list=>list.map(k=>'<option value="'+k+'">'+esc(s[k])+'</option>').join("");
    function panel(kind,hidden=false){
      const fields={...s,title:s[kind],lead:s[kind+"Tip"],lang,guide,base,kind,strings:JSON.stringify(s)};
      const raw={hidden:hidden?"hidden":"",steps:steps.map(v=>"<li>"+esc(v)+"</li>").join(""),
        related:Object.entries(routes).filter(([,k])=>k!==kind).map(([p,k])=>'<a href="'+base+'/'+p+'">'+esc(s[k])+'</a>').join(""),
        categories:options(categories),modes:options(modes),
        checks:detectors.map(k=>'<label class="check"><input type="checkbox" autocomplete="off" id="txC'+k+'">'+esc(s[k])+'</label>').join("")};
      return read("panel.html").replace(/\{\{(\w+)\}\}/g,(_,k)=>{
        if(k in raw)return raw[k];
        if(!(k in fields))throw Error("Missing "+code+"."+k);
        return esc(fields[k]);
      });
    }
    panels[code]=panel("title",true);
    for(const [path,kind] of Object.entries(routes)){
      const canonical=baseURL+base+"/"+path;
      const fields={...s,title:s[kind],lead:s[kind+"Tip"],lang,guide,base,version,canonical,kind};
      const raw={csp:policy,panel:panel(kind),
        alternates:languages.map(l=>'<link rel="alternate" hreflang="'+l.site.meta.htmlLang+'" href="'+baseURL+l.base+'/'+path+'">').join("\n")};
      out(dir+path+".html",read("workspace.html").replace(/\{\{(\w+)\}\}/g,(_,k)=>{
        if(k in raw)return raw[k];
        if(!(k in fields))throw Error("Missing "+code+"."+k);
        return esc(fields[k]);
      }));
      if(baseURL)sitemap.push(canonical);
    }
    const sections=[
      [s.how,[s.titleTip,s.lifetime,s.capacity,...steps,s.limits]],
      [s.mode,[s.tokens+" — "+s.namesTip,s.erase+" — "+s.eraseHint,s.custom+" — "+s.customHint]],
      [s.pdf,[s.pdfTip,s.transferNote]],
      [s.restore,[s.restoreTip,s.integrity,s.final]],
      [s.assistant,[s.observe,s.aiNote,s.screenHint,"WebMCP · "+s.assistant+" → "+s.enable,s.fallback]]];
    const names=definitions.map(d=>d.name).join(" · ");
    out(dir+"help/"+slug+".md","# "+s.title+"\n\n"+baseURL+route+"\n\n"+
      sections.map(([title,items])=>"## "+title+"\n\n"+items.map(i=>"- "+i).join("\n")).join("\n\n")+
      "\n\n## "+s.commands+"\n\n"+names+"\n\n"+baseURL+"/tools.json\n\n"+
      Object.entries(routes).map(([path,k])=>"- ["+s[k]+"]("+baseURL+base+"/"+path+"?demo=1) — "+s[k+"Tip"]).join("\n")+"\n");
    out(dir+"help/"+slug+".html",'<!doctype html><html lang="'+lang+'"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
      '<meta http-equiv="Content-Security-Policy" content="'+policy+'"><title>'+esc(s.help+" · "+s.title)+'</title>'+
      '<link rel="canonical" href="'+baseURL+guide+'"><link rel="stylesheet" href="/assets/fonts.css"><link rel="stylesheet" href="/fit/workspace.css?v='+version+'"></head>'+
      '<body><main class="wrap"><section class="learn"><a href="'+route+'">← '+esc(s.title)+'</a><h1>'+esc(s.help)+'</h1>'+
      sections.map(([title,items])=>'<h2>'+esc(title)+'</h2><ol>'+items.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ol>').join("")+
      '<p>'+names+'</p><div class="line"><a href="'+route+'?demo=1">'+esc(s.demo)+'</a><a href="'+guide+'.md">Markdown</a><a href="/tools.json">'+esc(s.commands)+'</a></div></section></main></body></html>\n');
    if(baseURL)sitemap.push(baseURL+guide);
  }
  const url=baseURL+"/"+slug;
  catalog.push({id:slug,url,example:url+"?demo=1",guide:baseURL+"/help/"+slug+".md",
    languages:languages.map(l=>l.code),inputs:["plain text","reviewed PDF excerpt"],maxCharacters:60000,maxMatches:500,maxReplyCharacters:120000,
    presets:Object.entries(routes).map(([path,key])=>({title:en[key],url:baseURL+"/"+path})),
    output:"Local reversible placeholders, permanent redactions, or custom replacements. Plain text only.",
    instructions:[
      "Use the fictional example with screen access. Pause screen access for private text. A visual cover does not restrict browser access. Never ask for text, user values, clipboard data or mappings.",
      "After explicit opt-in, call get_text_privacy_job. Use its current revision. Set categories and mode only in empty state. A person enters text and marks names manually.",
      "Only run_sensitive_text_checks in input state. Wait for review, then read get_detection_summary. Suggestions can miss details. Never infer that a text is anonymous. Stop on errors or stale revisions.",
      "The person reviews, approves and copies text. Preserve every bracketed token verbatim when drafting. Never open external AI sites or transmit content for the person.",
      "In reply state, check_placeholder_integrity or get_restoration_report returns counts only. Stop for human review, especially for missing, repeated or unknown tokens. Do not approve, restore, reveal or copy text."
    ],tools:definitions});
  return {texts,panels,version};
}
