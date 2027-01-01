import {detect} from "./detect.js?v=BUILD_ID";
self.onmessage=({data})=>{
  try{self.postMessage({hits:detect(data.text,data.enabled)})}
  catch{self.postMessage({error:"capacity"})}
};
