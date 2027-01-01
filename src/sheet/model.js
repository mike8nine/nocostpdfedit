export const routes={
  "multiple-images-one-page-pdf":["title","lead",2,2],
  "id-card-front-back-pdf":["idTitle","idLead",2,1],
  "receipts-to-pdf":["receiptTitle","receiptLead",1,3],
  "print-multiple-photos":["photoTitle","photoLead",3,2],
  "two-images-one-page-pdf":["pairTitle","pairLead",1,2],
  "pdf-contact-sheet":["contactTitle","contactLead",3,3]
};
export const defaults={paper:"A4",landscape:false,rows:2,columns:2,marginMm:10,gapMm:5,widthMm:0,ruler:false};
export const maxItems=40;
export const full=[0,0,10000,10000];
export function rotate([x,y,w,h]){return [10000-y-h,x,h,w]}
export function turn(item){
  item.turn=(item.turn+1)%4;
  item.crop=rotate(item.crop);
  item.masks=item.masks.map(rotate);
}
export function geometry(o){
  const valid=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
  if(!["A4","Letter"].includes(o.paper)||typeof o.landscape!=="boolean"||typeof o.ruler!=="boolean"||
    !valid(o.rows,1,6)||!valid(o.columns,1,6)||!valid(o.marginMm,0,50)||!valid(o.gapMm,0,40)||
    !Number.isFinite(o.widthMm)||o.widthMm<0||o.widthMm>297||Math.round(o.widthMm*100)/100!==o.widthMm||
    (o.widthMm>0&&o.widthMm<5))throw Error("layoutError");
  const paper=o.paper==="A4"?[210,297]:[215.9,279.4];
  const [w,h]=o.landscape?paper.reverse():paper;
  const cw=(w-2*o.marginMm-(o.columns-1)*o.gapMm)/o.columns;
  const ch=(h-2*o.marginMm-(o.rows-1)*o.gapMm-(o.ruler?12:0))/o.rows;
  if(cw<5||ch<5||o.widthMm>cw+1e-8)throw Error("layoutError");
  return {w,h,cw,ch,per:o.rows*o.columns};
}
export function plan(items,o){
  const {w,h,cw,ch,per}=geometry(o);
  const pages=[];
  const widths=Array(o.columns).fill(0),heights=Array(o.rows).fill(0);
  for(const [i,item] of items.entries()){
    if(i%per===0)pages.push([]);
    const [a,b]=item.turn%2?[item.height,item.width]:[item.width,item.height];
    const aspect=a*item.crop[2]/(b*item.crop[3]);
    const width=o.widthMm||Math.min(cw,ch*aspect),height=width/aspect;
    if(height>ch+1e-8||Math.min(width,height)<.5)throw Error("layoutError");
    const col=i%o.columns,row=Math.floor((i%per)/o.columns);
    widths[col]=Math.max(widths[col],width);
    heights[row]=Math.max(heights[row],height);
    pages.at(-1).push({item,row,col,width,height});
  }
  // Trim unused space within the grid so equal-size prints have the
  // requested cutting gap. Keep alignment identical across sheets.
  function centers(length,slots){
    const sizes=slots.map(n=>n||Math.max(...slots));
    let pos=(length-sizes.reduce((a,b)=>a+b,0)-o.gapMm*(slots.length-1))/2;
    return sizes.map(n=>{const mid=pos+n/2;pos+=n+o.gapMm;return mid});
  }
  const xs=centers(w,widths),ys=centers(h-(o.ruler?12:0),heights);
  for(const page of pages)for(const box of page){
    box.x=xs[box.col]-box.width/2;
    box.y=ys[box.row]-box.height/2;
  }
  return {w,h,pages};
}
// Intersect a source mask with the crop before projecting onto the PDF.
// Round outwards and keep the minimum size accepted by the PDF verifier.
export function project(box,w,h){
  const {item,x,y,width,height}=box,[cx,cy,cw,ch]=item.crop;
  const axis=(a,b,c,d,p,q,extent)=>{
    const from=Math.max(a,c),to=Math.min(a+b,c+d);
    if(from>=to)return null;
    const start=Math.max(0,Math.min(9990,Math.floor((p+(from-c)*q/d)*10000/extent)));
    return [start,Math.min(10000-start,Math.max(10,Math.ceil((p+(to-c)*q/d)*10000/extent)-start))];
  };
  return item.masks.flatMap(([l,t,r,b])=>{
    const X=axis(l,r,cx,cw,x,width,w),Y=axis(t,b,cy,ch,y,height,h);
    return X&&Y?[[X[0],Y[0],X[1],Y[1]]]:[];
  });
}
