// Five locally generated fictional support screenshots for ?demo=1.
// S1, S2, S4 share 1280x720 with a 268px private sidebar.
// S3 shares 1280x720 but has a wider/shifted sidebar (372px) to test review.
// S5 uses 1440x810 to test explicit incompatible-dimension handling.
const SPECS=[
  {name:"ticket-01.png",w:1280,h:720,side:268,ticket:"#401",title:"Login redirect loop on SSO",detail:"Session cookie drops after callback on mobile browser.",badge:"Open"},
  {name:"ticket-02.png",w:1280,h:720,side:268,ticket:"#402",title:"CSV export timing out",detail:"Reports over 12,000 rows stop at 85% progress.",badge:"Triaged"},
  {name:"ticket-03.png",w:1280,h:720,side:372,ticket:"#403",title:"Billing webhook retry delay",detail:"Expanded sidebar shifted private fields to the right.",badge:"Escalated"},
  {name:"ticket-04.png",w:1280,h:720,side:268,ticket:"#404",title:"Two-factor recovery code prompt",detail:"User asked for a fresh backup code reset flow.",badge:"Pending"},
  {name:"ticket-05.png",w:1440,h:810,side:312,ticket:"#405",title:"Wide monitor layout check",detail:"Captured on a 1440x810 screen (different dimensions).",badge:"Open"}
];

function drawShot(spec){
  const c=document.createElement("canvas");
  c.width=spec.w;c.height=spec.h;
  const ctx=c.getContext("2d");
  // Main app shell
  ctx.fillStyle="#f7f6f3";ctx.fillRect(0,0,spec.w,spec.h);
  // Top bar
  ctx.fillStyle="#18222d";ctx.fillRect(0,0,spec.w,52);
  ctx.fillStyle="#fff";ctx.font="bold 18px Arial,sans-serif";
  ctx.fillText("HarborDesk Support  ·  Fictional Demo",22,33);
  ctx.fillStyle="#9fb3c8";ctx.font="14px monospace";
  ctx.fillText(spec.w+"×"+spec.h+"  SAMPLE",spec.w-195,32);

  // Private left sidebar
  ctx.fillStyle="#eef2f6";ctx.fillRect(0,52,spec.side,spec.h-52);
  ctx.fillStyle="#d3dce6";ctx.fillRect(spec.side,52,1,spec.h-52);
  ctx.fillStyle="#102a43";ctx.font="bold 15px Arial,sans-serif";
  ctx.fillText("PRIVATE CUSTOMER PANEL",20,94);
  ctx.fillStyle="#334e68";ctx.font="14px Arial,sans-serif";
  const rows=spec.side>320?[
    ["Name", "Alex Example  (Extended Profile)"],
    ["Email", "alex.example@demo.invalid · verified"],
    ["Token", "demo_9876_5432_shifted_right"],
    ["Card", "TEST •••• 4242 · Billing Admin"],
    ["Note", "Private sidebar expanded wider here"]
  ]:[
    ["Name", "Alex Example"],
    ["Email", "alex@demo.invalid"],
    ["Token", "demo_9876_5432"],
    ["Card", "TEST •••• 4242"],
    ["Org", "North Coast Demo"]
  ];
  rows.forEach(([k,v],idx)=>{
    const y=140+idx*72;
    ctx.fillStyle="#627d98";ctx.font="bold 12px Arial,sans-serif";ctx.fillText(k.toUpperCase(),20,y);
    ctx.fillStyle="#102a43";ctx.font="bold 15px monospace";ctx.fillText(v,20,y+24);
    ctx.fillStyle="#d9e2ec";ctx.fillRect(20,y+40,spec.side-40,1);
  });
  ctx.fillStyle="#486581";ctx.font="12px Arial,sans-serif";
  ctx.fillText("Fictional data for practice only",20,spec.h-32);

  // Main ticket pane (kept clearly to the right of sidebar)
  const mx=spec.side+38,mw=spec.w-mx-38;
  ctx.fillStyle="#ffffff";ctx.fillRect(mx,82,mw,spec.h-120);
  ctx.strokeStyle="#dce3ea";ctx.lineWidth=1;ctx.strokeRect(mx,82,mw,spec.h-120);
  ctx.fillStyle="#0f766e";ctx.font="bold 14px monospace";
  ctx.fillText("TICKET "+spec.ticket+"   ·   "+spec.badge.toUpperCase(),mx+28,124);
  ctx.fillStyle="#102a43";ctx.font="bold 26px Arial,sans-serif";
  ctx.fillText(spec.title,mx+28,166);
  ctx.fillStyle="#334e68";ctx.font="17px Arial,sans-serif";
  ctx.fillText(spec.detail,mx+28,212);
  ctx.fillStyle="#f0f4f8";ctx.fillRect(mx+28,252,mw-56,140);
  ctx.fillStyle="#243b53";ctx.font="15px monospace";
  ctx.fillText("GET /api/v2/status  ->  200 OK (142 ms)",mx+46,294);
  ctx.fillText("Region: demo-eu-1  ·  Build: 2027.01-sample",mx+46,326);
  ctx.fillText("Safe public diagnostic details stay visible.",mx+46,358);
  ctx.fillStyle="#627d98";ctx.font="14px Arial,sans-serif";
  ctx.fillText("Steps to reproduce: open workspace, inspect sidebar, verify clean PNG.",mx+28,442);

  return new Promise((ok,no)=>c.toBlob(b=>{
    c.width=c.height=0;
    if(b)ok(new File([b],spec.name,{type:"image/png"}));
    else no(Error("capacity"));
  },"image/png"));
}

export async function exampleScreenshots(){
  const files=[];
  for(const spec of SPECS)files.push(await drawShot(spec));
  return files;
}
export const DEMO_INITIAL_MASK=[10,60,256,645];
