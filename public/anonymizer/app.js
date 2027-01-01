import {limit,detectors,defaults,detect,overlaps} from "./detect.js?v=835fd133fdf58348";
import {add,assign,protect,audit} from "./model.js?v=835fd133fdf58348";
import {enable,hostAPI} from "./assistant.js?v=835fd133fdf58348";

const demoText="Hello Mira,\n\nPlease ask Leo Park at Willow Studio to review the €2,450 estimate by 18 March 2027. Leo Park can reply to leo@example.org or call +1 (202) 555-0142.\n\nThank you,\nMira";
const preset={
  redact:{mode:"erase"},personal:{mode:"erase"},contacts:{categories:["email","phone"],mode:"erase"},
  names:{categories:[]},ai:{categories:detectors},chat:{categories:detectors}
};
function node(tag,text,cls){
  const el=document.createElement(tag);if(text)el.textContent=text;if(cls)el.className=cls;return el;
}
function draw(el,parts){
  el.replaceChildren();
  for(const p of parts)if(p.text)el.append(p.mark?node("mark",p.text):document.createTextNode(p.text));
}
const count=(rows,predicate)=>rows.filter(predicate).length;
// Load both local font subsets at startup, independent of pasted characters.
document.fonts?.load('16px "Geist Variable"',"AŁ").catch(()=>{});
// Load the detector with the workspace, never on a text-dependent request.
// On cancellation, worker errors or limited browser support use the same
// already imported detector locally, without another network request.
let standby=null;
try{
  standby=new Worker(new URL("./worker.js?v=835fd133fdf58348",import.meta.url),{type:"module"});
  standby.onerror=()=>{standby?.terminate();standby=null};
}catch{}
function localDetector(){
  let timer;
  return {
    terminate(){clearTimeout(timer)},
    postMessage({text,enabled}){
      timer=setTimeout(()=>{
        try{this.onmessage({data:{hits:detect(text,enabled)}})}
        catch{this.onerror()}
      },10);
    }
  };
}
export function mountText(initial="",fictional=false){
  const root=document.getElementById("txApp");
  const elements=new Map([...root.querySelectorAll("[id]")].map(el=>[el.id.slice(2),el]));
  const $=id=>elements.get(id),s=JSON.parse($("Strings").content.textContent);
  const show=(id,v)=>$(id).hidden=!v;
  const kind=root.dataset.preset,settings=preset[kind]||{};
  const box=$("Private"),anchor=box.nextElementSibling;
  const say=(msg="",warn=false)=>{$("Message").className=warn?"error":"";$("Message").textContent=msg};
  const source=()=>$("Source").value,mode=()=>$("Mode").value;
  const categories=()=>detectors.filter(k=>$("C"+k).checked);
  const setCategories=list=>{for(const k of detectors)$("C"+k).checked=list.includes(k)};
  let entries=[],past=[],future=[],compiled=null,worker=null,session=null,revision=1;
  let locked=false,ready=false,covered=false,sample=false,report=null;
  function state(){
    if(worker)return "running";
    if(ready)return mode()!=="tokens"?"finished":$("Response").value?"reply":"protected";
    if(locked)return "review";
    return source().length?"input":"empty";
  }
  function counts(){
    return {matches:Object.fromEntries([...new Set(entries.map(h=>h.kind))].map(k=>[k,count(entries,h=>h.kind===k)])),
      selected:count(entries,h=>h.active)};
  }
  function controls(){
    const busy=!!worker,has=!!source().trim(),editing=locked&&!ready;
    const picked=counts().selected;
    show("Setup",!ready);show("SourcePanel",!ready);
    show("Demo",!has&&!busy&&!ready);show("Edit",editing);show("Manual",editing);
    show("Scan",!locked);show("Hint",!locked&&!ready);show("Review",editing);
    show("Ready",ready);show("Back",ready&&mode()==="tokens");
    show("Return",ready&&mode()==="tokens");show("Step3",mode()==="tokens");
    show("ShareTip",mode()==="tokens");show("TokenHints",mode()==="tokens");
    $("Reminder").textContent=(mode()==="tokens"?s.lifetime+" ":"")+s.limits;
    $("Pair").classList.toggle("single",ready&&mode()!=="tokens");
    $("Mode").disabled=busy||ready;
    for(const k of detectors)$("C"+k).disabled=locked||busy||ready;
    $("Source").readOnly=busy||locked;
    $("Size").textContent=source().length.toLocaleString()+" / "+limit.toLocaleString();
    $("Scan").disabled=busy||!has||source().length>limit;
    show("Cancel",busy);$("Undo").disabled=!past.length;$("Redo").disabled=!future.length;
    $("Count").textContent=s.matches+" · "+picked+" / "+entries.length;
    $("Approve").disabled=!picked||!!compiled?.unfilled;
    $("Finish").disabled=$("Approve").disabled||!$("Approve").checked;
    $("Caution").textContent=mode()==="tokens"?s.lifetime:mode()==="erase"?s.eraseHint:s.customHint;
    const step=ready?state()==="reply"?3:2:1;
    for(let i=1;i<=3;i++)$("Step"+i).setAttribute("aria-current",step===i?"step":"false");
    $("Stats").textContent=s.matches+" · "+picked+" / "+entries.length+(report?"\n"+auditLine(report):"");
    show("Shield",covered);
    $("Hide").textContent=covered?s.show:s.hide;$("Hide").setAttribute("aria-pressed",String(covered));
    $("Copy").disabled=covered||!ready;
    $("CopyFinal").disabled=covered||!$("Final").checked||$("RestoredPanel").hidden;
  }
  function reveal(){
    if(!box.isConnected)anchor.before(box);
    covered=false;
  }
  function stopAI(){
    session?.stop();session=null;$("Enable").checked=false;
    $("AIStatus").textContent=hostAPI()?s.off:s.fallback;
  }
  function dropRestored(){
    show("RestoredPanel",false);$("Restored").replaceChildren();
    $("Final").checked=false;$("CopyFinal").disabled=true;
  }
  function forget(){
    past=[];future=[];entries=[];compiled=null;report=null;
    $("Hits").replaceChildren();$("Group").replaceChildren();
    $("Output").replaceChildren();$("Response").value="";$("Audit").textContent="";
    dropRestored();$("Approve").checked=false;
  }
  function clear(){
    worker?.terminate();worker=null;stopAI();forget();reveal();
    locked=ready=sample=false;revision++;
    $("Source").value="";$("Source").setSelectionRange(0,0);
    $("Mode").value=settings.mode||"tokens";setCategories(settings.categories||defaults);
    $("All").checked=$("Whole").checked=true;$("Whole").disabled=false;$("Type").value="person";
    $("Assistant").open=false;say();controls();
  }
  function groupOptions(){
    const type=$("Type").value,ids=[...new Set(entries.filter(e=>e.kind===type).map(e=>e.group))];
    $("Group").replaceChildren(new Option(s.group,"0"));
    for(const id of ids)$("Group").add(new Option(s[type]+" "+id,String(id)));
    show("Group",ids.length>0&&mode()==="tokens");
  }
  function history(next){
    past.push(entries);if(past.length>40)past.shift();
    entries=next;future=[];refresh();
  }
  function suggestions(){
    const list=$("Hits"),scroll=list.scrollTop;
    list.replaceChildren();groupOptions();
    entries.forEach((h,i)=>{
      const row=node("div","","txRow"),bar=node("div","","line between");
      const label=node("label","","check"),toggle=node("input");
      toggle.type="checkbox";toggle.checked=h.active;toggle.autocomplete="off";
      toggle.onchange=()=>history(entries.map((x,j)=>i===j?{...x,active:toggle.checked}:x));
      label.append(toggle,document.createTextNode(s[h.kind]+" "+h.group));
      const val=source().slice(h.start,h.end);
      const focus=node("button",val.length>70?val.slice(0,68)+"…":val);
      focus.dir="auto";focus.onclick=()=>{
        $("Source").focus();$("Source").setSelectionRange(h.start,h.end);
        $("Source").scrollIntoView({block:"center"});
      };
      bar.append(label,focus);row.append(bar);
      if(h.active&&mode()==="tokens")row.append(node("small",h.token));
      if(h.active&&mode()==="custom"){
        const input=node("input");input.type="text";input.autocomplete="off";input.spellcheck=false;
        input.maxLength=120;input.placeholder=s.custom;input.setAttribute("aria-label",s.custom+" "+(i+1));
        input.value=h.custom;
        input.oninput=()=>{
          if(!input.dataset.started){past.push(entries);if(past.length>40)past.shift();input.dataset.started="yes"}
          future=[];
          entries=entries.map(x=>x.token===h.token?{...x,custom:input.value}:x);
          for(const other of list.querySelectorAll("input[type=text]"))
            if(entries[Number(other.dataset.i)].token===h.token&&other!==input)other.value=input.value;
          refresh(false);
        };
        input.dataset.i=i;row.append(input);
      }
      list.append(row);
    });
    list.scrollTop=scroll;
  }
  function refresh(relist=true){
    revision++;$("Approve").checked=false;
    if(locked){
      compiled=protect(source(),entries,mode());
      draw($("Output"),compiled.parts);
      if(relist)suggestions();
    }
    say(sample?s.exampleNote:"");controls();
  }
  function cancel(){
    worker?.terminate();worker=null;revision++;say();controls();
  }
  function scan(){
    if(locked||ready||worker||!source().trim()||source().length>limit)return;
    const enabled=categories();
    let w;
    const fail=()=>{
      if(w!==worker)return;
      cancel();say(s.capacity,true);
    };
    try{
      w=worker=standby||localDetector();standby=null;
      revision++;say(s.searching);controls();
      w.onmessage=e=>{
        if(w!==worker)return;
        if(e.data.error)return fail();
        try{
          let hits=e.data.hits;
          if(sample&&source()===demoText){
            for(const [type,word] of [["person","Mira"],["person","Leo Park"],["company","Willow Studio"]]){
              if(kind==="contacts")continue;
              for(const m of demoText.matchAll(new RegExp(word,"g"))){
                const h={kind:type,start:m.index,end:m.index+word.length};
                if(!hits.some(x=>overlaps(x,h)))hits.push(h);
              }
            }
          }
          entries=assign(source(),[],hits.sort((a,b)=>a.start-b.start));
          w.onmessage=w.onerror=null;standby=w;worker=null;locked=true;refresh();
        }catch{fail()}
      };
      w.onerror=fail;
      w.postMessage({text:source(),enabled});
    }catch{cancel();say(s.capacity,true)}
  }
  function auditLine(a){
    return ["matched","missing","extra","unknown"].map(k=>s[k]+" · "+a[k]).join("\n");
  }
  function reviewReply(){
    dropRestored();revision++;report=null;say();
    $("Restore").disabled=true;
    $("Audit").textContent="";$("Audit").className="";
    if(ready&&mode()==="tokens"&&$("Response").value){
      try{
        const {matched,missing,extra,unknown}=audit($("Response").value,compiled.map);
        report={matched,missing,extra,unknown};
        $("Audit").textContent=auditLine(report);
        $("Audit").className=missing||extra||unknown||!matched?"warn":"";
        $("Restore").disabled=!matched;
      }catch{say(s.capacity,true)}
    }
    controls();
  }
  async function copy(el){
    if(covered||!ready||el===$("Restored")&&$("CopyFinal").disabled)return;
    const version=revision;
    try{
      await navigator.clipboard.writeText(el.textContent);
      if(version===revision)say(s.copied);
    }catch{
      if(version!==revision||covered)return;
      const selection=window.getSelection();selection.removeAllRanges();
      const range=document.createRange();range.selectNodeContents(el);selection.addRange(range);
      say("Ctrl+C / ⌘C");
    }
  }
  $("Source").oninput=()=>{
    sample=false;revision++;say(source().length>limit?s.capacity:"",source().length>limit);controls();
  };
  $("Demo").onclick=()=>{if(!source().trim()&&!ready){sample=true;$("Source").value=demoText;scan()}};
  $("Scan").onclick=scan;$("Cancel").onclick=cancel;
  $("Mode").onchange=()=>refresh();
  $("Categories").onchange=()=>{revision++;controls()};
  $("Type").onchange=groupOptions;
  $("All").onchange=()=>{$("Whole").disabled=!$("All").checked};
  $("Add").onclick=()=>{
    const field=$("Source");
    try{
      history(add(source(),entries,field.selectionStart,field.selectionEnd,$("Type").value,
        $("All").checked,$("Whole").checked,Number($("Group").value)));
    }catch(e){say(s[e.message]||s.selectTip,true)}
  };
  $("Undo").onclick=()=>{if(past.length){future.push(entries);entries=past.pop();refresh()}};
  $("Redo").onclick=()=>{if(future.length){past.push(entries);entries=future.pop();refresh()}};
  $("Edit").onclick=()=>{forget();locked=false;refresh();$("Source").focus()};
  $("Approve").onchange=()=>{revision++;controls()};
  $("Finish").onclick=()=>{
    if(!locked||covered||!compiled||$("Finish").disabled)return;
    if(mode()!=="tokens"){
      const output=compiled.text;
      forget();$("Source").value="";$("Output").textContent=output;
    }
    ready=true;locked=false;revision++;controls();say(mode()==="tokens"?s.lifetime:"");
    $("Preview").scrollIntoView({block:"start"});
  };
  $("Back").onclick=()=>{
    if(!ready||mode()!=="tokens")return;
    ready=false;locked=true;$("Response").value="";reviewReply();refresh();
  };
  $("Response").oninput=reviewReply;
  $("Restore").onclick=()=>{
    if(!report?.matched||covered||!ready||mode()!=="tokens")return;
    const result=audit($("Response").value,compiled.map);
    draw($("Restored"),result.parts);
    show("RestoredPanel",true);$("Final").checked=false;
    revision++;controls();$("RestoredPanel").scrollIntoView({block:"nearest"});
  };
  $("Final").onchange=controls;
  $("Copy").onclick=()=>copy($("Output"));
  $("CopyFinal").onclick=()=>copy($("Restored"));
  $("Clear").onclick=clear;
  $("Hide").onclick=()=>{
    if(covered)reveal();
    else{
      window.getSelection()?.removeAllRanges();box.remove();covered=true;
      $("Approve").checked=false;dropRestored();
    }
    revision++;say();controls();
  };
  const job={
    status:()=>({revision,state:state(),sample,mode:mode(),covered,categories:categories()}),
    counts,report:()=>report?{...report}:null,
    scan,cancel,
    mode:m=>{$("Mode").value=m;refresh()},
    categories:list=>{setCategories(list);revision++;controls()}
  };
  $("Enable").onchange=async()=>{
    if(!$("Enable").checked){stopAI();return}
    const current=session=enable(hostAPI(),job);
    try{await current.ready;if(session===current)$("AIStatus").textContent=s.on}
    catch{if(session===current){stopAI();$("AIStatus").textContent=s.fallback}}
  };
  window.addEventListener("pagehide",clear);
  $("Enable").disabled=!hostAPI();clear();root.hidden=false;
  if(initial){
    $("Source").value=initial;initial="";sample=fictional;
    controls();if(source().length>limit)say(s.capacity,true);else scan();
  }else if(new URLSearchParams(location.search).get("demo")==="1")$("Demo").click();
}
if(document.body.hasAttribute("data-text-tool"))mountText();
