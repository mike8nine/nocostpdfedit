import {modes,filters} from "./model.js?v=c2c8d8609adc6ee7";
const revision={type:"integer",minimum:1};
function tool(name,description,props={}){
  return {name,description,inputSchema:{type:"object",properties:props,additionalProperties:false,required:Object.keys(props)},
    ...(!Object.keys(props).length?{annotations:{readOnlyHint:true}}:{})};
}
export const definitions=[
  tool("get_comparison_job","Read the current revision, state, sample flag, mode, options and screen cover status."),
  tool("set_comparison_mode","Set comparison mode before any personal files are chosen. Numbers prioritizes dates and numbers while retaining all findings.",
    {revision,mode:{type:"string",enum:modes}}),
  tool("set_comparison_options","Configure whitespace comparison and high resolution before choosing files.",
    {revision,strict:{type:"boolean"},detail:{type:"boolean"}}),
  tool("run_comparison","Start a local comparison of the two files chosen by the person.",{revision}),
  tool("get_comparison_summary","Read counts by category. Text and visual changes may overlap. Never claim equality or recommend signing."),
  tool("get_page_pairing_summary","Read counts of paired, uncertain, moved, added and removed pages without content."),
  tool("filter_changes","Narrow the review list. Does not change the report or mark any item reviewed.",
    {revision,filter:{type:"string",enum:filters}}),
  tool("navigate_change","Step through the filtered list without revealing covered documents.",
    {revision,direction:{type:"string",enum:["first","next","previous"]}}),
  tool("get_review_progress","Read only the number of findings reviewed and remaining."),
  tool("cancel_comparison","Cancel a running comparison and retain both selected files.",{revision})
];
export function command(name,input,job){
  const keys=definitions.find(d=>d.name===name)?.inputSchema.required;
  if(!keys||!input||typeof input!=="object"||Array.isArray(input)||keys.length!==Object.keys(input).length||
    !keys.every(k=>Object.hasOwn(input,k)))return {error:"invalid_request"};
  const snapshot=job.status(),{revision,state}=snapshot;
  if(name==="get_comparison_job")return snapshot;
  if(keys.length&&input.revision!==revision)return {error:"stale_revision",revision};
  if(name.startsWith("set_")){
    if(state!=="empty")return {error:"settings_locked"};
    if(name==="set_comparison_mode"){
      if(!modes.includes(input.mode))return {error:"invalid_mode"};
      job.configure({mode:input.mode});
    }else{
      if(typeof input.strict!=="boolean"||typeof input.detail!=="boolean")return {error:"invalid_options"};
      job.configure({strict:input.strict,detail:input.detail});
    }
  }else if(name==="run_comparison"){
    if(state!=="ready")return {error:"not_ready"};
    job.run();
  }else if(name==="cancel_comparison"){
    if(state!=="running")return {error:"not_running"};
    job.cancel();
  }else{
    if(state!=="review")return {error:"no_results"};
    if(name==="get_comparison_summary")return {...snapshot,counts:job.summary()};
    if(name==="get_page_pairing_summary")return {...snapshot,pairing:job.pairing()};
    if(name==="get_review_progress"){
      const {pending,reviewed}=job.summary();return {revision,pending,reviewed};
    }
    if(name==="filter_changes"){
      if(!filters.includes(input.filter))return {error:"invalid_filter"};
      job.filter(input.filter);
    }else{
      if(!["first","previous","next"].includes(input.direction))return {error:"invalid_direction"};
      if(!job.navigate(input.direction))return {error:"no_change"};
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
