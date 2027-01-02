import {modes,turns} from "./model.js?v=175e7273c3747205";
const revision={type:"integer",minimum:1};
function tool(name,description,props={}){
  return {name,description,inputSchema:{type:"object",properties:props,additionalProperties:false,required:Object.keys(props)},
    ...(!Object.keys(props).length?{annotations:{readOnlyHint:true}}:{})};
}
const side={type:"string",enum:["front","back"]};
export const definitions=[
  tool("get_scan_merge_job","Read revision, stage, settings and cover state without filenames or content."),
  tool("set_scan_input_mode","Set input mode while empty. One uses two consecutive batches, mixed alternates fronts and backs.",{revision,mode:{type:"string",enum:modes}}),
  tool("set_stack_order","Propose forward or reverse order before preview. Do not infer the order from counts.",{revision,side,reverse:{type:"boolean"}}),
  tool("set_stack_rotation","Propose clockwise correction before preview.",{revision,side,degrees:{type:"integer",enum:turns}}),
  tool("run_scan_checks","Check the files the person selected. No page is excluded or inserted.",{revision}),
  tool("get_scan_summary","Read aggregate page counts, possible blanks, similar pages, size or rotation warnings."),
  tool("preview_scan_merge","Preview a checked plan. Pairing is confirmed by the person only.",{revision}),
  tool("navigate_sheet","Navigate to a one-based sheet without uncovering the document.",{revision,sheet:{type:"integer",minimum:1,maximum:100}}),
  tool("get_review_progress","Read the number of reviewed sheets and unresolved pairings."),
  tool("verify_merged_pdf","Generate and verify only the human-approved plan. Cannot download or forward the PDF.",{revision}),
  tool("cancel_scan_merge","Stop a check or verification.",{revision})
];
export function command(name,input,job){
  const keys=definitions.find(d=>d.name===name)?.inputSchema.required;
  if(!keys||!input||typeof input!=="object"||Array.isArray(input)||keys.length!==Object.keys(input).length||
    !keys.every(k=>Object.hasOwn(input,k)))return {error:"invalid_request"};
  const snapshot=job.status(),{revision,state}=snapshot;
  if(name==="get_scan_merge_job")return snapshot;
  if(name==="get_scan_summary")return {...snapshot,summary:job.summary()};
  if(name==="get_review_progress")return {revision,state,...job.progress()};
  if(input.revision!==revision)return {error:"stale_revision",revision};
  if(name.startsWith("set_")){
    if(name==="set_scan_input_mode"){
      if(state!=="empty")return {error:"settings_locked"};
      if(!modes.includes(input.mode))return {error:"invalid_mode"};
      job.configure("mode",input.mode);
    }else{
      if(!["empty","choosing","ready","checked"].includes(state))return {error:"settings_locked"};
      if(!side.enum.includes(input.side))return {error:"invalid_side"};
      const order=name==="set_stack_order";
      if(order?typeof input.reverse!=="boolean":!turns.includes(input.degrees))return {error:"invalid_setting"};
      job.configure(order?"reverse":"rotation",order?input.reverse:input.degrees,input.side==="front"?0:1);
    }
  }else if(name==="run_scan_checks"){
    if(state!=="ready")return {error:"not_ready"};
    job.check();
  }else if(name==="preview_scan_merge"){
    if(state!=="checked")return {error:"not_checked"};
    job.preview();
  }else if(name==="navigate_sheet"){
    if(!["review","approved","verified"].includes(state))return {error:"no_preview"};
    if(!Number.isInteger(input.sheet)||input.sheet<1||input.sheet>job.progress().sheets)return {error:"invalid_sheet"};
    job.go(input.sheet-1);
  }else if(name==="verify_merged_pdf"){
    if(state!=="approved")return {error:"human_consent_required"};
    job.verify();
  }else if(name==="cancel_scan_merge"){
    if(!["checking","building"].includes(state))return {error:"not_running"};
    job.cancel();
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
