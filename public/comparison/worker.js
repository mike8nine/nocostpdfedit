import {align,compareWords,comparePixels} from "./model.js?v=c2c8d8609adc6ee7";
self.onmessage=({data:{id,op,args}})=>{
  try{self.postMessage({id,result:({align,compareWords,comparePixels})[op](...args)})}
  catch{self.postMessage({id,error:true})}
};
