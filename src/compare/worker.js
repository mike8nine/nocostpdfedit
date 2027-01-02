import {align,compareWords,comparePixels} from "./model.js?v=BUILD_ID";
self.onmessage=({data:{id,op,args}})=>{
  try{self.postMessage({id,result:({align,compareWords,comparePixels})[op](...args)})}
  catch{self.postMessage({id,error:true})}
};
