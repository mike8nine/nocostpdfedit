import {PDFDocument,degrees,rgb,StandardFonts} from "/vendor/pdf-lib.esm.min.js";
import {mm,stocks} from "./model.js?v=9a5be7d930c4072e";

// Fixed Code 128 symbol for TEST123, including the checksum and stop.
function sampleCode(page,cx,y){
  const pattern="BaAbAdBaCcAaAcBaAcBaCaAcBaCcAaAbCbBaBbCbAaBbAaCbAaAcDaBcCaAaB";
  const bars=Array.from(pattern,c=>c.toLowerCase().charCodeAt(0)-96);
  const unit=1.65;
  let x=cx-unit*bars.reduce((a,b)=>a+b)/2;
  for(const [i,n] of bars.entries()){
    if(i%2===0)page.drawRectangle({x,y,width:n*unit,height:46});
    x+=n*unit;
  }
}
async function card(){
  const pdf=await PDFDocument.create({updateMetadata:false}),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  const page=pdf.addPage([288,432]);
  const text=(s,x,y,size=14)=>page.drawText(s,{x,y,size,font:bold});
  page.drawRectangle({x:12,y:12,width:264,height:408,borderWidth:1.6,borderColor:rgb(0,0,0)});
  for(const y of [100,140,302,350])page.drawLine({start:{x:12,y},end:{x:276,y},thickness:1.4});
  text("R",28,367,50);text("RETURN",91,385,24);text("SAMPLE ONLY",92,364,11);
  text("FROM    /    SAMPLE DEPOT",26,320,13);
  text("SHIP TO",26,277,12);text("Example Store",26,234,25);
  text("12 Sample Road",26,207,18);text("Demo City",26,183,18);
  text("GROUND   /   01",73,114,17);sampleCode(page,144,42);text("TEST123",113,23,11);
  return pdf.save();
}
export async function examples(kind){
  const raw=await card();
  if(kind==="resize"||kind==="test")return [new File([raw],"sample.pdf",{type:"application/pdf"})];
  const pdf=await PDFDocument.create({updateMetadata:false});
  const [label]=await pdf.embedPdf(raw);
  for(let i=0;i<(kind==="batch"?3:1);i++){
    const [w,h]=kind==="a4"?[210*mm,297*mm]:[612,792];
    const page=pdf.addPage([w,h]);
    const x=(w-432)/2+(i===2?54:0),y=h-342;
    page.drawPage(label,{x:x+432,y,rotate:degrees(90)});
    page.drawText("Return receipt",{x:54,y:h/2-62,size:26});
    page.drawText("ORDER  /  DEMO 00"+(i+1),{x:54,y:h/2-96,size:13});
    page.drawText("Sample product                                         1     32.00",{x:54,y:180,size:15});
    page.drawLine({start:{x:54,y:156},end:{x:w-54,y:156},thickness:1});
    page.drawText("Total                                                        32.00",{x:54,y:124,size:15});
  }
  return [new File([await pdf.save()],"sample.pdf",{type:"application/pdf"})];
}
export async function calibration(stock){
  const [W,H]=stocks[stock];
  const pdf=await PDFDocument.create({updateMetadata:false}),page=pdf.addPage([W*mm,H*mm]);
  const line=(x,y,x2,y2)=>page.drawLine({start:{x:x*mm,y:y*mm},end:{x:x2*mm,y:y2*mm},thickness:.65});
  const text=(t,x,y,size)=>page.drawText(t,{x:x*mm,y:y*mm,size});
  text(W+" x "+H+" mm",12,132,17);text("100%",12,124,12);
  line(15,102,65,102);line(89,22,89,122);
  for(let i=0;i<=100;i+=5){
    const tick=i%10===0?2.5:1;
    if(i<=50)line(15+i,102-tick,15+i,102+tick);
    line(89-tick,22+i,89+tick,22+i);
  }
  text("50 mm",34,93,12);text("100 mm",68,73,11);
  sampleCode(page,45*mm,44*mm);text("TEST123",37,37,11);
  for(const [x,a] of [[4,1],[W-4,-1]])for(const [y,b] of [[4,1],[H-4,-1]]){
    line(x,y,x+6*a,y);line(x,y,x,y+6*b);
  }
  return new Blob([await pdf.save()],{type:"application/pdf"});
}
