// Pixel-art primitives + dawn palette (pixelcore principles).
export const PAL = {
  skyTop:"#b7c6c2", skyMid:"#cfd8cc", skyLow:"#e6e4d0", horizon:"#f0ecd8",
  cloudLit:"#f4f1e0", cloudMid:"#d9ded2", cloudSh:"#a9bab6",
  farLit:"#d4dfe1", farMid:"#a9bfc9", farSh:"#7d99aa", farSnow:"#f2f4ee", farSnowSh:"#cfdde2",
  midLit:"#a9bfc4", midMid:"#7d97a6", midSh:"#4f6d80", midMauve:"#7d718c",
  midSnow:"#e9f0ea", midSnowSh:"#bcccce",
  nearLit:"#82959e", nearMid:"#5a6c78", nearSh:"#364650", nearWarm:"#6e5c66",
  nearSnow:"#e2ece8", nearSnowSh:"#aec2c6",
  pineFar:"#86a0a8", pineFarSh:"#68828e", pineNear:"#5a6d74", pineNearSh:"#3d4f57",
  pineSnow:"#e6efe9", trunk:"#3a2c22",
  ruin:"#667482", ruinSh:"#46525e", ruinLit:"#8a99a4", windowLit:"#f0c476",
  bark:"#2e2118", barkLit:"#5c4632", barkSh:"#1c130d",
  fog:"rgba(233,238,233,",                       // + alpha + ")"
  rockLit:"#6e5942", rockMid:"#4c3b2e", rockSh:"#2f241d", rockDeep:"#1b130f",
  strata:"#5f4d3a", snow:"#f2f5f1", snowSh:"#bcd2da", ice:"#9fc0cc",
  grass:"#2c5a52", grassLit:"#3d7a6a",
  wood:"#6b4e30", woodSh:"#45301d", woodLit:"#8a6a42",
  goldHi:"#ffeeb2", goldLit:"#eccb7c", goldMid:"#c49a3f", goldSh:"#8a6420",
  goldDeep:"#543c12", candle:"#fff3c8", flame:"#f59a3c",
  ink:"#17131f"
};

/* ---------- helpers ---------- */
export function makeRnd(seed){let s=seed>>>0||1;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296}}
export function hashN(n){const x=Math.sin(n*127.1+311.7)*43758.5453;return x-Math.floor(x)}
export const clampN=(v,a,b)=>v<a?a:v>b?b:v;
export function px(g,x,y,w,h,c){g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),Math.max(1,Math.round(w)),Math.max(1,Math.round(h)))}
export function dither(g,x,y,w,h,c,step){step=step||2;g.fillStyle=c;
  for(let yy=y;yy<y+h;yy+=2)for(let xx=x+(((yy/2)|0)%2)*step;xx<x+w;xx+=step*2)
    g.fillRect(Math.round(xx),Math.round(yy),step,2)}
export function poly(g,pts,c){ // scanline polygon fill, pts=[[x,y],...]
  let y0=1e9,y1=-1e9;for(const p of pts){y0=Math.min(y0,p[1]);y1=Math.max(y1,p[1])}
  g.fillStyle=c;
  for(let y=Math.ceil(y0);y<=y1;y++){const xs=[];
    for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length];
      if((a[1]<=y&&b[1]>y)||(b[1]<=y&&a[1]>y))
        xs.push(a[0]+(y-a[1])/(b[1]-a[1])*(b[0]-a[0]))}
    xs.sort((p,q)=>p-q);
    for(let i=0;i+1<xs.length;i+=2)
      g.fillRect(Math.round(xs[i]),y,Math.max(1,Math.round(xs[i+1]-xs[i])),1)}}
export function linePx(g,x0,y0,x1,y1,w,c){const n=Math.max(1,Math.ceil(Math.hypot(x1-x0,y1-y0)));
  g.fillStyle=c;for(let i=0;i<=n;i++){const t=i/n;
    g.fillRect(Math.round(x0+(x1-x0)*t-w/2),Math.round(y0+(y1-y0)*t-w/2),Math.ceil(w),Math.ceil(w))}}
export function cluster(g,x,y,w,h,c,rnd){ // irregular 2px+ blob, never speckle
  for(let yy=0;yy<h;yy+=2){const inset=Math.abs(yy-h/2)/(h/2)*w*.32+rnd()*2;
    px(g,x+inset,y+yy,Math.max(2,w-inset*2),2,c)}}
export function glowDither(g,cx,cy,r,rgb,a){ // pixel glow: dithered rings, no blur gradient
  for(let i=4;i>=1;i--){const rr=r*i/4;
    dither(g,cx-rr,cy-rr*.8,rr*2,rr*1.6,"rgba("+rgb+","+(a*(5-i)/4)+")",3)}}
export function mkCanvas(w,h){const c=document.createElement("canvas");c.width=w;c.height=h;
  const g=c.getContext("2d");g.imageSmoothingEnabled=false;return[c,g]}

/* ============================================================
   BACKGROUND — bakeBackground() once at load.
   Returns {sky,far,mid,near,W:1280,H:360}; draw with
   drawBackground(g,bg,camX,t). Layers tile seamlessly at 1280.
   ============================================================ */
