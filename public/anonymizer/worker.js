import {detect} from "./detect.js?v=835fd133fdf58348";
self.onmessage=({data})=>{
  try{self.postMessage({hits:detect(data.text,data.enabled)})}
  catch{self.postMessage({error:"capacity"})}
};
