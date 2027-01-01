import {maxPages,validate} from "./model.js?v=9a5be7d930c4072e";
const revision={type:"integer",minimum:1},pageId={type:"string",pattern:"^P[1-9][0-9]*$"};
const pageIds={type:"array",items:pageId,minItems:1,maxItems:maxPages,uniqueItems:true};
function define(name,description,props={}){
  return {name,description,inputSchema:{type:"object",properties:props,additionalProperties:false,required:Object.keys(props)},
    ...(!Object.keys(props).length?{annotations:{readOnlyHint:true}}:{})};
}


export const definitions=[
  define("get_label_job","Read revision, state, sample flag, roll, settings and anonymous page IDs, dimensions, rotations and warnings. No filenames, crop coordinates, addresses, barcodes or links."),
  define("detect_label_regions","Suggest crops and orientation using local ink patterns on the specified untouched pages. No text or barcode reading. Stop for uncertain results.",{revision,pageIds}),
  define("set_label_stock","Set roll, margin and proportional shrink-to-fit. inch means 4 by 6 inches, metric means 100 by 150 mm. Never stretch.",{revision,stock:{type:"string",enum:["inch","metric"]},marginMm:{type:"number",minimum:0,maximum:15,multipleOf:.01},fit:{type:"boolean"}}),
  define("set_label_layout","Set clockwise rotation relative to the displayed source for the selected pages.",{revision,pageIds,rotation:{type:"integer",enum:[0,90,180,270]}}),
  define("repeat_label_crop","Repeat a manually chosen crop and orientation onto the named compatible pages. Never replace manual crops or skipped pages.",{revision,fromPageId:pageId,pageIds}),
  define("preview_label_pdf","Only after human approval, create and check the local PDF. Poll get_label_report. No download or printing.",{revision}),
  define("get_label_report","Read progress, anonymous warnings, verified page dimensions, mode, size and human review count. Cannot confirm a physical barcode scan."),
  define("cancel_label_job","Cancel a running PDF build and keep the layout.",{revision})
];

export function command(name,input,job){
  const keys=definitions.find(d=>d.name===name)?.inputSchema.required;
  if(!keys||!input||typeof input!=="object"||Array.isArray(input)||keys.length!==Object.keys(input).length||
    !keys.every(k=>Object.hasOwn(input,k)))return {error:"invalid_request"};
  const snapshot=job.status();
  const {revision,state,pages,report}=snapshot;
  if(name==="get_label_report")return {revision,state,report};
  if(!keys.length)return snapshot;
  if(revision!==input.revision)return {error:"stale_revision",revision};
  if(name==="cancel_label_job")return state==="running"?job.cancel():{error:"not_running"};
  if(name==="preview_label_pdf")return state==="approved"?job.start():{error:"human_consent_required"};
  if(state!=="editing")return {error:"not_editing"};
  try{
    if(name==="set_label_stock"){
      const {stock,marginMm,fit}=input;
      validate({stock,marginMm,fit});job.stock({stock,marginMm,fit});
    }else{
      const ids=input.pageIds;
      if(!Array.isArray(ids)||!ids.length||ids.length>maxPages||new Set(ids).size!==ids.length)throw Error();
      const targets=Array.from(ids,id=>pages.find(p=>p.id===id&&!p.skipped));
      if(targets.some(p=>!p))throw Error();
      if(name==="set_label_layout"){
        if(![0,90,180,270].includes(input.rotation))throw Error();
        job.turn(ids,input.rotation);
      }else{
        if(targets.some(p=>p.manual))return {error:"manual_crop"};
        if(name==="detect_label_regions")job.detect(ids);
        else if(pages.some(p=>p.manual&&!p.skipped&&p.id===input.fromPageId))job.repeat(input.fromPageId,ids);
        else return {error:"choose_crop_first"};
      }
    }
    return job.status();
  }catch{return {error:"invalid_plan"}}
}
export const hostAPI=()=>[document.modelContext,navigator.modelContext].find(api=>typeof api?.registerTool==="function");
export function enable(host,job){
  const controller=new AbortController(),names=[];
  const remove=name=>{try{Promise.resolve(host.unregisterTool?.(name)).catch(()=>{})}catch{}};
  function stop(){
    if(controller.signal.aborted)return;
    controller.abort();names.forEach(remove);
  }
  async function register(){
    try{
      for(const d of definitions){
        if(controller.signal.aborted)return;
        await host.registerTool({...d,execute:(input={})=>{
          if(controller.signal.aborted)return {error:"disabled"};
          try{return command(d.name,input,job)}catch{return {error:"invalid_request"}}
        }},{signal:controller.signal});
        if(controller.signal.aborted){remove(d.name);return}
        names.push(d.name);
      }
    }catch{stop();throw Error("unavailable")}
  }
  return {stop,ready:register()};
}
