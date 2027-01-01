const revision={type:"integer",minimum:1};
const areaId={type:"string",pattern:"^M[1-9][0-9]*$"};
const imageId={type:"string",pattern:"^S[1-9][0-9]*$"};
function define(name,description,props={}){
  return {name,description,inputSchema:{type:"object",properties:props,additionalProperties:false,required:Object.keys(props)},
    ...(!Object.keys(props).length?{annotations:{readOnlyHint:true}}:{})};
}
export const definitions=[
  define("get_screenshot_job","Read revision, state, sample flag, image IDs with oriented dimensions, crop/skip status and opaque mask IDs. No filenames, pixels, clipboard data, coordinates or URLs."),
  define("preview_repeat_mask","Propose applying an existing mask from one screenshot onto explicitly listed compatible-dimension screenshot IDs. Existing marks are retained. Incompatible dimensions are rejected. Use the latest revision.",{revision,areaId,fromImageId:imageId,imageIds:{type:"array",items:imageId,minItems:1,maxItems:40,uniqueItems:true}}),
  define("get_screenshot_review_status","Read image IDs pending review, unmarked images, skipped images, dimension mismatches and edge warnings. Stop for human review."),
  define("preview_redacted_screenshots","Create and verify clean PNG copies only after the person has reviewed every included image and confirmed metadata removal. Poll get_screenshot_verification_report. No download.",{revision}),
  define("get_screenshot_verification_report","Read progress, verified image and mask counts, metadata stripping status and warnings. Never interpret checks as proof all sensitive details are gone."),
  define("cancel_screenshot_redaction","Cancel local PNG export at the latest revision. Retains marks and crops.",{revision})
];
export function command(name,input,job){
  const keys=definitions.find(d=>d.name===name)?.inputSchema.required;
  if(!keys||!input||typeof input!=="object"||Array.isArray(input)||keys.length!==Object.keys(input).length||
    !keys.every(k=>Object.hasOwn(input,k)))return {error:"invalid_request"};
  const snapshot=job.status();
  if(!keys.length){
    const {revision,state,imageCount,review,verification,progress}=snapshot;
    if(name==="get_screenshot_review_status")return {revision,state,imageCount,review};
    if(name==="get_screenshot_verification_report")return {revision,state,verification,progress};
    return snapshot;
  }
  if(input.revision!==snapshot.revision)return {error:"stale_revision",revision:snapshot.revision};
  if(name==="cancel_screenshot_redaction")return snapshot.state==="running"?job.cancel():{error:"not_running"};
  if(name==="preview_redacted_screenshots")return snapshot.state==="approved"?job.start():{error:"human_review_required"};
  if(snapshot.state!=="editing")return {error:"not_editing"};
  if(typeof input.areaId!=="string"||typeof input.fromImageId!=="string"||!Array.isArray(input.imageIds))
    return {error:"invalid_plan"};
  try{return job.repeat(input.areaId,input.fromImageId,input.imageIds)}
  catch(e){
    if(e?.message==="incompatible_dimensions")return {error:"incompatible_dimensions",incompatible:e.incompatible||[]};
    return {error:"invalid_plan"};
  }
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
