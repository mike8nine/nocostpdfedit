// Fictional items for trying the complete workflow without choosing files.
export async function examples(kind){
  const receipts=kind==="receiptTitle",cards=["idTitle","pairTitle"].includes(kind);
  const count=receipts?3:cards?2:kind==="photoTitle"?6:kind==="contactTitle"?9:4;
  const files=[];
  for(let i=0;i<count;i++){
    const c=document.createElement("canvas");
    c.width=receipts?450:856;c.height=receipts?1050:540;
    const g=c.getContext("2d");
    const box=(x,y,w,h,color)=>{g.fillStyle=color;g.fillRect(x,y,w,h)};
    const label=(text,x,y,size,color="#193545")=>{
      g.font="bold "+size+"px sans-serif";g.fillStyle=color;g.fillText(text,x,y);
    };
    if(receipts){
      box(0,0,450,1050,"#ddd9d2");box(2,2,446,1046,"#fffdf7");
      label(["River Market","Oak Bakery","Pine Cafe"][i],32,89,46);
      label("SAMPLE   /   00"+(i+1),32,144,26);
      box(32,190,385,3,"#222");
      const lines=[["Apples","Pears","Tea"],["Loaf","Rolls","Buns"],["Coffee","Lunch","Cake"]][i];
      lines.forEach((v,j)=>{label(v,32,280+j*80,31);label((j+i+2)+".00",318,280+j*80,31)});
      box(32,540,385,3,"#222");label("Total",32,620,37);label((9+i*3)+".00",305,620,37);
      label("Thank you",32,810,28);label("DEMO",32,980,24);
    }else if(cards){
      box(0,0,856,540,"#e1f4ef");box(0,0,856,114,"#00675e");
      label("Harbour Library",42,75,49,"white");label("SAMPLE",661,72,32,"white");
      if(!i){
        box(42,160,243,310,"#afdad0");g.fillStyle="#286b6a";g.beginPath();g.arc(163,270,62,0,Math.PI*2);g.fill();
        g.beginPath();g.arc(163,462,111,Math.PI,2*Math.PI);g.fill();
        label("Alex Example",338,259,57);label("Library member",338,325,35);label("DEMO  001  204",338,438,37);
      }else{
        label("Return to the lending desk",42,216,47);label("Sample card   /   Reverse",42,286,33);
        for(let x=45;x<795;x+=14)box(x,354,x%5+4,108,"#193545");
      }
    }else{
      box(0,0,856,540,["#ecd1ac","#b7e0eb","#cbdfcd","#efbab3"][i%4]);
      g.fillStyle="#fff6d5";g.beginPath();g.arc(158+i*60,134,74,0,Math.PI*2);g.fill();
      for(let j=0;j<2;j++){
        g.beginPath();g.moveTo(0,540);
        for(let x=0;x<=860;x+=5)g.lineTo(x,310+120*j+85*Math.sin(i+j*3+x/164));
        g.lineTo(860,540);g.fillStyle=j?"#20495a":"#598c87";g.fill();
      }
      label("0"+(i+1)+"   /   SAMPLE",34,502,26,"#fff");
    }
    const blob=await new Promise(ok=>c.toBlob(ok,"image/png"));
    if(!blob)throw Error("capacity");
    files.push(new File([blob],"sample.png",{type:blob.type}));
  }
  return files;
}
