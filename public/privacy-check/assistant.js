import {selection,max} from "./model.js?v=f05664b4fb28e251";
const revision={type:"integer",minimum:1};
function define(name,description,props={}){
  return {name,description,inputSchema:{type:"object",properties:props,additionalProperties:false,required:Object.keys(props)},
    ...(!Object.keys(props).length?{annotations:{readOnlyHint:true}}:{})};
}
export const definitions=[
  define("get_privacy_job","Read revision, state, sample flag, page count, selection and resolution. No file data."),
  define("run_privacy_checks","Inspect the locally chosen PDF again. Opening a document already runs these checks. Editing state only.",{revision}),
  define("get_privacy_report","Read anonymous counts and page numbers for the original, limitations and separate copy verification results. No content. Findings require human interpretation."),
  define("set_page_selection","Include exactly these 1-based pages in source order. The person must review the selection.",{revision,pages:{type:"array",items:{type:"integer",minimum:1,maximum:max},minItems:1,maxItems:max,uniqueItems:true}}),
  define("set_privacy_options","Set the maximum raster edge to 1800 (standard) or 2600 (detail) pixels. All PDF exports remain image-only.",{revision,resolution:{type:"string",enum:["standard","detail"]}}),
  define("preview_private_copy","Build and verify a local image-only PDF after human approval. Poll get_privacy_report. No download.",{revision}),
  define("verify_private_copy","Recheck the generated PDF bytes before human review. Does not verify visible information.",{revision}),
  define("cancel_privacy_job","Stop current processing. No download.",{revision})
];
export function command(name,input,job){
  const keys=definitions.find(d=>d.name===name)?.inputSchema.required;
  if(!keys||!input||typeof input!=="object"||Array.isArray(input)||keys.length!==Object.keys(input).length||
      !keys.every(k=>Object.hasOwn(input,k)))return {error:"invalid_request"};
  const snapshot=job.status(),{revision,state,pages}=snapshot;
  if(name==="get_privacy_job")return snapshot;
  if(name==="get_privacy_report")return {...snapshot,...job.report()};
  if(input.revision!==revision)return {error:"stale_revision",revision};
  if(name==="cancel_privacy_job")return state==="running"?job.stop():{error:"not_running"};
  if(name==="preview_private_copy")return state==="approved"?job.start():{error:"human_consent_required"};
  if(name==="verify_private_copy")return state==="needs_review"&&snapshot.format==="pdf"&&!snapshot.reviewed?job.verify():{error:"no_unreviewed_pdf"};
  if(state!=="editing")return {error:"not_editing"};
  if(name==="run_privacy_checks")return job.scan();
  try{
    if(name==="set_page_selection")job.select(selection(input.pages,pages));
    else if(["standard","detail"].includes(input.resolution))job.resolution(input.resolution);
    else throw Error();
    return job.status();
  }catch{return {error:"invalid_request"}}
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
