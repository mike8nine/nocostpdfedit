import { PDFDocument, rgb, StandardFonts } from "/vendor/pdf-lib.esm.min.js";

// All three fixtures are constructed in memory. A seeded texture approximates
// the fine variations in a phone photograph and gives JPEG a realistic job.
async function picture(receipt) {
  const c=document.createElement("canvas");
  c.width=1280;c.height=1664;
  try {
    const x=c.getContext("2d"),accent=receipt?"#1e6057":"#344981";
    x.fillStyle="#fffef7";x.fillRect(0,0,c.width,c.height);
    x.fillStyle=accent;x.fillRect(0,0,1280,230);
    x.fillStyle="#fff";x.font="bold 62px Arial";x.fillText(receipt?"MILL SUPPLY":"BIRCH WORKS",92,144);
    x.fillStyle="#222729";x.font="bold 52px Arial";x.fillText(receipt?"RECEIPT":"ESTIMATE",90,340);
    x.font="28px monospace";x.fillText("SAMPLE ONLY",894,340);
    x.fillStyle="#e2e4df";x.fillRect(85,397,1110,81);
    x.fillStyle="#213038";x.font="bold 26px Arial";x.fillText("DESCRIPTION",110,450);x.fillText("AMOUNT",1010,450);
    for(let i=0;i<8;i++){
      const y=542+i*95;
      x.font="31px Arial";x.fillText((receipt?["Paper","Sketch pads","Mounting tape","Binder clips"]:["Design","Print run","Cutting","Assembly"])[i%4]+"  /  "+(i+1),108,y);
      x.font="28px monospace";x.fillText("$"+(16.55+i*3).toFixed(2),1035,y);
      x.fillStyle="#bdc2bc";x.fillRect(92,y+24,1090,2);x.fillStyle="#243338";
    }
    x.font="bold 40px Arial";x.fillText("Total",96,1330);x.fillText("$216.40",997,1330);
    x.font="bold 26px Arial";x.fillText(receipt?"Receipt  0187-B":"Estimate  0492-C",100,1456);
    x.font="20px monospace";x.fillText(receipt?"Lot 4Q9-8210   /   $216.40":"Ref 3N8-7926   /   $216.40",100,1496);
    x.font="17px Arial";x.fillText("SAMPLE ONLY    •    Retain for reference",100,1530);
    x.strokeStyle=accent;x.lineWidth=7;x.strokeRect(860,1410,324,129);
    x.font="bold 39px Arial";x.fillStyle=accent;x.fillText(receipt?"PAID":"QUOTED",928,1488);
    const img=x.getImageData(0,0,1280,1664),p=img.data;
    let seed=receipt?5:27;
    for(let i=0;i<p.length;i+=4){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const shade=((seed>>>24)-128)*.19-9;
      for(let j=i;j<i+3;j++)p[j]+=shade;
    }
    x.putImageData(img,0,0);
    const jpg=await new Promise(ok=>c.toBlob(ok,"image/jpeg",.975));
    if(!jpg)throw Error("large");
    return new File([jpg],receipt?"Receipt.jpg":"Estimate.jpg",{type:"image/jpeg"});
  }finally{c.width=c.height=0}
}
export async function examples(){
  const d=await PDFDocument.create(),p=d.addPage([600,780]);
  const bold=await d.embedFont(StandardFonts.HelveticaBold);
  p.drawText("NORTH MILL STUDIO",{x:48,y:696,font:bold,size:26,color:rgb(.12,.25,.32)});
  p.drawText("Project expenses",{x:48,y:574,font:bold,size:18});
  p.drawText("Please find the receipt and estimate for the workshop.\nBoth supporting documents are attached.\n\nReference 04-182\n\nIllustrative sample",{x:48,y:525,size:14,lineHeight:24});
  return [new File([await d.save()],"Cover letter.pdf",{type:"application/pdf"}),await picture(true),await picture(false)];
}
