import {geometry,maxItems} from "./model.js?v=16504da180347b02";
const revision={type:"integer",minimum:1},id={type:"string",pattern:"^I[1-9][0-9]*$"};
const ids={type:"array",items:id,minItems:1,maxItems,uniqueItems:true};
const integer=(minimum,maximum)=>({type:"integer",minimum,maximum});
function define(name,description,props={}){
  return {name,description,inputSchema:{type:"object",properties:props,additionalProperties:false,required:Object.keys(props)},
    ...(!Object.keys(props).length?{annotations:{readOnlyHint:true}}:{})};
}

export const definitions=[
  define("get_sheet_job","Read revision, state, sample flag, ordered opaque IDs, rotations, paper layout, page count and byte limit. No file names, private edits, text, pixels or links."),
  define("set_sheet_layout","Set the complete grid in mm. Zero width fits each image proportionally. An explicit width must fit every cell. Ruler adds a 50 mm print check.",{revision,
    paper:{type:"string",enum:["A4","Letter"]},landscape:{type:"boolean"},rows:integer(1,6),columns:integer(1,6),
    marginMm:integer(0,50),gapMm:integer(0,40),widthMm:{type:"number",minimum:0,maximum:297,multipleOf:.01},ruler:{type:"boolean"}}),
  define("reorder_sheet_items","Supply each current item ID exactly once, in reading order.",{revision,ids}),
  define("rotate_sheet_items","Rotate listed items clockwise 90 degrees. Their crops and masks turn with them.",{revision,ids}),
  define("set_output_limit","Set a strict upper byte bound, or zero to clear the limit.",{revision,bytes:integer(0,1000000000)}),
  define("preview_sheet_pdf","Build and check a local image-only PDF after human consent. Poll get_sheet_report. Stop for human review and download.",{revision}),
  define("get_sheet_report","Read progress, page counts, verified bytes, resolution, limit status and review count. Never approve or download."),
  define("cancel_sheet_job","Stop a running PDF build, keeping source items.",{revision})
];

export function command(name,input,job){
  const keys=definitions.find(d=>d.name===name)?.inputSchema.required;
  if(!keys||!input||typeof input!=="object"||Array.isArray(input)||keys.length!==Object.keys(input).length||
    !keys.every(k=>Object.hasOwn(input,k)))return {error:"invalid_request"};
  const snapshot=job.status();
  const {revision,state,items,report}=snapshot;
  if(name==="get_sheet_report")return {revision,state,report};
  if(!keys.length)return snapshot;
  if(revision!==input.revision)return {error:"stale_revision",revision};
  if(name==="cancel_sheet_job")return state==="running"?job.cancel():{error:"not_running"};
  if(name==="preview_sheet_pdf")return state==="approved"?job.start():{error:"human_consent_required"};
  if(state!=="editing")return {error:"not_editing"};
  try{
    if(name==="set_sheet_layout"){
      const {revision:_,...layout}=input;
      geometry(layout);
      job.layout(layout);
    }else if(name==="set_output_limit"){
      if(!Number.isSafeInteger(input.bytes)||input.bytes<0||input.bytes>1e9)throw Error();
      job.limit(input.bytes);
    }else{
      const list=input.ids;
      if(!Array.isArray(list)||!list.length||list.length>maxItems||list.length!==new Set(list).size||
        !Array.from(list).every(id=>items.some(item=>item.id===id)))throw Error();
      if(name==="reorder_sheet_items"){
        if(list.length!==items.length)throw Error();
        job.reorder(list);
      }else job.rotate(list);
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
