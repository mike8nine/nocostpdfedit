import {detectors} from "./detect.js?v=835fd133fdf58348";
import {modes} from "./model.js?v=835fd133fdf58348";
const revision={type:"integer",minimum:1};
function tool(name,description,props={}){
  return {name,description,inputSchema:{type:"object",properties:props,additionalProperties:false,required:Object.keys(props)},
    ...(!Object.keys(props).length?{annotations:{readOnlyHint:true}}:{})};
}
export const definitions=[
  tool("get_text_privacy_job","Read current revision, phase, settings and screen cover status. Never returns user content."),
  tool("set_protection_categories","Set automatic categories before the person enters private text. Names, organisations and addresses require manual selection.",
    {revision,categories:{type:"array",items:{type:"string",enum:detectors},minItems:1,maxItems:detectors.length,uniqueItems:true}}),
  tool("set_replacement_mode","Configure mode before text entry. Only tokens can be reversed. The person must confirm all changes.",{revision,mode:{type:"string",enum:modes}}),
  tool("run_sensitive_text_checks","Start local suggestions once in input phase. The person reviews suggestions.",{revision}),
  tool("get_detection_summary","Read only category counts and number of enabled matches. A count of zero does not establish privacy."),
  tool("check_placeholder_integrity","Recount exact tokens and warnings in a locally entered reply. No restoration or access to text.",{revision}),
  tool("get_restoration_report","Get only exact, missing, repeated and unrecognized placeholder counts. No mappings or words."),
  tool("cancel_text_privacy_job","Stop a detector run. Does not clear the text.",{revision})
];
export function command(name,input,job){
  const keys=definitions.find(d=>d.name===name)?.inputSchema.required;
  if(!keys||!input||typeof input!=="object"||Array.isArray(input)||keys.length!==Object.keys(input).length||
    !keys.every(k=>Object.hasOwn(input,k)))return {error:"invalid_request"};
  const snapshot=job.status();
  const {revision,state}=snapshot;
  if(name==="get_text_privacy_job")return snapshot;
  if(name==="get_detection_summary")return {...snapshot,...job.counts()};
  if(name==="get_restoration_report")return {...snapshot,report:job.report()};
  if(input.revision!==revision)return {error:"stale_revision",revision};
  if(name==="check_placeholder_integrity"){
    if(state!=="reply")return {error:"no_reply"};
    return {revision,state,report:job.report()};
  }
  if(name==="cancel_text_privacy_job"){
    if(state!=="running")return {error:"not_running"};
    job.cancel();
  }else if(name==="run_sensitive_text_checks"){
    if(state!=="input")return {error:"not_ready"};
    job.scan();
  }else{
    if(state!=="empty")return {error:"settings_locked"};
    if(name==="set_replacement_mode"){
      if(!modes.includes(input.mode))return {error:"invalid_mode"};
      job.mode(input.mode);
    }else{
      const list=input.categories;
      if(!Array.isArray(list)||!list.length||list.length>detectors.length||new Set(list).size!==list.length||
        !list.every(k=>detectors.includes(k)))return {error:"invalid_categories"};
      job.categories(list);
    }
  }
  return job.status();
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
