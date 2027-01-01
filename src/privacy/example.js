import {PDFDocument,PDFName,PDFString,StandardFonts,rgb} from "/vendor/pdf-lib.esm.min.js";
export async function example(){
  const pdf=await PDFDocument.create({updateMetadata:false}),bold=await pdf.embedFont(StandardFonts.HelveticaBold);
  pdf.setAuthor("Avery Example");pdf.setTitle("Internal review · fictional");
  await pdf.attach(new TextEncoder().encode("Example only"),"internal-note.txt",{mimeType:"text/plain"});
  const ink=rgb(.1,.18,.23),green=rgb(.05,.4,.36);
  for(let n=1;n<=3;n++){
    const pg=pdf.addPage([480,580]);
    const line=(t,x,y,size=13,color=ink,strong=false)=>pg.drawText(t,{x,y:580-y,size,color,...(strong?{font:bold}:{})});
    line("FIELDWORK    /    SAMPLE ONLY",32,48,13,green,true);
    line("0"+n+"    /    03",390,48,12);
    line(["Project statement","Public summary","Internal notes"][n-1],32,104,28,ink,true);
    if(n===1){
      line("Account",32,158);line("DEMO  4821  3900",154,158,17,ink,true);
      pg.drawRectangle({x:144,y:414,width:195,height:30,color:rgb(.04,.04,.04)});
    }else line(n===2?"Selected milestones for distribution":"For internal review only",32,158);
    pg.drawRectangle({x:32,y:340,width:416,height:38,color:rgb(.88,.95,.94)});
    line("ITEM",46,226,11,green,true);line("STATUS",325,226,11,green,true);
    const rows=[["Design services","Materials","Travel"],["Planning","First draft","Final proof"],["Draft contract","Archive","Client copy"]][n-1];
    rows.forEach((v,i)=>{
      line(v,46,275+48*i);line(i===2?"Pending":"Complete",325,275+48*i);
      pg.drawLine({start:{x:32,y:291-48*i},end:{x:448,y:291-48*i},thickness:1,color:rgb(.88,.9,.9)});
    });
    line("Example only    /    No real personal information",32,534,11,green);
    const obj=pdf.context.obj.bind(pdf.context);
    if(n===1)pg.node.set(PDFName.of("Annots"),obj([pdf.context.register(obj({
      Type:"Annot",Subtype:"Text",Rect:[414,472,434,492],Contents:PDFString.of("Review the hidden account"),T:PDFString.of("Avery Example")
    }))]));
    if(n===2)pg.node.set(PDFName.of("Annots"),obj([pdf.context.register(obj({
      Type:"Annot",Subtype:"Link",Rect:[30,37,240,55],Border:[0,0,0],A:{S:"URI",URI:PDFString.of("https://example.invalid/demo")}
    }))]));
  }
  return new Blob([await pdf.save()],{type:"application/pdf"});
}
