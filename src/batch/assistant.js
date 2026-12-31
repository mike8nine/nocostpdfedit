const revision={type:"integer",minimum:1},page={type:"integer",minimum:1,maximum:100};
function define(name,description,props={}){
  return {name,description,inputSchema:{type:"object",properties:props,additionalProperties:false,required:Object.keys(props)},
    ...(!Object.keys(props).length?{annotations:{readOnlyHint:true}}:{})};
}
export const definitions=[
  define("get_redaction_job","Read revision, state, sample flag, page count and opaque area IDs with their page numbers. No file names, coordinates, images or text."),
  define("preview_repeat_redaction","Add proposals for an existing area at the same position on the listed 1-based pages. Existing marks are retained. The person must check each page. Use the latest revision.",{revision,areaId:{type:"string",pattern:"^M[1-9][0-9]*$"},fromPage:page,pages:{type:"array",items:page,minItems:1,maxItems:100,uniqueItems:true}}),
  define("get_review_status","Read page numbers pending review, unmarked pages and mismatched layouts. Stop for the person to adjust marks and review."),
  define("preview_redacted_copy","Prepare an image-only local preview only after the person has reviewed every page and agreed to flattening. Poll get_verification_report. No download.",{revision}),
  define("get_verification_report","Read progress, verification counts and warnings. Never interpret a passed check as proof all private details are gone."),
  define("cancel_redaction","Cancel local copy preparation at the latest revision. Retains the marks.",{revision})
];
export function command(name,input,job){
  const keys=definitions.find(d=>d.name===name)?.inputSchema.required;
  if(!keys||!input||typeof input!=="object"||Array.isArray(input)||keys.length!==Object.keys(input).length||
    !keys.every(k=>Object.hasOwn(input,k)))return {error:"invalid_request"};
  const snapshot=job.status();
  if(!keys.length){
    const {revision,state,pageCount,review,verification,progress}=snapshot;
    if(name==="get_review_status")return {revision,state,pageCount,review};
    if(name==="get_verification_report")return {revision,state,verification,progress};
    return snapshot;
  }
  if(input.revision!==snapshot.revision)return {error:"stale_revision",revision:snapshot.revision};
  if(name==="cancel_redaction")return snapshot.state==="running"?job.cancel():{error:"not_running"};
  if(name==="preview_redacted_copy")return snapshot.state==="approved"?job.start():{error:"human_review_required"};
  if(snapshot.state!=="editing")return {error:"not_editing"};
  if(typeof input.areaId!=="string"||!Number.isInteger(input.fromPage)||input.fromPage<1||input.fromPage>snapshot.pageCount)
    return {error:"invalid_plan"};
  try{return job.repeat(input.areaId,input.fromPage,input.pages)}
  catch{return {error:"invalid_plan"}}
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
