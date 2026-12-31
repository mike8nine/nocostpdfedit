// Shared by the browser and the generated machine-readable guide.
const ids={type:"array",items:{type:"string",pattern:"^[A-Z]+(?:\\.[1-9][0-9]*)?$"},uniqueItems:true};
const revision={type:"integer",minimum:1};
const schema=properties=>({type:"object",properties,required:Object.keys(properties),additionalProperties:false});
export const definitions=[
  {name:"get_pdf_job",description:"Read the current local PDF job. Returns page IDs, counts, order, rotation, quality locks, exact byte limits, progress and warnings. No filenames or document contents.",inputSchema:schema({}),annotations:{readOnlyHint:true}},
  {name:"preview_pdf_fit",description:"Prepare a local preview using the latest revision, all current page IDs once, the strict upper limit in decimal bytes, and all protected page IDs. Changes are visible to the user. Poll get_pdf_job until needs_review or over_limit. Never saves or uploads.",inputSchema:schema({revision,order:{...ids,minItems:1},limitBytes:{type:"integer",minimum:1,maximum:Number.MAX_SAFE_INTEGER},keepSharp:ids})},
  {name:"cancel_pdf_fit",description:"Cancel the running preview at the current revision. Selected files stay in the tab.",inputSchema:schema({revision})}
];
const invalid=()=>({error:"invalid_plan"});
export function command(name,input,job) {
  const keys=definitions.find(d=>d.name===name)?.inputSchema.required;
  if(!keys||!input||typeof input!=="object"||Array.isArray(input)||
    keys.length!==Object.keys(input).length||!keys.every(k=>Object.hasOwn(input,k)))return invalid();
  const state=job.status();
  if(name==="get_pdf_job")return state;
  if(input.revision!==state.revision)return {error:"stale_revision",revision:state.revision};
  if(name==="cancel_pdf_fit")return state.state==="running"?job.cancel():{error:"not_running"};
  if(state.state==="running"||state.state==="loading")return {error:"busy"};
  if(state.state==="unsupported_input"||state.state==="unavailable")return {error:state.state};
  const {order,keepSharp,limitBytes}=input;
  const valid=arr=>Array.isArray(arr)&&arr.length<=state.order.length&&new Set(arr).size===arr.length&&arr.every(id=>state.order.includes(id));
  if(!Number.isSafeInteger(limitBytes)||limitBytes<=0||!valid(order)||!order.length||order.length!==state.order.length||
     !valid(keepSharp)||state.keepSharp.some(id=>!keepSharp.includes(id)))return invalid();
  return job.preview(order,keepSharp,limitBytes);
}
export function hostAPI(){
  return [document.modelContext,navigator.modelContext].find(api=>typeof api?.registerTool==="function");
}
export function enable(host,job) {
  const controller=new AbortController(),registered=[];
  function stop(){
    if(controller.signal.aborted)return;
    controller.abort();
    if(host.unregisterTool)for(const name of registered){
      try{Promise.resolve(host.unregisterTool(name)).catch(()=>{})}catch{}
    }
  }
  async function register(){
    try {
      for(const d of definitions){
        if(controller.signal.aborted)return;
        await host.registerTool({...d,execute:(input={})=>{
          if(controller.signal.aborted)return {error:"disabled"};
          try{return command(d.name,input,job)}catch{return {error:"invalid_plan"}}
        }},{signal:controller.signal});
        registered.push(d.name);
      }
    }catch{stop();throw Error("unavailable")}
  }
  return {stop,ready:register()};
}
